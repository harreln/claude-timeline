#!/bin/bash
# Wrapper that runs the claude-timeline agent and logs token usage.
# Called by launchd instead of invoking claude directly.

INSTALL_DIR="$(cd "$(dirname "$0")" && pwd)"
STATE_DIR="$HOME/.claude-timeline"
LOG_DIR="$STATE_DIR/logs"
USAGE_FILE="$STATE_DIR/usage.json"
PROMPT_FILE="$INSTALL_DIR/agent-prompt.md"

mkdir -p "$LOG_DIR"

# Build prompt with install dir substituted
PROMPT=$(sed "s|INSTALL_DIR|$INSTALL_DIR|g" "$PROMPT_FILE")

# Run claude and capture JSON output (pipe prompt via stdin to avoid ARG_MAX)
RESULT=$(echo "$PROMPT" | claude -p - \
    --output-format json \
    --allowedTools "Bash(bun *,cat *,echo *) mcp__claude_ai_Google_Calendar__create_event mcp__claude_ai_Google_Calendar__list_calendars mcp__claude_ai_Google_Calendar__list_events" \
    --max-budget-usd 1 \
    2>"$LOG_DIR/sync.err")

# Write the agent's text response to the log
echo "$RESULT" | python3 -c "
import json, sys
try:
    data = json.load(sys.stdin)
    print(data.get('result', ''))
except:
    print('Failed to parse claude output')
" > "$LOG_DIR/sync.log"

# Append usage stats
echo "$RESULT" | python3 -c "
import json, sys, datetime

try:
    data = json.load(sys.stdin)
except:
    sys.exit(0)

entry = {
    'timestamp': datetime.datetime.now().isoformat(),
    'cost_usd': data.get('total_cost_usd', 0),
    'duration_ms': data.get('duration_ms', 0),
    'num_turns': data.get('num_turns', 0),
    'input_tokens': data.get('usage', {}).get('input_tokens', 0),
    'output_tokens': data.get('usage', {}).get('output_tokens', 0),
    'cache_read_tokens': data.get('usage', {}).get('cache_read_input_tokens', 0),
    'cache_creation_tokens': data.get('usage', {}).get('cache_creation_input_tokens', 0),
}

# Append to usage log (one JSON object per line)
with open('$USAGE_FILE', 'a') as f:
    f.write(json.dumps(entry) + '\n')
"
