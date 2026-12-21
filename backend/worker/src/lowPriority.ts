import type { ChildProcess } from "node:child_process";
import os from "node:os";

/**
 * Lets the server and quick jobs go first when the CPU is busy; when it isn't,
 * the process still runs at full speed.
 */
export const lowPriority = <T extends Pick<ChildProcess, "pid">>(child: T) => {
  try {
    if (child.pid)
      os.setPriority(child.pid, os.constants.priority.PRIORITY_LOW);
  } catch {
    // Already exited
  }
  return child;
};

/** For fluent-ffmpeg, which starts ffmpeg itself: call from its "start" event */
export const lowPriorityOnStart = (command: object) => {
  const { ffmpegProc } = command as { ffmpegProc?: ChildProcess };
  if (ffmpegProc) lowPriority(ffmpegProc);
};
