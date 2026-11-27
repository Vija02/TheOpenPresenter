import {
  useCurrentUserOnboardingDataQuery,
  useUpdateOnboardingDataMutation,
} from "@repo/graphql";
import { OnboardingData, parseOnboardingData } from "@repo/lib";
import { useCallback } from "react";

// Saves can overlap before a refetch
const pending: Record<string, Partial<OnboardingData>> = {};

export const useSaveOnboardingAnswers = () => {
  const [{ data }] = useCurrentUserOnboardingDataQuery();
  const [, updateOnboardingData] = useUpdateOnboardingDataMutation();
  const currentUser = data?.currentUser;

  const save = useCallback(
    async (patch: Partial<OnboardingData>) => {
      if (!currentUser) return;
      const merged = { ...pending[currentUser.id], ...patch };
      pending[currentUser.id] = merged;
      await updateOnboardingData({
        id: currentUser.id,
        onboardingData: { ...(currentUser.onboardingData ?? {}), ...merged },
      }).catch(() => {});
    },
    [currentUser, updateOnboardingData],
  );

  return {
    data,
    saved: parseOnboardingData(currentUser?.onboardingData),
    save,
  };
};
