import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  clampManagedRuntimeMode,
  type EnvironmentId,
  type ModelSelection,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createModelSelection } from "@t3tools/shared/model";
import { CheckIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { getCustomModelOptionsByInstance } from "../../modelSelection";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useProjects } from "../../state/entities";
import { useManagedPolicy } from "../../state/managedPolicy";
import { localEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { providersIgnoringCheckedAtAtom } from "../../state/server";
import { ProviderModelPicker } from "../chat/ProviderModelPicker";
import { TraitsPicker } from "../chat/TraitsPicker";
import { ThreadGroupIcon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { type Captain, describeTargets } from "./Captains";
import { captainDefaultModel, startModel } from "./defaultModel";
import {
  CAPTAINS_GROUP,
  COLORS,
  covers,
  type Face,
  FACES,
  MAX_JOB,
  nameOf,
  readCaptain,
  type Target,
  targetTag,
  threadTarget,
} from "./model";
import { type CaptainLook, PixelAvatar } from "./PixelAvatar";
import { LOOK_COLORS, SPRITES } from "./sprites";
import { useCaptainActions } from "./useCaptainActions";

type Thread = EnvironmentThreadShell;
const NO_PROJECT = "none";

function Field(props: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={props.htmlFor}>{props.label}</Label>
      {props.children}
    </div>
  );
}

function LookPicker(props: { look: CaptainLook; onChange: (look: CaptainLook) => void }) {
  const { look, onChange } = props;
  return (
    <div className="flex items-center gap-4">
      <PixelAvatar look={look} mood="awake" className="size-18" />
      <div className="grid min-w-0 gap-2.5">
        <div role="group" aria-label="Character" className="flex flex-wrap gap-0.5">
          {FACES.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={SPRITES.find((sprite) => sprite.icon === name)?.label ?? name}
              aria-pressed={look.name === name}
              onClick={() => onChange({ ...look, name })}
              className="cursor-pointer rounded-md p-1 hover:bg-accent aria-pressed:bg-accent"
            >
              <PixelAvatar look={{ name, color: look.color }} className="size-6" />
            </button>
          ))}
        </div>
        <div role="group" aria-label="Color" className="flex flex-wrap gap-1 px-1">
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={color}
              aria-pressed={look.color === color}
              onClick={() => onChange({ ...look, color })}
              className="size-4.5 cursor-pointer rounded-full border border-transparent p-0.5 aria-pressed:border-foreground"
            >
              <span
                className="block size-full rounded-full"
                style={{ backgroundColor: LOOK_COLORS[color] }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

interface Choice {
  readonly tag: string;
  readonly target: Target;
  readonly label: string;
  readonly icon: ReactNode;
  readonly hint: string;
}

/** Groups first, then threads outside groups. Chosen threads inside a group stay listed. */
function choicesOf(threads: ReadonlyArray<Thread>, chosen: ReadonlyArray<Target>): Choice[] {
  const groups = new Map<string, { group: NonNullable<Thread["group"]>; count: number }>();
  const single: Choice[] = [];
  const open = threads.filter(
    (thread) => thread.archivedAt === null && readCaptain(thread.tags) === null,
  );
  for (const thread of open) {
    const { group } = thread;
    if (group && group.id !== CAPTAINS_GROUP.id) {
      const found = groups.get(group.id);
      groups.set(group.id, { group, count: (found?.count ?? 0) + 1 });
    }
    const target = threadTarget(thread);
    const isChosen = chosen.some((item) => item.kind === "thread" && covers(item, thread));
    if (isChosen || (!group && thread.settledOverride !== "settled"))
      single.push({
        tag: targetTag(target),
        target,
        label: thread.title,
        icon: null,
        hint: group ? group.name : "",
      });
  }
  const everything: Choice = {
    tag: targetTag({ kind: "all" }),
    target: { kind: "all" },
    label: "Everything",
    icon: null,
    hint: "all threads, also new ones",
  };
  return [
    everything,
    ...[...groups.values()]
      .toSorted((a, b) => a.group.name.localeCompare(b.group.name))
      .map(({ group, count }): Choice => {
        const target: Target = { kind: "group", id: group.id };
        return {
          tag: targetTag(target),
          target,
          label: group.name,
          icon: group.icon ? <ThreadGroupIcon icon={group.icon} className="size-4" /> : null,
          hint: `group of ${count}`,
        };
      }),
    ...single,
  ];
}

function TargetPicker(props: {
  threads: ReadonlyArray<Thread>;
  value: ReadonlyArray<Target>;
  onChange: (value: ReadonlyArray<Target>) => void;
}) {
  const { value, onChange } = props;
  const [query, setQuery] = useState("");
  // The order is fixed while the pop-up is open, so a click never moves the list.
  const [chosenFirst] = useState(() => new Set(value.map(targetTag)));
  const chosen = new Set(value.map(targetTag));
  const wanted = query.trim().toLowerCase();
  const choices = choicesOf(props.threads, value)
    .filter((choice) => `${choice.label} ${choice.hint}`.toLowerCase().includes(wanted))
    .toSorted((a, b) => Number(chosenFirst.has(b.tag)) - Number(chosenFirst.has(a.tag)));
  return (
    <div className="grid gap-1.5">
      <Input
        aria-label="Find a group or thread"
        placeholder="Find a group or thread"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="max-h-52 overflow-y-auto rounded-lg border border-border/60 p-1">
        {choices.map((choice) => {
          const isChosen = chosen.has(choice.tag);
          return (
            <button
              key={choice.tag}
              type="button"
              role="checkbox"
              aria-checked={isChosen}
              onClick={() =>
                onChange(
                  isChosen
                    ? value.filter((target) => targetTag(target) !== choice.tag)
                    : [...value, choice.target],
                )
              }
              className="flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
            >
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded border border-input",
                  isChosen && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {isChosen ? <CheckIcon className="size-3" /> : null}
              </span>
              {choice.icon}
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {choice.label}
              </span>
              <span className="max-w-[40%] shrink-0 truncate text-muted-foreground text-xs">
                {choice.hint}
              </span>
            </button>
          );
        })}
        {choices.length === 0 ? (
          <p className="p-2 text-muted-foreground text-xs">Nothing matches.</p>
        ) : null}
      </div>
    </div>
  );
}

/** Creates a captain, or edits `captain`: its look, name, subtitle and what it looks after. */
export function CaptainDialog(props: {
  readonly captain: Captain | null;
  readonly usedFaces: ReadonlyArray<Face>;
  readonly threads: ReadonlyArray<Thread>;
  readonly onClose: () => void;
  readonly onCreated: (ref: ScopedThreadRef) => void;
}) {
  const { captain } = props;
  const { create, edit } = useCaptainActions();
  const [look, setLook] = useState<CaptainLook>(() =>
    captain
      ? { name: captain.info.face, color: captain.info.color }
      : {
          name: FACES.find((face) => !props.usedFaces.includes(face)) ?? "bot",
          color: COLORS[(props.usedFaces.length * 5) % (COLORS.length - 1)]!,
        },
  );
  const [name, setName] = useState(captain?.name ?? "");
  const [job, setJob] = useState(captain?.info.job ?? "");
  const [targets, setTargets] = useState<ReadonlyArray<Target>>(captain?.info.targets ?? []);
  const [brief, setBrief] = useState("");
  const [projectId, setProjectId] = useState(NO_PROJECT);
  const [picked, setPicked] = useState<ModelSelection | null>(null);
  const [busy, setBusy] = useState(false);

  // New captains start on this machine, where the t3-captains command is.
  // The app may reach it as a background service, which is not the "primary" environment.
  const environmentId = useAtomValue(localEnvironmentIdAtom) ?? ("" as EnvironmentId);
  const { scratchWorkspaceRootFor } = useScratchProject();
  const canSkipProject = scratchWorkspaceRootFor(environmentId) !== null;
  const projects = useProjects().filter(
    (project) =>
      project.environmentId === environmentId && !project.isScratch && project.archivedAt == null,
  );
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;
  const settings = useEnvironmentSettings(environmentId);
  const providers = useAtomValue(providersIgnoringCheckedAtAtom(environmentId));
  const policy = useManagedPolicy(environmentId);
  const entries = providerInstanceEntriesFor(providers, settings, project?.id ?? null);
  const selection = picked ?? captainDefaultModel(settings, project, entries);
  const activeEntry = entries.find((entry) => entry.instanceId === selection?.instanceId);

  const cleanName = nameOf(name).slice(0, 80);
  const ready =
    !busy &&
    cleanName !== "" &&
    (captain !== null || (selection !== null && (project !== null || canSkipProject)));

  const submit = async () => {
    if (!ready) return;
    const info = { face: look.name, color: look.color, job, targets };
    setBusy(true);
    if (captain) {
      if (await edit(captain, cleanName, info)) props.onClose();
      else setBusy(false);
      return;
    }
    if (!selection) return;
    const threadId = await create({
      name: cleanName,
      info,
      brief: brief.trim(),
      looksAfter: describeTargets(targets, props.threads).map(({ line }) => line),
      environmentId,
      projectId: project?.id ?? null,
      modelSelection: selection,
      runtimeMode:
        clampManagedRuntimeMode(policy, settings.defaultRuntimeMode) ?? settings.defaultRuntimeMode,
    });
    if (threadId === null) {
      setBusy(false);
      return;
    }
    props.onClose();
    props.onCreated(scopeThreadRef(environmentId, threadId));
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) props.onClose();
      }}
    >
      <DialogPopup className="sm:max-w-lg">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{captain ? "Edit captain" : "New captain"}</DialogTitle>
            {captain ? null : (
              <DialogDescription>
                A long-lived thread that looks after your groups and threads.
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogPanel>
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              <LookPicker look={look} onChange={setLook} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" htmlFor="captain-name">
                  <Input
                    id="captain-name"
                    dir="auto"
                    autoFocus
                    maxLength={80}
                    placeholder="genai"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
                <Field label="Subtitle" htmlFor="captain-job">
                  <Input
                    id="captain-job"
                    dir="auto"
                    maxLength={MAX_JOB}
                    placeholder="Keeps the GenAI work moving"
                    value={job}
                    onChange={(event) => setJob(event.target.value)}
                  />
                </Field>
              </div>
              <Field label="Looks after">
                <TargetPicker threads={props.threads} value={targets} onChange={setTargets} />
              </Field>
              {captain ? null : (
                <>
                  <Field label="Job (optional)" htmlFor="captain-brief">
                    <Textarea
                      id="captain-brief"
                      dir="auto"
                      rows={3}
                      placeholder="What this captain owns, and what good looks like."
                      value={brief}
                      onChange={(event) => setBrief(event.target.value)}
                    />
                  </Field>
                  <div className="grid gap-4">
                    <Field label="Project" htmlFor="captain-project">
                      <Select
                        value={project?.id ?? NO_PROJECT}
                        onValueChange={(next) => setProjectId(next ?? NO_PROJECT)}
                      >
                        <SelectTrigger id="captain-project">
                          <SelectValue>{project?.title ?? "No project, own folder"}</SelectValue>
                        </SelectTrigger>
                        <SelectPopup>
                          <SelectItem value={NO_PROJECT} disabled={!canSkipProject}>
                            No project, own folder
                          </SelectItem>
                          {projects.map((candidate) => (
                            <SelectItem key={candidate.id} value={candidate.id}>
                              {candidate.title}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                    </Field>
                    <Field label="Model">
                      {selection ? (
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <ProviderModelPicker
                            environmentId={environmentId}
                            disabled={busy}
                            activeInstanceId={selection.instanceId}
                            model={selection.model}
                            lockedProvider={null}
                            instanceEntries={entries}
                            modelOptionsByInstance={getCustomModelOptionsByInstance(
                              settings,
                              providers,
                              selection.instanceId,
                              selection.model,
                            )}
                            isComposerOwned={false}
                            onInstanceModelChange={(instanceId, model) =>
                              setPicked(startModel(selection, instanceId, model))
                            }
                          />
                          {activeEntry ? (
                            <TraitsPicker
                              provider={activeEntry.driverKind}
                              instanceId={activeEntry.instanceId}
                              models={activeEntry.models}
                              model={selection.model}
                              modelOptions={selection.options ?? []}
                              closeOnClick={false}
                              allowPromptInjectedEffort={false}
                              onModelOptionsChange={(options) =>
                                setPicked(
                                  createModelSelection(
                                    selection.instanceId,
                                    selection.model,
                                    options,
                                  ),
                                )
                              }
                            />
                          ) : null}
                        </div>
                      ) : (
                        <p className="text-destructive text-sm">No signed-in agent here.</p>
                      )}
                    </Field>
                  </div>
                </>
              )}
            </fieldset>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={props.onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready}>
              {busy ? "Working…" : captain ? "Save" : "Create captain"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
