/**
 * Fills a throwaway T3 server with groups and threads, to try the CLI and the sidebar on.
 *
 *   t3 serve --port 48931 --host 127.0.0.1 --base-dir /tmp/t3box
 *   t3 project add /tmp/t3box/proj --base-dir /tmp/t3box     # prints the project id
 *   T3CODE_HOME=/tmp/t3box bun test/seed.ts <project id>
 */
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

import { T3 } from "../src/t3";

const home = process.env.T3CODE_HOME;
if (!home || home === join(homedir(), ".t3")) throw new Error("Set T3CODE_HOME to a throwaway folder, not your real T3");
const projectId = process.argv[2];
if (!projectId) throw new Error("Pass the project id");

const t3 = new T3();
const group = (name: string) => ({ id: randomUUID(), name });
const genai = group("GenAI dashboard");
const review = group("Review Room · UI polish");
const rows: [string, { id: string; name: string } | null, string?][] = [
  ["genai", null, "11111111-1111-4111-8111-111111111111"],
  ["reviews", null, "22222222-2222-4222-8222-222222222222"],
  ["Restructure GenAI Job Health", genai],
  ["Grafana Patch Skill Audit", genai],
  ["Slide player spacing", review],
  ["Thread list hover state", review],
  ["Report beside the diff", review],
  ["T3 updates", null, "33333333-3333-4333-8333-333333333333"],
  ["Publish Time for Lifetime Features", null, "mcp:launch:ebf3a91ddc3373c7f92fd2b2c835da6f64d23f999f0645ef10834464cca3b49a"],
  ...Array.from({ length: 12 }, (_, i): [string, null] => [`Loose thread ${i + 1}`, null]),
];
await t3.send(
  rows.toReversed().map(([title, group, id]) => ({
    type: "thread.create",
    threadId: id ?? randomUUID(),
    projectId,
    title,
    createdBy: "user",
    creationSource: "web",
    modelSelection: { instanceId: "codex", model: "gpt-6-luna" },
    runtimeMode: "approval-required",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    ...(group ? { group } : {}),
  })),
);
console.log(`seeded ${rows.length} threads; groups ${genai.id} ${review.id}`);
