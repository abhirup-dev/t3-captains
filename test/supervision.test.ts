import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { captainTags, type CaptainInfo } from "../src/model";
import { memory, snapshot } from "../src/supervision";

test("captain state persists locally and is isolated by environment and thread", () => {
  const root = mkdtempSync(join(tmpdir(), "captains-"));
  try {
    const store = memory("one", "abc", root);
    expect(store.read()).toEqual({ mode: "normal" });
    store.mode("afk");
    store.stow("next build");
    expect(memory("one", "abc", root).read()).toMatchObject({ mode: "afk", checkpoint: "next build" });
    expect(store.mode("normal").checkpoint).toBe("next build");
    expect(memory("two", "abc", root).read()).toEqual({ mode: "normal" });
    expect(memory("one", "xyz", root).read()).toEqual({ mode: "normal" });
    expect(() => store.mode("invalid")).toThrow();
    expect(() => store.stow(" ")).toThrow();
    expect(() => store.stow("x".repeat(8001))).toThrow();
    expect(store.read().checkpoint).toBe("next build");
  } finally { rmSync(root, { recursive: true }); }
});

test("snapshot keeps older pending work, excludes captains and unrelated or archived threads", () => {
  const info: CaptainInfo = { face: "flask-conical", color: "violet", job: "Build", targets: [{kind:"group", id:"a"}] };
  const base = { id:"old", title:"Task", projectId:"p", group:{id:"a",name:"A"}, updatedAt:"2026-01-01T00:00:00Z" };
  const rows = snapshot("local", info, [
    {...base, pendingRuntimeRequest:{}}, {...base,id:"new",updatedAt:"2026-03-01T00:00:00Z"},
    {...base,id:"hidden",archivedAt:"2026-01-01"}, {...base,id:"other",group:null},
    {...base,id:"owner",tags:captainTags("owner",info)},
  ], "2026-02-01T00:00:00Z");
  expect(rows.map(t=>[t.id,t.changed,t.pendingInput])).toEqual([["new",true,false],["old",false,true]]);
  expect(() => snapshot("local", info, [], "bad")).toThrow();
});
