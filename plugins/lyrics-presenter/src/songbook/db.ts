import { pluginName } from "../consts";
import { SavedSong, Song } from "../types";
import { Api, RequestAuth, SavedSongEntry } from "./types";

// Get key we can rely on from the Song object
const deriveSavedSongKey = (
  song: Song,
): { source: string; externalId: string | null } => {
  const imp = song.import;
  if (imp?.type === "myworshiplist" && imp.meta?.id != null) {
    return { source: "myworshiplist", externalId: String(imp.meta.id) };
  }
  if (imp?.type === "planningCenter" && imp.meta?.songId) {
    return { source: "planningCenter", externalId: String(imp.meta.songId) };
  }
  if (imp?.type === "churchSuite" && imp.meta?.songId) {
    return { source: "churchSuite", externalId: String(imp.meta.songId) };
  }
  const normalizedTitle = (song.title ?? "").trim().toLowerCase();
  return {
    source: "manual",
    externalId: normalizedTitle ? `manual:${normalizedTitle}` : null,
  };
};

export const listSavedSongs = async (
  api: Api,
  auth: RequestAuth,
  organizationId: string,
): Promise<SavedSong[]> => {
  const db = api.getPluginDb(pluginName, auth);
  const { rows } = await db.query(
    `select id,
            title,
            author,
            album,
            source,
            external_id       as "externalId",
            song,
            created_at        as "createdAt",
            updated_at        as "updatedAt"
       from saved_song
      where organization_id = $1
      order by updated_at desc
      limit 500`,
    [organizationId],
  );
  return rows as SavedSong[];
};

export const insertSavedSong = async (
  api: Api,
  auth: RequestAuth,
  {
    organizationId,
    userId,
    song,
  }: {
    organizationId: string;
    userId: string | null;
    song: Song;
  },
): Promise<string> => {
  const { source, externalId } = deriveSavedSongKey(song);
  const db = api.getPluginDb(pluginName, auth);
  const {
    rows: [row],
  } = await db.query<{ id: string }>(
    `insert into saved_song
       (organization_id, created_by_user_id, title, author, album,
        content, source, external_id, song)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
     returning id`,
    [
      organizationId,
      userId,
      song.title ?? "",
      song.author ?? null,
      song.album ?? null,
      song.content ?? "",
      source,
      externalId,
      JSON.stringify(song),
    ],
  );
  return row!.id;
};

export const updateSavedSong = async (
  api: Api,
  auth: RequestAuth,
  songbookId: string,
  organizationId: string,
  { song }: { song: Song },
): Promise<void> => {
  const db = api.getPluginDb(pluginName, auth);
  await db.query(
    `update saved_song set
       title             = $1,
       author            = $2,
       album             = $3,
       content           = $4,
       song              = $5::jsonb,
       updated_at        = now()
     where id = $6 and organization_id = $7`,
    [
      song.title ?? "",
      song.author ?? null,
      song.album ?? null,
      song.content ?? "",
      JSON.stringify(song),
      songbookId,
      organizationId,
    ],
  );
};

export const deleteSavedSong = async (
  api: Api,
  auth: RequestAuth,
  organizationId: string,
  id: string,
): Promise<void> => {
  const db = api.getPluginDb(pluginName, auth);
  await db.query(
    `delete from saved_song where id = $1 and organization_id = $2`,
    [id, organizationId],
  );
};

export const fetchSavedSong = async (
  api: Api,
  id: string,
  organizationId: string,
): Promise<SavedSongEntry | null> => {
  const db = api.getDangerousRootPluginDb(pluginName);
  const {
    rows: [row],
  } = await db.query<SavedSongEntry>(
    `select song
       from saved_song
      where id = $1 and organization_id = $2`,
    [id, organizationId],
  );
  if (!row) return null;
  return { song: row.song };
};

export const fetchSavedSongsByIds = async (
  api: Api,
  organizationId: string,
  ids: string[],
): Promise<Map<string, SavedSongEntry>> => {
  const db = api.getDangerousRootPluginDb(pluginName);
  const { rows } = await db.query<{ id: string } & SavedSongEntry>(
    `select id,
            song
       from saved_song
      where organization_id = $1
        and id = any($2::uuid[])`,
    [organizationId, ids],
  );
  const byId = new Map<string, SavedSongEntry>();
  for (const row of rows) {
    byId.set(row.id, { song: row.song });
  }
  return byId;
};

// ---------------------------------------------------------------------------
// Recently-used songs
// ---------------------------------------------------------------------------

export const recordRecentSong = async (
  api: Api,
  auth: RequestAuth,
  organizationId: string,
  savedSongId: string,
): Promise<void> => {
  const db = api.getPluginDb(pluginName, auth);
  await db.query(
    `insert into recent_song (organization_id, saved_song_id)
     values ($1, $2)`,
    [organizationId, savedSongId],
  );
};

export const listRecentSongs = async (
  api: Api,
  auth: RequestAuth,
  organizationId: string,
  { limit = 20, offset = 0 }: { limit?: number; offset?: number } = {},
): Promise<{
  songs: Array<SavedSong & { usedAt: string }>;
  nextCursor: number | null;
}> => {
  const db = api.getPluginDb(pluginName, auth);
  const { rows } = await db.query(
    `select ss.id,
            ss.title,
            ss.author,
            ss.album,
            ss.source,
            ss.external_id       as "externalId",
            ss.song,
            ss.created_at        as "createdAt",
            ss.updated_at        as "updatedAt",
            latest.created_at    as "usedAt"
       from (
         select distinct on (rs.saved_song_id)
                rs.saved_song_id,
                rs.created_at
           from recent_song rs
          where rs.organization_id = $1
            and rs.saved_song_id is not null
          order by rs.saved_song_id, rs.created_at desc
       ) latest
       join saved_song ss on ss.id = latest.saved_song_id
      where ss.organization_id = $1
      order by latest.created_at desc, ss.id
      limit $2 offset $3`,
    // One extra row tells us whether there's another page
    [organizationId, limit + 1, offset],
  );
  return {
    songs: rows.slice(0, limit) as Array<SavedSong & { usedAt: string }>,
    nextCursor: rows.length > limit ? offset + limit : null,
  };
};
