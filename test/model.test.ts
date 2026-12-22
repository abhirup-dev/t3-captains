import { describe, expect, test } from "bun:test";

import {
  type CaptainInfo, captainTags, cleanJob, looksAfter, MAX_JOB, MAX_TAG, nameOf, readCaptain,
  shortId, tagChanges, threadTarget, titleOf,
} from "../src/model";

const ENV = "157fc22e-15e2-4712-87f4-f73ec0e86c38";
const OTHER = "e7000082-3dd7-4d7f-bb4f-b1aabe8c85b4";
const LAUNCHED = "mcp:launch:ebf3a91ddc3373c7f92fd2b2c835da6f64d23f999f0645ef10834464cca3b49a";
const thread = (id: string, group?: string, environmentId = ENV) => ({
  id, environmentId, group: group ? { id: group } : null,
});
const genai: CaptainInfo = {
  face: "flask-conical",
  color: "violet",
  job: "Keeps GenAI moving",
  targets: [{ kind: "group", id: "2a5f744f-89b2-45c0-b3ac-84b9f808f0b6" }, threadTarget(thread(LAUNCHED))],
};

describe("tags", () => {
  test("round trip, within T3's limit", () => {
    const tags = captainTags(genai);
    expect(Math.max(...tags.map((tag) => tag.length))).toBeLessThanOrEqual(MAX_TAG);
    expect(readCaptain(["mine", ...tags])).toEqual(genai);
  });

  test("a thread without the marker is not a captain", () => {
    expect(readCaptain(undefined)).toBeNull();
    expect(readCaptain(["captain:face=cat"])).toBeNull();
  });

  test("unknown looks and tags fall back instead of failing", () => {
    expect(readCaptain(["captain:on", "captain:face=dragon", "captain:t:broken", "captain:new=1"])).toEqual({
      face: "bot", color: "indigo", job: "", targets: [],
    });
  });

  test("changes add first, then remove, and keep other tags", () => {
    const before = ["mine", ...captainTags(genai)];
    expect(tagChanges(before, { ...genai, color: "pink" })).toEqual([
      { tag: "captain:color=pink", tagged: true },
      { tag: "captain:color=violet", tagged: false },
    ]);
    expect(tagChanges(before, genai)).toEqual([]);
    expect(tagChanges(before, null).every((change) => !change.tagged && change.tag !== "mine")).toBe(true);
  });

  test("a long job is cut to fit one tag", () => {
    expect(cleanJob("x".repeat(200)).length).toBe(MAX_JOB);
  });
});

describe("looksAfter", () => {
  test("covers a group whoever joins it, and single threads", () => {
    expect(looksAfter(genai, thread("new", "2a5f744f-89b2-45c0-b3ac-84b9f808f0b6"))).toBe(true);
    expect(looksAfter(genai, thread(LAUNCHED))).toBe(true);
    expect(looksAfter(genai, thread("new", "another"))).toBe(false);
    expect(looksAfter(genai, thread("new"))).toBe(false);
  });

  test("the same thread id on another machine is another thread", () => {
    expect(looksAfter(genai, thread(LAUNCHED, undefined, OTHER))).toBe(false);
  });

  test("long ids that share a start stay apart", () => {
    const base = "thread:project:04b46533-5a61-4b5a-a1fd-42ee86087cae:";
    expect(shortId(`${base}176bee99-4ce0-4aad-824e-717c00000001`)).not.toBe(
      shortId(`${base}276bee99-4ce0-4aad-824e-717c00000002`),
    );
  });
});

test("titles carry the prefix once", () => {
  expect(titleOf("genai")).toBe("CAPTN: genai");
  expect(titleOf("captn:genai")).toBe("CAPTN: genai");
  expect(nameOf("CAPTN: genai")).toBe("genai");
  expect(nameOf("Captain planning")).toBe("Captain planning");
});
