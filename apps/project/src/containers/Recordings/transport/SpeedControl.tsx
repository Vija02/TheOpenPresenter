import { MdSlowMotionVideo } from "react-icons/md";

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export const SpeedControl = ({
  speed,
  onChange,
}: {
  speed: number;
  onChange: (speed: number) => void;
}) => (
  <div
    className={`relative flex h-8 shrink-0 items-center gap-1 rounded-sm px-1.5 focus-within:ring-2 focus-within:ring-blue-500 hover:bg-gray-100 ${speed === 1 ? "text-secondary" : "text-primary"}`}
  >
    <MdSlowMotionVideo className="size-5" />
    {speed !== 1 && (
      <span className="text-xs font-medium tabular-nums">{speed}×</span>
    )}
    {/* Invisible on top, so it opens the device's own list */}
    <select
      aria-label="Speed"
      title="Speed"
      className="absolute inset-0 cursor-pointer opacity-0"
      value={speed}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {SPEEDS.map((value) => (
        <option key={value} value={value}>
          {value === 1 ? "Normal" : `${value}×`}
        </option>
      ))}
    </select>
  </div>
);
