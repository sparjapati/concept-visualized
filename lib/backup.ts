import { BOOKMARK_KEY, createCompletedConcepts, SOLVED_KEY } from "./completed-concepts";
import { challenges } from "./paths";
import { indexedConcept } from "./site-index";

export const recentKey = "sdv:last-concept";
export const noteKey = (slug: string) => "sdv:note:" + slug;

export type Backup = {
  version: 1;
  completed: string[];
  bookmarks: string[];
  solved: string[];
  notes: Record<string, string>;
  recent: string | null;
};

const known = (s: unknown): s is string => typeof s === "string" && !!indexedConcept(s);
function list(value: unknown) {
  if (!Array.isArray(value) || !value.every(known)) throw new Error("Unknown concept");
  return [...new Set(value)];
}

export function parseBackup(raw: string): Backup {
  const data = JSON.parse(raw);
  if (data?.version !== 1 || (data.recent !== null && !known(data.recent)) ||
      !data.notes || typeof data.notes !== "object" || Array.isArray(data.notes) ||
      !Object.entries(data.notes).every(([slug,text]) => known(slug) && typeof text === "string"))
    throw new Error("Invalid backup");
  const solved = list(data.solved);
  if (!solved.every(s => Object.hasOwn(challenges, s))) throw new Error("Unknown challenge");
  return { version: 1, completed: list(data.completed), bookmarks: list(data.bookmarks),
    solved, recent: data.recent, notes: data.notes };
}

export function mergeBackup(storage: Storage, backup: Backup) {
  const before = new Map<string, string | null>();
  let conflicts = 0;
  function put(key: string, value: string) {
    const old = storage.getItem(key);
    if (old === value) return;
    storage.setItem(key, value);
    before.set(key, old);
  }
  try {
    for (const [key, incoming] of [[createCompletedConcepts.KEY, backup.completed],
      [BOOKMARK_KEY, backup.bookmarks], [SOLVED_KEY, backup.solved]] as const) {
      if (!incoming.length) continue;
      const local = list(JSON.parse(storage.getItem(key) ?? "[]"));
      put(key, JSON.stringify([...new Set([...local, ...incoming])]));
    }
    for (const [slug, text] of Object.entries(backup.notes)) {
      const local = storage.getItem(noteKey(slug));
      if (local && local !== text) conflicts++;
      else if (text) put(noteKey(slug), text);
    }
    if (backup.recent && !storage.getItem(recentKey)) put(recentKey, backup.recent);
  } catch (error) {
    for (const [key, old] of [...before].reverse()) {
      if (old === null) storage.removeItem(key);
      else storage.setItem(key, old);
    }
    throw error;
  }
  return conflicts;
}
