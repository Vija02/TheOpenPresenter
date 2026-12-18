import { describe, expect, it } from "vitest";

import {
  fromProjectDateValue,
  fromProjectTimeValue,
  isProjectToday,
  splitUpcomingProjects,
  toProjectDateValue,
  toProjectTimeValue,
} from "../projectDate";

describe("project date values", () => {
  it("stores the day as UTC midnight, and reads back the same day", () => {
    const value = toProjectDateValue(new Date(2026, 10, 15));
    expect(value).toBe("2026-11-15T00:00:00.000Z");
    const back = fromProjectDateValue(value);
    expect([back.getFullYear(), back.getMonth(), back.getDate()]).toEqual([
      2026, 10, 15,
    ]);
  });
});

describe("project time values", () => {
  it("round-trips a picked time", () => {
    expect(toProjectTimeValue("10:30")).toBe("10:30:00");
    expect(fromProjectTimeValue("10:30:00")).toBe("10:30");
  });

  it("treats an empty or partial time as none", () => {
    expect(toProjectTimeValue("")).toBeNull();
    expect(toProjectTimeValue(null)).toBeNull();
    expect(toProjectTimeValue("10:")).toBeNull();
    expect(fromProjectTimeValue(null)).toBe("");
  });
});

describe("upcoming projects", () => {
  const now = new Date(2026, 11, 18, 15, 0);
  const day = (d: number) => toProjectDateValue(new Date(2026, 11, d));

  it("knows which projects are today", () => {
    expect(isProjectToday(day(18), now)).toBe(true);
    expect(isProjectToday(day(17), now)).toBe(false);
    expect(isProjectToday(day(19), now)).toBe(false);
    expect(isProjectToday(null, now)).toBe(false);
  });

  it("puts today and later first, soonest first, and keeps the rest in order", () => {
    const projects = [
      { name: "later", targetDate: day(25) },
      { name: "today evening", targetDate: day(18), targetTime: "18:00:00" },
      { name: "today untimed", targetDate: day(18) },
      { name: "today morning", targetDate: day(18), targetTime: "09:00:00" },
      { name: "yesterday", targetDate: day(17) },
      { name: "undated", targetDate: null },
      { name: "last week", targetDate: day(11) },
    ];
    const { upcoming, rest } = splitUpcomingProjects(projects, now);
    expect(upcoming.map((p) => p.name)).toEqual([
      "today morning",
      "today evening",
      "today untimed",
      "later",
    ]);
    expect(rest.map((p) => p.name)).toEqual([
      "yesterday",
      "undated",
      "last week",
    ]);
  });
});
