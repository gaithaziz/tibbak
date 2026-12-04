import { describe, expect, it } from "vitest";
import ar from "../../messages/ar.json";
import en from "../../messages/en.json";

type Tree = { [k: string]: string | Tree };
const ACTION_FAILURES = ["signed_out", "forbidden", "read_only", "unknown"];

function keys(o: Tree, path = ""): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    typeof v === "string" ? [`${path}${k}`] : keys(v, `${path}${k}.`),
  );
}

function errorGroups(o: Tree, path = ""): [string, Tree][] {
  return Object.entries(o).flatMap(([k, v]) => {
    if (typeof v === "string") return [];
    const here: [string, Tree][] = k === "errors" ? [[`${path}${k}`, v]] : [];
    return [...here, ...errorGroups(v, `${path}${k}.`)];
  });
}

describe("messages", () => {
  it("has the same keys in Arabic and English", () => {
    const a = new Set(keys(ar as Tree));
    const e = new Set(keys(en as Tree));
    expect([...a].filter((k) => !e.has(k))).toEqual([]);
    expect([...e].filter((k) => !a.has(k))).toEqual([]);
  });

  // Every server action can fail with these (src/server/action.ts › runStaff); a screen that shows `errors.<code>`
  // must never fall back to a raw key or "something went wrong" when the clinic is read-only or the user signed out.
  it("explains every common action failure in every error group", () => {
    for (const locale of [ar, en] as Tree[])
      for (const [path, group] of errorGroups(locale))
        if (Object.values(group).every((v) => typeof v === "string"))
          for (const code of ACTION_FAILURES) expect(group[code], `${path}.${code}`).toBeTypeOf("string");
  });
});
