import { spawn } from "node:child_process";
import os from "node:os";

import { lowPriority, lowPriorityOnStart } from "../src/lowPriority";

const idle = () =>
  spawn(process.execPath, ["-e", "setTimeout(() => {}, 10_000)"]);

describe("lowPriority", () => {
  it("drops a process to the lowest CPU priority", () => {
    const child = lowPriority(idle());
    try {
      expect(os.getPriority(child.pid)).toBe(
        os.constants.priority.PRIORITY_LOW,
      );
    } finally {
      child.kill();
    }
  });

  it("finds fluent-ffmpeg's process, and ignores one that isn't there", () => {
    const child = idle();
    try {
      lowPriorityOnStart({ ffmpegProc: child });
      expect(os.getPriority(child.pid)).toBe(
        os.constants.priority.PRIORITY_LOW,
      );
      expect(() => lowPriorityOnStart({})).not.toThrow();
    } finally {
      child.kill();
    }
  });
});
