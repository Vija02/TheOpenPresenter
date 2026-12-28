import type { ReplayCommand, ReplayEvent } from "@repo/lib";
import { LocalPluginDataProvider, usePluginMetaData } from "@repo/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import * as Y from "yjs";

import { Body } from "../Body";
import { describeUpdates } from "./describe";
import {
  type ReplayData,
  decodeBase64,
  documentAt,
  outputsOf,
  playUntil,
} from "./engine";
import { installReplayClock, replayNow, setReplayClock } from "./replayClock";
import { reviewUrl } from "./reviewUrl";

const TICK_MS = 100;
/** With skipping on, quiet stretches longer than this jump to just before the next change */
const INACTIVE_MS = 5_000;
const SKIP_LEAD_MS = 1_000;

type WindowResponse = {
  checkpoint: { at: string; state: string } | null;
  updates: {
    at: string;
    author: string | null;
    source: string;
    update: string;
  }[];
  truncated: boolean;
};

const post = (event: ReplayEvent) =>
  window.parent?.postMessage(event, window.location.origin);

/** Plays a recorded project, driven by the dashboard's replay page */
export const ReplayRoot = ({
  rendererId,
  reviewId,
}: {
  rendererId: string;
  reviewId: string | null;
}) => {
  const { projectId, pluginMeta } = usePluginMetaData();
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [docKey, setDocKey] = useState(0);
  const [outputId, setOutputId] = useState(rendererId);

  const data = useRef<ReplayData | null>(null);
  const range = useRef({ from: 0, to: 0 });
  const docRef = useRef<Y.Doc | null>(null);
  const cursor = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const speed = useRef(1);
  const skipInactivity = useRef(false);
  const loadId = useRef(0);

  useEffect(() => installReplayClock(), []);

  // Every document a seek built, including ones replaced before they showed
  const built = useRef(new Set<Y.Doc>());

  // Only once plugins have moved to the next document
  useEffect(() => {
    for (const old of built.current) {
      if (old !== doc) {
        old.destroy();
        built.current.delete(old);
      }
    }
  }, [doc]);
  useEffect(
    () => () => {
      for (const old of built.current) old.destroy();
      built.current.clear();
    },
    [],
  );

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  }, []);

  const seek = useCallback((at: number) => {
    if (!data.current) return;
    const next = documentAt(data.current, at);
    built.current.add(next.doc);
    docRef.current = next.doc;
    cursor.current = next.cursor;
    // Plugins keep what they read on mount, so a new document remounts them
    setDoc(next.doc);
    setDocKey((key) => key + 1);
    setReplayClock(at, !!timer.current, speed.current);
    post({ type: "replay:position", at, playing: !!timer.current });
  }, []);

  const pause = useCallback(() => {
    stop();
    const at = Math.min(replayNow(), range.current.to);
    setReplayClock(at, false, speed.current);
    post({ type: "replay:position", at, playing: false });
  }, [stop]);

  const play = useCallback(
    (rate: number, skip: boolean) => {
      speed.current = rate;
      skipInactivity.current = skip;
      stop();
      const ended = replayNow() >= range.current.to;
      timer.current = setInterval(() => {
        const current = data.current;
        const target = docRef.current;
        if (!current || !target) return;
        const next = current.updates[cursor.current];
        if (
          skipInactivity.current &&
          next &&
          next.at - replayNow() > INACTIVE_MS
        ) {
          setReplayClock(next.at - SKIP_LEAD_MS, true, speed.current);
        }
        const now = Math.min(replayNow(), range.current.to);
        cursor.current = playUntil(current, target, cursor.current, now);
        if (now >= range.current.to) {
          pause();
          return;
        }
        post({ type: "replay:position", at: now, playing: true });
      }, TICK_MS);
      // Played to the end: start over
      if (ended) seek(range.current.from);
      setReplayClock(ended ? range.current.from : replayNow(), true, rate);
    },
    [pause, seek, stop],
  );

  const load = useCallback(
    async (from: string, to: string) => {
      stop();
      // The page may ask again before an earlier load finishes; the last one wins
      const id = ++loadId.current;
      const query = new URLSearchParams({ projectId, from, to });
      const res = await fetch(
        reviewId
          ? `${reviewUrl(reviewId)}/window`
          : `/projectRecording/window?${query}`,
      );
      if (id !== loadId.current) return;
      if (!res.ok) {
        post({ type: "replay:error", message: "Couldn't load the recording" });
        return;
      }
      const body = (await res.json()) as WindowResponse;
      if (id !== loadId.current) return;
      const updates = body.updates.map((u) => ({
        at: new Date(u.at).getTime(),
        author: u.author,
        update: decodeBase64(u.update),
      }));
      data.current = {
        checkpoint: body.checkpoint
          ? decodeBase64(body.checkpoint.state)
          : null,
        updates,
      };
      const start = new Date(from).getTime() - 1;
      const end = body.truncated
        ? Math.max(start, updates[updates.length - 1]?.at ?? start)
        : new Date(to).getTime();
      range.current = { from: start, to: end };
      seek(start);

      const titles: Record<string, string> = {};
      const creators =
        pluginMeta && "sceneCreator" in pluginMeta
          ? (pluginMeta.sceneCreator ?? [])
          : [];
      for (const creator of creators)
        titles[creator.pluginName] = creator.title;
      const { activities, moments } = describeUpdates(
        data.current,
        start,
        titles,
      );
      // As set up by the end, which has any outputs added during the session
      const final = documentAt(data.current, end).doc;
      const outputs = outputsOf(final);
      final.destroy();

      post({
        type: "replay:loaded",
        from: start,
        to: end,
        changes: body.updates
          .map((u, i) => ({
            at: updates[i]!.at,
            // A load checkpoint holds changes made while the project was closed
            author: u.author,
            closed: u.source === "checkpoint",
            activities: activities[i]!,
          }))
          .filter((c) => c.at >= start && c.activities.length > 0),
        moments,
        outputs,
        truncated: body.truncated,
      });
    },
    [pluginMeta, projectId, reviewId, seek, stop],
  );

  // Set up once: a fresh `load` (eg. plugin metadata refetched) mustn't
  // announce "ready" again, which would restart the replay
  const handlers = useRef({ load, seek, play, pause, stop });
  handlers.current = { load, seek, play, pause, stop };

  useEffect(() => {
    const onMessage = (event: MessageEvent<ReplayCommand>) => {
      if (event.origin !== window.location.origin) return;
      const { load, seek, play, pause } = handlers.current;
      const command = event.data;
      switch (command?.type) {
        case "replay:load":
          load(command.from, command.to).catch((err) => {
            console.error("Replay failed to load", err);
            post({
              type: "replay:error",
              message: "Couldn't load the recording",
            });
          });
          break;
        case "replay:seek":
          seek(
            Math.max(
              range.current.from,
              Math.min(command.at, range.current.to),
            ),
          );
          break;
        case "replay:play":
          play(command.speed, command.skipInactivity);
          break;
        case "replay:pause":
          pause();
          break;
        case "replay:output":
          setOutputId(command.outputId);
          setDocKey((key) => key + 1);
          break;
      }
    };
    window.addEventListener("message", onMessage);
    post({ type: "replay:ready" });
    return () => {
      window.removeEventListener("message", onMessage);
      handlers.current.stop();
    };
  }, []);

  if (!doc) return null;
  return (
    <LocalPluginDataProvider key={docKey} document={doc} rendererId={outputId}>
      <div className="full-viewport">
        <Body hostElementId={null} hostSpec={null} />
      </div>
    </LocalPluginDataProvider>
  );
};
