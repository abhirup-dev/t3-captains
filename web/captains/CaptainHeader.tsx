/*
 * A captain's own thread, in the bar above the conversation: its face, its name, a "Captain" label
 * and one line on what it is doing.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useThreadShell, useThreadVisibleTurnItems } from "../../state/entities";
import { Badge } from "../ui/badge";
import { captainsOf, lookOf, type RankedCaptain, useRankedCaptains } from "./Captains";
import { PixelAvatar } from "./PixelAvatar";

/** The captain whose thread this is, or null for an ordinary thread. */
export function useCaptainOf(threadRef: ScopedThreadRef | null): RankedCaptain | null {
  const thread = useThreadShell(threadRef);
  return useRankedCaptains(thread ? captainsOf([thread]) : [])[0] ?? null;
}

/** The first line that says something, without Markdown marks: "ok, go on" is no subject. */
const subjectOf = (text: string) =>
  text
    .split("\n")
    .map((line) =>
      line
        .replace(/^[\s#>*-]+/u, "")
        .replace(/[*`]/gu, "")
        .trim(),
    )
    .find((line) => line.split(/\s+/u).length > 3 && !line.startsWith("[T3 Code:"))
    ?.slice(0, 200);

/** The step it is on, else its goal, else what it was last asked. Loads the thread's messages. */
function CurrentWork({ ranked, threadRef }: { ranked: RankedCaptain; threadRef: ScopedThreadRef }) {
  const { captain, thread } = ranked;
  const items = useThreadVisibleTurnItems(threadRef);
  const list = items.findLast(({ item }) => item.type === "todo_list")?.item;
  const step =
    list?.type === "todo_list" && list.runId === thread.runtime?.activeRunId
      ? list.steps.find(({ status }) => status === "running")?.text
      : undefined;
  const goal = thread.goal?.status === "active" ? thread.goal.objective : undefined;
  const asked = items.findLast(({ item }) => item.type === "user_message")?.item;
  const request = asked?.type === "user_message" ? subjectOf(asked.text) : undefined;
  const work = step ?? goal ?? request ?? captain.info.job;
  return ranked.mood === "attention" && ranked.badge
    ? [ranked.badge.label, work].filter(Boolean).join(" · ")
    : work;
}

/** What it is working on, or what it is for while it has nothing to do. */
export function CaptainSubject(props: { ranked: RankedCaptain; threadRef: ScopedThreadRef }) {
  return props.ranked.mood === "awake" ? props.ranked.captain.info.job : <CurrentWork {...props} />;
}

export function CaptainHeaderFace({ ranked }: { ranked: RankedCaptain }) {
  return (
    <span data-captain-header className="flex shrink-0">
      <PixelAvatar look={lookOf(ranked.captain.info)} mood={ranked.mood} className="size-7" />
    </span>
  );
}

export function CaptainHeaderTitle(props: { ranked: RankedCaptain; threadRef: ScopedThreadRef }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <h2 className="min-w-0 truncate text-sm leading-4.5" dir="auto">
          {props.ranked.captain.name}
        </h2>
        <Badge variant="outline" size="sm" className="font-normal text-muted-foreground">
          Captain
        </Badge>
      </span>
      <span
        data-captain-subject
        className="truncate font-normal text-muted-foreground text-xs leading-4 empty:hidden"
        dir="auto"
      >
        <CaptainSubject {...props} />
      </span>
    </span>
  );
}
