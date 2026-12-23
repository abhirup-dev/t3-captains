#!/usr/bin/env bun
/** t3-captains: AXI-style CLI (compact TOON output, errors on stdout, no prompts). */
import { homedir } from "node:os";

import {
  CAPTAINS_GROUP,
  type CaptainInfo,
  cleanJob,
  COLORS,
  covers,
  type Face,
  type Color,
  FACES,
  looksAfter,
  MAX_JOB,
  nameOf,
  readCaptain,
  shortEnv,
  shortId,
  tagChanges,
  type Target,
  targetTag,
  threadTarget,
  titleOf,
} from "./model";
import { CliError, type ShellThread, T3 } from "./t3";

import { memory, snapshot } from "./supervision";

const VERSION = "0.1.0";

const usage = (message: string, help: string) => new CliError(message, help, 2);

interface Command {
  readonly args: string;
  readonly about: string;
  readonly flags: Readonly<Record<string, string>>;
  readonly examples: ReadonlyArray<string>;
  readonly run: (args: string[], flags: Record<string, string>) => Promise<void>;
}

// ---- output

const cell = (value: string | number) => {
  const text = String(value);
  return text === "" || /[",\n]|^\s|\s$/u.test(text) ? JSON.stringify(text) : text;
};
const table = (name: string, fields: string[], rows: ReadonlyArray<ReadonlyArray<string | number>>) =>
  [`${name}[${rows.length}]{${fields.join(",")}}:`, ...rows.map((row) => `  ${row.map(cell).join(",")}`)].join("\n");
const help = (...lines: string[]) =>
  [`help[${lines.length}]:`, ...lines.map((line) => `  ${line}`)].join("\n");
const print = (...parts: string[]) => console.log(parts.join("\n"));

// ---- state

type CaptainThread = ShellThread & { readonly info: CaptainInfo };

class State {
  private constructor(
    readonly t3: T3,
    readonly threads: ReadonlyArray<ShellThread>,
    readonly captains: ReadonlyArray<CaptainThread>,
  ) {}

  static async load() {
    const t3 = new T3();
    const threads = await t3.threads();
    const captains = threads.flatMap((thread) => {
      const info = readCaptain(thread);
      return info ? [{ ...thread, info }] : [];
    });
    return new State(t3, threads, captains);
  }

  place(thread: ShellThread) {
    return { ...thread, environmentId: this.t3.environmentId };
  }

  /** The captain named by id or name; without one, the captain running this command. */
  captain(which: string | undefined): CaptainThread {
    const wanted = which ?? process.env.T3CODE_THREAD_ID;
    if (!wanted) throw usage("no captain given", "Add --to <captain>, or run this inside a captain's thread");
    const found = this.captains.filter(
      (captain) => captain.id === wanted || nameOf(captain.title).toLowerCase() === nameOf(wanted).toLowerCase(),
    );
    if (found.length > 1) throw usage(`${found.length} captains are called ${wanted}`, "Use the captain's id from `t3-captains`");
    if (found[0]) return found[0];
    throw new CliError(
      which ? `no captain called ${which}` : "this thread is not a captain",
      which ? "Run `t3-captains` to see your captains" : "Run `t3-captains promote --job \"<one line>\"` to make it one",
    );
  }

  groups() {
    const groups = new Map<string, { id: string; name: string; threads: ShellThread[] }>();
    for (const thread of this.threads) {
      if (!thread.group || thread.group.id === CAPTAINS_GROUP.id) continue;
      const group = groups.get(thread.group.id) ?? { ...thread.group, threads: [] };
      group.threads.push(thread);
      groups.set(thread.group.id, group);
    }
    return [...groups.values()].toSorted((a, b) => b.threads.length - a.threads.length);
  }

  /** Reads `all`, `group:<id>`, `thread:<id>` or `thread:<environment id>/<thread id>`. */
  target(raw: string, mustExist: boolean): Target {
    if (raw === "all") return { kind: "all" };
    const [kind, id] = [raw.slice(0, raw.indexOf(":")), raw.slice(raw.indexOf(":") + 1).trim()];
    if (kind === "group" && id) {
      const group = this.groups().find(
        (item) => item.id === id || item.name.toLowerCase() === id.toLowerCase(),
      );
      if (group) return { kind: "group", id: group.id };
      if (mustExist) throw new CliError(`no group ${id} on this machine`, "Run `t3-captains groups` for the ids");
      return { kind: "group", id };
    }
    if (kind === "thread" && id) {
      const slash = id.indexOf("/");
      if (slash > 0) return threadTarget({ environmentId: id.slice(0, slash), id: id.slice(slash + 1) });
      if (mustExist && !this.threads.some((thread) => thread.id === id))
        throw new CliError(
          `no thread ${id} on this machine`,
          "Find ids with your t3_thread_list tool. For another machine use thread:<environment id>/<thread id>",
        );
      return threadTarget({ environmentId: this.t3.environmentId, id });
    }
    throw usage(`cannot read "${raw}"`, "Use all, group:<id or name>, or thread:<id>");
  }

  describe(target: Target): [string, string, number | string] {
    if (target.kind === "all") return ["all", "Everything", this.threads.length];
    const members = this.threads.filter((thread) => covers(target, this.place(thread)));
    if (target.kind === "group")
      return [`group:${target.id}`, members[0]?.group?.name ?? "(no open threads here)", members.length];
    const here = target.env === shortEnv(this.t3.environmentId);
    return [
      `thread:${members[0]?.id ?? target.id}`,
      members[0]?.title ?? (here ? "(gone or archived)" : `(on machine ${target.env})`),
      members.length || (here ? 0 : "?"),
    ];
  }

  /** Threads a captain started land in its group. They are not captains, so they do not belong. */
  strays() {
    return this.threads.filter(
      (thread) => thread.group?.id === CAPTAINS_GROUP.id && !readCaptain(thread),
    );
  }

  save(thread: ShellThread, info: CaptainInfo | null) {
    return this.t3.setTags(thread.id, tagChanges(thread, info));
  }
}

const pick = <T extends string>(list: ReadonlyArray<T>, value: string | undefined, flag: string) => {
  if (value === undefined) return undefined;
  const found = list.find((item) => item === value);
  if (!found) throw usage(`unknown ${flag} ${value}`, `Use one of: ${list.join(", ")}`);
  return found;
};

function settings(flags: Record<string, string>) {
  const job = flags.job === undefined ? undefined : cleanJob(flags.job);
  if (flags.job !== undefined && flags.job.trim().length > MAX_JOB)
    throw usage(`--job is ${flags.job.trim().length} characters, the limit is ${MAX_JOB}`, "Shorten it; longer notes belong in the captain's own thread");
  if (flags.name !== undefined && nameOf(flags.name) === "") throw usage("--name is empty", "Give a readable name");
  return {
    face: pick<Face>(FACES, flags.face, "--face"),
    color: pick<Color>(COLORS, flags.color, "--color"),
    job,
  };
}

const rename = (thread: ShellThread, name: string) =>
  thread.title === titleOf(name) ? [] : [{ type: "thread.metadata.update", threadId: thread.id, title: titleOf(name) }];

// ---- commands

const LOOK_FLAGS = {
  name: "readable name",
  job: `one line on what it does, up to ${MAX_JOB} characters`,
  face: `one of ${FACES.join(" ")}`,
  color: `one of ${COLORS.join(" ")}`,
};

const COMMANDS: Record<string, Command> = {
  bearings: {
    args: "[captain]",
    about: "Local project snapshot and saved handoff as JSON. Older workers remain visible for pending decisions",
    flags: { since: "mark workers changed after this ISO timestamp" },
    examples: ["t3-captains bearings", "t3-captains bearings SDK --since 2026-01-01T00:00:00Z"],
    run: async (args, flags) => {
      const state = await State.load();
      const captain = state.captain(args[0]);
      const env = state.t3.environmentId;
      print(JSON.stringify({
        environmentId: env, captain: captain.id, job: captain.info.job,
        ...memory(env, captain.id).read(),
        assignments: captain.info.targets.map(target => state.describe(target)),
        localWorkers: snapshot(env, captain.info, state.threads, flags.since),
      }, null, 2));
    },
  },
  mode: {
    args: "[normal|quiet|afk]",
    about: "Read or set this captain’s reporting preference. Does not schedule work or grant permission",
    flags: {},
    examples: ["t3-captains mode quiet", "t3-captains mode normal"],
    run: async ([value]) => {
      const state = await State.load();
      const store = memory(state.t3.environmentId, state.captain(undefined).id);
      print("mode: " + (value === undefined ? store.read() : store.mode(value)).mode);
    },
  },
  stow: {
    args: "<checkpoint|->",
    about: "Replace this captain’s local handoff. Use - to read from stdin",
    flags: {},
    examples: ['t3-captains stow "Build approved, waiting for review"'],
    run: async ([text]) => {
      const state = await State.load();
      const store = memory(state.t3.environmentId, state.captain(undefined).id);
      print("saved: " + store.stow(text === "-" ? await Bun.stdin.text() : text).savedAt);
    },
  },
  list: {
    args: "",
    about: "Your captains and how much each looks after",
    flags: {},
    examples: ["t3-captains"],
    run: async () => {
      const state = await State.load();
      const head = [
        `bin: ${(process.argv[1] ?? "t3-captains").replace(homedir(), "~")}`,
        "description: Captains are long-lived T3 threads that look after your groups and threads",
      ];
      const me = state.captains.find((captain) => captain.id === process.env.T3CODE_THREAD_ID);
      if (me) head.push(`you: ${nameOf(me.title)}`);
      if (state.captains.length === 0)
        return print(...head, "captains: 0 captains on this machine",
          help("Run `t3-captains promote --thread <id> --job \"<one line>\"` to make a thread a captain"));
      const strays = state.strays();
      print(
        ...head,
        table("captains", ["id", "name", "job", "assigned", "threads"], state.captains.map((captain) => [
          captain.id,
          nameOf(captain.title),
          captain.info.job,
          captain.info.targets.length,
          state.threads.filter((thread) => !readCaptain(thread) && looksAfter(captain.info, state.place(thread))).length,
        ])),
        ...(strays.length
          ? [table("misplaced", ["id", "title"], strays.map((thread) => [thread.id, thread.title]))]
          : []),
        help(
          "Run `t3-captains view <name>` to see what one looks after",
          "Run `t3-captains assign group:<id> --to <name>` to give it more",
          ...(strays.length ? ["Run `t3-captains assign thread:<id>` to take a misplaced thread out of the Captains group"] : []),
        ),
      );
    },
  },
  view: {
    args: "[captain]",
    about: "One captain and everything it looks after. Without a name: the captain running this",
    flags: {},
    examples: ["t3-captains view", "t3-captains view genai"],
    run: async (args) => {
      const state = await State.load();
      const { info, ...thread } = state.captain(args[0]);
      const rows = info.targets.map((target) => state.describe(target));
      print(
        "captain:",
        `  id: ${thread.id}`,
        `  name: ${cell(nameOf(thread.title))}`,
        `  job: ${cell(info.job)}`,
        `  look: ${info.color} ${info.face}`,
        rows.length ? table("looks_after", ["target", "name", "threads"], rows) : "looks_after: nothing assigned yet",
      );
    },
  },
  groups: {
    args: "",
    about: "Thread groups on this machine, with who looks after them",
    flags: {},
    examples: ["t3-captains groups"],
    run: async () => {
      const state = await State.load();
      const groups = state.groups();
      if (groups.length === 0) return print("groups: 0 thread groups on this machine");
      print(
        table("groups", ["id", "name", "threads", "captains"], groups.map((group) => [
          group.id,
          group.name,
          group.threads.length,
          state.captains
            .filter((captain) => captain.info.targets.some((target) => target.kind === "all" || (target.kind === "group" && target.id === group.id)))
            .map((captain) => nameOf(captain.title))
            .join(" ") || "none",
        ])),
        help("Run `t3-captains assign group:<id> --to <captain>` to assign one"),
      );
    },
  },
  assign: {
    args: "<target>...",
    about: "Give a captain groups or threads to look after. Targets: all, group:<id or name>, thread:<id>",
    flags: { to: "captain name or id (default: the captain running this)" },
    examples: ["t3-captains assign group:2a5f744f-89b2-45c0-b3ac-84b9f808f0b6", "t3-captains assign thread:e665dd23-e54d-489b-ba13-fb09368f0241 --to genai"],
    run: async (args, flags) => {
      const state = await State.load();
      const captain = state.captain(flags.to);
      const targets = args.map((raw) => state.target(raw, true));
      const known = new Set(captain.info.targets.map(targetTag));
      const fresh = targets.filter((target) => !known.has(targetTag(target)));
      const misplaced = state.strays().filter((thread) =>
        targets.some((target) => target.kind === "thread" && covers(target, state.place(thread))));
      await state.t3.send(misplaced.map((thread) => ({ type: "thread.group.set", threadId: thread.id, group: null })));
      await state.save(captain, { ...captain.info, targets: [...captain.info.targets, ...fresh] });
      print(
        fresh.length ? table("assigned", ["target", "name", "threads"], fresh.map((target) => state.describe(target))) : "assigned: already looked after (no change)",
        `captain: ${cell(nameOf(captain.title))}`,
      );
    },
  },
  unassign: {
    args: "<target>...",
    about: "Stop a captain looking after groups or threads. The threads themselves stay as they are",
    flags: { to: "captain name or id (default: the captain running this)" },
    examples: ["t3-captains unassign group:2a5f744f-89b2-45c0-b3ac-84b9f808f0b6", "t3-captains unassign all --to genai"],
    run: async (args, flags) => {
      const state = await State.load();
      const captain = state.captain(flags.to);
      const drop = new Set(args.map((raw) => targetTag(state.target(raw, false))));
      const targets = captain.info.targets.filter((target) => !drop.has(targetTag(target)));
      const removed = captain.info.targets.length - targets.length;
      await state.save(captain, { ...captain.info, targets });
      print(removed ? `unassigned: ${removed}` : "unassigned: 0, it did not look after these (no change)", `captain: ${cell(nameOf(captain.title))}`);
    },
  },
  spawn: {
    args: "<prompt>",
    about: "Start a thread in a group, or standalone, and look after it. It reports back to the captain",
    flags: {
      title: "short thread title (required)",
      group: "group id or name, or none for a standalone thread (required)",
      project: "project id or folder (default: the captain's own project)",
      provider: "provider id, needs --model (default: the captain's own model)",
      model: "model slug, needs --provider",
      to: "captain name or id (default: the captain running this)",
    },
    examples: [
      't3-captains spawn "Find why the panel is empty" --title "Empty panel" --group 2a5f744f-89b2-45c0-b3ac-84b9f808f0b6',
      't3-captains spawn "Compare the two options" --title "Compare options" --group none --project ~/Codes/app',
    ],
    run: async (args, flags) => {
      if (!flags.title) throw usage("--title is required", 't3-captains spawn "<prompt>" --title "<title>" --group <id or none>');
      if (!flags.group) throw usage("--group is required", "Use an id from `t3-captains groups`, or --group none for a standalone thread");
      if (!flags.provider !== !flags.model) throw usage("--provider and --model go together", "Add the missing one, or leave both out");
      const state = await State.load();
      const captain = state.captain(flags.to);
      const target = flags.group === "none" ? null : state.target(`group:${flags.group}`, true);
      const group = target && state.threads.find((thread) => covers(target, state.place(thread)))?.group;
      const name = nameOf(captain.title);
      const id = state.t3.start({
        project: flags.project ?? captain.projectId,
        prompt: `${args[0]}\n\n(Started by the captain "${name}". Report completion, blockers and direct user changes to scope or pauses in a few lines via t3_thread_send, mode queue, threadId ${captain.id}. Include evidence and any remaining decision.)`,
        title: flags.title,
        ...(flags.provider && flags.model
          ? { provider: flags.provider, model: flags.model }
          : captain.modelSelection
            ? { provider: captain.modelSelection.instanceId, model: captain.modelSelection.model }
            : {}),
      });
      // T3 can put a thread started by an agent in that agent's group, so always say where it goes.
      // T3 snoozes a thread that joins a group whose threads are all snoozed, even one at work: wake it.
      await state.t3.send([
        { type: "thread.group.set", threadId: id, group: group ?? null },
        { type: "thread.unsnooze", threadId: id, reason: "user" },
      ]);
      const covered = captain.info.targets.some(
        (item) => item.kind === "all" || (target !== null && targetTag(item) === targetTag(target)),
      );
      if (!covered) {
        const thread = threadTarget({ id, environmentId: state.t3.environmentId });
        await state.save(captain, { ...captain.info, targets: [...captain.info.targets, thread] });
      }
      print("spawned:", `  id: ${id}`, `  title: ${cell(flags.title)}`, `  group: ${group ? cell(group.name) : "none (standalone)"}`, `  captain: ${cell(name)}`);
    },
  },
  promote: {
    args: "",
    about: "Make a thread a captain: joins the pinned Captains group, never settles by itself",
    flags: { thread: "thread id (default: the thread running this)", ...LOOK_FLAGS },
    examples: ["t3-captains promote --job \"Keeps the GenAI work moving\" --face flask-conical --color violet"],
    run: async (_args, flags) => {
      const look = settings(flags);
      const state = await State.load();
      const id = flags.thread ?? process.env.T3CODE_THREAD_ID;
      if (!id) throw usage("--thread is required here", "t3-captains promote --thread <id>");
      const thread = state.threads.find((item) => item.id === id);
      if (!thread) throw new CliError(`no thread ${id} on this machine`, "Find ids with your t3_thread_list tool");
      const old = readCaptain(thread);
      const used = new Set(state.captains.map((captain) => captain.info.face));
      const name = flags.name ?? nameOf(thread.title);
      await state.save(thread, {
        face: look.face ?? old?.face ?? FACES.find((face) => !used.has(face)) ?? "bot",
        color: look.color ?? old?.color ?? COLORS[state.captains.length % COLORS.length]!,
        job: look.job ?? old?.job ?? "",
        targets: old?.targets ?? [],
      });
      await state.t3.send([
        ...rename(thread, name),
        ...(thread.group?.id === CAPTAINS_GROUP.id ? [] : [{ type: "thread.group.set", threadId: id, group: CAPTAINS_GROUP }]),
        ...(old ? [] : [{ type: "thread.auto-settle.set", threadId: id, enabled: false }, { type: "thread.pin", threadId: id }]),
      ]);
      print(
        `captain: ${cell(nameOf(name))}`,
        old ? "state: was already a captain, updated" : "state: promoted",
        help(`Run \`t3-captains assign group:<id> --to ${/\s/u.test(nameOf(name)) ? thread.id : nameOf(name)}\` to give it something to look after`),
      );
    },
  },
  set: {
    args: "[captain]",
    about: "Change a captain's name, job or look",
    flags: LOOK_FLAGS,
    examples: ["t3-captains set --job \"Runs Review Room\"", "t3-captains set genai --color pink"],
    run: async (args, flags) => {
      const look = settings(flags);
      if (Object.keys(flags).length === 0) throw usage("nothing to change", "Add --name, --job, --face or --color");
      const state = await State.load();
      const captain = state.captain(args[0]);
      await state.save(captain, {
        ...captain.info,
        face: look.face ?? captain.info.face,
        color: look.color ?? captain.info.color,
        job: look.job ?? captain.info.job,
      });
      if (flags.name !== undefined) await state.t3.send(rename(captain, flags.name));
      print(`updated: ${cell(nameOf(flags.name ?? captain.title))}`);
    },
  },
  retire: {
    args: "<captain>",
    about: "Turn a captain back into an ordinary thread. Nothing is deleted",
    flags: {},
    examples: ["t3-captains retire genai"],
    run: async (args) => {
      const state = await State.load();
      const captain = state.captain(args[0]);
      await state.t3.send([
        { type: "thread.metadata.update", threadId: captain.id, title: nameOf(captain.title) },
        ...(captain.group?.id === CAPTAINS_GROUP.id ? [{ type: "thread.group.set", threadId: captain.id, group: null }] : []),
        { type: "thread.unpin", threadId: captain.id },
        { type: "thread.auto-settle.set", threadId: captain.id, enabled: true },
      ]);
      await state.save(captain, null);
      print(`retired: ${cell(nameOf(captain.title))}`, "state: the thread is still there, as an ordinary thread");
    },
  },
};

const NEEDS_ARGS: Record<string, [number, number]> = {
  bearings: [0, 1], mode: [0, 1], stow: [1, 1],
  spawn: [1, 1], assign: [1, 50], unassign: [1, 50], retire: [1, 1], view: [0, 1], set: [0, 1],
};

function commandHelp(name: string, command: Command) {
  const flags = Object.entries(command.flags);
  return [
    `usage: t3-captains ${name} ${command.args}`.trim(),
    `about: ${command.about}`,
    ...(flags.length ? [`flags[${flags.length}]:`, ...flags.map(([flag, about]) => `  --${flag}  ${about}`)] : []),
    `examples[${command.examples.length}]:`,
    ...command.examples.map((example) => `  ${example}`),
  ].join("\n");
}

function parse(name: string, command: Command, argv: string[]) {
  const args: string[] = [];
  const flags: Record<string, string> = {};
  const valid = Object.keys(command.flags).map((flag) => `--${flag}`).join(", ") || "none";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      args.push(arg);
      continue;
    }
    const [flag, inline] = arg.slice(2).split(/=(.*)/su) as [string, string | undefined];
    if (!Object.hasOwn(command.flags, flag))
      throw usage(`unknown flag --${flag} for \`${name}\``, `valid flags for \`${name}\`: ${valid} (--help always allowed)`);
    const value = inline ?? argv[++i];
    if (value === undefined || (inline === undefined && value.startsWith("--")))
      throw usage(`--${flag} needs a value`, `t3-captains ${name} --${flag} <value>`);
    flags[flag] = value;
  }
  const [min, max] = NEEDS_ARGS[name] ?? [0, 0];
  if (args.length < min || args.length > max)
    throw usage(
      args.length < min ? `${name} needs ${command.args}` : `unexpected argument ${args[max]}`,
      `e.g. ${command.examples[0]}`,
    );
  return { args, flags };
}

async function main(argv: string[]) {
  if (argv.length === 1 && ["-v", "-V", "--version"].includes(argv[0]!)) return print(VERSION);
  const wantsHelp = argv.includes("--help") || argv.includes("-h");
  const name = argv[0]?.startsWith("-") ? undefined : argv[0];
  if (name === undefined) {
    if (wantsHelp)
      return print(
        "usage: t3-captains [command]",
        table("commands", ["name", "about"], Object.entries(COMMANDS).map(([key, command]) => [key, command.about])),
        help("Run `t3-captains <command> --help` for flags and examples"),
      );
    if (argv.length) throw usage(`unknown flag ${argv[0]}`, "Run `t3-captains --help` for the commands");
    return COMMANDS.list!.run([], {});
  }
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name]! : undefined;
  if (!command) throw usage(`unknown command ${name}`, `Commands: ${Object.keys(COMMANDS).join(", ")}`);
  if (wantsHelp) return print(commandHelp(name, command));
  const { args, flags } = parse(name, command, argv.slice(1));
  await command.run(args, flags);
}

try {
  await main(process.argv.slice(2));
  process.exit(0);
} catch (error) {
  const known = error instanceof CliError;
  if (!known) console.error(error);
  print(`error: ${known ? error.message : "something unexpected went wrong"}`, `help: ${known ? error.help : "Details are on stderr"}`);
  process.exit(known ? error.code : 1);
}
