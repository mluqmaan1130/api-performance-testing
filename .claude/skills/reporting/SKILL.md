---
name: reporting
description: >
  Use this skill to format and post execution results as Slack Block Kit messages. Defines the standard Slack output format for single-run failure reports and pass verdicts. Uses the retrieval skill for data gathering and classification.
---

# 🚨 Execution Reporting

Format and post execution results to Slack using Block Kit. This skill defines the **output format only** — data gathering and classification are handled by the [`retrieval`](../retrieval/SKILL.md) skill.

> ⚠️ **OUTPUT RULES — NO YAPPING**
>
> Your final Slack output must contain **ONLY** the formatted report below. No preamble, no analysis steps, no explanations, no section headers, no bullet-point summaries.

---

## Pre-Report Data Gathering

Before producing any output, complete these steps **silently** (no output to user):

1. ✅ **Read the [`retrieval`](../retrieval/SKILL.md) skill** — it handles `config.json` loading, `fetch_failed_results`, error classification, severity calculation, and failure threshold filtering
2. ✅ **Call `fetch_failed_results`** with the execution ID
3. ✅ **If `fetch_failed_results` indicates no response.csv was found**, fall back to the MCP-based approach documented in [`retrieval`](../retrieval/SKILL.md) under "Fallback: MCP Tools"
4. ✅ **Apply the retrieval skill's classification** (Step 2) and threshold filtering (Step 3) — only include resources with >50% failure rate

> All data retrieval and classification is handled by the `retrieval` skill. Do NOT call `describe_tools` or multiple MCP tools for data gathering.

---

## Slack Block Kit Output Format

All reports are posted via `post_slack_message`. This is the **only** output format.

### Failure Report

Post failures as a Slack message (or thread reply when `SLACK_THREAD_TS` is available):

```json
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<SLACK_THREAD_TS>",
  "text": "🔴 Execution #<id> — <Config Name> | FAIL | <passed>/<total> requests passed (<X>% success)",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "Failures" }
    },
    {
      "type": "context",
      "elements": [
        { "type": "mrkdwn", "text": "APIs exceeding >50% failure rate — rerun recommended to check for persistent errors" }
      ]
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "`POST /data-platform/v1/client-lookup` — *100%* (3/3)\n> ⚪ Duration breach (Low: 2.6% - P95(2350ms) is 60ms over 2,290ms)\n> _Action: Consider updating benchmark CSV_"
      }
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "`GET /kyc-pii/v1/kyc/token/example-kyc` — *100%* (3/3)\n> 🔴 HTTP 403 Forbidden\n> _Action: Verify test runner IP allowlist_"
      }
    }
  ]
})
```

#### Format per API (one `section` block each)

```
`<METHOD> </path>` — *<fail_rate>%* (<failed>/<total>)
> <severity_emoji> <severity_description>
> _Action: <recommendation>_
```

Severity classification and action recommendations come from the [`retrieval`](../retrieval/SKILL.md) skill (Step 2).

#### Verdict Line Values (for `text` field)

All values come from the `fetch_failed_results` output:
- `<id>` → `# Execution #<id>` header
- `<Config Name>` → `# Execution #<id> — <Config Name>` header
- `<passed>/<total>` → `# Total: X requests | Passed: Y | Failed: Z`
- `<X>% success` → `# Success rate: X%`

### Pass Report

When all tests pass, post just the verdict line:

```json
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<SLACK_THREAD_TS>",
  "text": "🟢 Execution #<id> — <Config Name> | PASS | <N>/<N> requests passed (100% success) | P95=<X>ms · P99=<X>ms",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "🟢 *Execution #<id> — <Config Name>* | PASS | <N>/<N> requests passed (100% success) | P95=<X>ms · P99=<X>ms | <link>"
      }
    }
  ]
})
```

Additional values for pass reports:
- `P95`/`P99` → from `# Response times — P50: Xms | P95: Xms | P99: Xms`
- `<link>` → from `# Link:`

---

## Block Kit Rules

1. **Use `blocks` with at least one block** — do NOT omit `blocks` or pass an empty array.
2. **No `attachments`** — failure reports use plain `blocks[]`, no colored sidebar.
3. **One `section` block per failed API** — each API gets its own section with severity + action.
4. **`text` field = verdict line** — this is the plain-text fallback for notifications.
5. **`thread_ts`** — thread under the initial execution notification when available. Omit when posting as a standalone message.
6. **Post via `post_slack_message`** — do NOT output plain text to stdout.
7. **One message per report** — do NOT re-send or duplicate after a successful post.

---

## Recommended Actions

| Error Type | Action |
|------------|--------|
| 🔴 HTTP 500 | Escalate to backend team; check server logs |
| 🔴 HTTP 403 | Verify test runner IP allowlist; check auth config |
| 🔴 Connection reset / socket error | Check service health; may be transient |
| 🟠 Duration > 50% over | Check recent deployments for regression |
| 🟡 Duration 10-50% over | Rerun to confirm; investigate if persistent |
| ⚪ Duration < 10% over | Consider updating benchmark CSV |
| 🔴 50%+ failure on single API | Investigate that microservice |

---

## Common Mistakes

| ❌ Don't | ✅ Do |
|----------|-------|
| Call multiple MCP tools for data gathering | Use `fetch_failed_results` local tool (via retrieval skill) |
| List ALL failed resources | Only include resources above `failure_threshold_percent` from config.json |
| Use hardcoded thresholds | Read from `.claude/config.json` (via retrieval skill) |
| Output analysis steps or explanations | Output ONLY the Slack Block Kit report |
| Add headers like "### Results" or "Here's what I found" | Post directly via `post_slack_message` |
| Classify by HTTP response code alone | Read the `failureMessage` text to determine error type (retrieval skill Step 2) |
| Output plain text to stdout | Always use `post_slack_message` |
