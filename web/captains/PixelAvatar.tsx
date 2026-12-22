import type { CSSProperties } from "react";

import { cn } from "~/lib/utils";
import "./captains.css";
import type { Color, Face } from "./model";
import { LOOK_COLORS, SPRITES } from "./sprites";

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

const layersOf = (rows: ReadonlyArray<string>) => ({
  body: pixelPath(rows, "#"),
  eyes: pixelPath(rows, "ops"),
  shut: pixelPath(rows, "x"),
  pupils: pixelPath(rows, "ps"),
  sparkle: pixelPath(rows, "s"),
  flame: pixelPath(rows, "f"),
  heat: pixelPath(rows, "y"),
});

const FACES = new Map(
  SPRITES.map(({ icon, rows, idle, working, alert }) => [
    icon,
    {
      rest: layersOf(rows),
      idle: idle && layersOf(idle),
      working: working && layersOf(working),
      alert: alert && { move: alert.move, frames: alert.frames.map(layersOf) },
    },
  ]),
);

export type Mood = "awake" | "working" | "attention";

export function PixelAvatar(props: {
  look: CaptainLook;
  className?: string;
  /** What the creature acts out. Without one it stands still. */
  mood?: Mood | undefined;
}) {
  const face = FACES.get(props.look.name) ?? FACES.get("bot")!;
  const alert = props.mood === "attention" ? face.alert : undefined;
  const still =
    props.mood === "working" ? face.working : props.mood === "awake" ? face.idle : undefined;
  const frames = alert?.frames ?? [still ?? face.rest];
  // Different creatures blink at different times.
  const delay = -((props.look.name.length * 7 + props.look.color.length * 11) % 60) / 10;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${GRID} ${GRID}`}
      shapeRendering="crispEdges"
      data-mood={props.mood}
      data-move={alert?.move}
      // The rocket's flame reaches below the grid.
      className={cn("size-8 shrink-0 overflow-visible", props.className)}
      style={{ "--captain-delay": `${delay}s` } as CSSProperties}
    >
      {frames.map((layers, index) => (
        <g key={index} className={alert && "captain-frame"}>
          <path d={layers.body} fill={LOOK_COLORS[props.look.color]} />
          <path
            className={layers.pupils ? undefined : "captain-eyes"}
            d={layers.eyes}
            fill="#fff"
          />
          {layers.shut ? <path d={layers.shut} fill="#fff" /> : null}
          {layers.pupils ? (
            <path
              className={layers.sparkle ? undefined : "captain-pupils"}
              d={layers.pupils}
              fill="#18181b"
            />
          ) : null}
          {layers.sparkle ? (
            <path className="captain-sparkle" d={layers.sparkle} fill="#fff" />
          ) : null}
          {layers.flame ? (
            <>
              <path d={layers.flame} fill="#f97316" />
              <path d={layers.heat} fill="#fde047" />
            </>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
