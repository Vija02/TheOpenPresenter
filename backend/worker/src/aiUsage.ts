import {
  AiUsageOwner,
  saveAiUsage,
  trackAiJob,
} from "@repo/base-plugin/server";
import type { JobHelpers } from "graphile-worker";

export const trackAi = <T>(
  withPgClient: JobHelpers["withPgClient"],
  feature: string,
  owner: AiUsageOwner,
  job: () => Promise<T>,
) =>
  trackAiJob(
    {
      feature,
      getOwner: async () => owner,
      save: saveAiUsage(() => ({
        query: (text, values) =>
          withPgClient((client) => client.query(text, values)),
      })),
    },
    job,
  );
