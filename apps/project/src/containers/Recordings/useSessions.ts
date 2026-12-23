import { useEffect, useState } from "react";

export type OrganizationSession = {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  startedAt: string;
  /** Now, while it's still recording */
  endedAt: string;
  inProgress: boolean;
  changes: number;
  authors: string[];
};

export const useSessions = (slug: string) => {
  const [sessions, setSessions] = useState<OrganizationSession[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch(
      `/projectRecording/organizationSessions?organizationSlug=${encodeURIComponent(slug)}`,
    )
      .then((res) => (res.ok ? res.json() : Promise.reject(res)))
      .then((body: { sessions: OrganizationSession[] }) => {
        if (!cancelled) setSessions(body.sessions);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);
  return { sessions, error };
};
