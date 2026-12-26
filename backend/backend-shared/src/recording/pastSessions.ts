import type { PoolClient } from "pg";
import * as Y from "yjs";

import { type ReplayWindow, loadReplayWindow } from "./replay";

const MINUTE = 60_000;
// In minutes, tuned by hand against real services
const SESSION_GAP = 75;
const SCREEN_GAP = 10;
const MIN_LENGTH = 20;
const MIN_ACTIVE_MINUTES = 5;
/** More changes than this is something changing by itself */
const MAX_CHANGES = 9000;
/** Longer can't be played back */
const MAX_LENGTH_MS = 12 * 60 * MINUTE;

const QUIET_KEYS = new Set([
  "currentClickCount",
  "transitionEndsAt",
  "isTransitioningBackwards",
  "backgroundRun",
  "timeAdjustment",
  "__audioIsPlaying",
]);
const PICK_KEYS = ["songId", "passageId", "activeVideoId"];

export type Range = { start: number; end: number };

type ActiveMinute = { minute: number; changes: number };

export const findCandidates = (
  active: ActiveMinute[],
  screens: Range[],
): (Range & { changes: number })[] => {
  const on: Range[] = [];
  for (const s of [...screens].sort((a, b) => a.start - b.start)) {
    const last = on[on.length - 1];
    if (last && s.start <= last.end + SCREEN_GAP) {
      last.end = Math.max(last.end, s.end);
    } else on.push({ ...s });
  }

  const sessions: ActiveMinute[][] = [];
  for (const a of [...active].sort((x, y) => x.minute - y.minute)) {
    if (!on.some((s) => a.minute >= s.start - 1 && a.minute <= s.end + 1)) {
      continue;
    }
    const last = sessions[sessions.length - 1];
    if (last && a.minute - last[last.length - 1]!.minute <= SESSION_GAP) {
      last.push(a);
    } else sessions.push([a]);
  }

  return sessions
    .map((s) => ({
      start: s[0]!.minute,
      end: s[s.length - 1]!.minute,
      activeMinutes: s.length,
      changes: s.reduce((sum, a) => sum + a.changes, 0),
    }))
    .filter(
      (s) =>
        s.end - s.start >= MIN_LENGTH &&
        s.activeMinutes >= MIN_ACTIVE_MINUTES &&
        s.changes < MAX_CHANGES,
    );
};

/** All times in seconds */
export type Signals = {
  shown: number[];
  edited: number[];
  picked: { at: number; id: string }[];
};

export const readSignals = (window: ReplayWindow): Signals => {
  const signals: Signals = { shown: [], edited: [], picked: [] };
  const doc = new Y.Doc();
  if (window.checkpoint) Y.applyUpdate(doc, window.checkpoint.state);

  let shown = false;
  let edited = false;
  let picks: string[] = [];
  doc.getMap().observeDeep((events) => {
    for (const event of events) {
      if (event.path[0] === "data") edited = true;
      if (event.path[0] !== "renderer") continue;
      const keys = [...event.changes.keys.keys()];
      if (keys.some((key) => !QUIET_KEYS.has(key))) shown = true;
      if (!(event.target instanceof Y.Map)) continue;
      for (const key of PICK_KEYS) {
        const id = keys.includes(key) ? event.target.get(key) : null;
        if (typeof id === "string" && id) picks.push(id);
      }
    }
  });

  for (const { at, source, update } of window.updates) {
    shown = edited = false;
    picks = [];
    Y.applyUpdate(doc, update);
    // Reopening a project isn't someone changing slides
    if (source === "checkpoint") continue;
    const seconds = Math.round(+at / 1000);
    if (shown) signals.shown.push(seconds);
    if (edited) signals.edited.push(seconds);
    for (const id of picks) signals.picked.push({ at: seconds, id });
  }
  doc.destroy();
  return signals;
};

const minutesIn = (times: number[]) =>
  new Set(times.map((t) => Math.floor(t / 60))).size;

/** Where the setup or rehearsal ends: after a long break, or a shorter one with the songs repeated */
const rehearsalEnd = ({ shown, picked }: Signals) => {
  const last = shown[shown.length - 1]!;
  let long: { length: number; end: number } | null = null;
  let short = 0;
  for (let i = 1; i < shown.length; i++) {
    const from = shown[i - 1]!;
    const to = shown[i]!;
    const length = to - from;
    if (length < 10 * 60 || last - to < 45 * 60) continue;
    const before = new Set(picked.filter((p) => p.at <= from).map((p) => p.id));
    const after = new Set(picked.filter((p) => p.at >= to).map((p) => p.id));
    if (
      length >= 40 * 60 &&
      after.size >= before.size &&
      (!long || length > long.length)
    ) {
      long = { length, end: to };
    }
    const repeated = [...before].filter((id) => after.has(id)).length;
    if (before.size >= 2 && repeated / before.size >= 0.6) short = to;
  }
  return long?.end ?? short;
};

export const findPresented = (signals: Signals): Range | null => {
  if (signals.shown.length === 0) return null;
  const cut = rehearsalEnd(signals);
  const shown = signals.shown.filter((t) => t >= cut);
  const start = shown[0]!;
  const end = shown[shown.length - 1]!;
  const length = (end - start) / 60;
  const active = minutesIn(shown);
  const allActive = minutesIn(signals.shown);

  const tooShort = length < 25;
  // Some only show a verse or two in a long service
  const tooFew = active < (length >= 35 ? 4 : 8);
  const changingByItself = active > 0.9 * length;
  const mostlyEditing = minutesIn(signals.edited) > 0.8 * allActive;
  const clickingThrough = signals.shown.length > 8 * allActive;
  return tooShort ||
    tooFew ||
    changingByItself ||
    mostlyEditing ||
    clickingThrough
    ? null
    : { start, end };
};

type Queryable = Pick<PoolClient, "query">;

export const GUESS_PAST_SESSIONS_TASK = "past_sessions__guess";

/** Waits for projects to go quiet, but checks daily in case they never do */
export const queuePastSessionGuesses = async (
  client: Queryable,
): Promise<number> => {
  const { rows } = await client.query(
    `select graphile_worker.add_job(
              $1, json_build_object('projectId', p.id),
              job_key := 'past_sessions:' || p.id,
              -- One at a time, to go easy on the server
              queue_name := 'past_sessions',
              max_attempts := 3
            )
       from app_public.projects p
       join app_public.organizations o on o.id = p.organization_id
       cross join lateral (
         select count(*)::int as count from app_private.renderer_sessions r
          where r.project_id = p.id and not r.is_preview
       ) screens
       cross join lateral (
         select u.id, u.created_at from app_private.project_document_updates u
          where u.project_id = p.id
          order by u.id desc limit 1
       ) latest
       left join app_private.past_session_checks c on c.project_id = p.id
      where not p.is_temporary and not o.is_practice
        and screens.count > 0
        and (c.project_id is null
             or latest.id > c.last_update_id
             or screens.count <> c.screen_count)
        and (latest.created_at < now() - make_interval(mins => $2)
             or c.checked_at is null
             or c.checked_at < now() - interval '1 day')`,
    [GUESS_PAST_SESSIONS_TASK, SESSION_GAP],
  );
  return rows.length;
};

export const guessPastSessions = async (
  client: Queryable,
  projectId: string,
): Promise<void> => {
  const { rows: screens } = await client.query<Range>(
    `select floor(extract(epoch from started_at) / 60)::int as start,
            floor(extract(epoch from coalesce(ended_at, last_seen_at)) / 60)::int as end
       from app_private.renderer_sessions
      where project_id = $1 and not is_preview`,
    [projectId],
  );
  // By id, not time: a Studio that was offline sends its older changes later
  const {
    rows: [latest],
  } = await client.query<{ id: string | null }>(
    `select max(id)::text as id from app_private.project_document_updates
      where project_id = $1`,
    [projectId],
  );
  if (!latest?.id) return;
  const { rows: active } = await client.query<ActiveMinute>(
    `select floor(extract(epoch from created_at) / 60)::int as minute,
            count(*)::int as changes
       from app_private.project_document_updates
      where project_id = $1 and id <= $2
      group by 1`,
    [projectId, latest.id],
  );
  const { rows: saved } = await client.query<{
    from: Date;
    to: Date;
    changes: number;
  }>(
    `select active_from as from, active_to as to, changes
       from app_private.past_session_guesses where project_id = $1`,
    [projectId],
  );
  const known = new Set(saved.map((s) => `${+s.from}/${+s.to}/${s.changes}`));

  const finishedBefore = Date.now() / MINUTE - SESSION_GAP;
  const quiet = active.every((a) => a.minute < finishedBefore);

  for (const { start, end, changes } of findCandidates(active, screens)) {
    if (end >= finishedBefore) continue;
    const from = new Date(start * MINUTE);
    const to = new Date(end * MINUTE);
    if (known.has(`${+from}/${+to}/${changes}`)) continue;

    const window = await loadReplayWindow(
      client,
      projectId,
      from,
      new Date(+to + MINUTE),
    );
    const presented = findPresented(readSignals(window));
    const startedAt = presented && new Date(presented.start * 1000);
    // So the last slide is seen
    const endedAt = presented && new Date(presented.end * 1000 + MINUTE);
    const playable =
      startedAt && endedAt && +endedAt - +startedAt <= MAX_LENGTH_MS;

    // Changes that arrived late can move where a session starts or ends
    const { rows: replaced } = await client.query<{
      dismissed_at: Date | null;
    }>(
      `delete from app_private.past_session_guesses
        where project_id = $1 and active_from <= $3 and active_to >= $2
        returning dismissed_at`,
      [projectId, from, to],
    );
    await client.query(
      `insert into app_private.past_session_guesses
         (project_id, active_from, active_to, changes, started_at, ended_at,
          dismissed_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        projectId,
        from,
        to,
        changes,
        playable ? startedAt : null,
        playable ? endedAt : null,
        replaced.find((r) => r.dismissed_at)?.dismissed_at ?? null,
      ],
    );
  }

  await client.query(
    `insert into app_private.past_session_checks
       (project_id, last_update_id, screen_count)
     values ($1, $2, $3)
     on conflict (project_id) do update
       set last_update_id = excluded.last_update_id,
           screen_count = excluded.screen_count,
           checked_at = now()`,
    // Unfinished ones need another look, even if nothing more changes
    [projectId, quiet ? latest.id : 0, screens.length],
  );
};
