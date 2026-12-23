import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "wouter";

import { AudioView } from "./AudioView";
import { ReplayPlayer } from "./ReplayPlayer";
import {
  type OrganizationSession,
  SessionList,
  sessionKey,
} from "./SessionList";
import { ActivityPanel } from "./moments/ActivityPanel";
import { CameraView } from "./stage/CameraView";
import { useRecordingInputs } from "./useRecordingInputs";
import { useReplay } from "./useReplay";

/** The most the server replays in one go */
const MAX_REPLAY_MS = 12 * 60 * 60_000;

const replayEnd = (session: OrganizationSession) =>
  new Date(
    Math.min(
      new Date(session.endedAt).getTime(),
      new Date(session.startedAt).getTime() + MAX_REPLAY_MS,
    ),
  ).toISOString();

const useOrganizationSessions = (slug: string) => {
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

const Replay = ({
  session,
  orgSlug,
  startAt,
  outputId,
  onOutputChange,
}: {
  session: OrganizationSession;
  orgSlug: string;
  startAt?: number;
  outputId: string;
  onOutputChange: (outputId: string) => void;
}) => {
  const replay = useReplay(
    session.startedAt,
    replayEnd(session),
    startAt,
    outputId,
  );
  const seek = (at: number) => replay.send({ type: "replay:seek", at });
  const { cameras, audio } = useRecordingInputs(session.id, session.inProgress);

  return (
    <>
      <div className="stack-col min-h-0 items-stretch gap-2 overflow-y-auto">
        <div className="shrink-0">
          <ReplayPlayer
            replay={replay}
            title={session.projectName || "Untitled"}
            projectHref={`/app/${orgSlug}/${session.projectSlug}`}
            outputId={outputId}
            onOutputChange={onOutputChange}
            canSkip={
              !cameras.some((c) => c.parts.length > 0) &&
              !audio.some((d) => d.tracks.some((t) => t.parts.length > 0))
            }
          />
        </div>
        <CameraView
          cameras={cameras}
          position={replay.position}
          playing={replay.playing}
          speed={replay.speed}
        />
        <AudioView
          recordingId={session.id}
          devices={audio}
          position={replay.position}
          playing={replay.playing}
          speed={replay.speed}
          from={new Date(session.startedAt).getTime()}
          to={new Date(replayEnd(session)).getTime()}
          onSeek={seek}
        />
        {replayEnd(session) !== session.endedAt && (
          <p className="text-xs text-secondary">
            This recording is longer than 12 hours. Only the first 12 play.
          </p>
        )}
      </div>
      <ActivityPanel
        loaded={replay.loaded}
        position={replay.position}
        onSeek={seek}
      />
    </>
  );
};

export const RecordingsPage = ({ orgSlug }: { orgSlug: string }) => {
  const { sessions, error } = useOrganizationSessions(orgSlug);
  const [params, setParams] = useSearchParams();

  const recordingId = params.get("recording");
  const t = params.get("t");
  const output = params.get("output") ?? "1";

  const selected = useMemo(
    () => sessions?.find((s) => s.id === recordingId) ?? null,
    [sessions, recordingId],
  );

  // Links from before recordings had ids name a project and start instead
  const oldLink = params.has("project");

  // Nothing picked: open the latest
  useEffect(() => {
    if (!recordingId && !oldLink && sessions?.[0]) {
      setParams({ recording: sessions[0].id }, { replace: true });
    }
  }, [recordingId, oldLink, sessions, setParams]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[300px_minmax(0,1fr)_320px]">
      <SessionList
        sessions={sessions}
        error={error}
        selected={selected ? sessionKey(selected) : null}
        onSelect={(s) => setParams({ recording: s.id })}
      />
      {selected ? (
        <Replay
          key={sessionKey(selected)}
          session={selected}
          orgSlug={orgSlug}
          startAt={t ? Number(t) : undefined}
          outputId={output}
          onOutputChange={(next) =>
            setParams(
              (current) => {
                current.set("output", next);
                return current;
              },
              { replace: true },
            )
          }
        />
      ) : (
        <div className="flex items-center justify-center rounded-sm border border-dashed border-stroke p-6 text-center text-sm text-secondary lg:col-span-2">
          {sessions && (recordingId || oldLink)
            ? "Couldn't find that recording. Pick one from the list."
            : sessions?.length === 0
              ? "Nothing recorded yet. Press Record in a project, or turn on recording for its category."
              : "Pick a recording to watch it again."}
        </div>
      )}
    </div>
  );
};
