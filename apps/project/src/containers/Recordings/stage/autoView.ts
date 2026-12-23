type Filmed = {
  id: string;
  waiting?: boolean;
  parts: { start: number; end: number }[];
};

/** Between a camera's first and last picture. Gaps in the middle count */
const covers = (camera: Filmed, position: number) =>
  camera.parts.length > 0 &&
  position >= camera.parts[0]!.start &&
  (!!camera.waiting || position < camera.parts.at(-1)!.end);

/**
 * The camera to show big when nobody has picked a view, or null for the
 * slides. Stays on `kept`, as more cameras can upload while watching
 */
export const autoCamera = (
  cameras: Filmed[],
  kept: string | null,
  position: number | null,
): string | null => {
  if (position === null) return null;
  const covering = cameras.filter((c) => covers(c, position));
  return (covering.find((c) => c.id === kept) ?? covering[0])?.id ?? null;
};
