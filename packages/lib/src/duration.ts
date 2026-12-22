/** "1:02:03" → 3723 seconds; undefined if it isn't a duration */
export const parseDurationText = (text: string | undefined) => {
  if (!text || !/^\d+(:\d{1,2})*$/.test(text.trim())) return undefined;
  return text
    .trim()
    .split(":")
    .reduce((total, part) => total * 60 + Number(part), 0);
};

/** 3723000 ms → "1:02:03"; under an hour, "02:03" */
export const formatDuration = (ms: number) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  const mmss = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return h > 0 ? `${h}:${mmss}` : mmss;
};
