import { media } from "@repo/backend-shared";
import { chatCompletionMessage } from "@repo/base-plugin/server";
import { streamToBuffer } from "@repo/lib";
import { Task } from "graphile-worker";
import pLimit from "p-limit";

import { trackAi } from "../aiUsage";
import { renderPdfPages } from "../pdf";
import { canReadSlides, readSlide } from "../slides/readSlide";

const PAGES_AT_ONCE = 4;

const task: Task = async (inPayload, { withPgClient }) => {
  if (!canReadSlides()) return;
  const { id } = inPayload as { id: string };

  const {
    rows: [row],
  } = await withPgClient((client) =>
    client.query<{
      media_name: string;
      organization_id: string;
      creator_user_id: string | null;
      read: number[];
    }>(
      `select media_name, organization_id, creator_user_id, array(
         select page from app_private.slide_infos where media_id = m.id
       ) as read
       from app_public.medias m where id = $1 and is_complete`,
      [id],
    ),
  );
  if (!row) return;

  const { store } = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);
  const pages = await renderPdfPages(
    await streamToBuffer(await store.getReadable(row.media_name)),
  );

  const limit = pLimit(PAGES_AT_ONCE);
  let stopped = false;
  const owner = {
    organizationId: row.organization_id,
    userId: row.creator_user_id,
  };
  const results = await trackAi(withPgClient, "slides.read", owner, () =>
    Promise.allSettled(
      pages.map((image, i) =>
        limit(async () => {
          const page = i + 1;
          if (stopped || row.read.includes(page)) return;
          try {
            const info = await readSlide(
              chatCompletionMessage,
              `data:image/jpeg;base64,${Buffer.from(image).toString("base64")}`,
            );
            const { rowCount } = await withPgClient((client) =>
              client.query(
                `insert into app_private.slide_infos
                 (media_id, page, text, description, is_private)
               select id, $2, $3, $4, $5 from app_public.medias where id = $1
               on conflict (media_id, page) do nothing`,
                [id, page, info.text, info.description, info.isPrivate],
              ),
            );
            if (!rowCount) stopped = true;
          } catch (err) {
            stopped = true;
            throw err;
          }
        }),
      ),
    ),
  );
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
};

export default task;
