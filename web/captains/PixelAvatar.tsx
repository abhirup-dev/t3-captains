import type { CSSProperties } from "react";

import { cn } from "~/lib/utils";
import "./captains.css";
import type { Color, Face } from "./model";
import { type Mood, POSES } from "./poses";
import { LOOK_COLORS, SPRITES } from "./sprites";

export type { Mood } from "./poses";

export interface CaptainLook {
  readonly name: Face;
  readonly color: Color;
}

const GRID = 14;

function pixelPath(rows: ReadonlyArray<string>, marks: string): string {
  let path = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!marks.includes(row[x]!)) continue;
      const start = x;
      while (x + 1 < row.length && marks.includes(row[x + 1]!)) x++;
      path += `M${start} ${y}h${x - start + 1}v1h-${x - start + 1}z`;
    }
  });
  return path;
}

const BODY = "#bx";
/** What each letter paints, on top of the body. */
const PAINT = [
  { letters: "b", fill: "rgb(0 0 0 / 0.28)" }, // body in shade
  { letters: "opsxw", fill: "#fff" }, // eyes, crossed-out eyes, paper
  { letters: "pd", fill: "#18181b" }, // pupils (with an "s" sparkle), shut eyes, mouths
  { letters: "f", fill: "#f97316" }, // flame
  { letters: "y", fill: "#fde047" }, // its hot middle
  { letters: "g", fill: "#a1a1aa" }, // metal, stars, a "Z"
  { letters: "c", fill: "#67e8f9" }, // a screen's light
  { letters: "n", fill: "#b7793f" }, // wood
] as const;

const layersOf = (rows: ReadonlyArray<string>) => ({
  body: pixelPath(rows, BODY + "d"),
  paint: PAINT.map(({ letters, fill }) => ({ letters, fill, d: pixelPath(rows, letters) })).filter(
    ({ d }) => d !== "",
  ),
});

const FACES = new Map(
  SPRITES.map(({ icon, rows }) => {
    const poses = POSES[icon as Face];
    const pose = (mood: Mood) => {
      const found = poses?.[mood];
      return found && { ...found, layers: found.frames.map(layersOf) };
    };
    return [
      icon,
      {
        plain: [layersOf(rows)],
        poses: poses && {
          awake: pose("awake"),
          working: pose("working"),
          attention: pose("attention"),
        },
      },
    ];
  }),
);

export function PixelAvatar(props: {
  look: CaptainLook;
  className?: string;
  /** What the creature acts out. Without one it stands still. */
  mood?: Mood | undefined;
}) {
  const face = FACES.get(props.look.name) ?? FACES.get("bot")!;
  const pose = props.mood && face.poses?.[props.mood];
  const pictures = pose?.layers ?? face.plain;
  // Different creatures blink at different times.
  const delay = -((props.look.name.length * 7 + props.look.color.length * 11) % 60) / 10;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${GRID} ${GRID}`}
      shapeRendering="crispEdges"
      data-mood={props.mood}
      data-move={pose?.move}
      // The rocket's flame reaches below the grid.
      className={cn("size-8 shrink-0 overflow-visible", props.className)}
      style={
        {
          "--captain-delay": `${delay}s`,
          "--captain-frame": `${pose?.seconds ?? 1}s`,
        } as CSSProperties
      }
    >
      {pictures.map((picture, index) => (
        <g key={index} className={pictures.length > 1 ? "captain-frame" : undefined}>
          <path d={picture.body} fill={LOOK_COLORS[props.look.color]} />
          {picture.paint.map(({ letters, fill, d }) => (
            <path
              key={letters}
              className={!pose && letters.includes("o") ? "captain-eyes" : undefined}
              d={d}
              fill={fill}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
