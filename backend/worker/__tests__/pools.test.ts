import fs from "node:fs";
import path from "node:path";

import { EXTERNAL_TASKS, concurrencyOf, poolOf, SLOW_TASKS } from "../src/pools";

const tasks = fs
  .readdirSync(path.join(__dirname, "../src/tasks"))
  .map((file) => path.basename(file, ".ts"));

describe("worker pools", () => {
  it("names only tasks that exist", () => {
    for (const task of [...SLOW_TASKS, ...EXTERNAL_TASKS]) {
      expect(tasks).toContain(task);
    }
  });

  it("keeps crons in the fast pool", () => {
    const crontab = fs.readFileSync(path.join(__dirname, "../crontab"), "utf8");
    const cronTasks = crontab
      .split("\n")
      .filter((line) => line.trim() && !line.startsWith("#"))
      .map((line) => line.trim().split(/\s+/)[5]!);
    expect(cronTasks.length).toBeGreaterThan(0);
    for (const task of cronTasks) expect(poolOf(task)).toBe("fast");
  });

  it("puts data upgrades in the slow pool", () => {
    expect(poolOf("upgrade__v1_lyrics_layout")).toBe("slow");
    expect(poolOf("send_email")).toBe("fast");
  });

  it("keeps waiting on other services away from other work", () => {
    expect(poolOf("medias__read_pdf")).toBe("external");
    expect(poolOf("capture_tracks__transcribe")).toBe("external");
  });

  it("runs at least one job at a time", () => {
    expect(concurrencyOf(undefined)).toBe(1);
    expect(concurrencyOf("0")).toBe(1);
    expect(concurrencyOf("abc")).toBe(1);
    expect(concurrencyOf("3")).toBe(3);
  });
});
