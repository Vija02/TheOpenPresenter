import { metrics } from "@opentelemetry/api";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-proto";
import { Resource } from "@opentelemetry/resources";
import {
  MeterProvider,
  PeriodicExportingMetricReader,
} from "@opentelemetry/sdk-metrics";
import {
  ATTR_SERVICE_INSTANCE_ID,
  ATTR_SERVICE_NAME,
} from "@opentelemetry/semantic-conventions/incubating";
import "graphile-worker";
import os from "node:os";
import pg from "pg";

import { isSlowTask } from "./pools";

const WAIT_BUCKETS = [
  0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200,
];
const DURATION_BUCKETS = [
  0.1, 0.5, 1, 5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200,
];

const QUEUE_SQL = (schema: string) => `
  select
    task_identifier,
    count(*) filter (where locked_at is null)::int as waiting,
    count(*) filter (where locked_at is not null)::int as running,
    coalesce(extract(epoch from now() - min(run_at) filter (where locked_at is null)), 0)::float as oldest_wait
  from ${schema}.jobs
  where run_at <= now() and attempts < max_attempts
  group by task_identifier`;

const setupMeter = (connectionString: string | undefined, schema: string) => {
  const provider = new MeterProvider({
    resource: new Resource({
      [ATTR_SERVICE_NAME]:
        process.env.OTEL_SERVICE_NAME || "theopenpresenter-worker",
      [ATTR_SERVICE_INSTANCE_ID]: os.hostname(),
    }),
    readers: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
          url: `${process.env.OTLP_HOST}/v1/metrics`,
        }),
        exportIntervalMillis: 15_000,
      }),
    ],
  });
  metrics.setGlobalMeterProvider(provider);
  const meter = provider.getMeter("graphile-worker");

  // Lets `--once` and `--schema-only` runs exit
  const pool = new pg.Pool({ connectionString, max: 1, allowExitOnIdle: true });
  pool.on("error", () => {});

  const waiting = meter.createObservableGauge("worker.queue.waiting", {
    description: "Jobs due to run but not yet picked up",
  });
  const running = meter.createObservableGauge("worker.queue.running", {
    description: "Jobs currently being worked on",
  });
  const oldestWait = meter.createObservableGauge("worker.queue.oldest_wait", {
    description: "How long the oldest waiting job has been waiting",
    unit: "s",
  });
  meter
    .createObservableGauge("worker.concurrency", {
      description: "How many jobs this worker runs at once",
    })
    .addCallback((result) => {
      for (const [pool, size] of poolSizes) result.observe(size, { pool });
    });

  const seenTasks = new Set<string>();
  meter.addBatchObservableCallback(
    async (result) => {
      try {
        const { rows } = await pool.query<{
          task_identifier: string;
          waiting: number;
          running: number;
          oldest_wait: number;
        }>(QUEUE_SQL(schema));
        const byTask = new Map(rows.map((row) => [row.task_identifier, row]));
        for (const task of byTask.keys()) seenTasks.add(task);
        for (const task of seenTasks) {
          const row = byTask.get(task);
          const attrs = { task_identifier: task, pool: poolOf(task) };
          result.observe(waiting, row?.waiting ?? 0, attrs);
          result.observe(running, row?.running ?? 0, attrs);
          result.observe(oldestWait, row?.oldest_wait ?? 0, attrs);
        }
      } catch {
        // Skip this sample
      }
    },
    [waiting, running, oldestWait],
  );

  return {
    wait: meter.createHistogram("worker.job.wait_time", {
      description: "Time from when a job was due to when a worker started it",
      unit: "s",
      advice: { explicitBucketBoundaries: WAIT_BUCKETS },
    }),
    duration: meter.createHistogram("worker.job.duration", {
      description: "How long a job ran for",
      unit: "s",
      advice: { explicitBucketBoundaries: DURATION_BUCKETS },
    }),
  };
};

const poolOf = (task: string) => (isSlowTask(task) ? "slow" : "fast");

/** Slots per pool, set by the entry point that starts them */
export const poolSizes = new Map<string, number>();

let meter: ReturnType<typeof setupMeter> | undefined;

export const MetricsPlugin: GraphileConfig.Plugin = {
  name: "TOPWorkerMetricsPlugin",
  version: "0.0.0",
  worker: {
    hooks: {
      init(ctx) {
        if (!process.env.OTLP_HOST) return;
        meter ??= setupMeter(
          ctx.resolvedPreset.worker.connectionString,
          ctx.escapedWorkerSchema,
        );
        const { wait, duration } = meter;
        const startedAt = new Map<string, number>();

        ctx.events.on("job:start", ({ job }) => {
          const now = Date.now();
          startedAt.set(job.id, now);
          // From when it was due, not when it was added
          const waited = Math.max(0, now - new Date(job.run_at).getTime());
          wait.record(waited / 1000, {
            task_identifier: job.task_identifier,
            pool: poolOf(job.task_identifier),
          });
        });
        ctx.events.on("job:complete", ({ job, error }) => {
          const start = startedAt.get(job.id);
          startedAt.delete(job.id);
          if (start === undefined) return;
          duration.record((Date.now() - start) / 1000, {
            task_identifier: job.task_identifier,
            pool: poolOf(job.task_identifier),
            outcome: error ? "error" : "success",
          });
        });
      },
    },
  },
};
