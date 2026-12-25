import { cn } from "@repo/ui";

import "./gift.css";

const SNOW = [
  [28, 30, 1.3],
  [66, 52, 1],
  [92, 18, 1.2],
  [112, 70, 1.1],
  [204, 26, 1.3],
  [222, 64, 1],
  [250, 38, 1.2],
  [292, 20, 1.1],
];

type GiftState = "waiting" | "opening" | "opened";

const VIEWS: Record<GiftState, { top: number; height: number }> = {
  waiting: { top: 0, height: 136 },
  opening: { top: -46, height: 260 },
  opened: { top: -6, height: 180 },
};

/** "waiting" shakes now and then, "opening" plays once */
export const GiftScene = ({
  state,
  className,
}: {
  state: GiftState;
  className?: string;
}) => (
  <svg
    aria-hidden
    viewBox={`0 ${VIEWS[state].top} 320 ${VIEWS[state].height}`}
    preserveAspectRatio="xMidYMid slice"
    className={cn("gift-scene w-full", className)}
    data-state={state}
  >
    <defs>
      <radialGradient id="gift-sky" cx="50%" cy="65%" r="70%">
        <stop offset="0" stopColor="#cf2a37" />
        <stop offset="1" stopColor="#7a0c17" />
      </radialGradient>
      <linearGradient id="gift-tree" x1="0" x2="1">
        <stop offset="0" stopColor="#2a8f52" />
        <stop offset="1" stopColor="#11592f" />
      </linearGradient>
      <linearGradient id="gift-box" x1="0" x2="1">
        <stop offset="0" stopColor="#ffffff" />
        <stop offset="1" stopColor="#dde3ea" />
      </linearGradient>
      <linearGradient id="gift-ribbon" x1="0" x2="1">
        <stop offset="0" stopColor="#f7cf5c" />
        <stop offset="1" stopColor="#dda42a" />
      </linearGradient>
    </defs>
    <rect
      y={VIEWS[state].top}
      width="320"
      height={VIEWS[state].height}
      fill="url(#gift-sky)"
    />
    {SNOW.map(([cx, cy, r]) => (
      <circle key={cx} cx={cx} cy={cy} r={r} fill="#fff" opacity="0.6" />
    ))}
    <Tree x={36} y={126} scale={1.15} />
    <Tree x={74} y={126} scale={0.75} />
    <Tree x={248} y={126} scale={0.75} />
    <Tree x={285} y={126} scale={1.2} />
    <path d="M0 125 Q80 116 160 122 T320 121 V214 H0Z" fill="#f4f7fa" />
    {state !== "opened" && <Gift />}
  </svg>
);

const Tree = ({ x, y, scale }: { x: number; y: number; scale: number }) => (
  <g transform={`translate(${x} ${y}) scale(${scale})`} fill="url(#gift-tree)">
    <path d="M0 -26 L17 -5 Q0 0 -17 -5Z" />
    <path d="M0 -36 L13 -16 Q0 -11 -13 -16Z" />
    <path d="M0 -45 L9 -27 Q0 -23 -9 -27Z" />
  </g>
);

const Gift = () => (
  <g transform="translate(160 128)">
    <ellipse
      className="gift-scene--shadow"
      rx="42"
      ry="4"
      fill="#7a8ba0"
      opacity="0.35"
    />
    <g className="gift-scene--gift">
      <g>
        <rect
          x="-34"
          y="-52"
          width="68"
          height="52"
          rx="3"
          fill="url(#gift-box)"
        />
        <rect x="-34" y="-52" width="68" height="5" fill="#000" opacity="0.1" />
        <rect x="-7" y="-52" width="14" height="52" fill="url(#gift-ribbon)" />
      </g>
      <g className="gift-scene--lid">
        <rect
          x="-39"
          y="-68"
          width="78"
          height="17"
          rx="3"
          fill="url(#gift-box)"
        />
        <rect x="-7" y="-68" width="14" height="17" fill="url(#gift-ribbon)" />
        <g
          fill="none"
          stroke="url(#gift-ribbon)"
          strokeWidth="7"
          strokeLinejoin="round"
        >
          <path d="M0 -70 C-10 -94 -32 -94 -28 -80 C-26 -72 -12 -70 0 -70Z" />
          <path d="M0 -70 C10 -94 32 -94 28 -80 C26 -72 12 -70 0 -70Z" />
        </g>
        <rect x="-6" y="-77" width="12" height="11" rx="3" fill="#dda42a" />
      </g>
    </g>
  </g>
);
