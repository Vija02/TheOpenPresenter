import { Runner, TaskList, getTasks, run } from "graphile-worker";
import path from "node:path";

import preset from "./graphile.config";
import { poolSizes } from "./metrics";
import { concurrencyOf, isSlowTask } from "./pools";

const pick = (tasks: TaskList, slow: boolean) =>
  Object.fromEntries(
    Object.entries(tasks).filter(([id]) => isSlowTask(id) === slow),
  );

const main = async () => {
  const { tasks, release } = await getTasks(
    { preset },
    path.join(__dirname, "tasks"),
  );
  const fast = concurrencyOf(process.env.WORKER_CONCURRENCY);
  const slow = concurrencyOf(process.env.SLOW_WORKER_CONCURRENCY);
  poolSizes.set("fast", fast).set("slow", slow);
  const runners: Runner[] = [];
  const stop = () =>
    Promise.allSettled(runners.map((runner) => runner.stop())).then(release);

  try {
    runners.push(
      await run({
        preset,
        concurrency: fast,
        maxPoolSize: Math.max(10, fast * 2),
        taskList: pick(tasks, false),
        crontabFile: path.join(__dirname, "../crontab"),
      }),
    );
    runners.push(
      await run({
        preset,
        concurrency: slow,
        maxPoolSize: Math.max(10, slow * 2),
        taskList: pick(tasks, true),
        // The fast pool runs the crontab
        parsedCronItems: [],
      }),
    );
    // Either pool ending (a signal, or a crash) ends both
    await Promise.race(runners.map((runner) => runner.promise));
  } finally {
    await stop();
  }
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
