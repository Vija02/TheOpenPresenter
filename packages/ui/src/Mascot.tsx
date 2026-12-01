import { cn } from "@/lib/utils";

import "./Mascot.css";

export type MascotMood =
  | "hello"
  | "cheer"
  | "thinking"
  | "worried"
  | "tip"
  | "sleeping";

const INK = "#1d1d20";
const PALETTE = {
  body: "#fbbf4a",
  shade: "#f5a524",
  deep: "#b46d09",
  cheek: "#d98a0b",
  fan: ["#d98a0b", "#f5a524"],
};

type Eye = "open" | "joy" | "sleep" | "wink" | "up" | "worry";
type Mouth = "smile" | "open" | "flat" | "wobble" | "o";
type Arm = "down" | "up" | "wave" | "point" | "chin";
type Point = [number, number];
type ArmPath = [Point, Point, Point];

const POSES: Record<Arm, { back: ArmPath[]; front?: ArmPath[] }> = {
  down: {
    back: [
      [
        [50, 122],
        [40, 134],
        [37, 148],
      ],
      [
        [150, 122],
        [160, 134],
        [163, 148],
      ],
    ],
  },
  up: {
    back: [
      [
        [50, 112],
        [36, 96],
        [33, 78],
      ],
      [
        [150, 112],
        [164, 96],
        [167, 78],
      ],
    ],
  },
  wave: {
    back: [
      [
        [50, 122],
        [40, 134],
        [37, 148],
      ],
      [
        [150, 112],
        [166, 100],
        [168, 80],
      ],
    ],
  },
  point: {
    back: [
      [
        [50, 122],
        [40, 134],
        [37, 148],
      ],
      [
        [150, 118],
        [166, 116],
        [180, 106],
      ],
    ],
  },
  chin: {
    back: [
      [
        [50, 122],
        [40, 134],
        [37, 148],
      ],
    ],
    front: [
      [
        [152, 140],
        [146, 156],
        [124, 150],
      ],
    ],
  },
};

const MOODS: Record<
  MascotMood,
  {
    eye: Eye;
    mouth: Mouth;
    arm: Arm;
    tilt: number;
    lift?: number;
    extra?: "sparkle" | "sweat" | "zz";
  }
> = {
  hello: { eye: "open", mouth: "smile", arm: "wave", tilt: -4 },
  cheer: {
    eye: "joy",
    mouth: "open",
    arm: "up",
    tilt: -8,
    lift: 8,
    extra: "sparkle",
  },
  thinking: { eye: "up", mouth: "flat", arm: "chin", tilt: -4 },
  worried: {
    eye: "worry",
    mouth: "wobble",
    arm: "down",
    tilt: 3,
    extra: "sweat",
  },
  tip: { eye: "wink", mouth: "smile", arm: "point", tilt: -4 },
  sleeping: { eye: "sleep", mouth: "o", arm: "down", tilt: 6, extra: "zz" },
};

const EYE_X = [80, 120];
const EYE_Y = 102;

const OpenEye = ({ x, dx, dy }: { x: number; dx: number; dy: number }) => (
  <g className="ui--mascot-blink">
    <ellipse cx={x} cy={EYE_Y} rx={14} ry={16} fill="#fff" />
    <circle cx={x + dx} cy={EYE_Y + dy} r={7.5} fill={INK} />
    <circle cx={x + dx + 2.5} cy={EYE_Y + dy - 3} r={2.4} fill="#fff" />
  </g>
);

const Arc = ({ d, width = 5 }: { d: string; width?: number }) => (
  <path
    d={d}
    stroke={INK}
    strokeWidth={width}
    fill="none"
    strokeLinecap="round"
  />
);

const Eyes = ({ kind }: { kind: Eye }) => {
  const [L, R] = EYE_X as [number, number];
  const Y = EYE_Y;
  switch (kind) {
    case "joy":
      return (
        <>
          {EYE_X.map((x) => (
            <Arc
              key={x}
              d={`M${x - 11} ${Y + 3} Q${x} ${Y - 12} ${x + 11} ${Y + 3}`}
            />
          ))}
        </>
      );
    case "sleep":
      return (
        <>
          {EYE_X.map((x) => (
            <Arc
              key={x}
              width={4.5}
              d={`M${x - 10} ${Y + 2} Q${x} ${Y + 9} ${x + 10} ${Y + 2}`}
            />
          ))}
        </>
      );
    case "wink":
      return (
        <>
          <OpenEye x={L} dx={2} dy={1} />
          <Arc d={`M${R - 11} ${Y + 2} Q${R} ${Y - 9} ${R + 11} ${Y + 2}`} />
        </>
      );
    default: {
      const [dx, dy] =
        kind === "up" ? [4, -6] : kind === "worry" ? [0, 3] : [2, 1];
      return (
        <>
          {EYE_X.map((x) => (
            <OpenEye key={x} x={x} dx={dx} dy={dy} />
          ))}
        </>
      );
    }
  }
};

const Brows = ({ kind }: { kind: Eye }) => {
  if (kind === "worry")
    return <Arc width={4.5} d="M68 86 L90 79 M132 86 L110 79" />;
  if (kind === "up")
    return <Arc width={4.5} d="M68 82 Q79 76 90 81 M110 79 Q121 72 132 78" />;
  return null;
};

const MouthShape = ({ kind }: { kind: Mouth }) => {
  switch (kind) {
    case "open":
      return (
        <>
          <path
            d="M86 124 Q100 148 114 124 Z"
            fill={INK}
            stroke={INK}
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <path
            d="M93 136 Q100 132 107 136 Q104 142 100 142 Q96 142 93 136Z"
            fill="#f2777a"
          />
        </>
      );
    case "flat":
      return <Arc width={4.5} d="M92 130 L108 128" />;
    case "wobble":
      return <Arc width={4.5} d="M88 132 Q94 126 100 132 Q106 138 112 132" />;
    case "o":
      return <ellipse cx={100} cy={131} rx={4.5} ry={5.5} fill={INK} />;
    default:
      return <Arc d="M88 125 Q100 139 112 125" />;
  }
};

const Arms = ({
  arms,
  color,
  waving,
}: {
  arms?: ArmPath[];
  color: string;
  waving?: boolean;
}) => (
  <>
    {(arms ?? []).map(([a, b, h], i) => (
      <g
        key={i}
        className={
          waving && i === arms!.length - 1 ? "ui--mascot-wave" : undefined
        }
        style={waving ? { transformOrigin: `${a[0]}px ${a[1]}px` } : undefined}
      >
        <path
          d={`M${a.join(" ")} Q${b.join(" ")} ${h.join(" ")}`}
          stroke={color}
          strokeWidth={10}
          strokeLinecap="round"
          fill="none"
        />
        <circle cx={h[0]} cy={h[1]} r={8.5} fill={color} />
      </g>
    ))}
  </>
);

const Extra = ({ kind }: { kind?: "sparkle" | "sweat" | "zz" }) => {
  if (kind === "sparkle")
    return (
      <>
        <path
          d="M30 40 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z"
          fill={PALETTE.shade}
        />
        <path d="M172 54 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" fill="#fcd34d" />
      </>
    );
  if (kind === "sweat")
    return <path d="M150 70 q6 10 0 14 q-6 -4 0 -14z" fill="#7cc6f2" />;
  if (kind === "zz")
    return (
      <g fontWeight={700} fill="#a2a2a8" fontFamily="sans-serif">
        <text x={150} y={58} fontSize={22}>
          z
        </text>
        <text x={166} y={40} fontSize={16}>
          z
        </text>
      </g>
    );
  return null;
};

export type MascotProps = {
  mood?: MascotMood;
  size?: number;
  /** Gentle bob, for when Cue is talking */
  animate?: boolean;
  className?: string;
};

export const Mascot = ({
  mood = "hello",
  size = 96,
  animate = false,
  className,
}: MascotProps) => {
  const m = MOODS[mood];
  const pose = POSES[m.arm];
  const lift = m.lift ?? 0;
  const rotate = `rotate(${m.tilt} 100 110)`;
  const n = PALETTE.fan.length;

  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      role="img"
      aria-label="Cue"
      className={cn("ui--mascot shrink-0", className)}
    >
      <ellipse
        cx={100}
        cy={186}
        rx={46 - lift}
        ry={6}
        fill={INK}
        opacity={0.12}
      />
      <g transform={`translate(0 ${-lift})`}>
        <g className={animate ? "ui--mascot-bob" : undefined}>
          <g transform={rotate}>
            {PALETTE.fan.map((color, i) => (
              <rect
                key={i}
                x={46}
                y={56}
                width={108}
                height={108}
                rx={20}
                fill={color}
                transform={`rotate(${-8 * (n - i)} 62 150)`}
              />
            ))}
          </g>
          <Arms
            arms={pose.back}
            color={PALETTE.body}
            waving={m.arm === "wave"}
          />
          <ellipse cx={84} cy={168} rx={13} ry={8} fill={PALETTE.deep} />
          <ellipse cx={116} cy={168} rx={13} ry={8} fill={PALETTE.deep} />
          <g transform={rotate}>
            <rect
              x={46}
              y={56}
              width={108}
              height={108}
              rx={20}
              fill={PALETTE.body}
            />
            <path
              d="M46 142 H154 V144 A20 20 0 0 1 134 164 H66 A20 20 0 0 1 46 144 Z"
              fill={PALETTE.shade}
              opacity={0.35}
            />
            <ellipse
              cx={66}
              cy={124}
              rx={8}
              ry={5}
              fill={PALETTE.cheek}
              opacity={0.55}
            />
            <ellipse
              cx={134}
              cy={124}
              rx={8}
              ry={5}
              fill={PALETTE.cheek}
              opacity={0.55}
            />
            <Eyes kind={m.eye} />
            <Brows kind={m.eye} />
            <MouthShape kind={m.mouth} />
          </g>
          <Arms arms={pose.front} color={PALETTE.cheek} />
          <Extra kind={m.extra} />
        </g>
      </g>
    </svg>
  );
};
