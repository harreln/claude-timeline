import type {
  HistoryEntry,
  RawMessage,
  TimeBlock,
  TimestampedPrompt,
  ContentBlock,
} from "./types";
import { readSessionMessages, projectShortName } from "./reader";

const SLOT_MS = 30 * 60 * 1000; // 30 minutes

function floorToSlot(timestamp: number): number {
  return Math.floor(timestamp / SLOT_MS) * SLOT_MS;
}

interface SlotData {
  slotStart: number;
  userPrompts: string[];
  promptTimeline: TimestampedPrompt[];
  toolsUsed: Set<string>;
  filesModified: Set<string>;
  messageCount: number;
  branch: string;
}

function extractToolInfo(message: RawMessage): {
  tools: string[];
  files: string[];
} {
  const tools: string[] = [];
  const files: string[] = [];

  if (!message.message?.content || typeof message.message.content === "string")
    return { tools, files };

  for (const block of message.message.content as ContentBlock[]) {
    if (block.type === "tool_use" && block.name) {
      tools.push(block.name);
      // Extract file paths from Edit/Write tool inputs
      if (
        (block.name === "Edit" || block.name === "Write") &&
        block.input?.file_path
      ) {
        files.push(block.input.file_path as string);
      }
    }
  }

  return { tools, files };
}

export function groupIntoBlocks(
  sessionEntries: HistoryEntry[],
  enrichmentMessages: RawMessage[]
): TimeBlock[] {
  if (sessionEntries.length === 0) return [];

  const project = sessionEntries[0].project;
  const sessionId = sessionEntries[0].sessionId;
  const shortName = projectShortName(project);

  // Build slots from history entries (primary source — always available)
  const slotMap = new Map<number, SlotData>();

  for (const entry of sessionEntries) {
    const slotStart = floorToSlot(entry.timestamp);
    const existing = slotMap.get(slotStart);

    const prompt = truncate(entry.display, 300);
    const timestamped: TimestampedPrompt = {
      time: new Date(entry.timestamp).toISOString(),
      text: prompt,
    };

    if (existing) {
      existing.userPrompts.push(prompt);
      existing.promptTimeline.push(timestamped);
      existing.messageCount++;
    } else {
      slotMap.set(slotStart, {
        slotStart,
        userPrompts: [prompt],
        promptTimeline: [timestamped],
        toolsUsed: new Set(),
        filesModified: new Set(),
        messageCount: 1,
        branch: "",
      });
    }
  }

  // Enrich with session file data (tools, files, branch)
  for (const msg of enrichmentMessages) {
    const ts = new Date(msg.timestamp).getTime();
    const slotStart = floorToSlot(ts);
    const slot = slotMap.get(slotStart);
    if (!slot) continue;

    if (msg.gitBranch && !slot.branch) {
      slot.branch = msg.gitBranch;
    }

    if (msg.type === "assistant") {
      const { tools, files } = extractToolInfo(msg);
      for (const t of tools) slot.toolsUsed.add(t);
      for (const f of files) slot.filesModified.add(f);
      slot.messageCount++;
    }
  }

  // Sort slots by time
  const sortedSlots = [...slotMap.values()].sort(
    (a, b) => a.slotStart - b.slotStart
  );

  // Merge consecutive slots into TimeBlocks
  const blocks: TimeBlock[] = [];
  let current: {
    startSlot: number;
    endSlot: number;
    userPrompts: string[];
    promptTimeline: TimestampedPrompt[];
    toolsUsed: Set<string>;
    filesModified: Set<string>;
    messageCount: number;
    branch: string;
  } | null = null;

  for (const slot of sortedSlots) {
    if (current && slot.slotStart === current.endSlot + SLOT_MS) {
      // Consecutive — merge
      current.endSlot = slot.slotStart;
      current.userPrompts.push(...slot.userPrompts);
      current.promptTimeline.push(...slot.promptTimeline);
      for (const t of slot.toolsUsed) current.toolsUsed.add(t);
      for (const f of slot.filesModified) current.filesModified.add(f);
      current.messageCount += slot.messageCount;
      if (slot.branch && !current.branch) current.branch = slot.branch;
    } else {
      // Gap — flush current and start new
      if (current) {
        blocks.push(buildTimeBlock(current, shortName, sessionId));
      }
      current = {
        startSlot: slot.slotStart,
        endSlot: slot.slotStart,
        userPrompts: [...slot.userPrompts],
        promptTimeline: [...slot.promptTimeline],
        toolsUsed: new Set(slot.toolsUsed),
        filesModified: new Set(slot.filesModified),
        messageCount: slot.messageCount,
        branch: slot.branch,
      };
    }
  }

  if (current) {
    blocks.push(buildTimeBlock(current, shortName, sessionId));
  }

  return blocks;
}

function buildTimeBlock(
  merged: {
    startSlot: number;
    endSlot: number;
    userPrompts: string[];
    promptTimeline: TimestampedPrompt[];
    toolsUsed: Set<string>;
    filesModified: Set<string>;
    messageCount: number;
    branch: string;
  },
  project: string,
  sessionId: string
): TimeBlock {
  const start = new Date(merged.startSlot).toISOString();
  // End is the end of the last slot (slot start + 30 min)
  const end = new Date(merged.endSlot + SLOT_MS).toISOString();
  const durationMinutes = (merged.endSlot + SLOT_MS - merged.startSlot) / 60000;
  const sessionPrefix = sessionId.slice(0, 8);

  return {
    start,
    end,
    durationMinutes,
    project,
    branch: merged.branch || "unknown",
    sessionId,
    userPrompts: merged.userPrompts,
    promptTimeline: merged.promptTimeline,
    toolsUsed: [...merged.toolsUsed],
    filesModified: [...merged.filesModified],
    messageCount: merged.messageCount,
    eventKey: `${start}|${project}|${sessionPrefix}`,
  };
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen) + "...";
}

export function processAllSessions(
  historyEntries: HistoryEntry[],
  sinceTimestamp?: number,
  processedKeys?: Set<string>
): TimeBlock[] {
  // Group history entries by sessionId
  const bySession = new Map<string, HistoryEntry[]>();

  for (const entry of historyEntries) {
    if (sinceTimestamp && entry.timestamp < sinceTimestamp) continue;

    const existing = bySession.get(entry.sessionId) || [];
    existing.push(entry);
    bySession.set(entry.sessionId, existing);
  }

  const allBlocks: TimeBlock[] = [];

  for (const [sessionId, entries] of bySession) {
    // Try to load enrichment data from session files
    const enrichment = readSessionMessages(entries[0].project, sessionId);

    const blocks = groupIntoBlocks(entries, enrichment);

    for (const block of blocks) {
      // Skip already-processed blocks
      if (processedKeys?.has(block.eventKey)) continue;
      allBlocks.push(block);
    }
  }

  // Sort all blocks chronologically
  allBlocks.sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
  );

  return allBlocks;
}
