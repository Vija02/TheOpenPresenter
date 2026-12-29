import { Readable } from "node:stream";
import type { Pool } from "pg";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { TEST_DATABASE_URL, poolFromUrl } from "../../__tests__/helpers";
import { parseSlideInfo, readSlide } from "../src/slides/readSlide";
import task from "../src/tasks/medias__read_pdf";

const { chat, stored } = vi.hoisted(() => ({
  chat: vi.fn(),
  stored: { pdf: new Uint8Array() },
}));

vi.mock("@repo/base-plugin/server", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  chatCompletionMessage: chat,
}));
vi.mock("@repo/backend-shared", () => {
  class mediaHandler {
    store = { getReadable: async () => Readable.from([Buffer.from(stored.pdf)]) };
  }
  return { media: { file: { mediaHandler }, s3: { mediaHandler } } };
});

const PAGES = 6;
const ORG_SLUG = "testreadslide";
const reply = {
  text: "He came near\nHebrews 2:17",
  description: "A sunrise",
  private: false,
};
const says = (content: string) =>
  chat.mockResolvedValue({ content, truncated: false });

describe("parseSlideInfo", () => {
  const { private: isPrivate, ...rest } = reply;
  const info = { ...rest, isPrivate };

  it("reads plain and fenced JSON", () => {
    const json = JSON.stringify(reply);
    expect(parseSlideInfo(json)).toEqual(info);
    expect(parseSlideInfo("```json\n" + json + "\n```")).toEqual(info);
  });

  it("rejects replies without a record", () => {
    expect(parseSlideInfo("I can't read this")).toBeNull();
    expect(parseSlideInfo('{"text": "Hi"')).toBeNull();
    expect(parseSlideInfo('{"private": false}')).toBeNull();
  });

  it("needs to be told whether it's private", () => {
    expect(parseSlideInfo('{"text": "Hi", "description": ""}')).toBeNull();
  });

  it("drops everything written on private slides", () => {
    expect(parseSlideInfo(JSON.stringify({ ...reply, private: true }))).toEqual(
      { text: "", description: "", isPrivate: true },
    );
  });
});

describe("readSlide", () => {
  it("fails, rather than calling the slide blank, when the model can't see", async () => {
    says("NO_IMAGE");
    await expect(readSlide(chat, "data:")).rejects.toThrow("can't see");
  });
});

describe("medias__read_pdf", () => {
  let pool: Pool;
  let mediaId: string;

  const run = () =>
    task({ id: mediaId }, {
      withPgClient: async (fn: any) => {
        const client = await pool.connect();
        try {
          return await fn(client);
        } finally {
          client.release();
        }
      },
    } as any);
  const saved = async () =>
    (
      await pool.query(
        "select * from app_private.slide_infos where media_id = $1 order by page",
        [mediaId],
      )
    ).rows;
  const clean = () =>
    pool.query("delete from app_public.organizations where slug = $1", [
      ORG_SLUG,
    ]);

  beforeAll(async () => {
    const mupdf = await import("mupdf");
    const doc = new mupdf.PDFDocument();
    for (let i = 0; i < PAGES; i++) {
      doc.insertPage(-1, doc.addPage([0, 0, 160, 90], 0, {}, ""));
    }
    stored.pdf = doc.saveToBuffer().asUint8Array();
  });

  beforeEach(async () => {
    vi.stubEnv("AI_SLIDES_READ_MODEL", "fake-model");
    vi.stubEnv("STORAGE_TYPE", "file");
    chat.mockReset();
    pool = poolFromUrl(TEST_DATABASE_URL);
    await clean();
    const { rows } = await pool.query(
      `with org as (
         insert into app_public.organizations (name, slug)
         values ('Test', $1) returning id
       )
       insert into app_public.medias
         (media_name, file_offset, organization_id, is_complete)
       select 'media_testreadslide.pdf', 0, id, true from org
       returning id`,
      [ORG_SLUG],
    );
    mediaId = rows[0].id;
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await clean();
  });

  it("saves what's on every page, once", async () => {
    says(JSON.stringify(reply));
    await run();
    await run();
    expect(chat).toHaveBeenCalledTimes(PAGES);
    const rows = await saved();
    expect(rows.map((row) => row.page)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows[0]).toMatchObject({
      text: reply.text,
      description: reply.description,
      is_private: false,
    });
  });

  it("counts what it used against the church", async () => {
    vi.stubEnv("AI_API_KEY", "test-key");
    const event = JSON.stringify({
      choices: [
        { delta: { content: JSON.stringify(reply) }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 100, completion_tokens: 10 },
    });
    vi.stubGlobal("fetch", async () => new Response(`data: ${event}\n\n`));
    const actual = await vi.importActual<any>("@repo/base-plugin/server");
    chat.mockImplementation(actual.chatCompletionMessage);
    await run();
    const { rows } = await pool.query(
      `delete from app_private.ai_usage u using app_public.organizations o
        where o.id = u.organization_id and o.slug = $1
        returning u.*`,
      [ORG_SLUG],
    );
    expect(rows).toHaveLength(PAGES);
    expect(new Set(rows.map((row) => row.run_id)).size).toBe(1);
    expect(rows[0]).toMatchObject({
      feature: "slides.read",
      status: "completed",
      prompt_tokens: 100,
    });
  });

  it("keeps the pages it read when one fails, and a retry does the rest", async () => {
    says(JSON.stringify(reply));
    chat.mockResolvedValueOnce({ content: "Sorry", truncated: false });
    await expect(run()).rejects.toThrow("usable answer");
    const before = chat.mock.calls.length;
    const kept = (await saved()).length;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(PAGES);

    await run();
    expect(await saved()).toHaveLength(PAGES);
    expect(chat.mock.calls.length - before).toBe(PAGES - kept);
  });

  it("does nothing until a model is chosen", async () => {
    vi.stubEnv("AI_SLIDES_READ_MODEL", "");
    await run();
    expect(chat).not.toHaveBeenCalled();
  });

  it("skips a PDF deleted before the job ran", async () => {
    await pool.query("delete from app_public.medias where id = $1", [mediaId]);
    await run();
    expect(chat).not.toHaveBeenCalled();
  });

  it("stops when the PDF is deleted while it's being read", async () => {
    chat.mockImplementation(async () => {
      await pool.query("delete from app_public.medias where id = $1", [
        mediaId,
      ]);
      return { content: JSON.stringify(reply), truncated: false };
    });
    await run();
    expect(chat.mock.calls.length).toBeLessThan(PAGES);
    expect(await saved()).toEqual([]);
  });
});
