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

const PATHS = new Map(
  SPRITES.map(({ icon, rows, brows }) => [
    icon,
    {
      body: pixelPath(rows, "#"),
      eyes: pixelPath(rows, "op"),
      pupils: pixelPath(rows, "p"),
      brows: brows && {
        awake: pixelPath(brows.awake, "#"),
        working: pixelPath(brows.working, "#"),
        attention: pixelPath(brows.attention, "#"),
      },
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
  const paths = PATHS.get(props.look.name) ?? PATHS.get("bot")!;
  // Different creatures blink at different times.
  const delay = -((props.look.name.length * 7 + props.look.color.length * 11) % 60) / 10;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${GRID} ${GRID}`}
      shapeRendering="crispEdges"
      data-mood={props.mood}
      data-brows={paths.brows ? "" : undefined}
      className={cn("size-8 shrink-0", props.className)}
      style={{ "--captain-delay": `${delay}s` } as CSSProperties}
    >
      <path d={paths.body} fill={LOOK_COLORS[props.look.color]} />
      <path className={paths.pupils ? undefined : "captain-eyes"} d={paths.eyes} fill="#fff" />
      {paths.pupils ? <path className="captain-pupils" d={paths.pupils} fill="#18181b" /> : null}
      {paths.brows ? (
        <path d={paths.brows[props.mood ?? "awake"]} fill={LOOK_COLORS[props.look.color]} />
      ) : null}
    </svg>
  );
}
