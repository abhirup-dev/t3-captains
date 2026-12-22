/*
 * "Looks after" in the thread details card: on a captain's thread, a shortcut to every group and
 * thread it is assigned, the one that most needs a look first.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { useQuietThreadShells, useThreadShell } from "../../state/entities";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useUiStateStore } from "../../uiStateStore";
import { ThreadDetailsControl } from "../chat/ThreadDetailsControl";
import { ThreadDetailsSection } from "../chat/ThreadDetailsSection";
import { THREAD_DETAILS_PANEL_LABEL_CLASS } from "../chat/threadDetailsPanelStyles";
import { ThreadGroupIcon } from "../ProjectFavicon";
import { TopStatusIcon } from "../sidebar/SidebarThreadRow";
import { byUrgency, NEEDS_YOU_RANK, threadStatusOf } from "./Captains";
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
          className="flex h-6 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="flex-1 text-left">Looks after</span>
          <span className={cn("tabular-nums", needYou > 0 && "text-foreground")}>{summary}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3 shrink-0 transition-transform", !open && "-rotate-90")}
          />
        </button>
        {open ? (
          // The card ignores the height of anything with this marker when it decides whether it is
          // short of room, so what you expand yourself never collapses the section.
          <ul
            data-thread-details-task-list={props.compact ? "" : undefined}
            className="mt-1 flex max-h-64 flex-col overflow-y-auto"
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
                    icon={<ThreadGroupIcon icon={group.icon} className="size-3.5 shrink-0" />}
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

function Row(props: {
  name: string;
  status: Status;
  icon?: React.ReactNode;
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
      className={cn("w-full gap-1.5", props.nested && "ps-6")}
    >
      {props.icon}
      <span
        dir="auto"
        className={cn(
          THREAD_DETAILS_PANEL_LABEL_CLASS,
          "min-w-0 flex-1 truncate text-left",
          badge === null && "text-muted-foreground",
        )}
      >
        {props.name}
      </span>
      {badge ? (
        <span className={cn("flex shrink-0", badge.className)}>
          <TopStatusIcon icon={badge.icon} className="size-3.5" />
          <span className="sr-only">{badge.label}</span>
        </span>
      ) : null}
      {props.count === undefined ? null : (
        <>
          <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{props.count}</span>
          <ChevronDownIcon
            aria-hidden
            className={cn("size-3 shrink-0 transition-transform", !props.expanded && "-rotate-90")}
          />
        </>
      )}
    </ThreadDetailsControl>
  );
}
