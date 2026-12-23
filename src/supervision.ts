import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { looksAfter, readCaptain, type CaptainInfo } from "./model";
import { CliError, type ShellThread } from "./t3";

export type Mode = "normal" | "quiet" | "afk";
type Memory = { mode: Mode; checkpoint?: string; savedAt?: string };
export function memory(environment: string, id: string, root = process.env.XDG_STATE_HOME || join(homedir(), ".local/state")) {
  const dir = join(root, "t3-captains");
  const file = join(dir, createHash("sha256").update(JSON.stringify([environment, id])).digest("hex") + ".json");
  function read(): Memory {
    try { return JSON.parse(readFileSync(file, "utf8")); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { mode: "normal" };
      throw error;
    }
  }
  function save(change: Partial<Memory>) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const temp = file + "." + randomUUID();
    const next = { ...read(), ...change };
    writeFileSync(temp, JSON.stringify(next), { mode: 0o600, flag: "wx" });
    renameSync(temp, file);
    return next;
  }
  return {
    read,
    mode(value: string) {
      if (value !== "normal" && value !== "quiet" && value !== "afk")
        throw new CliError("invalid mode", "Choose normal, quiet or afk", 2);
      return save({ mode: value });
    },
    stow(text: string) {
      if (!text.trim() || text.length > 8000) throw new CliError("invalid checkpoint", "Provide 1 to 8000 characters", 2);
      return save({ checkpoint: text.trim(), savedAt: new Date().toISOString() });
    },
  };
}

export function snapshot(environmentId: string, info: CaptainInfo, threads: readonly ShellThread[], since?: string) {
  const start = since === undefined ? null : Date.parse(since);
  if (start !== null && !Number.isFinite(start)) throw new CliError("invalid --since", "Use an ISO timestamp", 2);
  return threads.filter(t => !t.archivedAt && !readCaptain(t) && looksAfter(info, { ...t, environmentId }))
    .map(t => ({
      id: t.id, title: t.title, group: t.group?.name, status: t.status, updatedAt: t.updatedAt,
      changed: start === null || !t.updatedAt ? null : Date.parse(t.updatedAt) > start,
      pendingInput: Boolean(t.pendingRuntimeRequest), background: t.pendingBackgroundTasks?.length,
      snoozedUntil: t.snoozedUntil, settledOverride: t.settledOverride,
      pullRequests: t.pullRequests?.map(pr => pr.url),
    })).sort((a,b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}
