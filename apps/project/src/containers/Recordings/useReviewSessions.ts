import { useQuery } from "@tanstack/react-query";

export type ReviewSession = {
  id: string;
  projectName: string;
  projectSlug: string;
  organizationName: string;
  organizationSlug: string;
  startedAt: string;
  endedAt: string;
  status: "added" | "recorded" | "dismissed" | "suggested";
};

const SESSIONS_URL = "/projectRecording/review/sessions";

export const useReviewSessions = () =>
  useQuery({
    queryKey: ["review-sessions"],
    queryFn: async (): Promise<ReviewSession[]> => {
      const res = await fetch(SESSIONS_URL);
      if (!res.ok) throw new Error("Couldn't load the sessions");
      return (await res.json()).sessions;
    },
  });

/** Null when there's no such session */
export const useReviewSession = (id: string) =>
  useQuery({
    queryKey: ["review-sessions", id],
    queryFn: async (): Promise<ReviewSession | null> => {
      const res = await fetch(`${SESSIONS_URL}/${encodeURIComponent(id)}`);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Couldn't load the session");
      return (await res.json()).session;
    },
    // Looked up again, it may be gone while it's being watched
    staleTime: Infinity,
  });
