import { describe, expect, it } from "vitest";

import { momentAt, snapToMoment, toMoments } from "./moments";

const on = (programId: string) => (seconds: number, title: string | null) => ({
  at: seconds * 1000,
  programId,
  title,
});
const main = on("1");

const brief = (moments: ReturnType<typeof toMoments>) =>
  moments.map((m) => [m.title, m.at / 1000, m.end / 1000]);

describe("toMoments", () => {
  it("runs each until the next, leaving out when nothing showed", () => {
    const moments = toMoments(
      [main(0, "Welcome"), main(60, null), main(90, "Oceans")],
      "1",
      200_000,
    );
    expect(brief(moments)).toEqual([
      ["Welcome", 0, 60],
      ["Oceans", 90, 200],
    ]);
  });

  it("skips what was only clicked past", () => {
    const moments = toMoments(
      [
        main(0, "Worship"),
        main(1, "Oceans"),
        main(60, "Notices"),
        main(62, "Oceans"),
        main(100, "Reading"),
        main(101, "Sermon"),
      ],
      "1",
      200_000,
    );
    expect(brief(moments)).toEqual([
      ["Oceans", 0, 101],
      ["Sermon", 101, 200],
    ]);
  });

  it("keeps everything when the whole recording is short", () => {
    const moments = toMoments([main(0, "A"), main(2, "B")], "1", 4_000);
    expect(brief(moments)).toEqual([
      ["A", 0, 2],
      ["B", 2, 4],
    ]);
  });

  it("keeps to the program asked for", () => {
    const all = [main(0, "Main"), on("2")(0, "Other")];
    expect(brief(toMoments(all, "1", 9_000))).toEqual([["Main", 0, 9]]);
    expect(brief(toMoments(all, "2", 9_000))).toEqual([["Other", 0, 9]]);
  });
});

describe("momentAt", () => {
  it("finds the one showing, or none in a gap", () => {
    const moments = [
      { title: "A", at: 0, end: 10 },
      { title: "B", at: 20, end: 30 },
    ];
    expect([0, 10, 25, null].map((p) => momentAt(moments, p))).toEqual([
      0, -1, 1, -1,
    ]);
  });
});

describe("snapToMoment", () => {
  const moments = [
    { title: "A", at: 0, end: 300 },
    { title: "B", at: 300, end: 330 },
    { title: "C", at: 330, end: 900 },
  ];
  const snap = (at: number) => snapToMoment(moments, at, 50);

  it("pulls to a start that's close, from either side", () => {
    expect([260, 345, 40].map(snap)).toEqual([300, 330, 0]);
  });

  it("leaves everywhere else alone", () => {
    expect([150, 240, 600].map(snap)).toEqual([150, 240, 600]);
  });

  it("can still land inside a short moment", () => {
    expect([305, 315, 325].map(snap)).toEqual([300, 315, 330]);
  });
});
