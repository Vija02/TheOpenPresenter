import { media } from "@repo/backend-shared";
import { Task } from "graphile-worker";

interface MediasDeletePayload {
  id: string;
  onlyIfUnlinked?: boolean;
}

const task: Task = async (inPayload, { withPgClient }) => {
  const payload: MediasDeletePayload = inPayload as any;
  const { id: mediaId, onlyIfUnlinked } = payload;

  const mediaRow = await withPgClient(async (pgClient) => {
    const {
      rows: [row],
    } = await pgClient.query(
      onlyIfUnlinked
        ? `
        select m.id, m.media_name from app_public.medias m
        where m.id = $1 and m.is_user_uploaded is false
          and not exists (
            select 1 from app_public.project_medias pm where pm.media_id = m.id
          )
      `
        : `
        select id, media_name from app_public.medias where id = $1
      `,
      [mediaId],
    );
    return row;
  });

  // If can't find just skip. This can & often happen when we need to delete a list of media
  // And some of them are dependent on each other
  if (!mediaRow) return;

  const mediaHandler = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);

  await mediaHandler.deleteMedia(mediaRow.media_name);
};

module.exports = task;
