import { readFileSync, existsSync, readdirSync, statSync } from "fs";
import { join, basename } from "path";
import type { HistoryEntry, RawMessage } from "./types";

const CLAUDE_DIR = join(process.env.HOME!, ".claude");
const HISTORY_FILE = join(CLAUDE_DIR, "history.jsonl");
const PROJECTS_DIR = join(CLAUDE_DIR, "projects");

export function readHistoryIndex(): HistoryEntry[] {
  if (!existsSync(HISTORY_FILE)) return [];

  const lines = readFileSync(HISTORY_FILE, "utf-8").trim().split("\n");
  const entries: HistoryEntry[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      // skip malformed lines
    }
  }

  return entries;
}

export function encodeProjectPath(projectPath: string): string {
  // /Users/nick/Documents/ynabb → -Users-nick-Documents-ynabb
  return projectPath.replace(/\//g, "-");
}

export function projectShortName(projectPath: string): string {
  // /Users/nick/Documents/ynabb → ynabb
  // /home/user/projects/api → api
  // /Users/nick → home
  const home = process.env.HOME!;

  if (projectPath === home) return "home";

  const relative = projectPath.startsWith(home + "/")
    ? projectPath.slice(home.length + 1)
    : projectPath;

  // Strip common prefixes like Documents/, Projects/, repos/, src/, code/
  const stripped = relative.replace(
    /^(Documents|Projects|projects|repos|src|code)\//,
    ""
  );

  return stripped || basename(projectPath);
}

export function readSessionMessages(
  projectPath: string,
  sessionId: string
): RawMessage[] {
  const encoded = encodeProjectPath(projectPath);
  const projectDir = join(PROJECTS_DIR, encoded);

  if (!existsSync(projectDir)) return [];

  const messages: RawMessage[] = [];

  // Try root-level session JSONL file
  const sessionFile = join(projectDir, `${sessionId}.jsonl`);
  if (existsSync(sessionFile)) {
    messages.push(...parseJsonlFile(sessionFile));
  }

  // Also check subagent files for this session
  const sessionDir = join(projectDir, sessionId, "subagents");
  if (existsSync(sessionDir) && statSync(sessionDir).isDirectory()) {
    const files = readdirSync(sessionDir).filter((f) => f.endsWith(".jsonl"));
    for (const file of files) {
      messages.push(...parseJsonlFile(join(sessionDir, file)));
    }
  }

  // Sort by timestamp
  messages.sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  return messages;
}

function parseJsonlFile(filePath: string): RawMessage[] {
  const lines = readFileSync(filePath, "utf-8").trim().split("\n");
  const messages: RawMessage[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.type === "user" || msg.type === "assistant") {
        messages.push(msg);
      }
    } catch {
      // skip malformed lines
    }
  }

  return messages;
}

