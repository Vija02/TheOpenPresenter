import { useQuery } from "@tanstack/react-query";

export type OrganizationSession = {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  projectDeleted: boolean;
  startedAt: string;
  /** Now, while it's still recording */
  endedAt: string;
  inProgress: boolean;
  changes: number;
  authors: string[];
};

export const useSessions = (slug: string) =>
  useQuery({
    queryKey: ["recordings", slug, "sessions"],
    queryFn: async (): Promise<OrganizationSession[]> => {
      const res = await fetch(
        `/projectRecording/organizationSessions?organizationSlug=${encodeURIComponent(slug)}`,
      );
      if (!res.ok) throw new Error("Couldn't load the recordings");
      return (await res.json()).sessions;
    },
    // Studio's server is on the same computer, so it works offline
    networkMode: "always",
  });
