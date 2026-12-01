import {
  useCurrentUserOnboardingDataQuery,
  useMergeOnboardingDataMutation,
} from "@repo/graphql";
import { OnboardingData, parseOnboardingData } from "@repo/lib";
import { useCallback } from "react";

export const useSaveOnboardingAnswers = () => {
  const [{ data }] = useCurrentUserOnboardingDataQuery();
  const [, mergeOnboardingData] = useMergeOnboardingDataMutation();

  const save = useCallback(
    async (patch: Partial<OnboardingData>) => {
      await mergeOnboardingData({ patch }).catch(() => {});
    },
    [mergeOnboardingData],
  );

  return {
    data,
    saved: parseOnboardingData(data?.currentUser?.onboardingData),
    save,
  };
};
