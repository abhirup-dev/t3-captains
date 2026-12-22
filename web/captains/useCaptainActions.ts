import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  type AtomCommandResult,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  ModelSelection,
  ProjectId,
  RuntimeMode,
  ThreadId,
} from "@t3tools/contracts";
import { useMessages } from "gt-react";

import { newMessageId, newThreadId } from "../../lib/utils";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { stackedThreadToast, toastManager } from "../ui/toast";
import type { Captain } from "./Captains";
import { type CaptainInfo, CAPTAINS_GROUP, nameOf, tagChanges, titleOf } from "./model";

export interface NewCaptain {
  readonly name: string;
  readonly info: CaptainInfo;
  /** Its job in the user's words. Can be empty. */
  readonly brief: string;
  /** The groups and threads it takes over, one line each for its first message. */
  readonly looksAfter: ReadonlyArray<string>;
  readonly environmentId: EnvironmentId;
  /** Null gives the captain a folder of its own. */
  readonly projectId: ProjectId | null;
  readonly modelSelection: ModelSelection;
  readonly runtimeMode: RuntimeMode;
}

const QUIET = { reportFailure: false } as const;

const firstMessage = ({ name, brief, looksAfter }: NewCaptain) =>
  [
    looksAfter.length > 0
      ? `Follow the t3-captains skill. You are the captain "${name}".`
      : `You are a captain, called "${name}".`,
    brief ? `Your job: ${brief}` : null,
    looksAfter.length > 0
      ? `The user has asked you to take over:\n${looksAfter.map((line) => `- ${line}`).join("\n")}`
      : null,
    "Wait for further instructions.",
  ]
    .filter((line) => line !== null)
    .join("\n\n");

export function useCaptainActions() {
  const m = useMessages();
  const setTag = useOrchestrationCommand(threadEnvironment.setTag, QUIET);
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, QUIET);
  const setAutoSettle = useOrchestrationCommand(threadEnvironment.setAutoSettle, QUIET);
  const updateMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, QUIET);
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, QUIET);
  const pin = useOrchestrationCommand(threadEnvironment.pin, QUIET);
  const unpin = useOrchestrationCommand(threadEnvironment.unpin, QUIET);
  const openScratch = useAtomCommand(projectEnvironment.openScratch, QUIET);

  /** True when the command landed; a failure shows a toast. */
  const landed = (title: string, result: AtomCommandResult<unknown, unknown>): boolean => {
    if (result._tag === "Success") return true;
    if (!isAtomCommandInterrupted(result)) {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title,
          description:
            thrownErrorMessage(squashAtomCommandFailure(result), m) ??
            "Check the connection to that machine and try again.",
        }),
      );
    }
    return false;
  };

  const writeInfo = async (
    thread: Pick<EnvironmentThreadShell, "environmentId" | "id" | "tags">,
    info: CaptainInfo | null,
  ) => {
    // One at a time, in the order the model gives: additions first.
    for (const change of tagChanges(thread.tags, info)) {
      const result = await setTag({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, ...change },
      });
      if (!landed("Could not save the captain", result)) return false;
    }
    return true;
  };

  const create = async (input: NewCaptain): Promise<ThreadId | null> => {
    const { environmentId, modelSelection, runtimeMode } = input;
    const failed = "Could not create the captain";
    let { projectId } = input;
    if (projectId === null) {
      const scratch = await openScratch({ environmentId, input: {} });
      if (scratch._tag === "Failure") {
        landed(failed, scratch);
        return null;
      }
      projectId = scratch.value.id;
    }
    const threadId = newThreadId();
    const started = await startTurn({
      environmentId,
      input: {
        threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          text: firstMessage(input),
          attachments: [],
        },
        modelSelection,
        runtimeMode,
        interactionMode: "default",
        bootstrap: {
          createThread: {
            projectId,
            title: titleOf(input.name),
            modelSelection,
            runtimeMode,
            interactionMode: "default",
            branch: null,
            worktreePath: null,
            createdAt: new Date().toISOString(),
            group: CAPTAINS_GROUP,
          },
        },
      },
    });
    if (!landed(failed, started)) return null;
    // The thread exists from here on, so open it even when a later step fails and says so.
    await writeInfo({ environmentId, id: threadId, tags: [] }, input.info);
    landed("Could not pin the captain", await pin({ environmentId, input: { threadId } }));
    landed(
      "The captain may settle when idle",
      await setAutoSettle({ environmentId, input: { threadId, enabled: false } }),
    );
    return threadId;
  };

  const edit = async ({ thread }: Captain, name: string, info: CaptainInfo): Promise<boolean> => {
    const title = titleOf(name);
    if (title !== thread.title) {
      const renamed = await updateMetadata({
        environmentId: thread.environmentId,
        input: { threadId: thread.id, title },
      });
      if (!landed("Could not rename the captain", renamed)) return false;
    }
    return writeInfo(thread, info);
  };

  /** Turns a captain back into an ordinary thread. Nothing is deleted. */
  const retire = async ({ thread }: Captain) => {
    const { environmentId } = thread;
    const input = { threadId: thread.id };
    const failed = "Could not turn the captain back into a thread";
    const steps = [
      () => updateMetadata({ environmentId, input: { ...input, title: nameOf(thread.title) } }),
      ...(thread.group?.id === CAPTAINS_GROUP.id
        ? [() => setGroup({ environmentId, input: { ...input, group: null } })]
        : []),
      () => unpin({ environmentId, input }),
      () => setAutoSettle({ environmentId, input: { ...input, enabled: true } }),
    ];
    for (const step of steps) if (!landed(failed, await step())) return;
    await writeInfo(thread, null);
  };

  return { create, edit, retire };
}
