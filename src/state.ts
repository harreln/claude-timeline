import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import type { State } from "./types";

const STATE_DIR = join(process.env.HOME!, ".claude-timeline");
const STATE_FILE = join(STATE_DIR, "state.json");
const PRUNE_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function loadState(): State {
  if (!existsSync(STATE_FILE)) {
    return {
      lastProcessedTimestamp: new Date(0).toISOString(),
      processedEventKeys: [],
    };
  }

  return JSON.parse(readFileSync(STATE_FILE, "utf-8"));
}

export function saveState(state: State): void {
  if (!existsSync(STATE_DIR)) {
    mkdirSync(STATE_DIR, { recursive: true });
  }

  // Prune old keys
  const cutoff = Date.now() - PRUNE_AGE_MS;
  state.processedEventKeys = state.processedEventKeys.filter((key) => {
    const dateStr = key.split("|")[0];
    return new Date(dateStr).getTime() > cutoff;
  });

  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

export function getProcessedKeys(state: State): Set<string> {
  return new Set(state.processedEventKeys);
}

export function markProcessed(state: State, eventKeys: string[]): State {
  const existing = new Set(state.processedEventKeys);
  for (const key of eventKeys) {
    existing.add(key);
  }

  const latestTimestamp = eventKeys.reduce((latest, key) => {
    const dateStr = key.split("|")[0];
    return dateStr > latest ? dateStr : latest;
  }, state.lastProcessedTimestamp);

  return {
    lastProcessedTimestamp: latestTimestamp,
    processedEventKeys: [...existing],
  };
}
