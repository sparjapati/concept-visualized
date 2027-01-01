import { expect, it } from "vitest";
import { challenges, paths, pathProgress } from "@/lib/paths";
import { indexedConcept } from "@/lib/site-index";
import { challengeFor } from "@/lib/challenge";
import { mergeBackup, parseBackup, noteKey } from "@/lib/backup";
import { BOOKMARK_KEY } from "@/lib/completed-concepts";

it.each(paths)("resumes $title at the first unfinished published step", path => {
  const { steps } = pathProgress(path, new Set());
  expect(steps.every(indexedConcept)).toBe(true);
  expect(new Set(steps).size).toBe(steps.length);
  expect(pathProgress(path, new Set([steps[0],steps[2]])).next).toBe(steps[1]);
  expect(pathProgress(path, new Set(steps)).next).toBeUndefined();
});

it.each(Object.keys(challenges))("%s requires a change and has a solution", slug => {
  expect(indexedConcept(slug)).toBeDefined();
  const lab = challengeFor(slug)!;
  expect(lab.results[0][0].pass).toBe(false);
  expect(lab.results.flat().some(outcome => outcome.pass)).toBe(true);
});

const sample = { version: 1, recent: "dns", completed: ["dns"], bookmarks: ["dns"],
  solved: ["rate-limiters"], notes: { dns: "new", "rate-limiters": "tokens" } };

function fixture() {
  const values = new Map([[noteKey("dns"), "local"], [BOOKMARK_KEY, '["rate-limiters"]']]);
  const storage: Storage = {
    getItem: key => values.get(key) ?? null, setItem: (key,value) => values.set(key,value),
    removeItem: key => values.delete(key), clear: () => values.clear(), length: 2, key: () => null,
  };
  return { values, storage };
}

it("merges repeatedly without overwriting notes or duplicating bookmarks", () => {
  const { storage } = fixture();
  const data = parseBackup(JSON.stringify(sample));
  expect(mergeBackup(storage, data)).toBe(1);
  mergeBackup(storage, data);
  expect(storage.getItem(noteKey("dns"))).toBe("local");
  expect(storage.getItem(noteKey("rate-limiters"))).toBe("tokens");
  expect(JSON.parse(storage.getItem(BOOKMARK_KEY)!)).toEqual(["rate-limiters","dns"]);
});

it("rolls back a partially written backup", () => {
  const { storage, values } = fixture();
  const before = new Map(values);
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === noteKey("rate-limiters")) throw new Error("quota");
    write(key,value);
  };
  expect(() => mergeBackup(storage, parseBackup(JSON.stringify(sample)))).toThrow("quota");
  expect(values).toEqual(before);
});

it("rejects invalid file versions, notes and challenge IDs", () => {
  for (const override of [{version: 2}, {notes: {dns: 1}}, {solved: ["dns"]}, {completed: ["unknown"]}])
    expect(() => parseBackup(JSON.stringify({...sample, ...override}))).toThrow();
});
