import { media } from "@repo/backend-shared";
import { logger } from "@repo/observability";
import { Task } from "graphile-worker";
import { Readable } from "node:stream";
import * as Y from "yjs";

const PLUGIN_NAME = "slides";
/** Must match the slides plugin's `HTML_MEDIA_EXTENSION` */
const HTML_MEDIA_EXTENSION = "txt";

/**
 * Moves Google Slides embed HTML out of project documents into media.
 * Cloud-linked projects are left to the cloud, so a deck doesn't get two
 * files. Reruns a few times, as a server with the project open saves the old
 * document back.
 */
const TASK_NAME = "upgrade__v1_3_slides_html_media";
const MAX_RUNS = 4;
const RECHECK_AFTER_MS = 60 * 60_000;

const task: Task = async (payload, { withPgClient, addJob }) => {
  const run = (payload as { run?: number } | null)?.run ?? 1;
  let converted = 0;

  const mediaHandler = new media[
    process.env.STORAGE_TYPE as "file" | "s3"
  ].mediaHandler(withPgClient);

  // Documents can be megabytes
  const { rows: candidates } = await withPgClient((pgClient) =>
    pgClient.query<{ id: string }>(
      `select id from app_public.projects
        where cloud_connection_id is null
          and position(convert_to('googleslides', 'UTF8') in document) > 0`,
    ),
  );

  for (const { id } of candidates) {
    try {
      const {
        rows: [project],
      } = await withPgClient((pgClient) =>
        pgClient.query<{
          id: string;
          organization_id: string;
          document: Buffer;
        }>(
          `select id, organization_id, document from app_public.projects
            where id = $1`,
          [id],
        ),
      );
      if (!project) continue;

      const ydoc = new Y.Doc();
      Y.applyUpdate(ydoc, project.document);

      const moves: {
        pluginId: string;
        entry: Y.Map<unknown>;
        html: string;
        pdfMediaName: string | null;
      }[] = [];
      const data = ydoc.getMap().get("data");
      if (!(data instanceof Y.Map)) continue;
      for (const scene of data.values()) {
        if (!(scene instanceof Y.Map) || scene.get("type") !== "scene")
          continue;
        const children = scene.get("children");
        if (!(children instanceof Y.Map)) continue;
        for (const [pluginId, plugin] of children.entries()) {
          if (!(plugin instanceof Y.Map)) continue;
          if (plugin.get("plugin") !== PLUGIN_NAME) continue;
          const imports = plugin.get("pluginData")?.get("imports");
          if (!(imports instanceof Y.Map)) continue;
          for (const entry of imports.values()) {
            if (!(entry instanceof Y.Map)) continue;
            if (entry.get("type") !== "googleslides") continue;
            if (entry.get("htmlMediaName")) continue;
            const html = entry.get("html");
            if (typeof html !== "string" || html.length === 0) continue;
            const pdfMediaName = entry.get("pdfMediaName");
            moves.push({
              pluginId,
              entry,
              html,
              pdfMediaName:
                typeof pdfMediaName === "string" ? pdfMediaName : null,
            });
          }
        }
      }
      if (moves.length === 0) continue;

      for (const move of moves) {
        const buffer = Buffer.from(move.html, "utf8");
        const { mediaId, fileName } = await mediaHandler.uploadMedia({
          file: () => Readable.from(buffer),
          fileExtension: HTML_MEDIA_EXTENSION,
          fileSize: buffer.byteLength,
          userId: null,
          organizationId: project.organization_id,
          isUserUploaded: false,
        });
        await mediaHandler.attachToProject(mediaId, project.id, move.pluginId);
        // Deleted with the import's PDF
        if (move.pdfMediaName) {
          await mediaHandler.createDependency(move.pdfMediaName, mediaId);
        }
        ydoc.transact(() => {
          move.entry.set("htmlMediaName", fileName);
          move.entry.delete("html");
        });
      }

      // Keeps updated_at (last edited)
      await withPgClient(async (pgClient) => {
        await pgClient.query("begin");
        try {
          await pgClient.query("set local session_replication_role = replica");
          await pgClient.query(
            "update app_public.projects set document = $1 where id = $2",
            [Buffer.from(Y.encodeStateAsUpdate(ydoc)), project.id],
          );
          await pgClient.query("commit");
        } catch (err) {
          await pgClient.query("rollback");
          throw err;
        }
      });

      converted += 1;
      logger.info(
        {
          projectId: project.id,
          imports: moves.length,
          bytes: moves.reduce((sum, m) => sum + m.html.length, 0),
        },
        "Slides: moved Google Slides HTML out of the document",
      );
    } catch (err) {
      logger.error(
        { err, projectId: id },
        "Slides: failed to move Google Slides HTML out of the document",
      );
    }
  }

  if (converted > 0 && run < MAX_RUNS) {
    await addJob(
      TASK_NAME,
      { run: run + 1 },
      { jobKey: TASK_NAME, runAt: new Date(Date.now() + RECHECK_AFTER_MS) },
    );
  }
};

module.exports = task;
