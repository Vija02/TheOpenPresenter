import { TypeId, toUUID } from "typeid-js";

import { WithPgClient } from "../types";

export const getFileIdsToDeleteFromID = async (
  withPgClient: WithPgClient,
  id: string,
) => {
  const splittedKey = id.split(".");
  const mediaId = splittedKey[0];
  const uuid = toUUID(mediaId as TypeId<string>);

  const rowsToDelete = await withPgClient(async (client) => {
    const { rows } = await client.query<{ media_name: string }>(
      `
        WITH RECURSIVE tree(id) AS (
          SELECT $1::uuid
          UNION
          SELECT md.child_media_id
          FROM app_public.media_dependencies md
          JOIN tree t ON md.parent_media_id = t.id
        ),
        kept(id) AS (
          SELECT t.id FROM tree t
          WHERE EXISTS (
            SELECT 1 FROM app_private.recording_medias r WHERE r.media_id = t.id
          )
          UNION
          SELECT md.child_media_id
          FROM app_public.media_dependencies md
          JOIN kept k ON md.parent_media_id = k.id
        ),
        hidden AS (
          UPDATE app_public.medias SET deleted_at = now()
          WHERE id IN (SELECT id FROM kept) AND deleted_at IS NULL
        )
        SELECT media_name FROM app_public.medias
        WHERE id IN (SELECT id FROM tree)
          AND id NOT IN (SELECT id FROM kept);
      `,
      [uuid],
    );
    return rows;
  });

  return rowsToDelete.map((x) => x.media_name);
};
