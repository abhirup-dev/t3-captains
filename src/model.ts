/*
 * What a captain is, stored as tags on the captain's own T3 thread. The CLI and the sidebar both
 * use this file, so keep it free of imports.
 *
 *   captain:on              this thread is a captain
 *   captain:own=<id>        the thread these tags were written for, as `shortId`. T3 copies tags to
 *                           forks and side chats, and this tells a copy from the real one
 *   captain:face=cat        its pixel face
 *   captain:color=violet    its color
 *   captain:job=...         one line on what it does
 *   captain:all             looks after every thread
 *   captain:g:<group id>    looks after a thread group, including threads that join it later
 *   captain:t:<env>:<id>    looks after one thread; <env> is the first 8 characters of the
 *                           environment (machine) it lives on, <id> is `shortId`
 *
 * The threads and groups a captain looks after are never changed.
 *
 * Stock T3 Code, and the phone app, know nothing of these tags. There, captains are one pinned
 * thread group called Captains, with titles like "CAPTN: genai".
 */

export const TAG_PREFIX = "captain:";
export const CAPTAINS_GROUP = {
  id: "captains",
  name: "Captains",
  icon: { kind: "lucide", name: "bot", color: "violet" },
} as const;

const TITLE_PREFIX = "CAPTN: ";
/** The readable name in a captain's thread title. */
export const nameOf = (title: string) =>
  title.replace(/^\s*(?:captn|captain)\s*:\s*/iu, "").trim() || title.trim();
export const titleOf = (name: string) => TITLE_PREFIX + nameOf(name);

/** T3's own limit for one tag. */
export const MAX_TAG = 64;

const ON = "captain:on";
const OWN = "captain:own=";
const ALL = "captain:all";
const FACE = "captain:face=";
const COLOR = "captain:color=";
const JOB = "captain:job=";
const GROUP = "captain:g:";
const THREAD = "captain:t:";

export const MAX_JOB = MAX_TAG - JOB.length;

export const FACES = [
  "hard-hat", "video", "package", "clapperboard", "megaphone", "graduation-cap", "handshake",
  "compass", "bot", "ghost", "cat", "rocket", "flask-conical", "mail", "shield", "bug", "coffee",
  "chart-column", "glasses",
] as const;
export type Face = (typeof FACES)[number];

export const COLORS = [
  "violet", "indigo", "blue", "sky", "cyan", "teal", "emerald", "green", "lime", "yellow",
  "amber", "orange", "red", "rose", "pink", "fuchsia", "purple", "gray",
] as const;
export type Color = (typeof COLORS)[number];

export type Target =
  | { readonly kind: "all" }
  | { readonly kind: "group"; readonly id: string }
  | { readonly kind: "thread"; readonly env: string; readonly id: string };

export interface CaptainInfo {
  readonly face: Face;
  readonly color: Color;
  readonly job: string;
  readonly targets: ReadonlyArray<Target>;
}

export const shortEnv = (environmentId: string) => environmentId.slice(0, 8);

const MAX_ID = MAX_TAG - "captain:t:12345678:".length;
/** Some thread ids are longer than a tag. Their start and end together still name one thread. */
export const shortId = (id: string) =>
  id.length <= MAX_ID ? id : `${id.slice(0, 22)}~${id.slice(-22)}`;

export const threadTarget = (thread: { id: string; environmentId: string }): Target => ({
  kind: "thread",
  env: shortEnv(thread.environmentId),
  id: shortId(thread.id),
});

export function targetTag(target: Target): string {
  const tag =
    target.kind === "all"
      ? ALL
      : target.kind === "group"
        ? GROUP + target.id
        : `${THREAD}${target.env}:${target.id}`;
  if (tag.length > MAX_TAG) throw new Error(`id is too long to store: ${target.kind}`);
  return tag;
}

const last = (tags: ReadonlyArray<string>, prefix: string) =>
  tags.findLast((tag) => tag.startsWith(prefix))?.slice(prefix.length);

const oneOf = <T extends string>(list: ReadonlyArray<T>, value: string | undefined, or: T): T =>
  list.find((item) => item === value) ?? or;

export interface TaggedThread {
  readonly id: string;
  readonly tags?: ReadonlyArray<string> | undefined;
  readonly lineage?: { readonly parentThreadId?: string | null } | undefined;
}

/**
 * Null when the thread is not a captain: a fork or side chat of one has its tags, but is not one
 * until somebody makes it so. Unknown captain tags are ignored.
 */
export function readCaptain({ id, tags, lineage }: TaggedThread): CaptainInfo | null {
  if (!tags?.includes(ON)) return null;
  if (lineage?.parentThreadId && !tags.includes(OWN + shortId(id))) return null;
  const targets: Target[] = [];
  for (const tag of tags) {
    if (tag === ALL) targets.push({ kind: "all" });
    else if (tag.startsWith(GROUP)) targets.push({ kind: "group", id: tag.slice(GROUP.length) });
    else if (tag.startsWith(THREAD)) {
      const rest = tag.slice(THREAD.length);
      const colon = rest.indexOf(":");
      if (colon > 0)
        targets.push({ kind: "thread", env: rest.slice(0, colon), id: rest.slice(colon + 1) });
    }
  }
  return {
    face: oneOf(FACES, last(tags, FACE), "bot"),
    color: oneOf(COLORS, last(tags, COLOR), "indigo"),
    job: last(tags, JOB) ?? "",
    targets,
  };
}

export const cleanJob = (raw: string) =>
  raw.replace(/\s+/gu, " ").replace(/\p{Cc}/gu, "").trim().slice(0, MAX_JOB).trim();

/** Every tag the captain on thread `id` carries with these settings. */
export function captainTags(id: string, info: CaptainInfo): string[] {
  const job = cleanJob(info.job);
  return [
    ON,
    OWN + shortId(id),
    FACE + info.face,
    COLOR + info.color,
    ...(job ? [JOB + job] : []),
    ...new Set(info.targets.map(targetTag)),
  ];
}

export interface TagChange {
  readonly tag: string;
  readonly tagged: boolean;
}

/**
 * The tag commands that turn a thread's tags into `next` (null: no longer a captain). Tags that are
 * not ours are left alone. Additions come first, so a change that stops halfway loses nothing.
 */
export function tagChanges(
  { id, tags }: TaggedThread,
  next: CaptainInfo | null,
): TagChange[] {
  const have = (tags ?? []).filter((tag) => tag.startsWith(TAG_PREFIX));
  const want = next ? captainTags(id, next) : [];
  return [
    ...want.filter((tag) => !have.includes(tag)).map((tag) => ({ tag, tagged: true })),
    ...have.filter((tag) => !want.includes(tag)).map((tag) => ({ tag, tagged: false })),
  ];
}

export interface ThreadPlace {
  readonly id: string;
  readonly environmentId: string;
  readonly group?: { readonly id: string } | null | undefined;
}

export const covers = (target: Target, thread: ThreadPlace): boolean =>
  target.kind === "all" ||
  (target.kind === "group"
    ? thread.group?.id === target.id
    : shortId(thread.id) === target.id && shortEnv(thread.environmentId) === target.env);

export const looksAfter = (info: CaptainInfo, thread: ThreadPlace): boolean =>
  info.targets.some((target) => covers(target, thread));

/** Through the thread's group: the group stands for the thread, even if it is also assigned itself. */
export const looksAfterGroupOf = (info: CaptainInfo, thread: ThreadPlace): boolean =>
  info.targets.some((target) => target.kind === "group" && covers(target, thread));
