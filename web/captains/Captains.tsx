/*
 * Captains in the stock sidebar: the panel above the threads, the pill in the search row once the
 * panel is scrolled away, and the faces beside the groups and threads a captain looks after.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  effectiveSnoozed,
  isThreadWokeUnseen,
  threadWokeAt,
} from "@t3tools/client-runtime/state/thread-settled";
import {
  hasUnseenCompletion,
  resolveThreadListRowStatus,
} from "@t3tools/client-runtime/state/thread-status";
import type { ContextMenuItem, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { ChevronDownIcon, ChevronUpIcon, PlusIcon } from "lucide-react";
import {
  createContext,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
  use,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";
import { contextMenuSourceOf } from "../../contextMenuSource";
import { useThreadVisibleTurnItems } from "../../state/entities";
import { useUiStateStore } from "../../uiStateStore";
import { resolveThreadLastVisitedAt } from "../Sidebar.logic";
import { HEADING_STATUS_RANK, UNREAD_DONE_RANK } from "../sidebar/SidebarThreadGroup";
import { resolveThreadStatusPresentation, TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { ThreadHoverCardTrigger } from "../ThreadHoverCard";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { CaptainDialog } from "./CaptainDialog";
import {
  type CaptainInfo,
  CAPTAINS_GROUP,
  covers,
  nameOf,
  looksAfterGroupOf,
  readCaptain,
  type Target,
} from "./model";
import { type Mood, PixelAvatar } from "./PixelAvatar";
import { LOOK_COLORS } from "./sprites";
import { useCaptainActions } from "./useCaptainActions";

type Thread = EnvironmentThreadShell;

export interface Captain {
  readonly key: string;
  readonly name: string;
  readonly thread: Thread;
  readonly info: CaptainInfo;
}

/** How many captains the panel and the pill show. */
const SHOWN = 5;
/** The column right of the faces, for the buttons, in pixels. */
const BUTTONS_WIDTH = 24;

const refOf = (thread: Thread) => scopeThreadRef(thread.environmentId, thread.id);

export const isCaptainThread = (thread: Thread) => readCaptain(thread) !== null;

/** Settled or snoozed by hand: the captain waits in T3's own shelf, not in the panel. */
export const isParkedCaptain = (thread: Thread, now: string) =>
  thread.settledOverride === "settled" || effectiveSnoozed(thread, { now });

/** The list leaves a captain out, unless it is parked or you moved it out of the Captains group. */
export const isListedBesideCaptains = (thread: Thread, now: string) =>
  !isCaptainThread(thread) ||
  isParkedCaptain(thread, now) ||
  thread.group?.id !== CAPTAINS_GROUP.id;

export function captainsOf(threads: ReadonlyArray<Thread>): ReadonlyArray<Captain> {
  return threads.flatMap((thread) => {
    if (thread.archivedAt !== null) return [];
    const info = readCaptain(thread);
    return info
      ? [{ key: scopedThreadKey(refOf(thread)), name: nameOf(thread.title), thread, info }]
      : [];
  });
}

// ---- status

/** T3's own status for a thread, and how much it needs a look: lower is more urgent. */
export function threadStatusOf(
  gt: ReturnType<typeof useGT>,
  thread: Thread,
  visited: Readonly<Record<string, string>>,
) {
  const row = {
    ...thread,
    lastVisitedAt: resolveThreadLastVisitedAt(
      thread.lastVisitedAt,
      visited[scopedThreadKey(refOf(thread))],
    ),
  };
  const status = resolveThreadListRowStatus(row);
  const unread = status === "ready" && hasUnseenCompletion(row);
  const woke = isThreadWokeUnseen({
    wokeAt: threadWokeAt(thread, { now: new Date().toISOString() }),
    settled: thread.settledOverride === "settled",
    lastVisitedAt: row.lastVisitedAt,
    latestRunCompletedAt: null,
  });
  const rank =
    status === "action"
      ? 0
      : status === "ready"
        ? unread || woke
          ? UNREAD_DONE_RANK
          : 9
        : (HEADING_STATUS_RANK[status] ?? 8);
  const badge = resolveThreadStatusPresentation(gt, {
    status,
    unread,
    goal: thread.goal?.status === "active",
    woke,
  });
  return { thread, rank, badge };
}

/** Threads at or below this rank wait for you: a question, an approval, a limit or a failure. */
export const NEEDS_YOU_RANK = 3;

type Ranked = Pick<ReturnType<typeof threadStatusOf>, "thread" | "rank">;
export const byUrgency = (a: Ranked, b: Ranked) =>
  a.rank - b.rank ||
  activityOf(b.thread).localeCompare(activityOf(a.thread)) ||
  scopedThreadKey(refOf(a.thread)).localeCompare(scopedThreadKey(refOf(b.thread)));

/** Every captain with its thread's status, the one that most needs a look first. */
export function useRankedCaptains(captains: ReadonlyArray<Captain>) {
  const gt = useGT();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  return captains
    .map((captain) => {
      const { thread, rank, badge } = threadStatusOf(gt, captain.thread, visited);
      const mood: Mood =
        badge?.icon === "working" ? "working" : rank <= NEEDS_YOU_RANK ? "attention" : "awake";
      return { captain, thread, rank, badge, mood };
    })
    .toSorted(byUrgency);
}
export type RankedCaptain = ReturnType<typeof useRankedCaptains>[number];

// The last thing you said to it: this stays put while a captain works.
const activityOf = (thread: Thread) => thread.latestUserMessageAt ?? thread.createdAt;

export const lookOf = (info: Pick<CaptainInfo, "face" | "color">) => ({
  name: info.face,
  color: info.color,
});

function Badge({ badge, className }: { badge: RankedCaptain["badge"]; className: string }) {
  if (badge === null) return null;
  return (
    <span className={cn("absolute flex rounded-full bg-sidebar p-px", badge.className, className)}>
      <TopStatusIcon icon={badge.icon} className="size-full translate-y-0" />
      <span className="sr-only">{badge.label}</span>
    </span>
  );
}

// ---- panel

/** What a captain last said. Thread rows carry no messages, so an open card loads the thread. */
function LastWords({ thread }: { thread: Thread }) {
  const items = useThreadVisibleTurnItems(refOf(thread));
  const said = items.findLast(
    ({ item }) => item.type === "assistant_message" && item.text.trim().length > 0,
  );
  if (said?.item.type !== "assistant_message") return null;
  const text = said.item.text
    .replace(/[#*`>_]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return (
    <p className="line-clamp-3 text-foreground/80" dir="auto">
      {text.slice(0, 280)}
    </p>
  );
}

/** What a captain looks after, among the threads this app has loaded. `line` is for the agent. */
export function describeTargets(targets: ReadonlyArray<Target>, threads: ReadonlyArray<Thread>) {
  return targets.flatMap((target) => {
    if (target.kind === "all") return [{ name: "Everything", line: "every thread, also new ones" }];
    const thread = threads.find((candidate) => covers(target, candidate));
    if (!thread) return [];
    const name = target.kind === "group" ? thread.group!.name : thread.title;
    const where =
      target.kind === "group"
        ? `id ${target.id}`
        : `id ${thread.id}, environment ${thread.environmentId}`;
    return [{ name, line: `${target.kind} "${name}" (${where})` }];
  });
}

function CaptainCard(props: { ranked: RankedCaptain; threads: ReadonlyArray<Thread> }) {
  const { captain, badge } = props.ranked;
  const names = describeTargets(captain.info.targets, props.threads).map(({ name }) => name);
  return (
    <div className="flex w-64 min-w-0 flex-col gap-2.5 px-1 py-2 text-xs">
      <div className="flex items-center gap-3">
        <PixelAvatar look={lookOf(captain.info)} className="size-11" />
        <div className="min-w-0">
          <div className="truncate font-medium text-foreground text-sm" dir="auto">
            {captain.name}
          </div>
          <div className="truncate text-muted-foreground" dir="auto">
            {captain.info.job || "Captain"}
          </div>
          {badge ? (
            <div className={cn("flex items-center gap-1 font-medium", badge.className)}>
              <TopStatusIcon icon={badge.icon} className="size-3" />
              {badge.label}
            </div>
          ) : null}
        </div>
      </div>
      <LastWords thread={captain.thread} />
      <div className="grid gap-1 border-border/60 border-t pt-2 text-muted-foreground">
        {names.length === 0 ? <span>Looks after nothing yet. Right-click to assign.</span> : null}
        {names.slice(0, 6).map((name, index) => (
          <span key={index} className="truncate" dir="auto">
            {name}
          </span>
        ))}
        {names.length > 6 ? <span>{names.length - 6} more</span> : null}
      </div>
    </div>
  );
}

/** What the thread menu can ask of the panel. */
export interface CaptainPanelHandle {
  readonly edit: (captain: Captain) => void;
  readonly retire: (captain: Captain) => void;
}

/** What a captain's menu has on top of T3's own thread menu. */
const CAPTAIN_MENU_ITEMS = [
  { id: "captain-edit", label: "Edit and assign…" },
  { id: "captain-retire", label: "Turn back into a thread" },
] as const;
export type CaptainMenuId = (typeof CAPTAIN_MENU_ITEMS)[number]["id"];

/** T3's items as they are, below the captain's own two. */
export const withCaptainItems = <T extends string>(
  isCaptain: boolean,
  items: ReadonlyArray<ContextMenuItem<T>>,
): ReadonlyArray<ContextMenuItem<T | CaptainMenuId>> =>
  isCaptain
    ? [
        ...CAPTAIN_MENU_ITEMS,
        ...items.map((item, index) => (index === 0 ? { ...item, separatorBefore: true } : item)),
      ]
    : items;

export function CaptainPanel(props: {
  readonly ref: Ref<CaptainPanelHandle>;
  readonly captains: ReadonlyArray<Captain>;
  /** Also the parked ones, so a new captain gets a face of its own. */
  readonly allCaptains: ReadonlyArray<Captain>;
  readonly threads: ReadonlyArray<Thread>;
  readonly routeThreadKey: string | null;
  readonly onOpen: (ref: ScopedThreadRef) => void;
  readonly onMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    source: ReturnType<typeof contextMenuSourceOf>,
  ) => void;
  /** Tells whether the panel is scrolled out of view. */
  readonly onAway: (away: boolean) => void;
}) {
  const { onAway } = props;
  const ranked = useRankedCaptains(props.captains);
  const [showAll, setShowAll] = useState(false);
  const [dialog, setDialog] = useState<Captain | "new" | null>(null);
  const { retire } = useCaptainActions();
  const panelRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- reports the panel leaving the scroll viewport
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry === undefined) return;
        onAway(!entry.isIntersecting);
        setWidth(entry.boundingClientRect.width);
      },
      { root: panel.closest("[data-slot=scroll-area-viewport]"), rootMargin: "-24px 0px 0px 0px" },
    );
    observer.observe(panel);
    return () => {
      observer.disconnect();
      onAway(false);
    };
  }, [onAway]);

  useImperativeHandle(props.ref, () => ({
    edit: setDialog,
    retire: (captain) => void retire(captain),
  }));

  const openMenu = (event: ReactMouseEvent, captain: Captain) => {
    event.preventDefault();
    props.onMenu(
      refOf(captain.thread),
      { x: event.clientX, y: event.clientY },
      contextMenuSourceOf(event),
    );
  };

  const shown = showAll ? ranked : ranked.slice(0, SHOWN);
  const button =
    "flex w-full cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground text-xs outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <section
      ref={panelRef}
      aria-label="Captains"
      data-captains-panel
      className="flex items-start pt-1 pb-2"
    >
      <div className="grid min-w-0 flex-1 grid-cols-5 gap-0.5">
        {shown.map((item, index) => {
          const { captain, badge, mood } = item;
          const isActive = captain.key === props.routeThreadKey;
          return (
            <ThreadHoverCardTrigger
              key={captain.key}
              card={<CaptainCard ranked={item} threads={props.threads} />}
              // Past the panel, so the card never covers the other captains.
              sideOffset={
                ((SHOWN - 1 - (index % SHOWN)) * (width - BUTTONS_WIDTH)) / SHOWN +
                BUTTONS_WIDTH +
                12
              }
              render={
                <button
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => props.onOpen(refOf(captain.thread))}
                  onContextMenu={(event) => openMenu(event, captain)}
                  style={{ "--captain-hue": LOOK_COLORS[captain.info.color] } as CSSProperties}
                  className={cn(
                    "relative flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl pt-2 pb-1.5 outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isActive && "bg-sidebar-row-hover",
                  )}
                />
              }
            >
              {badge ? (
                <span
                  aria-hidden
                  className={cn(
                    // Around the middle of the face, and gone before its own edge, so nothing cuts it off.
                    "pointer-events-none absolute top-6.5 left-1/2 size-17 -translate-1/2 bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--captain-hue)_32%,transparent),color-mix(in_srgb,var(--captain-hue)_16%,transparent)_48%,color-mix(in_srgb,var(--captain-hue)_4%,transparent)_78%,transparent)]",
                    mood === "working" && "captain-glow",
                  )}
                />
              ) : null}
              <span className="relative max-w-full">
                <PixelAvatar
                  look={lookOf(captain.info)}
                  mood={mood}
                  className={cn("size-9 max-w-full", !badge && !isActive && "opacity-55")}
                />
                <Badge badge={badge} className="-end-1 -bottom-0.5 size-4" />
              </span>
              <span
                className={cn(
                  "relative w-full truncate text-center text-xs",
                  badge || isActive ? "text-sidebar-foreground" : "text-sidebar-muted-foreground",
                )}
                dir="auto"
              >
                {captain.name}
              </span>
            </ThreadHoverCardTrigger>
          );
        })}
      </div>
      {/* The plus is level with the faces of the first row, the chevron with their names. */}
      <div className="flex shrink-0 flex-col pt-3.5" style={{ width: BUTTONS_WIDTH }}>
        <button
          type="button"
          aria-label="New captain"
          className={cn(button, "h-6")}
          onClick={() => setDialog("new")}
        >
          <PlusIcon className="size-3.5" />
        </button>
        {ranked.length > SHOWN ? (
          <button
            type="button"
            aria-expanded={showAll}
            aria-label={showAll ? "Show fewer captains" : `Show all ${ranked.length} captains`}
            className={cn(button, "mt-2 h-5")}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? (
              <ChevronUpIcon className="size-3.5" />
            ) : (
              <ChevronDownIcon className="size-3.5" />
            )}
          </button>
        ) : null}
      </div>
      {dialog !== null ? (
        <CaptainDialog
          captain={dialog === "new" ? null : dialog}
          usedFaces={props.allCaptains.map((captain) => captain.info.face)}
          threads={props.threads}
          onClose={() => setDialog(null)}
          onCreated={props.onOpen}
        />
      ) : null}
    </section>
  );
}

// ---- pill

/** The same captains, small, in the search row. Takes you back to the panel. */
export function CaptainPill(props: {
  readonly captains: ReadonlyArray<Captain>;
  readonly onClick: () => void;
}) {
  const shown = useRankedCaptains(props.captains).slice(0, SHOWN);
  if (shown.length === 0) return null;
  return (
    <button
      type="button"
      aria-label="Back to captains"
      data-captains-pill
      onClick={props.onClick}
      className="flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-sidebar-row-hover px-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {shown.map(({ captain, badge, mood }) => (
        <span key={captain.key} className="relative">
          <PixelAvatar
            look={lookOf(captain.info)}
            mood={mood}
            className={cn("size-4.5", !badge && "opacity-55")}
          />
          <Badge badge={badge} className="-end-1 -bottom-1 size-3" />
        </span>
      ))}
    </button>
  );
}

// ---- faces beside groups and threads

type FaceEntry = Pick<Captain, "key" | "name" | "info"> & { readonly ref: ScopedThreadRef };
interface FacesValue {
  readonly entries: ReadonlyArray<FaceEntry>;
  readonly open: (ref: ScopedThreadRef) => void;
}
const FacesContext = createContext<FacesValue>({ entries: [], open: () => {} });

export function CaptainFacesProvider(props: {
  readonly captains: ReadonlyArray<Captain>;
  readonly onOpen: (ref: ScopedThreadRef) => void;
  readonly children: ReactNode;
}) {
  // Every row reads this, so it changes only when a face or an assignment does.
  const signature = JSON.stringify(
    props.captains.map(({ key, name, info, thread }) => ({ key, name, info, ref: refOf(thread) })),
  );
  const onOpenRef = useRef(props.onOpen);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the context value stable while the handler changes
  useEffect(() => {
    onOpenRef.current = props.onOpen;
  });
  const value = useMemo<FacesValue>(
    () => ({
      entries: JSON.parse(signature) as FaceEntry[],
      open: (ref) => onOpenRef.current(ref),
    }),
    [signature],
  );
  return <FacesContext value={value}>{props.children}</FacesContext>;
}

/** The colors of the captains that look after the whole group, for its rail and heading line. */
export function useGroupAccent(groupId: string | undefined): CSSProperties | undefined {
  const { entries } = use(FacesContext);
  if (groupId === undefined) return undefined;
  const [first, second] = entries.filter(({ info }) =>
    info.targets.some((target) => target.kind === "group" && target.id === groupId),
  );
  if (!first) return undefined;
  return {
    "--captain-hue": LOOK_COLORS[first.info.color],
    "--captain-hue-end": LOOK_COLORS[(second ?? first).info.color],
  } as CSSProperties;
}

/** A hairline under a group's heading that meets the rail below it. Nothing without a captain. */
export function CaptainGroupLine({ groupId }: { readonly groupId: string }) {
  const accent = useGroupAccent(groupId);
  return accent ? <span aria-hidden data-captain-line style={accent} /> : null;
}

/** Give `groupId` for a group heading, or `thread` for a row. "All" shows no face: it says nothing here. */
export function CaptainFaces(props: {
  readonly groupId?: string;
  readonly thread?: Thread;
  /** The row sits under its group's heading. A captain of the group shows there, not here too. */
  readonly underHeading?: boolean;
}) {
  const { entries, open } = use(FacesContext);
  const { groupId, thread, underHeading } = props;
  const mine = entries.filter(({ info }) => {
    if (underHeading && thread && looksAfterGroupOf(info, thread)) return false;
    return info.targets.some((target) =>
      target.kind === "group"
        ? target.id === (groupId ?? thread?.group?.id)
        : target.kind === "thread" && thread !== undefined && covers(target, thread),
    );
  });
  if (mine.length === 0) return null;
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      {mine.slice(0, 3).map((entry) => (
        <SharedTooltipTrigger
          key={entry.key}
          label={`Looked after by ${entry.name}`}
          render={
            // A span: headings are buttons themselves, and buttons cannot nest.
            <span
              data-captain-face
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                open(entry.ref);
              }}
              className="flex cursor-pointer rounded-sm opacity-80 hover:opacity-100"
            />
          }
        >
          <PixelAvatar look={lookOf(entry.info)} className="size-4" />
        </SharedTooltipTrigger>
      ))}
    </span>
  );
}
