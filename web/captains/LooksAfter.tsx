/*
 * Captains in the thread details card. "Looks after" lists what a captain is assigned, as a small
 * version of the sidebar. "Captains" lists who looks after the open thread.
 */
import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";
import { useProject, useQuietThreadShells, useThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { ThreadDetailsControl } from "../chat/ThreadDetailsControl";
import { ThreadDetailsSection } from "../chat/ThreadDetailsSection";
import { ProjectFavicon } from "../ProjectFavicon";
import { TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { Button } from "../ui/button";
import { byUrgency, captainsOf, NEEDS_YOU_RANK, threadStatusOf } from "./Captains";
import {
  type CaptainInfo,
  covers,
  looksAfter,
  looksAfterGroupOf,
  nameOf,
  readCaptain,
} from "./model";
import { PixelAvatar } from "./PixelAvatar";

type Status = ReturnType<typeof threadStatusOf>;

const isSameThread = (a: EnvironmentThreadShell, b: EnvironmentThreadShell) =>
  a.id === b.id && a.environmentId === b.environmentId;

const keyOf = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

export function LooksAfter(props: { threadRef: ScopedThreadRef; compact: boolean }) {
  const thread = useThreadShell(props.threadRef);
  const info = thread ? readCaptain(thread) : null;
  if (!thread || !info || info.targets.length === 0) return null;
  return (
    <LooksAfterSection
      // Each captain, and each card size, starts at its own default.
      key={`${keyOf(thread)}:${props.compact}`}
      captain={thread}
      info={info}
      compact={props.compact}
    />
  );
}

function LooksAfterSection(props: {
  captain: EnvironmentThreadShell;
  info: CaptainInfo;
  compact: boolean;
}) {
  const { captain, info, compact } = props;
  const gt = useGT();
  const openThread = useOpenThread();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const shells = useQuietThreadShells(false);
  const [open, setOpen] = useState(!compact);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());

  const statuses = shells
    .filter((thread) => thread.archivedAt === null && !isSameThread(thread, captain))
    .map((thread) => threadStatusOf(gt, thread, visited))
    .toSorted(byUrgency);
  const everything = info.targets.some((target) => target.kind === "all");
  // Members are sorted, so the first one speaks for its group.
  const rows = everything
    ? statuses
        .filter(({ badge }) => badge !== null)
        .map((status) => ({ group: null, members: [status], top: status }))
    : info.targets
        .flatMap((target) => {
          const members = statuses.filter(
            ({ thread }) =>
              covers(target, thread) &&
              // Its group's row already holds it.
              (target.kind === "group" || !looksAfterGroupOf(info, thread)),
          );
          const top = members[0];
          if (!top) return [];
          return [{ group: target.kind === "group" ? top.thread.group! : null, members, top }];
        })
        .toSorted((a, b) => byUrgency(a.top, b.top));

  const needYou = new Set(
    rows
      .flatMap(({ members }) => members)
      .filter(({ rank }) => rank <= NEEDS_YOU_RANK)
      .map(({ thread }) => keyOf(thread)),
  ).size;
  const summary = [
    everything ? "Everything" : String(rows.length),
    needYou > 0 ? `${needYou} ${needYou === 1 ? "needs" : "need"} you` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const toggleGroup = (id: string) =>
    setOpenGroups((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const threadRow = (status: Status) => (
    <Row
      lead={<ThreadIcon thread={status.thread} />}
      name={readCaptain(status.thread) ? nameOf(status.thread.title) : status.thread.title}
      status={status}
      onClick={() => openThread(status.thread)}
    />
  );

  const list = open ? (
    // The card ignores the height of anything with this marker when it decides whether it is short
    // of room, so what you expand yourself never collapses the section.
    <ul
      data-thread-details-task-list={compact ? "" : undefined}
      className="flex max-h-72 flex-col overflow-y-auto"
    >
      {rows.length === 0 ? (
        <li className="px-2.5 py-1 text-muted-foreground/60 text-xs">
          {everything ? "Nothing working or waiting for you" : "None of these are open"}
        </li>
      ) : null}
      {rows.map(({ group, members, top }) => {
        if (!group) return <li key={keyOf(top.thread)}>{threadRow(top)}</li>;
        const expanded = openGroups.has(group.id);
        return (
          <li key={`group:${group.id}`}>
            <Row
              lead={
                <span className="flex size-4 items-center justify-center">
                  <ChevronDownIcon
                    aria-hidden
                    className={cn("size-3 text-muted-foreground", !expanded && "-rotate-90")}
                  />
                </span>
              }
              name={group.name}
              // As in the sidebar: a collapsed group shows its most urgent status, else its count.
              status={expanded ? { ...top, badge: null } : top}
              count={members.length}
              expanded={expanded}
              onClick={() => toggleGroup(group.id)}
            />
            {expanded ? (
              <ul data-thread-details-task-list={compact ? undefined : ""}>
                {members.map((status) => (
                  <li
                    key={keyOf(status.thread)}
                    className={cn("group/member relative ps-6.5", status.badge === null && WEAK)}
                  >
                    <Rail />
                    {threadRow(status)}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  ) : null;

  const toggle = { "aria-expanded": open, onClick: () => setOpen(!open) };
  const summaryAndChevron = (
    <>
      <span
        className={cn(
          "text-2xs font-medium tabular-nums",
          needYou > 0 ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {summary}
      </span>
      <ChevronDownIcon
        aria-hidden
        className={cn("size-3 shrink-0 transition-transform", !open && "-rotate-90")}
      />
    </>
  );

  // Headed the way the card's Tasks section is, at both card sizes.
  return compact ? (
    <ThreadDetailsSection
      headingId="captain-looks-after"
      title="Looks after"
      showHeading={false}
      data-thread-details-compact-rows
    >
      <div>
        <button
          type="button"
          {...toggle}
          className="flex h-6 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 text-xs outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="min-w-0 flex-1 text-left text-muted-foreground">Looks after</span>
          {summaryAndChevron}
        </button>
        {list}
      </div>
    </ThreadDetailsSection>
  ) : (
    <ThreadDetailsSection
      headingId="captain-looks-after"
      title="Looks after"
      actions={
        <Button
          variant="ghost-muted"
          size="micro"
          aria-label={`${open ? "Collapse" : "Expand"} what it looks after: ${summary}`}
          {...toggle}
        >
          {summaryAndChevron}
        </Button>
      }
    >
      {/* A section with an empty last child hides itself, so a collapsed list keeps this one. */}
      <div>{list ?? <span hidden />}</div>
    </ThreadDetailsSection>
  );
}

/** Who looks after the open thread. Nothing for a thread no captain is assigned. */
export function LookedAfterBy(props: { threadRef: ScopedThreadRef; compact: boolean }) {
  const gt = useGT();
  const openThread = useOpenThread();
  const thread = useThreadShell(props.threadRef);
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const shells = useQuietThreadShells(false);
  if (!thread) return null;
  const captains = captainsOf(shells)
    .filter((captain) => !isSameThread(captain.thread, thread) && looksAfter(captain.info, thread))
    .map((captain) => ({ ...captain, ...threadStatusOf(gt, captain.thread, visited) }))
    .toSorted(byUrgency);
  if (captains.length === 0) return null;

  return props.compact ? (
    <ThreadDetailsSection
      headingId="thread-captains"
      title="Captains"
      showHeading={false}
      data-thread-details-compact-rows
    >
      <div className="flex h-6 min-w-0 items-center gap-1.5 px-2.5 text-xs">
        <span className="min-w-0 flex-1 text-muted-foreground">Captains</span>
        {captains.map((captain) => (
          <button
            key={captain.key}
            type="button"
            title={captain.name}
            aria-label={`Open ${captain.name}`}
            onClick={() => openThread(captain.thread)}
            className="flex cursor-pointer rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Face info={captain.info} />
          </button>
        ))}
      </div>
    </ThreadDetailsSection>
  ) : (
    <ThreadDetailsSection headingId="thread-captains" title="Captains">
      <div>
        <ul className="flex flex-col">
          {captains.map((captain) => (
            <li key={captain.key}>
              <Row
                lead={<Face info={captain.info} />}
                name={captain.name}
                status={captain}
                onClick={() => openThread(captain.thread)}
              />
            </li>
          ))}
        </ul>
      </div>
    </ThreadDetailsSection>
  );
}

// The sidebar's faint tier: a grouped thread that doesn't need you, until you point at it.
const WEAK =
  "[&_button]:text-foreground/40 [&_button:hover]:text-foreground/80 [&_[data-lead]]:opacity-45 [&_[data-lead]]:grayscale [&_button:hover_[data-lead]]:opacity-100 [&_button:hover_[data-lead]]:grayscale-0";

/** The sidebar's group rail: a hairline below the chevron with a dot per thread. */
function Rail() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-y-0 start-4.5">
      <span className="absolute top-0 h-full w-px bg-foreground/10 group-last/member:h-1/2" />
      <span className="absolute top-1/2 -start-[1.5px] size-1 -translate-y-1/2 rounded-full bg-foreground/25" />
    </span>
  );
}

function useOpenThread() {
  const navigate = useNavigate();
  return (thread: EnvironmentThreadShell) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
    });
}

function Face({ info }: { info: CaptainInfo }) {
  return <PixelAvatar look={{ name: info.face, color: info.color }} className="size-4 shrink-0" />;
}

/** A captain's face, the project's icon, or the sidebar's "..." for no project. */
function ThreadIcon({ thread }: { thread: EnvironmentThreadShell }) {
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  const captain = readCaptain(thread);
  if (captain) return <Face info={captain} />;
  return project && !project.isScratch ? (
    <ProjectFavicon project={project} className="size-4 shrink-0" />
  ) : (
    <span aria-hidden className="w-4 shrink-0 text-center text-muted-foreground text-xs">
      ...
    </span>
  );
}

// The card's own row: a 16px lead, the name, then one slot at the right edge, kept when empty.
function Row(props: {
  lead: ReactNode;
  name: string;
  status: Pick<Status, "badge" | "rank">;
  count?: number;
  expanded?: boolean;
  onClick: () => void;
}) {
  const { badge, rank } = props.status;
  return (
    <ThreadDetailsControl
      panel
      part="row"
      aria-expanded={props.expanded}
      title={props.name}
      onClick={props.onClick}
      className={rank <= NEEDS_YOU_RANK ? "text-foreground" : undefined}
    >
      <span data-lead className="flex shrink-0">
        {props.lead}
      </span>
      <span dir="auto" className="min-w-0 flex-1 truncate">
        {props.name}
      </span>
      <span
        className={cn(
          "flex min-w-4 shrink-0 items-center justify-center text-muted-foreground text-xs tabular-nums",
          badge?.className,
        )}
      >
        {badge ? (
          <>
            <TopStatusIcon icon={badge.icon} className="size-3.5 translate-y-0" />
            <span className="sr-only">{badge.label}</span>
          </>
        ) : (
          props.count
        )}
      </span>
    </ThreadDetailsControl>
  );
}
