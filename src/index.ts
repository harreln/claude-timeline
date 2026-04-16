import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { readHistoryIndex } from "./reader";
import { processAllSessions } from "./grouper";
import { loadState, saveState, getProcessedKeys, markProcessed } from "./state";

function parseArgs(args: string[]) {
  let since: string | undefined;
  let dryRun = false;
  let markProcessedMode = false;
  let usageMode = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--since" && args[i + 1]) {
      since = args[i + 1];
      i++;
    } else if (args[i] === "--dry-run") {
      dryRun = true;
    } else if (args[i] === "--mark-processed") {
      markProcessedMode = true;
    } else if (args[i] === "--usage") {
      usageMode = true;
    }
  }

  return { since, dryRun, markProcessedMode, usageMode };
}

async function handleMarkProcessed() {
  // Read event keys from stdin as JSON array
  const input = await Bun.stdin.text();
  const eventKeys: string[] = JSON.parse(input.trim());

  if (eventKeys.length === 0) {
    console.error("No event keys provided.");
    return;
  }

  const state = loadState();
  const updatedState = markProcessed(state, eventKeys);
  saveState(updatedState);
  console.error(`Marked ${eventKeys.length} event keys as processed.`);
}

function showUsage() {
  const usageFile = join(process.env.HOME!, ".claude-timeline", "usage.json");
  if (!existsSync(usageFile)) {
    console.log("No usage data yet. Stats are recorded after each scheduled sync.");
    return;
  }

  const lines = readFileSync(usageFile, "utf-8").trim().split("\n");
  const entries = lines.map((l) => JSON.parse(l));

  const totalCost = entries.reduce((sum: number, e: any) => sum + (e.cost_usd || 0), 0);
  const totalInput = entries.reduce((sum: number, e: any) => sum + (e.input_tokens || 0), 0);
  const totalOutput = entries.reduce((sum: number, e: any) => sum + (e.output_tokens || 0), 0);
  const totalCacheRead = entries.reduce((sum: number, e: any) => sum + (e.cache_read_tokens || 0), 0);

  console.log(`claude-timeline usage stats`);
  console.log(`===========================`);
  console.log(`Total syncs:        ${entries.length}`);
  console.log(`Total cost:         $${totalCost.toFixed(4)}`);
  console.log(`Avg cost per sync:  $${(totalCost / entries.length).toFixed(4)}`);
  console.log(`Total input tokens: ${totalInput.toLocaleString()}`);
  console.log(`Total output tokens:${totalOutput.toLocaleString()}`);
  console.log(`Cache read tokens:  ${totalCacheRead.toLocaleString()}`);
  console.log(``);
  console.log(`Recent syncs:`);
  for (const e of entries.slice(-5)) {
    const date = new Date(e.timestamp).toLocaleDateString();
    console.log(`  ${date} — $${(e.cost_usd || 0).toFixed(4)} | ${e.num_turns} turns | ${e.input_tokens + e.output_tokens} tokens`);
  }
}

function main() {
  const args = process.argv.slice(2);
  const { since, dryRun, markProcessedMode, usageMode } = parseArgs(args);

  if (usageMode) {
    showUsage();
    return;
  }

  if (markProcessedMode) {
    handleMarkProcessed();
    return;
  }

  const state = loadState();
  const processedKeys = getProcessedKeys(state);

  let sinceTimestamp: number | undefined;
  if (since) {
    sinceTimestamp = new Date(since).getTime();
  }

  const history = readHistoryIndex();
  const blocks = processAllSessions(history, sinceTimestamp, processedKeys);

  // Output JSON to stdout
  console.log(JSON.stringify(blocks, null, 2));

  if (dryRun || blocks.length === 0) {
    console.error(
      blocks.length > 0
        ? `\n${blocks.length} time blocks found.`
        : "\nNo new time blocks."
    );
  }
}

main();
