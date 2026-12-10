---
name: compare
description: >
  Use this skill to compare two executions side-by-side and classify failures as persistent or flaky.
  Uses the `fetch_failed_results` local tool to retrieve pre-filtered failure data for each execution,
  then classifies based on execution-level PASS/FAIL and >50% failure rate threshold.
---

# Compare

## When to Use
- User asks to **compare** two executions
- User says "compare #12345 with #67890", "diff these runs", "check if failures persist"
- Often used after a rerun (see the [`rerun`](../rerun/SKILL.md) skill)

## Failure Threshold Rule
**Only treat APIs with >50% request failure rate as failures.** Ignore everything below 50%.

## Output Rule
Post directly to Slack using the `post_slack_message` local tool with Block Kit JSON.

**You MUST still perform all workflow steps internally** (fetch data, calculate failure rates, classify APIs). Only the **final Slack posts** are restricted — they must contain ONLY the formatted comparison, nothing else:
- ❌ No analysis steps or reasoning
- ❌ No "Below 50%" explanations
- ❌ No overall metrics tables or summary paragraphs
- ✅ Just the Block Kit comparison posted via `post_slack_message`

## Workflow

### Step 1: Check First Run

Call `fetch_failed_results` for the first execution:
```
fetch_failed_results({ execution_id: "<exec_id_1>" })
```

Check the `Result: PASS/FAIL` line in the output:
- **If FAIL** → parse the `# Per-resource request counts:` section, calculate failure rate per resource (`failed / total × 100`), keep only resources with >50% failure rate. For those resources, read the failed CSV rows and classify errors from the `failureMessage` column using the rules in [`retrieval`](../retrieval/SKILL.md) Step 2.
- **If PASS** → skip resource failure checks. All resources are considered passing.

### Step 2: Check Rerun (Second Run)

Call `fetch_failed_results` for the second execution:
```
fetch_failed_results({ execution_id: "<exec_id_2>" })
```

Check the `Result: PASS/FAIL` line in the output:
- **If FAIL** → parse the `# Per-resource request counts:` section, calculate failure rate per resource, keep only resources with >50% failure rate. Classify errors same as Step 1.
- **If PASS** → skip resource failure checks. All resources are considered passing.

### Step 3: Classify Failures

Compare the failing resources (>50%) from each execution:

| First run resource | Rerun resource | Classification |
|--------------------|----------------|----------------|
| >50% fail rate | >50% fail rate (same resource) | **Persistent** 🔴 |
| >50% fail rate | PASS (execution passed or resource ≤50%) | **Flaky** |
| PASS (execution passed or resource ≤50%) | >50% fail rate | **Flaky** |

Count total persistent and total flaky.

### Step 4: Post Comparison Header
Always post this first. In the header text: use ✅ emoji when there are zero persistent errors, 🔄 otherwise. 

> **⚠️ CRITICAL: You MUST include the `blocks` array.** The `text` field is ONLY a plain-text fallback for notifications — it is NOT what gets displayed. Without `blocks`, Slack renders the message as plain text with no formatting. The `blocks` array is what creates the rich Block Kit header, summary fields, and buttons.

```json
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<SLACK_THREAD_TS>",
  "text": "<emoji> Comparison: #<exec1_id> vs #<exec2_id> — X persistent · Y flaky",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "<emoji> Comparison: #<exec1_id> vs #<exec2_id>" }
    },
    {
      "type": "section",
      "fields": [
        { "type": "mrkdwn", "text": "*Persistent:* X 🔴" },
        { "type": "mrkdwn", "text": "*Flaky:* Y" }
      ]
    },
    {
      "type": "actions",
      "elements": [
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "📊 Exec #<exec1_id>" },
          "url": "https://a.testable.io/results/<exec1_id>",
          "action_id": "view_exec1"
        },
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "📊 Exec #<exec2_id>" },
          "url": "https://a.testable.io/results/<exec2_id>",
          "action_id": "view_exec2"
        }
      ]
    }
  ]
})
```

> **DO NOT** post this header using only the `text` field without `blocks`. If you omit `blocks`, the message will appear as ugly plain text in Slack.

### Step 4.5: Add Celebrate Reaction if No Persistent Errors
**If there are NO persistent errors** → add a 🎉 celebrate reaction to the Slack thread parent message:

```
add_slack_reaction({
  channel: "<SLACK_CHANNEL_ID>",
  timestamp: "<SLACK_THREAD_TS>",
  reaction: "tada"
})
```

### Step 5: Post Persistent Errors if Any

**If there ARE persistent errors** → post persistent errors message with red bar AND TAG THE SLACK TEAM.

> The Slack tag is in your system prompt as `SLACK_NOTIFY_TAG`. It is already pre-formatted — paste it as-is into the message text. Do not modify or re-format it.

```
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<SLACK_THREAD_TS>",
  "text": "🚨 Persistent Errors",
  "unfurl_links": false,
  "attachments": [
    {
      "color": "#e01e5a",
      "blocks": [
        {
          "type": "header",
          "text": { "type": "plain_text", "text": "🚨 Persistent Errors" }
        },
        {
          "type": "context",
          "elements": [
            { "type": "mrkdwn", "text": "Failing on both runs — dev attention needed" }
          ]
        },
        {
          "type": "section",
          "text": {
            "type": "mrkdwn",
            "text": "`POST /login`\n> 🔴 HTTP 403 Forbidden\n> _Action: Investigate auth service_\n> <https://a.testable.io/results/<exec1_id>|#<exec1_id>>: ❌ 66.7% · <https://a.testable.io/results/<exec2_id>|#<exec2_id>>: ❌ 66.7%"
          }
        },
        { "type": "divider" },
        {
          "type": "section",
          "text": {
            "type": "mrkdwn",
            "text": "🚨 *Persistent failures detected* — cc <SLACK_NOTIFY_TAG>\n*Please review the errors above and investigate.*"
          }
        }
      ]
    }
  ]
})
```

### Step 6: Post Flaky Errors (if any)

**If there ARE flaky errors** → post flaky errors (errors where >failure threshold ONLY) message (no colored bar):

```
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<SLACK_THREAD_TS>",
  "text": "Flaky Errors — Y APIs failing on one run only",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "Flaky Errors" }
    },
    {
      "type": "context",
      "elements": [
        { "type": "mrkdwn", "text": "Failing on one run only — no action needed" }
      ]
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "`GET /derivatives`\n> Duration breach (High: 52.1% - P95(1703ms) is 583ms over 1120ms)\n> _Action: Check recent deployments for regression_\n> <https://a.testable.io/results/<exec1_id>|#<exec1_id>>: ❌ 100% · <https://a.testable.io/results/<exec2_id>|#<exec2_id>>: ✅ PASS"
      }
    }
  ]
})
```

**If there are NO flaky errors** → skip this step entirely.

For the passing execution side, show `✅ PASS` instead of a percentage.

---

## Message Format Reference

### Per-API Text Format (Persistent — inside red bar)
```
`<METHOD> </path>`
> <severity_emoji> <severity_description>
> _Action: <recommendation>_
> <exec1_link|#exec1_id>: <result_emoji> <fail_rate>% · <exec2_link|#exec2_id>: <result_emoji> <fail_rate>%
```

### Per-API Text Format (Flaky — no bar)
```
`<METHOD> </path>`
> <severity_description>
> _Action: <recommendation>_
> <exec1_link|#exec1_id>: <result_emoji> <fail_rate>% · <exec2_link|#exec2_id>: <result_emoji> PASS
```

- `<result_emoji>` is ❌ for >50% fail rate, ✅ for ≤50% or when the entire execution passed
- For the passing execution, show `✅ PASS` instead of a percentage
- For persistent errors, include the severity emoji (🔴🟠🟡⚪) on the severity line
- For flaky errors, omit the severity emoji — just the text description
- Each API is a separate `section` block
- All API details (severity, action, exec links) use `>` blockquote in Slack mrkdwn

### Severity Descriptions
- `🔴 HTTP <code> <status>` — for HTTP status failures (e.g., `🔴 HTTP 403 Forbidden`)
- `🔴 API error response` — for responses containing error content
- `🟠 Duration breach (High: X% - P95(Xms) is Xms over Xms)` — for high duration breaches
- `🟡 Duration breach (Medium: X% - P95(Xms) is Xms over Xms)` — for medium duration breaches
- `⚪ Duration breach (Low: X% - P95(Xms) is Xms over Xms)` — for low duration breaches

Make **Action Recommendations** based on the error type and severity.

### Duration Breach Severity Calculation

For duration breaches (error contains `"The operation lasted too long"` or `"lasted too long"`), calculate severity as follows:

1. **Get per-resource P95** from the `# Per-resource request counts:` section. Failed resources (>50% failure rate) have `P95=Xms` appended:
   ```
   # get /v1/client/system-status: 3/3 failed (100.0%) P95=1703ms
   ```
2. **Get benchmark_ms** from any `failureMessage`: parse "should not have lasted longer than **Y** milliseconds" → `benchmark_ms = Y`
3. **Calculate average P95**: If the resource failed in both executions, `avg_p95 = (exec1_p95 + exec2_p95) / 2`. If flaky (only one execution failed), use that execution's P95 directly.
4. **Calculate breach**:
   - `over_ms = avg_p95 - benchmark_ms`
   - `over_pct = (over_ms / benchmark_ms) × 100`, rounded to one decimal place
   - If `over_ms ≤ 0`, treat as ⚪ Low with 0% breach
5. **Apply severity thresholds** from `.claude/config.json` (`severity_thresholds`):
   - `over_pct > severity_thresholds.duration_breach_high_percent` (default 50%) → 🟠 High
   - `over_pct` between `duration_breach_medium_percent` and `duration_breach_high_percent` (default 10–50%) → 🟡 Medium
   - `over_pct < severity_thresholds.duration_breach_medium_percent` (default 10%) → ⚪ Low
6. **Format**: `"(SeverityLabel: <over_pct>% - P95(<avg_p95>) is <over_ms>ms over [benchmark]ms)"`. Example: `"🟡 Duration breach (Medium: 30.2% - P95(1458ms) is 338ms over 1120ms)"`.

For non-duration errors (HTTP status, API error, etc.), severity is always 🔴 Critical.

---

## Message Posting Rules

1. **Header block** — Use Unicode emoji (🔄 ✅ ❌), NOT `:shortcode:` emoji (header only supports `plain_text`).
2. **Summary section** — Use `fields` for a side-by-side layout showing persistent count and flaky count only.
3. **Red bar** — Persistent errors message uses a single attachment with `color: "#e01e5a"`. Content goes inside `attachments[].blocks`, NOT top-level `blocks`.
4. **Notification tag** — Only in the persistent errors message. If a Slack tag is configured, include it at the end. If no tag configured, skip the notification section block.
5. **Flaky message** — Uses plain `blocks[]`, no attachments, no colored bars.
6. All messages use the same `channel` and `thread_ts`.
7. **⚠️ `blocks` rules** — include `blocks` with at least one block when the message uses top-level Block Kit formatting (header, flaky errors, comparison header). **OMIT `blocks` entirely** (do not pass it at all, not even as `[]`) when all content is inside `attachments` (e.g., persistent errors with colored sidebar). Slack rejects empty `blocks` arrays with `invalid_blocks`.
8. **⚠️ NO DUPLICATE SENDS** — call `post_slack_message` exactly **once** per message (Steps 4, 5, 6) if needed according to the rules. After a successful `"Message posted to Slack successfully"` response, that message is DONE. Do NOT re-send it, do NOT post the same content again, do NOT retry. Move to the next step immediately.
9. **⚠️ EXACT MESSAGE COUNT** — the maximum number of `post_slack_message` calls for an entire comparison is **3** (header + persistent + flaky). Most comparisons use 1,2 or 3 depending if there are persistent and flaky errors. Do not send extra messages.
10. **⚠️ CELEBRATE REACTION IS REQUIRED** — when persistent count is 0, you MUST call `add_slack_reaction` with `reaction: "tada"` after posting the header. Do not skip this step.

## Scenario Quick Reference

### FAIL + PASS (first run fails, rerun passes)

1. `fetch_failed_results` for first run → Result: FAIL → parse the `# Per-resource request counts:` section. For each resource with >50% failure rate, extract:
   - **Resource name** (e.g., `get /v1/client/system-status`)
   - **Failure rate** (e.g., `100.0%`)
   - **P95** from the summary line (e.g., `P95=1703ms`)
   - **Error type** from the `failureMessage` CSV column — classify as HTTP error, API error, or duration breach
   - **Benchmark** (for duration breaches): parse from failureMessage `"should not have lasted longer than X milliseconds"`
2. `fetch_failed_results` for second run → Result: PASS → **no resource parsing needed, all resources in the rerun passing**
3. **Classify**: every resource that was >50% in the first run is **Flaky** (it failed in run 1, passed in run 2). Persistent count = 0. The error details (severity, P95, failure rate, action) all come from the **first run's data**.
4. **Post header** — call `post_slack_message` with the FULL `blocks` array (header + section + actions). Example:

```json
post_slack_message({
  "channel": "C0APM332YAD",
  "thread_ts": "1775108972.202099",
  "text": "✅ Comparison: #30762744 vs #30787561 — 0 persistent · 1 flaky",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "✅ Comparison: #30762744 vs #30787561" }
    },
    {
      "type": "section",
      "fields": [
        { "type": "mrkdwn", "text": "*Persistent:* 0 🔴" },
        { "type": "mrkdwn", "text": "*Flaky:* 1" }
      ]
    },
    {
      "type": "actions",
      "elements": [
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "📊 Exec #30762744" },
          "url": "https://a.testable.io/results/30762744",
          "action_id": "view_exec1"
        },
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "📊 Exec #30787561" },
          "url": "https://a.testable.io/results/30787561",
          "action_id": "view_exec2"
        }
      ]
    }
  ]
})
```

5. **Add celebrate reaction** via `add_slack_reaction` with `reaction: "tada"` — persistent count is 0, so this is required
6. **Skip Step 5** — because there are no persistent errors
7. **Post flaky errors** — call `post_slack_message` with the FULL `blocks` array (header + context + section per API). ONLY inlcude errors where failure rate > threshold. Example:

```json
post_slack_message({
  "channel": "C0APM332YAD",
  "thread_ts": "1775108972.202099",
  "text": "Flaky Errors — 1 APIs failing on one run only",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "header",
      "text": { "type": "plain_text", "text": "Flaky Errors" }
    },
    {
      "type": "context",
      "elements": [
        { "type": "mrkdwn", "text": "Failing on one run only — no action needed" }
      ]
    },
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "`GET /example`\n> Duration breach (High: 52.1% - P95(1703ms) is 583ms over 1120ms)\n> _Action: Check recent deployments_\n> <https://a.testable.io/results/30762744|#30762744>: ❌ 100% · <https://a.testable.io/results/30787561|#30787561>: ✅ PASS"
      }
    }
  ]
})
```

8. Respond with `"Posted comparison to Slack."`

**Total tool calls**: 2× `fetch_failed_results` + 1× `post_slack_message` (header) + 1× `add_slack_reaction` + 1× `post_slack_message` (flaky) = **5 tool calls total**

⚠️ **`blocks` rules**: Include `blocks` with content for messages that use top-level Block Kit (header message, flaky errors). **OMIT `blocks` entirely** for attachment-only messages (persistent errors with red sidebar) — do NOT pass `"blocks": []`. Slack rejects empty blocks arrays.

### FAIL + FAIL (both runs fail)
1. `fetch_failed_results` for both → parse resources for each
2. Classify: same resource >50% in both = Persistent; only in one = Flaky
3. Post header (🔄 emoji) — once
4. Post persistent errors — once (tag team)
5. Post flaky errors if any — once
6. No celebrate reaction (persistent > 0)

### PASS + PASS (both runs pass)
1. `fetch_failed_results` for both → both PASS
2. 0 persistent, 0 flaky
3. Post header (✅ emoji) — once
4. Add celebrate reaction
5. No persistent or flaky messages needed

---

## Common Mistakes to Avoid

❌ **Passing an empty `blocks` array** — `"blocks": []` causes Slack to reject the message with `invalid_blocks`. Either include blocks with at least one block element, or omit the `blocks` parameter entirely. For attachment-only messages (persistent errors with colored sidebar), do NOT include `blocks`.

❌ **Omitting `blocks` when they are needed** — For messages with top-level formatting (header, flaky errors), you MUST include `blocks` with content. Without blocks, Slack renders only the plain `text` fallback with broken shortcode emoji.

❌ **Posting the same message multiple times** — After `post_slack_message` returns `"Message posted to Slack successfully"`, that message is DONE. Do not call it again with the same or similar content.

❌ **Skipping `add_slack_reaction`** — When persistent count is 0, the celebrate reaction is mandatory. Call `add_slack_reaction({ channel, timestamp, reaction: "tada" })` after posting the header.

❌ **Posting plain text to stdout instead of using `post_slack_message`** — All comparison output goes through the Slack tool, never as text responses.

❌ **Re-analyzing or re-posting after a successful tool call** — Each step produces one tool call. After success, move to the next step. Do not loop back.

❌ **Not extracting error details for flaky errors in FAIL+PASS** — When the first run fails and the rerun passes, the flaky error details (severity, P95, failure rate, action recommendation) must come from the **first run's** `fetch_failed_results` data. Do not skip error extraction just because the rerun passed. Parse the failing run's per-resource summary and failureMessage CSV to build the flaky error sections.

---

## Important Notes
- **Use `fetch_failed_results` local tool** — do NOT use the multi-MCP-call approach
- If `fetch_failed_results` indicates no response.csv was found, fall back to the MCP approach described in [`retrieval`](../retrieval/SKILL.md)
- **Check execution-level PASS/FAIL first** — only parse per-resource failures for FAILING executions. If an execution passed, skip its resource checks entirely.
- **>50% failure rate threshold** — only resources exceeding this in failing executions appear in the comparison
- Do NOT list sub-threshold resources as "informational" or "notable"
- **Post via `post_slack_message`** — do NOT output plain text to stdout
- Do all reasoning and calculations internally — only suppress them from the final Slack posts
- Your text response (stdout) after calling all tools should just be: `"Posted comparison to Slack."`
