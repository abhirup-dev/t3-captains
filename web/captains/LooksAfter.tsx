/*
 * "Looks after" in the thread details card: on a captain's thread, a shortcut to every group and
 * thread it is assigned, the one that most needs a look first.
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
import { ChevronDownIcon, SquareDashedIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";
import { useProject, useQuietThreadShells, useThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { ThreadDetailsControl } from "../chat/ThreadDetailsControl";
import { ThreadDetailsSection } from "../chat/ThreadDetailsSection";
import {
  THREAD_DETAILS_PANEL_CHEVRON_CLASS,
  THREAD_DETAILS_PANEL_ICON_CLASS,
} from "../chat/threadDetailsPanelStyles";
import { ProjectFavicon, ThreadGroupIcon } from "../ProjectFavicon";
import { TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { byUrgency, NEEDS_YOU_RANK, threadStatusOf } from "./Captains";
import { PixelAvatar } from "./PixelAvatar";
import { type CaptainInfo, covers, nameOf, readCaptain } from "./model";

type Status = ReturnType<typeof threadStatusOf>;

export function LooksAfter(props: { threadRef: ScopedThreadRef; compact: boolean }) {
  const thread = useThreadShell(props.threadRef);
  const info = thread ? readCaptain(thread.tags) : null;
  if (!thread || !info || info.targets.length === 0) return null;
  return (
    <LooksAfterSection
      // Each captain, and each card size, starts at its own default.
      key={`${thread.id}:${props.compact}`}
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
  const { captain, info } = props;
  const gt = useGT();
  const navigate = useNavigate();
  const visited = useUiStateStore((state) => state.threadLastVisitedAtById);
  const shells = useQuietThreadShells(false);
  const [open, setOpen] = useState(!props.compact);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());

  const statuses = shells
    .filter(
      (thread) =>
        thread.archivedAt === null &&
        !(thread.id === captain.id && thread.environmentId === captain.environmentId),
    )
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
          const members = statuses.filter(({ thread }) => covers(target, thread));
          const top = members[0];
          if (!top) return [];
          return [{ group: target.kind === "group" ? top.thread.group! : null, members, top }];
        })
        .toSorted((a, b) => byUrgency(a.top, b.top));

  const needYou = new Set(
    rows
      .flatMap(({ members }) => members)
      .filter(({ rank }) => rank <= NEEDS_YOU_RANK)
      .map(({ thread }) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
  ).size;
  const summary = [
    everything ? "Everything" : String(rows.length),
    needYou > 0 ? `${needYou} ${needYou === 1 ? "needs" : "need"} you` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const threadRow = (status: Status, nested: boolean) => (
    <Row
      key={status.thread.id}
      icon={<ThreadIcon thread={status.thread} />}
      name={readCaptain(status.thread.tags) ? nameOf(status.thread.title) : status.thread.title}
      status={status}
      nested={nested}
      onClick={() =>
        void navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(
            scopeThreadRef(status.thread.environmentId, status.thread.id),
          ),
        })
      }
    />
  );

  return (
    <ThreadDetailsSection headingId="captain-looks-after" title="Looks after" showHeading={false}>
      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex h-8 w-full min-w-0 cursor-pointer border border-transparent items-center gap-2 rounded-md px-2.5 text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="flex-1 text-left">Looks after</span>
          <span className={cn("tabular-nums", needYou > 0 && "text-foreground")}>{summary}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn(
              THREAD_DETAILS_PANEL_CHEVRON_CLASS,
              "transition-transform",
              !open && "-rotate-90",
            )}
          />
        </button>
        {open ? (
          // The card ignores the height of anything with this marker when it decides whether it is
          // short of room, so what you expand yourself never collapses the section.
          <ul
            data-thread-details-task-list={props.compact ? "" : undefined}
            className="flex max-h-64 flex-col overflow-y-auto"
          >
            {rows.length === 0 ? (
              <li className="px-2.5 py-1 text-muted-foreground/60 text-xs">
                {everything ? "Nothing working or waiting for you" : "None of these are open"}
              </li>
            ) : null}
            {rows.map(({ group, members, top }) =>
              group ? (
                <li key={`group:${group.id}`}>
                  <Row
                    name={group.name}
                    icon={
                      <ThreadGroupIcon
                        icon={group.icon}
                        className={THREAD_DETAILS_PANEL_ICON_CLASS}
                      />
                    }
                    status={top}
                    count={members.length}
                    expanded={openGroups.has(group.id)}
                    onClick={() =>
                      setOpenGroups((current) => {
                        const next = new Set(current);
                        if (!next.delete(group.id)) next.add(group.id);
                        return next;
                      })
                    }
                  />
                  {openGroups.has(group.id) ? (
                    <div data-thread-details-task-list={props.compact ? undefined : ""}>
                      {members.map((status) => threadRow(status, true))}
                    </div>
                  ) : null}
                </li>
              ) : (
                <li key={`${top.thread.environmentId}:${top.thread.id}`}>
                  {threadRow(top, false)}
                </li>
              ),
            )}
          </ul>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

/** The icon a thread has elsewhere in T3: a captain's face, its project's icon, or no project. */
function ThreadIcon({ thread }: { thread: EnvironmentThreadShell }) {
  const project = useProject(scopeProjectRef(thread.environmentId, thread.projectId));
  const captain = readCaptain(thread.tags);
  if (captain)
    return (
      <PixelAvatar
        look={{ name: captain.face, color: captain.color }}
        className="size-4 shrink-0"
      />
    );
  return project && !project.isScratch ? (
    <ProjectFavicon project={project} className="size-4 shrink-0" />
  ) : (
    <SquareDashedIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
  );
}

// The card's own row: icon, label, then one status slot at the right edge that is kept when empty.
function Row(props: {
  name: string;
  status: Status;
  icon: ReactNode;
  count?: number;
  expanded?: boolean;
  nested?: boolean;
  onClick: () => void;
}) {
  const { badge } = props.status;
  return (
    <ThreadDetailsControl
      panel
      part="row"
      aria-expanded={props.expanded}
      title={props.name}
      onClick={props.onClick}
      // A nested icon starts where its group's label does.
      className={props.nested ? "ps-9" : undefined}
    >
      {props.icon}
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <span
          dir="auto"
          className={cn("min-w-0 truncate", badge === null && "text-muted-foreground")}
        >
          {props.name}
        </span>
        {props.count === undefined ? null : (
          <span className="flex shrink-0 items-center gap-0.5 text-muted-foreground text-xs tabular-nums">
            {props.count}
            <ChevronDownIcon
              aria-hidden
              className={cn("size-3 transition-transform", !props.expanded && "-rotate-90")}
            />
          </span>
        )}
      </span>
      <span className={cn("flex size-4 shrink-0 items-center justify-center", badge?.className)}>
        {badge ? (
          <>
            <TopStatusIcon icon={badge.icon} className="size-3.5 translate-y-0" />
            <span className="sr-only">{badge.label}</span>
          </>
        ) : null}
      </span>
    </ThreadDetailsControl>
  );
}
