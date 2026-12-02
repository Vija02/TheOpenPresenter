# Proposal: Project recording and replay

Status: Phase 1 recording in PR #503. Phases 2, 3 and a basic
player built on `feat/recording-replay`, behind experimental features. Cloud
sync and the clock check still to do · 2026-12-02

## Goal

Watch what a project looked like at any moment in the past, like a recording.
For example, open last Sunday at 10:30am and play it back in real time or
faster, seeing every slide change, lyric change and timer as it happened.

This proposal covers the whole feature but only commits to **Phase 1:
recording**, including cloud sync of recordings. Turn recording on early so real
data piles up while the player is being built.

## Why the current data isn't enough

`onStoreDocument` (`backend/server/src/middleware/installHocuspocus.ts`)
overwrites `app_public.projects.document` with the latest state. Yjs garbage
collects deleted content, so that state can't rebuild an older version. Full
copies taken every few minutes can't show what happened at 10:30:14 either. We
need every change with its time.

## Approach

Log every Yjs update with a timestamp, plus a full-state checkpoint now and
then.

- **State at time T:** load the latest checkpoint at or before T, then apply
  the logged updates up to T.
- **Playback:** apply each later update when its turn comes, using the time
  gaps between updates divided by the playback speed.

## Cost: keep everything

A project gets about 2 hours of heavy use (setup plus the service). After that
it's mostly left alone, apart from being opened now and then for reference. So
each project's recording grows once and then stops growing.

- Most updates are a few hundred bytes. A busy service plus setup comes to a
  few thousand updates: **roughly a few MB per project, written once**.
- Opening an old project later adds a checkpoint and a handful of updates.
- Replaying a whole service from its first checkpoint means applying a few
  thousand small updates, which takes well under a second.

**Default: keep recordings forever.** There's no pruning task in Phase 1. If
storage ever matters, add compaction later, for example merging very old
updates into per-minute steps, rather than deleting.

Whether to turn it on for every organization is purely a storage question.
Phase 1 includes measuring it (see below), so the decision can rest on real
numbers.

## Phase 1: Recording

### Schema

New migration in `backend/db/migrations/current.sql`. The tables live in
`app_private`. Only the sync functions below expose them.

```sql
create table app_private.project_document_updates (
  id bigint primary key generated always as identity,
  -- Same value on every instance, so synced rows aren't inserted twice
  uid uuid not null unique default gen_random_uuid(),
  project_id uuid not null references app_public.projects on delete cascade,
  created_at timestamptz not null,
  -- 'local': made on this instance. 'synced': pulled from or pushed by another.
  origin text not null default 'local',
  source text not null,          -- 'connection' | 'server'
  -- Who made it, on the instance that recorded it. Users and screens don't
  -- sync, so these are null on synced rows
  author_user_id uuid references app_public.users on delete set null,
  author_screen_id uuid references app_public.screens on delete set null,
  -- Auto-login changes (studio): the cloud account of the cloud connection
  author_cloud_user_id uuid,
  -- Synced rows and auto-login rows: the name as text
  author_name text,
  update bytea not null
);
create index on app_private.project_document_updates (project_id, created_at);
create index on app_private.project_document_updates (project_id, origin, id);

create table app_private.project_document_checkpoints (
  id bigint primary key generated always as identity,
  project_id uuid not null references app_public.projects on delete cascade,
  created_at timestamptz not null,
  -- Highest local update id already included in `state`
  upto_update_id bigint,
  reason text not null,          -- 'load' | 'interval' | 'unload'
  state bytea not null
);
create index on app_private.project_document_checkpoints (project_id, created_at);
```

Notes:

- Local rows store IDs, and the name is looked up when the history is shown.
  That way it's always the current name, and it disappears when the account
  is deleted.
- Users and screens don't sync between instances, so IDs from the other side
  can't be looked up. When rows are pushed or pulled, the sender fills in
  `author_name` (the user's `name`, or `username`, or the screen's name).
  Synced copies keep the name even if the account is deleted on the other
  side.
- The recorder maps session → user once per session and caches it, so
  recording doesn't add a query per change.

### Studio authors: the cloud connection's account

The studio runs with `AUTO_LOGIN=1`
(`native-apps/runtime-manager/src/runtime/server_env.rs`). Everyone using it,
including remotes on the local network, is the same local user, "Anonymous"
(username `autologin`). Attributing changes to that user is useless. They
belong to the cloud account the studio is connected with.

- **Know the cloud account.** Add `cloud_user_id` and `cloud_user_name` to
  `app_public.cloud_connections`. Fill them from the cloud's `currentUser`
  when the connection is made, and refresh them on each full sync (start,
  schedule, manual).
- **Recording on the studio:** a change by the auto-login user, with a cloud
  connection for the project's organization, gets `author_cloud_user_id` and
  `author_name` from the connection at that moment. Store it then, not at
  display time, so it stays correct if the connection is later made with a
  different account. Without a cloud connection it stays "Anonymous".
- **Pushing:** the cloud's `push_project_document_updates` runs as the
  connection's account. A row whose `author_cloud_user_id` matches
  `app_public.current_user_id()` gets `author_user_id` set to it on the
  cloud, so it links to a real cloud account there and shows the current
  name. Rows that don't match (a different account connected since) keep only
  `author_name`. A studio can't attribute changes to an account it isn't
  logged in as.
- **What this can't tell apart:** several people running the same studio all
  show up as the connected account. That's the most the studio knows.
- Checkpoints are **not** synced (see replay below). They're per-instance
  shortcuts, not history.
- RLS is enabled with no policies.

### Recording each change once

Each change is recorded **only on the instance where it was made**, at the
moment it was made. Bridged changes are skipped on the receiving side.

- **Self-hosted:** updates that the cloud bridge applies to the local doc carry
  `BRIDGE_ORIGIN` (`cloudDocumentBridge/protocol.ts`). Skip them, because the
  cloud already recorded them.
- **Cloud:** the bridge connects as an ordinary Hocuspocus client. Add a
  `bridge=1` request parameter in `ProjectBridge`, copy it into the Hocuspocus
  context in `installHocuspocus.ts`, and skip updates from connections that
  have it. A self-hosted instance on an older version won't send the flag, so
  its changes get recorded on both sides. That's harmless, because applying a
  Yjs update twice does nothing.
- The worker merge (`backend-shared/src/cloud/sync/projectDocument.ts`) writes
  `projects.document` directly, not through Hocuspocus, so it records nothing.
  Its changes reach the other side as recording rows through sync.

This gets offline edits right: they're recorded on the self-hosted server at
the time they happened, not when they later reach the cloud.

### One timeline: when a change was made

There are two different times for each change:

1. **When it was made.** There is one answer. This is what we record.
2. **When a given screen showed it.** This differs per side whenever the
   bridge is down. If it drops from 10:30:00 to 10:31:00, self-hosted screens
   show a change at 10:30 and cloud screens at 10:31.

There is a single replay, ordered by when changes were made. It's exact for
the side where each edit happened. For the other side's screens, it runs ahead
of what they really showed for the length of the blip, or for a whole offline
service.

We don't record a second "as received" timeline per side. It would double the
storage for bridged projects, it only differs during blips, and the screens
that matter are usually on the same instance as the edits.

When the bridge was down isn't recorded. If the player needs it, record bridge
connections as sessions, the way `renderer_sessions` records renderers: an
outage is then a time the project was loaded but the bridge wasn't connected.

### Capturing updates

In `onLoadDocument`, after `Y.applyUpdate(data.document, dbDocument)` and
**before** `YjsState.handleYjsDocumentLoad`, so that changes made by plugin
hooks while loading are recorded too:

1. Write a `load` checkpoint of the current state. This keeps us in step with
   anything that changed `projects.document` while the project was closed:
   worker upgrade tasks, project import, demo setup and cloud document merges.
2. Attach `document.on("update", (update, origin) => recorder.push(...))`.

Use the Yjs `update` event, not Hocuspocus's `onChange`, so server-side
changes are captured too (plugin server hooks, keypress actions). Read the
origin with Hocuspocus 4's `isTransactionOrigin`:

- `BRIDGE_ORIGIN`, or a connection with `bridge` in its context → skip
- `{ source: "connection", connection }` → map `session_id` to the user,
  and `screen_id` (guest screens) to the screen, from `connection.context`
- anything else → `source = 'server'`, no user

Each update gets `created_at = new Date()` **when it arrives**, not when the
batch is written.

### Writing to the database

A small `ProjectRecorder` module (e.g. `backend/server/src/recording/`):

- Keeps a buffer of pending updates per project and flushes every ~500ms, or
  sooner past ~1MB.
- **One row per author per flush, not per change.** On flush, updates from
  the same author (and the same `source`) are merged with `Y.mergeUpdates`
  into one row stamped with the time of the last one. A slide click is
  already one change, but typing sends one change per keystroke, and dragging
  sends one per movement. Merging caps it at about 2 rows per second per
  person, and replays are accurate to about half a second. Only changes
  that happened within the same half-second are merged, so the timing detail
  a replay needs is kept.
- **Interval checkpoints, by size, not time:** after a flush, write one only
  once the changes since the last checkpoint add up to half the document's
  size (at least 64 KB), or 5,000 rows. Set `upto_update_id` to the last id
  just inserted. Encode the state and pick the id in the same synchronous step,
  before anything else can change the doc.
  A full copy can be megabytes: a Google Slides import made one project
  7.9 MB, while a slide click is about 44 bytes. A 5-minute timer would have
  stored about 24 copies (roughly 190 MB) during a 2-hour service. With this
  rule it stores about 2. Replaying a few thousand small rows is still well
  under a second.
- **On unload** (`beforeUnloadDocument`): flush, then write an `unload`
  checkpoint.
- **On server shutdown:** flush everything that's pending. Losing the last
  half-second on a crash is acceptable.
- Write failures are logged and dropped, never thrown. Recording must never
  break editing.

### Cloud sync

Recordings are part of the project, so they sync both ways like project
documents. The rows are append-only and each has a stable `uid`, so syncing
never merges or conflicts. It just copies the rows the other side doesn't have.

On the cloud, two functions are exposed through GraphQL. They use the same
access check as reading the project.

- `project_document_updates_since(project_id, after_id)` returns a page of
  rows with `origin = 'local'` (made on the cloud) and `id > after_id`.
- `push_project_document_updates(project_id, rows)` inserts with
  `origin = 'synced'` and `on conflict (uid) do nothing`.

Sync always runs, whatever `PROJECT_RECORDING_ENABLED` is set to. The env var
only decides whether this instance records its own changes. A studio that has
it off records nothing and pushes nothing, but still pulls what the cloud
recorded.

On the self-hosted side, in `syncProjectDocument` (or a sibling the sync run
calls right after it):

- **Push:** send local rows with `origin = 'local'` and `id >` the last pushed
  id, in pages.
- **Pull:** fetch cloud rows after the last pulled cloud id and insert them as
  `origin = 'synced'`.
- Store both cursors per project, e.g. `recording_pushed_upto` and
  `recording_pulled_upto` on a small `app_private.project_recording_sync` table.
  A sync run that fails halfway simply picks up from the last cursor next time.
- Run it for every project with rows not yet pushed or pulled, not only
  projects whose document changed. A cheap check against the cursors picks
  them.

**How soon history reaches the other side.** It rides the existing sync
triggers (`backend-shared/src/cloud/sync/queue.ts`):

- **While editing online:** each document save (Hocuspocus saves 2–10s after
  a change) sends a live hint, and a sync runs about 500ms later. History
  shows up on the other side within roughly **10–15 seconds**.
- **On the cloud side:** cloud changes send a `cloud_change` hint to the
  studio the same way.
- **After being offline:** on reconnect, a sync runs right away and pushes
  everything recorded in the meantime.
- **Fallback:** the scheduled sync every 15 minutes, plus one on server start.

### Clock check

Rows from different instances are ordered by each server's own clock. Servers
normally stay within a second, but a self-hosted server without time sync
could drift by minutes. Then the cloud's and the studio's changes would
interleave wrongly in a replay.

- Each sync reads the cloud's current time and measures the difference:
  `cloud_now - (sent_at + received_at) / 2`. The time comes as an extra
  `now` field on a query the sync already makes, so there's no extra request.
- Store the latest difference on the cloud connection. Add a row to
  `app_private.cloud_clock_offsets (connection_id, measured_at, offset_ms)`
  only when it moves by more than 1 second. Syncs run on every save, and
  this keeps it to a handful of rows per connection.
- More than **5 seconds** apart: log a warning and show it in the cloud
  connection settings (e.g. "This server's clock is 3 minutes behind. Replays
  may show some changes out of order. Turn on automatic time sync.").
- Rows aren't rewritten. If it turns out to matter, the replay can shift a
  synced row by the offset that applied when it was recorded.
- Projects imported from the cloud for the first time pull their whole history.

Update `docs/agents/CLOUD-SYNC.md` to list recordings as synced. Also add the
new query and mutation to the files that doc says the cloud requests go
through.

### Replay with rows from several instances

To rebuild the doc at time T on any instance:

1. Load the latest local checkpoint at or before T. If there is none, start
   from an empty doc.
2. Apply, ordered by `created_at`:
   - local rows with `id > upto_update_id` and `created_at <= T`
   - **all** synced rows with `created_at <= T`

Synced rows may or may not already be in the checkpoint. Yjs ignores changes it
already has, so applying them again is harmless. There are few of them per
service, so the cost doesn't matter.

Clocks: rows from different instances are ordered by each server's own clock.
A self-hosted server whose clock is off by a few seconds only shifts its own
changes by that much in a replay.

### Rollout and measuring

- A single `PROJECT_RECORDING_ENABLED` env var, off by default. Temporary
  demo projects are always skipped.
- Turn it on for our own organization first. Track average bytes per project
  per day on a dashboard, or with a simple query:
  ```sql
  select project_id, sum(octet_length(update)), count(*)
  from app_private.project_document_updates group by 1;
  ```
  Use these numbers to decide on enabling it for everyone.

### Checking it works

`rebuildDocumentAt()` (`backend/server/src/recording/replay.ts`) rebuilds the
doc at a time. The tests use it; Phase 2's endpoint will too.

1. Rebuilding "now" matches the live document: deep-equal of
   `doc.getMap().toJSON()`.
2. **Sync:** edit on cloud and on self-hosted (bridged and while offline), run
   sync. Rebuilding "now" should match on both sides, and neither side should
   hold duplicate `uid`s.
3. Spot-check a few moments by hand against what we remember happened.

### Phase 1 effort

| Part | Estimate |
| --- | --- |
| Migration, recorder, hooks, script | 2–3 days |
| Bridge flag, sync functions, push and pull, tests | 2–3 days |

## Later phases (not committed yet)

**Phase 2: Replay endpoints (built).**
`backend/server/src/middleware/installProjectRecording.ts`:
- `GET /projectRecording/organizationSessions?organizationSlug` lists the
  sessions of the 50 most recently used projects (changes split by 30 minutes
  of quiet), with duration, change count and who took part.
- `GET /projectRecording/window?projectId&from&to` returns the document just
  before `from`, rebuilt on the server as one state, then every change up to
  `to` (base64), at most 12h and 20,000 changes. A reopen just before `from` is
  sent as the first change, so changes made while closed show as such.
- Members of the organization only, even for public projects, and only when it
  has experimental features on.

**Phase 3: Renderer replay mode (built).** `/render/:org/:project?replay=1`
(`apps/renderer/src/replay/`):
- Runs on `LocalPluginDataProvider` with no connection, driven by the parent
  page over `postMessage` (`protocol.ts`): load, seek, play, pause.
- Fetches the window itself. Seeking rebuilds the document and remounts the
  plugins; playing applies changes as their time comes.
- Overrides `Date.now()` with the replayed time, so timers and video positions
  read the recorded moment. This covers much of Phase 4 without changing
  plugins; `new Date()` and `performance.now()` still read real time.
- Writes the renderer makes itself (eg. a video's duration) land in the local
  document and aren't replayed back out.
- The clock stops while paused, so anything in a plugin waiting on time to
  pass (a debounce) waits too. It didn't matter in testing.

**Player (built).** Dashboard sidebar "Recordings", shown with experimental
features on (`apps/project/src/containers/Recordings/`), laid out like a
session replay tool:
- Left: every session in the organization, newest first, with how long ago,
  duration, number of changes and who took part. Searchable by project or
  person.
- Middle: the screen, a timeline with a coloured mark per change, and
  controls: previous/next change, ±10s, play, speed (1–16×), skip quiet parts
  (jumps gaps over 5s), full screen. Keyboard: Space, ← →, Shift ← →, F.
- Right: each change in words ("Showed Worship", "Lyrics: Amazing Grace",
  "Slides: slide 3", "Black screen", "Edited Lyrics in Worship"), filterable
  by on screen or edits, searchable, following playback, click to jump.
  Worked out in the renderer (`replay/describe.ts`) by applying each change to
  a scratch copy and reading what moved.
- An output picker (Main, Confidence monitor, any added) switches which
  screen is shown, using the same list as the remote.
- The URL holds the session and output, and "Copy link to this moment" adds
  the time.

**Phase 4: Shared clock (partly done by the `Date.now()` override).** Plugins that work out elapsed time from
`Date.now()` while drawing would be wrong in a replay (a timer would show "26
hours"). Add a `getNow()` / `useNow()` in `@repo/lib` that returns the playback
time during a replay, and switch over every rendering use of `Date.now()`.
Known places:
- `plugins/timer/src/timerUtils.ts`
- `plugins/slides/src/slides/autoplay.ts`
- the video player's `startedAt`

**Phase 5: Player controls.** Scrub bar, speed (1×, 4×, …), skip quiet
stretches, jump to the next change. Optionally the remote view too.

**Later: connection log, for debugging.** Who joined and left, and when a
client's errors or loading state changed, lined up with the recording. Not the
raw awareness feed: laser and ink positions, heartbeats and screen share
signalling are high volume and tell nothing afterwards.
- One row on connect and one on disconnect, from Hocuspocus's `connected` and
  `onDisconnect` hooks (as `renderer_sessions` does): project, user or screen,
  start, end, end reason.
- Who the client is from its first awareness `user` state: type, user agent,
  preview.
- An event row only when a client's `errors` or loading state changes.
- Local to each instance at first: debugging happens where the problem was.
- `renderer_sessions` already covers renderers. Either extend it to every
  client or keep a separate log.
- If the player wants the laser pointer, record the live ink field as its own
  stream.

## Known limits

- **Media is referenced by ID.** A deleted or replaced file shows as missing
  in old recordings.
- **Changes made outside Hocuspocus** (worker upgrade tasks, imports) aren't
  individual rows. They show up as a jump at the next `load` checkpoint.
- **Awareness isn't recorded:** who's connected, client errors, the laser
  pointer and pen strokes while drawing (finished strokes are in the
  document). Renderer sessions record which renderers were open. See the
  connection log above.
- **Screens on the other side during a bridge blip** saw changes later than
  the replay shows them, and when that happened isn't recorded.
- **Restoring** an old version into the live doc is a separate feature and out
  of scope here.

## Before implementing

### Implementation notes

- The unload checkpoint must be written in `beforeUnloadDocument`. The
  document is already gone in `afterUnloadDocument`.
- Skip a `load` or `unload` checkpoint when nothing changed since the last
  one (compare state vectors), so opening a project for a look adds nothing.
  Check production document sizes first. Local dev docs are at most 16 kB,
  but large slide decks may be much bigger.
- **Version mismatch:** a newer studio with an older cloud finds the push
  function missing. Detect this and skip recording sync quietly, without
  failing the rest of the sync.
- GraphQL sends bytes as hex, which doubles their size. Page pushes and pulls
  at about 1 MB.
- There's one server process and no Redis extension, so each change is seen
  once. If that changes, skip updates with `source: "redis"`.
- Writes through `openDirectConnection` (`pluginManager.ts`) and plugin setup
  on load are recorded as `server`. Imports, duplicates and upgrade tasks carry
  no history. They show up as the next `load` checkpoint.
- History starts when the switch is turned on. There's no backfill.
- Database backups will grow with recordings.

## Decisions

- A single env var, not a per-organization setting.
- Keep recordings forever. No pruning.
- Recordings sync with the cloud.
- Record the author's name as text, so it's shown on both sides.
- One timeline (when made). Bridge outages aren't recorded for now.
- Check clock differences on every sync and warn when they exceed 5 seconds.
- One row per author per ~500ms flush, not per keystroke.
- Checkpoints by size (half the document, at least 64 KB, or 5,000 rows), not
  every 5 minutes.
- Deleted content stays viewable in history. Say so in the UI. A way to wipe a
  project's history can come later.
- Authors are stored as IDs. Synced rows carry the name as text, because users
  don't sync.
- Studio (auto-login) changes are attributed to the cloud connection's
  account. On the cloud they link to that account.
- The env var only controls local recording. Sync always runs.
- Enable it on the cloud and in the studio.
