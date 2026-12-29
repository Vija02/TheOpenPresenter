import { capture, media } from "@repo/backend-shared";
import {
  CAPTURE_DEVICE_HEADER,
  CAPTURE_MAX_DROPOUTS,
  CAPTURE_PATH,
  CAPTURE_PIECE_MAX_BYTES,
  CAPTURE_SHA256_HEADER,
  CaptureAudioTrack,
  CaptureClaimRequest,
  CaptureDeviceState,
  CaptureDeviceUpdate,
  CaptureDropout,
  CaptureEndReason,
  CaptureEndRequest,
  CaptureHeartbeatRequest,
  CaptureHeartbeatResponse,
  CapturePairRequest,
  CapturePairResponse,
  CapturePieceResponse,
  CapturePiecesResponse,
  CaptureRegisterTrackRequest,
  CaptureSourceKind,
  CaptureTimeResponse,
  capturePaths,
} from "@repo/lib";
import { logger } from "@repo/observability";
import { json, raw } from "body-parser";
import { createHash, timingSafeEqual } from "crypto";
import { Express, Request, Response } from "express";
import { Pool, PoolClient } from "pg";

import { withPgClientFromPool } from "../utils/withPgClientFromPool";
import { getRootPgPool } from "./installDatabasePools";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SEQ = 1_000_000;
const END_REASONS: CaptureEndReason[] = [
  "stopped",
  "interrupted",
  "track_ended",
  "max_duration",
  "storage_full",
];

/** Authenticated by camera secret or QR code, never by session: no CSRF needed */
export const isCaptureRoute = (path: string) =>
  path.startsWith(`${CAPTURE_PATH}/`);

/** A take that is recording now, as `projects_current_capture_take` decides */
const RUNNING_TAKE_SQL = `
  t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
  and (t.stops_at is null or t.stops_at > now())
`;

const sha256 = (data: Buffer | string) =>
  createHash("sha256").update(data).digest("hex");

const sameHash = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/** Within ten years of now: anything else is a broken clock or a bad client */
const isPlausibleTime = (ms: unknown): ms is number =>
  typeof ms === "number" &&
  Number.isFinite(ms) &&
  Math.abs(ms - Date.now()) < 10 * 365 * 24 * 60 * 60 * 1000;

const isPositiveInt = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) > 0 && (value as number) <= max;

const isAudioTrack = (audio: unknown): audio is CaptureAudioTrack => {
  const a = (audio ?? {}) as Partial<CaptureAudioTrack>;
  return (
    typeof a.groupId === "string" &&
    UUID.test(a.groupId) &&
    Array.isArray(a.channels) &&
    (a.channels.length === 1 || a.channels.length === 2) &&
    a.channels.every((c) => isPositiveInt(c, 1024)) &&
    (a.label === null ||
      (typeof a.label === "string" && a.label.length <= 100)) &&
    isPositiveInt(a.sampleRate, 1_000_000)
  );
};

const isDropout = (dropout: unknown): dropout is CaptureDropout => {
  const d = (dropout ?? {}) as Partial<CaptureDropout>;
  return (
    Number.isSafeInteger(d.atFrame) &&
    d.atFrame! >= 0 &&
    isPositiveInt(d.frames, Number.MAX_SAFE_INTEGER) &&
    (d.cause === "bufferFull" || d.cause === "device")
  );
};

const isAudioEnd = (
  audio: unknown,
): audio is NonNullable<CaptureEndRequest["audio"]> => {
  const a = (audio ?? {}) as Partial<NonNullable<CaptureEndRequest["audio"]>>;
  return (
    Number.isSafeInteger(a.frameCount) &&
    a.frameCount! >= 0 &&
    Array.isArray(a.dropouts) &&
    a.dropouts.length <= CAPTURE_MAX_DROPOUTS &&
    a.dropouts.every(isDropout)
  );
};

/** Device keys are `<browser>:<webcam>` */
const browserOf = (deviceKey: string) => deviceKey.split(":")[0];

const noun = (kind: CaptureSourceKind) =>
  kind === "audio" ? "audio device" : "camera";

const sendError = (res: Response, status: number, error: string) => {
  res.status(status).json({ error });
};

type Source = {
  id: string;
  organization_id: string;
  project_id: string;
  label: string;
  is_enabled: boolean;
  device_key: string;
  kind: CaptureSourceKind;
};

const sourceFromRequest = async (
  pool: Pool,
  req: Request,
  res: Response,
): Promise<Source | null> => {
  const header = req.headers[CAPTURE_DEVICE_HEADER];
  const [id, secret] = typeof header === "string" ? header.split(":") : [];
  if (!id || !secret || !UUID.test(id)) {
    sendError(res, 401, "This device was removed.");
    return null;
  }
  const {
    rows: [row],
  } = await pool.query(
    `select s.id, s.organization_id, s.project_id, s.label, s.is_enabled,
            s.device_key, s.kind, x.secret_hash
       from app_public.capture_sources s
       join app_private.capture_source_secrets x on x.source_id = s.id
      -- Removed on the other server, a secret may still be here
      where s.id = $1 and s.removed_at is null`,
    [id],
  );
  if (!row || !sameHash(sha256(secret), row.secret_hash)) {
    sendError(
      res,
      401,
      row ? `This ${noun(row.kind)} was removed.` : "This device was removed.",
    );
    return null;
  }
  return row;
};

type Track = {
  id: string;
  take_id: string;
  piece_count: number | null;
  contiguous_pieces: number;
  /** Closed after going quiet for days: it takes no more pieces */
  pieces_deleted_at?: Date | null;
};

const trackFromRequest = async (
  pool: Pool,
  req: Request,
  res: Response,
): Promise<(Track & { source: Source }) | null> => {
  const source = await sourceFromRequest(pool, req, res);
  if (!source) return null;
  const id = req.params.trackId;
  if (!id || !UUID.test(id)) {
    sendError(res, 404, "Not found");
    return null;
  }
  const {
    rows: [track],
  } = await pool.query<Track>(
    `select t.id, t.take_id, t.piece_count, u.contiguous_pieces,
            u.pieces_deleted_at
       from app_public.capture_tracks t
       join app_private.capture_track_uploads u on u.track_id = t.id
      where t.id = $1 and t.source_id = $2`,
    [id, source.id],
  );
  if (!track) {
    sendError(res, 404, "Not found");
    return null;
  }
  return { ...track, source };
};

/** The caller holds the row's lock, so pieces arriving together can't race */
const refreshCounters = async (client: PoolClient, track: Track) => {
  const { rows } = await client.query<{ seq: number }>(
    `select seq from app_private.capture_track_pieces
      where track_id = $1 and seq >= $2 order by seq`,
    [track.id, track.contiguous_pieces],
  );
  let contiguous = track.contiguous_pieces;
  for (const { seq } of rows) {
    if (seq !== contiguous) break;
    contiguous++;
  }
  const {
    rows: [updated],
  } = await client.query<{ contiguous_pieces: number }>(
    `update app_private.capture_track_uploads u set
       pieces_received = c.n,
       bytes_received = c.bytes,
       contiguous_pieces = $2,
       last_seen_at = now()
     from (
       select count(*)::int as n, coalesce(sum(size), 0)::bigint as bytes
         from app_private.capture_track_pieces where track_id = $1
     ) c
     where u.track_id = $1
     returning u.contiguous_pieces`,
    [track.id, contiguous],
  );
  return updated!.contiguous_pieces;
};

const isComplete = (pieceCount: number | null, contiguous: number) =>
  pieceCount !== null && pieceCount > 0 && contiguous >= pieceCount;

const installDeviceRoutes = (app: Express) => {
  const pool = getRootPgPool(app);
  const withPgClient = withPgClientFromPool(pool);

  app.post(capturePaths.pair, json(), async (req, res) => {
    try {
      const body = (req.body ?? {}) as Partial<CapturePairRequest>;
      const label =
        typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
      if (
        typeof body.code !== "string" ||
        !body.code ||
        typeof body.deviceKey !== "string" ||
        body.deviceKey.length < 8 ||
        body.deviceKey.length > 64 ||
        !label ||
        (body.kind !== undefined &&
          body.kind !== "camera" &&
          body.kind !== "audio")
      ) {
        sendError(res, 400, "Scan the code again.");
        return;
      }
      const result = await media.withTransaction(
        withPgClient,
        async (client) => {
          const {
            rows: [invite],
          } = await client.query(
            `select i.organization_id, i.project_id
             from app_private.capture_invites i
             join app_public.organizations o on o.id = i.organization_id
            where i.token_hash = $1 and i.expires_at > now()
              and o.experimental_features_enabled`,
            [sha256(body.code!)],
          );
          if (!invite) return null;
          const {
            rows: [{ credential }],
          } = await client.query(
            `select app_hidden.claim_capture_source($1, $2, $3, $4, $5) as credential`,
            [
              invite.organization_id,
              invite.project_id,
              body.deviceKey,
              label,
              body.kind ?? "camera",
            ],
          );
          const [id, secret] = (credential as string).split(":");
          return { id: id!, secret: secret!, projectId: invite.project_id };
        },
      );
      if (!result) {
        sendError(
          res,
          404,
          "This code has expired. Press Camera in the project's Inputs for a new one.",
        );
        return;
      }
      const response: CapturePairResponse = {
        sourceId: result.id,
        secret: result.secret,
        projectId: result.projectId,
      };
      res.json(response);
    } catch (err) {
      logger.error({ err }, "capture: failed to pair device");
      sendError(res, 500, "Couldn't set up this device");
    }
  });

  // Another webcam of the same browser, eg. a phone's other camera: no code
  // or login needed, as the browser is already a camera for this project
  app.post(capturePaths.claim, json(), async (req, res) => {
    try {
      const source = await sourceFromRequest(pool, req, res);
      if (!source) return;
      const body = (req.body ?? {}) as Partial<CaptureClaimRequest>;
      const label =
        typeof body.label === "string" ? body.label.trim().slice(0, 100) : "";
      if (
        typeof body.deviceKey !== "string" ||
        body.deviceKey.length < 8 ||
        body.deviceKey.length > 64 ||
        browserOf(body.deviceKey) !== browserOf(source.device_key) ||
        !label
      ) {
        sendError(res, 400, `Couldn't set up this ${noun(source.kind)}.`);
        return;
      }
      const credential = await media.withTransaction(
        withPgClient,
        async (client) => {
          const {
            rows: [check],
          } = await client.query(
            `select o.experimental_features_enabled as allowed,
                  exists (select 1 from app_public.projects p
                           where p.id = $2 and p.deleted_at is null) as live,
                  (select s.removed_at is not null
                     from app_public.capture_sources s
                    where s.project_id = $2 and s.device_key = $3) as removed
             from app_public.organizations o where o.id = $1`,
            [source.organization_id, source.project_id, body.deviceKey],
          );
          if (!check?.allowed) return "not-allowed" as const;
          if (!check.live) return "gone" as const;
          // Someone removed that one: only a member or the code brings it back
          if (check.removed) return "removed" as const;
          const {
            rows: [row],
          } = await client.query(
            `select app_hidden.claim_capture_source($1, $2, $3, $4, $5) as credential`,
            [
              source.organization_id,
              source.project_id,
              body.deviceKey,
              label,
              source.kind,
            ],
          );
          return row.credential as string;
        },
      );
      if (credential === "not-allowed") {
        sendError(res, 403, "Recording isn't turned on for this project.");
        return;
      }
      if (credential === "gone") {
        sendError(res, 404, "This project isn't available any more.");
        return;
      }
      if (credential === "removed") {
        sendError(
          res,
          403,
          `This ${noun(source.kind)} was disconnected. Connect it to the project again.`,
        );
        return;
      }
      const [id, secret] = credential.split(":");
      const response: CapturePairResponse = {
        sourceId: id!,
        secret: secret!,
        projectId: source.project_id,
      };
      res.json(response);
    } catch (err) {
      logger.error({ err }, "capture: failed to claim device");
      sendError(res, 500, "Couldn't set up this device");
    }
  });

  // Polled by the camera page: what to record, and that it's still open
  app.get(capturePaths.device, async (req, res) => {
    try {
      const source = await sourceFromRequest(pool, req, res);
      if (!source) return;
      await pool.query(
        `update app_private.capture_source_secrets set last_seen_at = now()
          where source_id = $1 and last_seen_at < now() - interval '5 seconds'`,
        [source.id],
      );
      const {
        rows: [row],
      } = await pool.query(
        `select p.id, p.name,
                (select json_build_object(
                          'id', t.id, 'startedAt', t.started_at,
                          'stopsAt', t.stops_at)
                   from app_public.projects_current_capture_take(p) t
                  where t.id is not null) as take,
                (select min(at) from (
                   select t.started_at as at from app_public.capture_takes t
                    where t.project_id = p.id and t.cancelled_at is null
                      and t.started_at > now()
                   union all
                   select app_public.projects_auto_capture_starts_at(p)
                 ) next where at > now()) as next_starts_at
           from app_public.projects p
           join app_public.organizations o on o.id = p.organization_id
          -- A deleted project's camera still uploads what it recorded
          where p.id = $1 and o.experimental_features_enabled
            and p.deleted_at is null`,
        [source.project_id],
      );
      if (!row) {
        sendError(res, 404, "This project isn't available any more.");
        return;
      }
      const state: CaptureDeviceState = {
        projectId: row.id,
        projectName: row.name,
        label: source.label,
        isEnabled: source.is_enabled,
        take: source.is_enabled ? row.take : null,
        nextStartsAt: row.next_starts_at?.toISOString() ?? null,
      };
      res.setHeader("Cache-Control", "no-store");
      res.json(state);
    } catch (err) {
      logger.error({ err }, "capture: failed to read device state");
      sendError(res, 500, "Couldn't reach the project");
    }
  });

  app.post(capturePaths.device, json(), async (req, res) => {
    try {
      const source = await sourceFromRequest(pool, req, res);
      if (!source) return;
      const body = (req.body ?? {}) as CaptureDeviceUpdate;
      const label =
        typeof body.label === "string" ? body.label.trim().slice(0, 100) : null;
      const isEnabled =
        typeof body.isEnabled === "boolean" ? body.isEnabled : null;
      if (label === "" || (label === null && isEnabled === null)) {
        sendError(res, 400, `Give the ${noun(source.kind)} a name.`);
        return;
      }
      await pool.query(
        `update app_public.capture_sources set
           label = coalesce($2, label),
           is_enabled = coalesce($3, is_enabled)
          where id = $1
            and (label is distinct from coalesce($2, label)
              or is_enabled is distinct from coalesce($3, is_enabled))`,
        [source.id, label, isEnabled],
      );
      res.json({ ok: true });
    } catch (err) {
      logger.error({ err }, "capture: failed to update device");
      sendError(res, 500, "Couldn't change the device");
    }
  });

  // Idempotent, so a device can retry it until it gets through. A take that
  // stopped is fine: the device may only now be back online.
  app.post(capturePaths.tracks, json(), async (req, res) => {
    try {
      const source = await sourceFromRequest(pool, req, res);
      if (!source) return;
      const body = (req.body ?? {}) as Partial<CaptureRegisterTrackRequest>;
      if (
        typeof body.id !== "string" ||
        !UUID.test(body.id) ||
        typeof body.takeId !== "string" ||
        !UUID.test(body.takeId) ||
        typeof body.mimeType !== "string" ||
        !body.mimeType ||
        body.mimeType.length > 200 ||
        !isPlausibleTime(body.startedAt) ||
        (source.kind === "audio"
          ? !isAudioTrack(body.audio)
          : body.audio !== undefined)
      ) {
        sendError(res, 400, "Invalid track");
        return;
      }
      const clockOffsetMs = Math.max(
        -2_000_000_000,
        Math.min(2_000_000_000, Math.round(Number(body.clockOffsetMs) || 0)),
      );

      const result = await media.withTransaction(
        withPgClient,
        async (client) => {
          const {
            rows: [take],
          } = await client.query(
            `select 1 from app_public.capture_takes
            where id = $1 and project_id = $2 and cancelled_at is null`,
            [body.takeId, source.project_id],
          );
          if (!take) return "bad-take" as const;
          const inserted = await client.query(
            `insert into app_public.capture_tracks
             (id, organization_id, project_id, take_id, source_id,
              mime_type, started_at, clock_offset_ms,
              group_id, channels, label, sample_rate)
           values ($1, $2, $3, $4, $5, $6, to_timestamp($7 / 1000.0), $8,
                   $9, $10, $11, $12)
           on conflict (id) do nothing
           returning id`,
            [
              body.id,
              source.organization_id,
              source.project_id,
              body.takeId,
              source.id,
              body.mimeType,
              body.startedAt,
              clockOffsetMs,
              body.audio?.groupId,
              body.audio?.channels,
              body.audio?.label,
              body.audio?.sampleRate,
            ],
          );
          if (inserted.rows[0]) {
            await client.query(
              `insert into app_private.capture_track_uploads (track_id) values ($1)`,
              [body.id],
            );
            return "ok" as const;
          }
          // Already registered: fine if it's this camera retrying
          const {
            rows: [existing],
          } = await client.query(
            `select source_id from app_public.capture_tracks where id = $1`,
            [body.id],
          );
          return existing?.source_id === source.id
            ? ("ok" as const)
            : ("conflict" as const);
        },
      );

      if (result === "bad-take") {
        sendError(res, 400, "That recording isn't part of this project");
      } else if (result === "conflict") {
        sendError(res, 409, "Track already exists");
      } else {
        res.json({ ok: true });
      }
    } catch (err) {
      logger.error({ err }, "capture: failed to register track");
      sendError(res, 500, "Couldn't save the recording");
    }
  });

  const store = capture.getCapturePieceStore();

  app.put(
    capturePaths.piece(":trackId", ":seq"),
    // Checks the camera before reading up to 8 MB of body
    async (req, res, next) => {
      try {
        const track = await trackFromRequest(pool, req, res);
        if (!track) return;
        if (track.pieces_deleted_at) {
          sendError(res, 409, "This recording was closed");
          return;
        }
        res.locals.track = track;
        next();
      } catch (err) {
        logger.error({ err }, "capture: failed to check piece");
        sendError(res, 500, "Couldn't store the piece");
      }
    },
    raw({ type: () => true, limit: CAPTURE_PIECE_MAX_BYTES }),
    async (req, res) => {
      try {
        const track = res.locals.track as Track & { source: Source };
        const seq = Number(req.params.seq);
        if (!Number.isInteger(seq) || seq < 0 || seq > MAX_SEQ) {
          sendError(res, 400, "Invalid piece number");
          return;
        }
        const data = req.body;
        if (!Buffer.isBuffer(data) || data.length === 0) {
          sendError(res, 400, "Empty piece");
          return;
        }
        const actual = sha256(data);
        // Catches a piece damaged on the way
        if (req.headers[CAPTURE_SHA256_HEADER] !== actual) {
          sendError(res, 400, "Checksum mismatch");
          return;
        }
        if (track.piece_count !== null && seq >= track.piece_count) {
          sendError(res, 409, "Piece is past the end of the track");
          return;
        }

        const {
          rows: [existing],
        } = await pool.query(
          `select sha256 from app_private.capture_track_pieces
            where track_id = $1 and seq = $2`,
          [track.id, seq],
        );
        if (existing) {
          if (existing.sha256 !== actual) {
            // The same piece number with other bytes is a bug, never a retry
            logger.error(
              { trackId: track.id, seq },
              "capture: piece resent with different bytes",
            );
            sendError(res, 409, "Piece already received with other bytes");
            return;
          }
          const body: CapturePieceResponse = {
            contiguousPieces: track.contiguous_pieces,
          };
          res.json(body);
          return;
        }

        // Stored before it's recorded, so a recorded piece always exists
        await store.put(track.id, seq, actual, data);

        const contiguous = await media.withTransaction(
          withPgClient,
          async (client) => {
            const {
              rows: [locked],
            } = await client.query(
              `select t.id, t.take_id, t.piece_count, u.contiguous_pieces,
                    u.pieces_deleted_at
               from app_public.capture_tracks t
               join app_private.capture_track_uploads u on u.track_id = t.id
              where t.id = $1
                for update of u`,
              [track.id],
            );
            // The end, or the sweep closing it, may have come since the check above
            if (locked.pieces_deleted_at) return "closed" as const;
            if (locked.piece_count !== null && seq >= locked.piece_count) {
              return "past-end" as const;
            }
            await client.query(
              `insert into app_private.capture_track_pieces
               (track_id, seq, size, sha256)
             values ($1, $2, $3, $4)
             on conflict (track_id, seq) do nothing`,
              [track.id, seq, data.length, actual],
            );
            const contiguous = await refreshCounters(client, locked);
            if (isComplete(locked.piece_count, contiguous)) {
              await capture.queueCaptureJoin(client, track.id);
            }
            return contiguous;
          },
        );

        if (contiguous === "closed") {
          // Stored above, after the sweep cleared the track's storage
          await store.deleteTrack(track.id).catch(() => {});
          sendError(res, 409, "This recording was closed");
          return;
        }
        if (contiguous === "past-end") {
          sendError(res, 409, "Piece is past the end of the track");
          return;
        }
        const body: CapturePieceResponse = { contiguousPieces: contiguous };
        res.json(body);
      } catch (err) {
        logger.error({ err }, "capture: failed to store piece");
        sendError(res, 500, "Couldn't store the piece");
      }
    },
  );

  app.get(capturePaths.pieces(":trackId"), async (req, res) => {
    try {
      const track = await trackFromRequest(pool, req, res);
      if (!track) return;
      const { rows } = await pool.query<{ seq: number }>(
        `select seq from app_private.capture_track_pieces
          where track_id = $1 order by seq`,
        [track.id],
      );
      const body: CapturePiecesResponse = {
        seqs: rows.map((r) => r.seq),
        contiguousPieces: track.contiguous_pieces,
        ended: track.piece_count !== null,
      };
      res.json(body);
    } catch (err) {
      logger.error({ err }, "capture: failed to list pieces");
      sendError(res, 500, "Couldn't list pieces");
    }
  });

  app.post(capturePaths.heartbeat(":trackId"), json(), async (req, res) => {
    try {
      const track = await trackFromRequest(pool, req, res);
      if (!track) return;
      const body = (req.body ?? {}) as Partial<CaptureHeartbeatRequest>;
      // Capped to what the columns hold
      const count = (value: unknown, max: number) =>
        Number.isFinite(value) && (value as number) >= 0
          ? Math.min(Math.floor(value as number), max)
          : 0;
      await pool.query(
        `update app_private.capture_track_uploads set
           pieces_recorded = greatest(pieces_recorded, $2),
           bytes_recorded = greatest(bytes_recorded, $3),
           last_seen_at = now(),
           closing_at = null
         where track_id = $1`,
        [
          track.id,
          count(body.piecesRecorded, MAX_SEQ),
          count(body.bytesRecorded, Number.MAX_SAFE_INTEGER),
        ],
      );
      await pool.query(
        `update app_private.capture_source_secrets set last_seen_at = now()
          where source_id = $1`,
        [track.source.id],
      );
      const {
        rows: [take],
      } = await pool.query(
        `select ${RUNNING_TAKE_SQL} as running
           from app_public.capture_takes t where t.id = $1`,
        [track.take_id],
      );
      const response: CaptureHeartbeatResponse = {
        takeStopped: !take?.running,
        sourceEnabled: track.source.is_enabled,
      };
      res.json(response);
    } catch (err) {
      logger.error({ err }, "capture: failed heartbeat");
      sendError(res, 500, "Heartbeat failed");
    }
  });

  app.post(
    capturePaths.end(":trackId"),
    json({ limit: "1mb" }),
    async (req, res) => {
      try {
        const track = await trackFromRequest(pool, req, res);
        if (!track) return;
        const body = (req.body ?? {}) as Partial<CaptureEndRequest>;
        if (
          !Number.isInteger(body.pieceCount) ||
          body.pieceCount! < 0 ||
          body.pieceCount! > MAX_SEQ ||
          !END_REASONS.includes(body.reason as CaptureEndReason) ||
          !isPlausibleTime(body.endedAt) ||
          (track.source.kind === "audio"
            ? !isAudioEnd(body.audio)
            : body.audio !== undefined)
        ) {
          sendError(res, 400, "Invalid end");
          return;
        }

        const result = await media.withTransaction(
          withPgClient,
          async (client) => {
            const {
              rows: [locked],
            } = await client.query(
              `select t.piece_count, u.contiguous_pieces
             from app_public.capture_tracks t
             join app_private.capture_track_uploads u on u.track_id = t.id
            where t.id = $1
              for update of t, u`,
              [track.id],
            );
            if (locked.piece_count !== null) {
              // Ending twice is a retry; it must agree with the first
              return locked.piece_count === body.pieceCount
                ? ("ok" as const)
                : ("conflict" as const);
            }
            const {
              rows: [max],
            } = await client.query(
              `select coalesce(max(seq) + 1, 0) as n
             from app_private.capture_track_pieces where track_id = $1`,
              [track.id],
            );
            if (Number(max.n) > body.pieceCount!) return "conflict" as const;

            await client.query(
              `update app_public.capture_tracks set
             piece_count = $2,
             ended_reason = $3,
             ended_at = to_timestamp($4 / 1000.0),
             duration_ms = $5,
             frame_count = $6,
             dropouts = $7
           where id = $1`,
              [
                track.id,
                body.pieceCount,
                body.reason,
                body.endedAt,
                // Up to about 30 years: the column holds far more, a bad client may not
                Number.isFinite(body.durationMs)
                  ? Math.min(Math.max(0, Math.floor(body.durationMs!)), 1e12)
                  : null,
                body.audio?.frameCount,
                body.audio && JSON.stringify(body.audio.dropouts),
              ],
            );
            await client.query(
              `update app_private.capture_track_uploads set
             pieces_recorded = greatest(pieces_recorded, $2),
             last_seen_at = now()
           where track_id = $1`,
              [track.id, body.pieceCount],
            );
            if (isComplete(body.pieceCount!, locked.contiguous_pieces)) {
              await capture.queueCaptureJoin(client, track.id);
            }
            return "ok" as const;
          },
        );

        if (result === "conflict") {
          sendError(res, 409, "Piece count doesn't match");
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        logger.error({ err }, "capture: failed to end track");
        sendError(res, 500, "Couldn't end the recording");
      }
    },
  );

  // Best effort, from the page as it closes
  app.post(capturePaths.closing(":trackId"), async (req, res) => {
    try {
      const track = await trackFromRequest(pool, req, res);
      if (!track) return;
      await pool.query(
        `update app_private.capture_track_uploads set closing_at = now()
          where track_id = $1`,
        [track.id],
      );
      res.json({ ok: true });
    } catch (err) {
      logger.error({ err }, "capture: failed to mark closing");
      sendError(res, 500, "Failed");
    }
  });
};

export default (app: Express) => {
  app.get(capturePaths.time, (_req, res) => {
    const body: CaptureTimeResponse = { now: Date.now() };
    res.setHeader("Cache-Control", "no-store");
    res.json(body);
  });
  installDeviceRoutes(app);
};
