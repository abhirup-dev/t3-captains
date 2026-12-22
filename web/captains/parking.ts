/*
 * When you settle or snooze the last thread a captain still looks after, this asks whether the
 * captain should go too. Only your own settling and snoozing counts, not an agent's or T3's.
 */
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { isListedThreadLineage, type ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useReducer, useRef } from "react";

import { stackedThreadToast, toastManager } from "../ui/toast";
import { type Captain, isCaptainThread, isParkedCaptain } from "./Captains";
import { looksAfter } from "./model";

/** How long the question stays, and how long a settled thread may take to show as settled. */
const OFFER_MS = 15_000;
const ARRIVAL_MS = 10_000;

type Listener = (thread: ScopedThreadRef, snoozedUntil: string | null) => void;
const listeners = new Set<Listener>();

/** Call after the user settled a thread (null) or snoozed it until a time. */
export const noteThreadParked: Listener = (thread, snoozedUntil) => {
  for (const listener of listeners) listener(thread, snoozedUntil);
};

const keyOf = (thread: EnvironmentThreadShell) =>
  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));

export function useCaptainParkingOffer(
  captains: ReadonlyArray<Captain>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
  park: {
    readonly settle: (captain: ScopedThreadRef) => void;
    readonly snooze: (captain: ScopedThreadRef, snoozedUntil: string) => void;
  },
) {
  const parked = useRef(new Map<string, { snoozedUntil: string | null; at: number }>());
  const offers = useRef(new Map<string, ReturnType<typeof toastManager.add>>());
  // The thread can show as settled before the request that settled it returns.
  const [, look] = useReducer((count: number) => count + 1, 0);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the thread actions
  useEffect(() => {
    const listener: Listener = (thread, snoozedUntil) => {
      parked.current.set(scopedThreadKey(thread), { snoozedUntil, at: Date.now() });
      look();
    };
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- answers the thread list as the server changes it
  useEffect(() => {
    if (parked.current.size === 0 && offers.current.size === 0) return;
    const now = new Date().toISOString();
    for (const captain of captains) {
      const crew = threads.filter(
        (thread) =>
          thread.archivedAt === null &&
          isListedThreadLineage(thread.lineage) &&
          !isCaptainThread(thread) &&
          looksAfter(captain.info, thread),
      );
      const free =
        crew.every((thread) => isParkedCaptain(thread, now)) &&
        !isParkedCaptain(captain.thread, now);
      const offer = offers.current.get(captain.key);
      if (offer !== undefined) {
        // Undo, a new thread, or the captain left some other way: the question is moot.
        if (!free) toastManager.close(offer);
        continue;
      }
      const last = crew.flatMap((thread) => parked.current.get(keyOf(thread)) ?? []).at(-1);
      if (!free || !last) continue;
      const { snoozedUntil } = last;
      const ref = scopeThreadRef(captain.thread.environmentId, captain.thread.id);
      const id = toastManager.add({
        ...stackedThreadToast({
          type: "info",
          title:
            snoozedUntil === null
              ? `Do you want to settle ${captain.name} too?`
              : `Do you want to snooze ${captain.name} too?`,
          description: "This captain has nothing else to look after right now.",
          timeout: OFFER_MS,
          actionProps: {
            children: snoozedUntil === null ? "Settle captain" : "Snooze captain",
            onClick: () => {
              toastManager.close(id);
              if (snoozedUntil === null) park.settle(ref);
              else park.snooze(ref, snoozedUntil);
            },
          },
        }),
        onRemove: () => void offers.current.delete(captain.key),
      });
      offers.current.set(captain.key, id);
    }
    for (const thread of threads)
      if (isParkedCaptain(thread, now)) parked.current.delete(keyOf(thread));
    for (const [key, { at }] of parked.current)
      if (Date.now() - at > ARRIVAL_MS) parked.current.delete(key);
  });
}
