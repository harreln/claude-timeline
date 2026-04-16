# claude-timeline

Retroactively timeblock your week by analyzing [Claude Code](https://docs.anthropic.com/en/docs/claude-code) conversation history and posting summary events to Google Calendar.

See what you worked on each hour of the day without manual time tracking.

## How it works

1. A **TypeScript CLI** reads your Claude Code conversation history (`~/.claude/history.jsonl`), groups activity into time blocks (30-min slots, merged when consecutive), and outputs structured JSON.
2. A **scheduled agent** (via macOS `launchd`) runs daily at 2:17am, uses Claude to generate concise event titles from your prompts, and posts events to Google Calendar through Claude Code's MCP integration.

Calendar events look like:

- "Worked on feature X" — 2:00pm-4:30pm
- "Debugging API" — 5:00pm-6:00pm
- "Clean up front end component" — 7:30pm-8:00pm

Long sessions are kept as single events. If you switch tasks mid-session, the agent splits them into separate events.

## Prerequisites

- [Bun](https://bun.sh) runtime
- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI (`claude` in PATH)
- A Google Calendar (create a dedicated "Claude" calendar to keep work logs separate)

## Setup

```bash
git clone https://github.com/harreln/claude-timeline.git
cd claude-timeline
bash setup.sh
```

The setup script will:

1. Install dependencies
2. Ask for your Google Calendar ID and timezone
3. Install a `launchd` job that runs daily at 2:17am (fires on wake if laptop was asleep)
4. Test that the CLI can read your conversation history

After setup, authenticate Google Calendar MCP once:

1. Run `claude` interactively
2. Type `/mcp`
3. Select "claude.ai Google Calendar" and complete the OAuth flow

## Usage

### Automatic (default)

The launchd job runs daily at 2:17am. If your laptop is asleep, it fires when you open it. Check logs at `~/.claude-timeline/logs/`.

### Manual

```bash
# Preview what would be posted (no side effects)
bun run src/index.ts

# Trigger the scheduled sync now
launchctl kickstart gui/$(id -u)/com.claude-timeline.sync

# Reprocess from a specific date
bun run src/index.ts --since 2025-01-01

# Check token usage and costs
bun run src/index.ts --usage
```

### CLI flags

| Flag                 | Description                                                   |
| -------------------- | ------------------------------------------------------------- |
| `--dry-run`          | Alias for default behavior (outputs JSON, no state update)    |
| `--since YYYY-MM-DD` | Reprocess blocks from this date onward                        |
| `--mark-processed`   | Read event keys from stdin (JSON array) and mark as processed |
| `--usage`            | Show token usage and cost stats from scheduled runs           |

## How time blocks work

- Each user prompt is assigned to a **30-minute slot** (floored to :00 or :30)
- Consecutive slots within the same session are **merged** into a single block — a 3-hour coding session becomes one event, not six
- A gap of 30+ minutes with no prompts splits into separate blocks
- The scheduled agent can further **split by topic** if your prompts show a clear task change

## Cost

Each scheduled sync uses `claude -p` with `--max-budget-usd 1` as a safety cap. In practice, a typical sync with a handful of blocks costs a few cents. Run `bun run src/index.ts --usage` to track spend over time.

## State

Processed event keys are tracked in `~/.claude-timeline/state.json` to prevent duplicates. Keys older than 30 days are pruned automatically.

## Uninstall

```bash
bash uninstall.sh
```

## macOS only (for now)

The scheduled execution uses `launchd`. Linux support (systemd timer) could be added — PRs welcome.
