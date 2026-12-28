import { Runner, TaskList, getTasks, run } from "graphile-worker";
import path from "node:path";

import preset from "./graphile.config";
import { poolSizes } from "./metrics";
import { POOLS, PoolName, concurrencyOf, poolOf } from "./pools";

const pick = (tasks: TaskList, pool: PoolName) =>
  Object.fromEntries(
    Object.entries(tasks).filter(([id]) => poolOf(id) === pool),
  );

const main = async () => {
  const { tasks, release } = await getTasks(
    { preset },
    path.join(__dirname, "tasks"),
  );
  const sizes: Record<PoolName, number> = {
    fast: concurrencyOf(process.env.WORKER_CONCURRENCY),
    slow: concurrencyOf(process.env.SLOW_WORKER_CONCURRENCY),
    external: 1,
  };
  for (const pool of POOLS) poolSizes.set(pool, sizes[pool]);
  const runners: Runner[] = [];
  const stop = () =>
    Promise.allSettled(runners.map((runner) => runner.stop())).then(release);

  try {
    for (const pool of POOLS) {
      runners.push(
        await run({
          preset,
          concurrency: sizes[pool],
          maxPoolSize: Math.max(10, sizes[pool] * 2),
          taskList: pick(tasks, pool),
          ...(pool === "fast"
            ? { crontabFile: path.join(__dirname, "../crontab") }
            : { parsedCronItems: [] }),
        }),
      );
    }
    // Any pool ending (a signal, or a crash) ends them all
    await Promise.race(runners.map((runner) => runner.promise));
  } finally {
    await stop();
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
