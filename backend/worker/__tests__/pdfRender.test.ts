import { renderPdfPages } from "../src/pdf";

const makePdf = async (pages: number) => {
  const mupdf = await import("mupdf");
  const doc = new mupdf.PDFDocument();
  for (let i = 0; i < pages; i++) {
    doc.insertPage(
      -1,
      doc.addPage([0, 0, 595, 842], 0, {}, "0 0 1 rg 72 72 450 500 re f"),
    );
  }
  return doc.saveToBuffer().asUint8Array();
};

describe("renderPdfPages", () => {
  it("renders every page to a JPEG without holding up other work", async () => {
    const pdf = await makePdf(12);
    let ticks = 0;
    const timer = setInterval(() => ticks++, 5);
    const started = Date.now();
    const pages = await renderPdfPages(pdf);
    clearInterval(timer);

    expect(pages).toHaveLength(12);
    for (const page of pages) expect([...page.slice(0, 2)]).toEqual([0xff, 0xd8]);
    expect(ticks).toBeGreaterThan((Date.now() - started) / 5 / 4);
  });

  it("fails on something that isn't a PDF", async () => {
    await expect(
      renderPdfPages(new TextEncoder().encode("not a pdf")),
    ).rejects.toThrow();
  });
});
