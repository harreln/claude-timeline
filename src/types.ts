export interface HistoryEntry {
  display: string;
  pastedContents: Record<string, { id: number; type: string; content: string }>;
  timestamp: number; // Unix ms
  project: string; // e.g. "/Users/nick/Documents/ynabb"
  sessionId: string;
}

export interface RawMessage {
  type: "user" | "assistant" | "file-history-snapshot" | "progress" | "last-prompt";
  timestamp: string; // ISO 8601
  sessionId: string;
  cwd: string;
  version?: string;
  gitBranch?: string;
  isSidechain?: boolean;
  message?: {
    role: "user" | "assistant";
    content: string | ContentBlock[];
  };
}

export interface ContentBlock {
  type: "text" | "tool_use" | "tool_result";
  text?: string;
  name?: string; // tool name for tool_use
  input?: Record<string, unknown>;
}

export interface TimestampedPrompt {
  time: string; // ISO 8601
  text: string;
}

export interface TimeBlock {
  start: string; // ISO 8601
  end: string; // ISO 8601
  durationMinutes: number;
  project: string; // short name, e.g. "ynabb"
  branch: string;
  sessionId: string;
  userPrompts: string[]; // flat list for simple consumption
  promptTimeline: TimestampedPrompt[]; // ordered prompts with timestamps, for topic-split decisions
  toolsUsed: string[];
  filesModified: string[];
  messageCount: number;
  eventKey: string; // "start|project|sessionPrefix" for dedup
}

export interface State {
  lastProcessedTimestamp: string; // ISO 8601
  processedEventKeys: string[];
}
