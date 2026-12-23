/** Talks to the T3 server running on this machine. There is no other backend. */
import { createHash, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import type { TagChange } from "./model";

const PROTOCOL = "2";

export class CliError extends Error {
  constructor(
    message: string,
    readonly help: string,
    readonly code = 1,
  ) {
    super(message);
  }
}

export interface ShellThread {
  readonly id: string;
  readonly title: string;
  readonly projectId: string;
  readonly modelSelection?: { readonly instanceId: string; readonly model: string };
  readonly tags?: ReadonlyArray<string>;
  readonly lineage?: { readonly parentThreadId?: string | null };
  readonly group?: { readonly id: string; readonly name: string } | null;
  readonly archivedAt?: string | null;
  readonly status?: string;
  readonly updatedAt?: string;
  readonly pendingRuntimeRequest?: unknown;
  readonly pendingBackgroundTasks?: readonly unknown[];
  readonly snoozedUntil?: string | null;
  readonly pullRequests?: readonly { url: string }[];
  readonly settledOverride?: string | null;
}

const NOT_RUNNING = "Open T3 Code on this machine, then run the command again";

export class T3 {
  readonly home = process.env.T3CODE_HOME || join(homedir(), ".t3");
  readonly environmentId = this.read("environment-id").trim();
  private readonly origin: string = JSON.parse(this.read("server-runtime.json")).origin;
  private readonly tokenFile = join(
    process.env.XDG_CACHE_HOME || join(homedir(), ".cache"),
    "t3-captains",
    `${createHash("sha256").update(this.home).digest("hex").slice(0, 12)}.json`,
  );

  private read(name: string): string {
    const path = join(this.home, "userdata", name);
    if (!existsSync(path)) throw new CliError("T3 Code is not running here", NOT_RUNNING);
    return readFileSync(path, "utf8");
  }

  /** An access token for this machine's server, kept in a file only you can read. */
  private token(): string {
    if (existsSync(this.tokenFile)) {
      const saved = JSON.parse(readFileSync(this.tokenFile, "utf8"));
      if (Date.parse(saved.expiresAt) - Date.now() > 60_000) return saved.token;
    }
    const issued = Bun.spawnSync(
      ["t3", "auth", "session", "issue", "--base-dir", this.home, "--ttl", "7d", "--label",
        "t3-captains", "--scope", "orchestration:read", "--scope", "orchestration:operate", "--json"],
      { stderr: "ignore" },
    );
    const out = issued.stdout.toString();
    if (issued.exitCode !== 0 || !out.includes("{"))
      throw new CliError("T3 Code did not give this tool access", "Check that `t3 auth session list` works");
    const { token, expiresAt } = JSON.parse(out.slice(out.indexOf("{")));
    mkdirSync(dirname(this.tokenFile), { recursive: true, mode: 0o700 });
    writeFileSync(this.tokenFile, JSON.stringify({ token, expiresAt }), { mode: 0o600 });
    chmodSync(this.tokenFile, 0o600);
    return token;
  }

  private async http(path: string, method = "GET", retry = true): Promise<any> {
    const response = await fetch(this.origin + path, {
      method,
      headers: { authorization: `Bearer ${this.token()}`, "x-t3-orchestration-protocol": PROTOCOL },
    }).catch(() => {
      throw new CliError("T3 Code is not answering", NOT_RUNNING);
    });
    if (response.status === 401 && retry) {
      rmSync(this.tokenFile, { force: true });
      return this.http(path, method, false);
    }
    if (!response.ok)
      throw new CliError(
        `T3 Code refused the request (${response.status})`,
        "T3 Code may have changed in an update; t3-captains was tested with 0.1.17",
      );
    return response.json();
  }

  async threads(): Promise<ShellThread[]> {
    const shell = await this.http("/api/orchestration/shell");
    return (shell.threads as ShellThread[]).filter((thread) => !thread.archivedAt);
  }

  /** Sends commands one after another and stops at the first that fails. */
  async send(commands: ReadonlyArray<Record<string, unknown>>): Promise<void> {
    if (commands.length === 0) return;
    const { ticket } = await this.http("/api/auth/websocket-ticket", "POST");
    const socket = new WebSocket(
      `${this.origin.replace(/^http/u, "ws")}/ws?orchestrationProtocol=${PROTOCOL}&wsTicket=${encodeURIComponent(ticket)}`,
    );
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new CliError("T3 Code did not answer in 20 seconds", "Run the command again; repeating it is safe")),
          20_000,
        );
        let next = 0;
        const push = () => {
          const command = commands[next];
          if (!command) {
            clearTimeout(timer);
            return resolve();
          }
          next += 1;
          socket.send(
            JSON.stringify({
              _tag: "Request",
              id: String(next),
              tag: "orchestration.dispatchCommand",
              payload: { ...command, commandId: randomUUID() },
              headers: [],
            }),
          );
        };
        socket.onopen = push;
        socket.onerror = () => {
          clearTimeout(timer);
          reject(new CliError("The connection to T3 Code failed", NOT_RUNNING));
        };
        socket.onmessage = (event) => {
          for (const message of [JSON.parse(String(event.data))].flat()) {
            if (message._tag === "Exit" && String(message.requestId) === String(next)) {
              if (message.exit?._tag === "Success") push();
              else {
                clearTimeout(timer);
                const why = message.exit?.cause?.[0]?.error?.message;
                reject(new CliError(typeof why === "string" ? why : "T3 Code rejected the change", "Check the ids with `t3-captains groups`"));
              }
            } else if (message._tag === "Defect") {
              clearTimeout(timer);
              reject(new CliError("T3 Code could not read the change", "It was tested with T3 Code 0.1.17"));
            }
          }
        };
      });
    } finally {
      socket.close();
    }
  }

  /** Starts a thread the way `t3 thread start` does, so it does not join the captain's group. */
  start(input: { project: string; prompt: string; title: string; provider?: string; model?: string }): string {
    const args = ["t3", "thread", "start", input.project, input.prompt, "--title", input.title];
    if (input.provider) args.push("--provider", input.provider);
    if (input.model) args.push("--model", input.model);
    const run = Bun.spawnSync([...args, "--json", "--base-dir", this.home]);
    const out = run.stdout.toString();
    const id = /"threadId":\s*"([^"]+)"/u.exec(out)?.[1];
    if (run.exitCode === 0 && id) return id;
    const why = `${out}\n${run.stderr}`.split("\n").findLast((line) => line.trim() !== "")?.trim();
    throw new CliError(`T3 Code did not start the thread: ${why ?? "no reason given"}`, "Check --project, --provider and --model");
  }

  setTags(threadId: string, changes: ReadonlyArray<TagChange>): Promise<void> {
    return this.send(changes.map((change) => ({ type: "thread.tag.set", threadId, ...change })));
  }
}
