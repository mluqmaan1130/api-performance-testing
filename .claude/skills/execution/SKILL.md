---
name: execution
description: >
  Use this skill to trigger on-demand test executions, poll for completion, post Slack notifications, and auto-summarize results. Handles startExecution, wait_for_execution polling, initial Slack message posting, pass reaction, and failure reporting chain.
---

# 🔄 On-Demand Test Execution

## Flow

### Standard Flow (interactive — user decides whether to rerun)

```
User: "Run the Testable Core regression on staging"
→ startExecution(confId=26178)
→ wait_for_execution(id) until completed
→ Post initial Slack notification (Block Kit — pass/fail with colored sidebar)
→ If PASS: add 🎉 (tada) reaction to Slack message → DONE
→ If FAIL: Retrieve & classify results (retrieval skill) → Post failure report (Slack Block Kit) → Post rerun prompt
```

### Auto-Rerun Flow (headless — skip single-run reporting, go straight to rerun & compare)

```
User: "Run the test, and if it fails, automatically rerun and compare without asking for confirmation"
→ startExecution(confId=26285)
→ wait_for_execution(id) until completed
→ Post initial Slack notification (Block Kit — pass/fail with colored sidebar)
→ If PASS: add 🎉 (tada) reaction to Slack message → DONE
→ If FAIL: SKIP single-run failure report (Step 5) and rerun prompt
  → Read rerun skill → Trigger rerun → wait_for_execution
  → Read retrieval + compare skills → Compare original vs rerun
  → Post comparison report as thread reply (compare skill format)
```

> **⚠️ AUTO-RERUN RULE:** When the user (or prompt) explicitly requests automatic rerun upon failure (e.g., "automatically rerun and compare without asking"), and the test **actually fails**, **skip Step 5 entirely** (no single-run failure report, no rerun prompt). Instead, proceed directly to rerun and comparison. The comparison report already includes all failure details — posting a separate single-run report first would be redundant noise. **If the test passes, do NOT rerun** — just add the 🎉 reaction and finish (same as standard flow).

**MCP Tools:** `startExecution`
**Local Tools:** `wait_for_execution`, `post_slack_message`, `add_slack_reaction`, `fetch_failed_results`

---

## Step 1: Trigger the Test

### `startExecution`
```json
{
  "path_confId": 25230
}
```
| Parameter     | Type    | Required | Description                                                       |
| ------------- | ------- | -------- | ----------------------------------------------------------------- |
| `path_confId` | integer | ✅        | Test configuration ID (e.g., 25230 for "Scheduled run - Staging") |

The response contains the execution ID. Extract it for the next steps.

---

## Step 1.5: Tag & Annotate (Optional)


**Immediately after triggering** the execution (before waiting), optionally add tags and a note to the new execution. This is useful for organizing runs and tracking what triggered them.

> This step is optional. If the user doesn't specify tags or notes, skip it and proceed to Step 2. If tagging/note fails, log the error and proceed — do not block the execution.

### Add Tags

If the user specifies tags (e.g., test suite name), or if you know the suite name from the config, add tags using the `addExecutionTags` MCP tool:

```
addExecutionTags
  path_executionId: <execution_id>
  names: ["<tag1>", "<tag2>"]
```

Common tags: the test suite name (e.g., `"Core Staging"`, `"Core Production"`, `"P2P"`, `"Wallets"`).

### Add Note

Add a descriptive note using the `add_execution_note` **local tool**:

```
add_execution_note({ execution_id: "<execution_id>", contents: "On-demand V2 API" })
```

> **⚠️ Do NOT use `make_http_request` for adding notes.** Use the `add_execution_note` local tool which handles Testable API authentication automatically.

### MCP Tool Parameters

#### `addExecutionTags`
```json
{
  "path_executionId": 31000001,
  "names": ["Core"]
}
```
| Parameter          | Type     | Required | Description                          |
| ------------------ | -------- | -------- | ------------------------------------ |
| `path_executionId` | integer  | ✅        | Execution ID to tag                  |
| `names`            | string[] | ✅        | Array of tag names to add            |

#### `add_execution_note` — Local Tool
```
add_execution_note({ execution_id: "31000001", contents: "On-demand V2 API" })
```
| Parameter      | Type   | Required | Description                          |
| -------------- | ------ | -------- | ------------------------------------ |
| `execution_id` | string | ✅        | Execution ID to add the note to      |
| `contents`     | string | ✅        | Note text content                    |

---

## Step 2: Wait for Completion

### `wait_for_execution` — Local Tool
```
wait_for_execution({ execution_id: "<exec_id>" })
```
| Parameter      | Type   | Required | Description                                 |
| -------------- | ------ | -------- | ------------------------------------------- |
| `execution_id` | string | ✅        | Execution ID returned from `startExecution` |

This local tool polls automatically every 15s using the Testable REST API (no LLM tokens consumed). Returns a completion message including `Success: true/false` and `Config: <name>`.

**Parse the response** to determine:
- `success` — whether the test passed or failed
- `confName` — the configuration name (used in the Slack message)

Do NOT poll manually with `getExecution` — use `wait_for_execution` instead.

---

## Step 3: Post Initial Slack Notification

After the execution completes, post the initial status notification to Slack. This message serves as both the task notification and the execution result.

**Thread behavior** (follows the Thread Management rules in PROMPT.md):
- **If `SLACK_THREAD_TS` is set:** Post as a **thread reply** — include `thread_ts` with the value from the system prompt. This message is your execution notification inside the existing thread.
- **If `SLACK_THREAD_TS` is NOT set:** Post as a **top-level message** — omit `thread_ts`. This creates a new Slack message that becomes the parent thread for all subsequent replies.

In both cases, **capture the `ts`** from the `post_slack_message` response — you need it for:
- Adding reactions (Step 4)
- Threading subsequent messages (Step 5 failure reports, comparisons, etc.)

> **⚠️ POST ONCE WITH FULL PAYLOAD:** You have ALL the information needed from `wait_for_execution` (status, config name, execution ID). Do NOT call `fetch_failed_results` or any other tool before posting. Build the complete `attachments` array with `color` and `blocks` and include it in your **first and only** `post_slack_message` call for the initial slack notification. Do NOT post a plain-text message first and then re-post with attachments — that creates duplicate messages.

### Determine Status Variables

| Variable        | If PASSED                | If FAILED                |
| --------------- | ------------------------ | ------------------------ |
| `COLOR`         | `#2eb886` (green)        | `#e01e5a` (red)          |
| `STATUS_EMOJI`  | `✅`                     | `❌`                     |
| `STATUS_LABEL`  | `PASSED`                 | `FAILED`                 |

### Derive Test Suite & Environment

From the configuration name (returned by `wait_for_execution` as `Config: <name>`), derive:
- **Test Suite** — e.g., "Core V2", "P2P", "Wallets", etc.
- **Environment** — e.g., "Staging", "Production"

Use the known config names from the [`discovery`](../discovery/SKILL.md) skill to map config → suite + environment. If uncertain, use the full config name.

### Testable Report URL

```
https://a.testable.io/results/<execution_id>
```
### Header
Use 'On-Demand Jmeter Performance Test', or 'Daily Cron Jmeter Performance Test' if it is triggered as part of the scheduled GitHub Action Workflow.

## Omit "text" in the post slack message reqest
The initial slack message already contains header text, the top-level "text" field shuld be omitted to prevent duplicate content.

### Block Kit Payload

Call `post_slack_message` with the following structure:

```json
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "unfurl_links": false,
  "attachments": [
    {
      "color": "<COLOR>",
      "blocks": [
        {
          "type": "header",
          "text": {
            "type": "plain_text",
            "text": "<STATUS_EMOJI> On-Demand/Daily Cron Jmeter Performance Test"
          }
        },
        {
          "type": "section",
          "fields": [
            {
              "type": "mrkdwn",
              "text": ":testable_io: *Test Suite: <TEST_SUITE>*"
            },
            {
              "type": "mrkdwn",
              "text": ":pencil2: *Environment: <ENVIRONMENT>*"
            }
          ]
        },
        {
          "type": "section",
          "text": {
            "type": "mrkdwn",
            "text": ":pushpin: Test Status: <STATUS_LABEL>"
          }
        },
        {
          "type": "actions",
          "elements": [
            {
              "type": "button",
              "text": {
                "type": "plain_text",
                "text": "View Testable Report"
              },
              "url": "https://a.testable.io/results/<EXECUTION_ID>"
            }
          ]
        }
      ]
    }
  ]
})
```

> **⚠️ `blocks` rules:** All content is inside `attachments[].blocks`. Do NOT include top-level `blocks` — omit it entirely. Slack rejects empty `blocks` arrays with `invalid_blocks`.

> **⚠️ MANDATORY `attachments` RULE:** The `attachments` array with `color` and nested `blocks` is **REQUIRED** for every initial Slack notification. Do NOT post a message with only `channel`, `text`, and `unfurl_links` — that produces a plain-text message without the header, colored sidebar, status fields, or action buttons. **Always include the full `attachments` array** exactly as shown in the template above. A message missing `attachments` is incomplete and must not be sent.


### Capture the Message Timestamp

The `post_slack_message` response includes `ts=<timestamp>`. **Save this value** — it is needed for:
- Adding reactions (Step 4)
- Threading subsequent messages (Step 5)

---

## Step 4: React on Pass

**If the test PASSED** → add a 🎉 celebration reaction to the initial Slack message:

```
add_slack_reaction({
  "channel": "<SLACK_CHANNEL_ID>",
  "timestamp": "<MESSAGE_TS>",
  "reaction": "tada"
})
```

Where `<MESSAGE_TS>` is the `ts` value captured from Step 3.

**If the test FAILED** → skip the reaction and proceed to Step 5.

---

## Step 5: Failure Report + Rerun Prompt (Standard Flow Only)

> **⚠️ SKIP this step entirely if the user requested automatic rerun upon failure.** See the Auto-Rerun Flow in the Flow section above. When auto-rerun is active, proceed directly from Step 3 (initial Slack notification) to the rerun skill → compare skill. The comparison report already covers all failure details.

**If the test FAILED** (standard interactive flow), retrieve results, classify failures, and post a structured report as a thread reply, followed by a rerun prompt.

### 5a. Retrieve & Analyze Results

1. **Read the [`retrieval`](../retrieval/SKILL.md) skill** — it handles `config.json` loading, `fetch_failed_results`, error classification, severity calculation, and failure threshold filtering
2. **Call `fetch_failed_results`** with the execution ID
3. **Apply the retrieval skill's classification** (Step 2) and threshold filtering (Step 3) — only include resources with >50% failure rate

### 5b. Post Failure Report

Read the [`reporting`](../reporting/SKILL.md) skill and post the failure report as a **thread reply** using the Slack Block Kit format defined there. Use `<MESSAGE_TS>` from Step 3 as `thread_ts`.

### 5c. Post Rerun Prompt

Post a rerun prompt as a separate thread reply with action buttons:

```json
post_slack_message({
  "channel": "<SLACK_CHANNEL_ID>",
  "thread_ts": "<MESSAGE_TS>",
  "text": "Would you like me to rerun to check for persistent errors?",
  "unfurl_links": false,
  "blocks": [
    {
      "type": "section",
      "text": {
        "type": "mrkdwn",
        "text": "The test had *<N> failed requests* (<X>% success rate). Would you like me to rerun to check for persistent errors?"
      }
    },
    {
      "type": "actions",
      "elements": [
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "✅ Yes, rerun" },
          "style": "primary",
          "action_id": "rerun_yes"
        },
        {
          "type": "button",
          "text": { "type": "plain_text", "text": "❌ No" },
          "action_id": "rerun_no"
        }
      ]
    }
  ]
})
```

Where `<MESSAGE_TS>` is the `ts` from Step 3. `<N>` and `<X>%` come from the `fetch_failed_results` output.

---

## Complete Example — Passing Test

```
User: "Run the Core regression on staging"

1. startExecution({ path_confId: 26178 })
   → Response: execution ID = 31000001

2. wait_for_execution({ execution_id: "31000001" })
   → "Execution #31000001 completed. Success: true. Duration: 245s. Config: Test monitor - Core Staging."

3. post_slack_message({
     channel: "C09T8D25R25",
     unfurl_links: false,
     attachments: [{
       color: "#2eb886",
       blocks: [
         { type: "header", text: { type: "plain_text", text: "✅ On-Demand Jmeter Performance Test" } },
         { type: "section", fields: [
           { type: "mrkdwn", text: ":testable_io: *Test Suite: Core V2*" },
           { type: "mrkdwn", text: ":pencil2: *Environment: Staging*" }
         ]},
         { type: "section", text: { type: "mrkdwn", text: ":pushpin: Test Status: PASSED" } },
         { type: "actions", elements: [
           { type: "button", text: { type: "plain_text", text: "View Testable Report" }, url: "https://a.testable.io/results/31000001" }
         ]}
       ]
     }]
   })
   → "Message posted to Slack successfully. ts=1775108972.202099, channel=C09T8D25R25"

4. add_slack_reaction({
     channel: "C09T8D25R25",
     timestamp: "1775108972.202099",
     reaction: "tada"
   })
   → "Reaction :tada: added successfully."

5. DONE — test passed, no further action needed.
   → Respond: "Posted execution result to Slack."
```

## Complete Example — Failing Test

```
User: "Run the Core regression on staging"

1. startExecution({ path_confId: 26178 })
   → Response: execution ID = 31000002

2. wait_for_execution({ execution_id: "31000002" })
   → "Execution #31000002 completed. Success: false. Duration: 312s. Config: Test monitor - Core Staging."

3. post_slack_message({
     channel: "C09T8D25R25",
     unfurl_links: false,
     attachments: [{
       color: "#e01e5a",
       blocks: [
         { type: "header", text: { type: "plain_text", text: "❌ On-Demand Jmeter Performance Test" } },
         { type: "section", fields: [
           { type: "mrkdwn", text: ":testable_io: *Test Suite: Core V2*" },
           { type: "mrkdwn", text: ":pencil2: *Environment: Staging*" }
         ]},
         { type: "section", text: { type: "mrkdwn", text: ":pushpin: Test Status: FAILED" } },
         { type: "actions", elements: [
           { type: "button", text: { type: "plain_text", text: "View Testable Report" }, url: "https://a.testable.io/results/31000002" }
         ]}
       ]
     }]
   })
   → "Message posted to Slack successfully. ts=1775109100.305422, channel=C09T8D25R25"

4. Skip reaction (test failed).

5. Read retrieval skill (handles config.json + classification).
   Call fetch_failed_results({ execution_id: "31000002" }).
   Filter and classify failures per retrieval skill.
   Post failure report as thread reply:

   post_slack_message({
     channel: "C09T8D25R25",
     thread_ts: "1775109100.305422",
     text: "🔴 Execution #31000002 — Test monitor - Core Staging | FAIL | 117/144 requests passed (81.3% success)",
     unfurl_links: false,
     blocks: [
       { type: "header", text: { type: "plain_text", text: "Failures" } },
       { type: "context", elements: [
         { type: "mrkdwn", text: "APIs exceeding >50% failure rate — rerun recommended to check for persistent errors" }
       ]},
       { type: "section", text: { type: "mrkdwn",
         text: "`post /data-platform/v1/client-lookup` — *100%* (3/3)\n> 🟡 Duration breach (Medium: 2.6% - P95(2350ms) is 60ms over 2,290ms)\n> _Action: Rerun to confirm; investigate if persistent_"
       }},
       { type: "section", text: { type: "mrkdwn",
         text: "`get /kyc-pii/v1/kyc/token/example-kyc` — *100%* (3/3)\n> 🔴 HTTP 403 Forbidden\n> _Action: Verify test runner IP allowlist_"
       }}
     ]
   })
   → "Message posted to Slack successfully. ts=1775109105.401233, channel=C09T8D25R25"

6. Post rerun prompt as thread reply:

   post_slack_message({
     channel: "C09T8D25R25",
     thread_ts: "1775109100.305422",
     text: "Would you like me to rerun to check for persistent errors?",
     unfurl_links: false,
     blocks: [
       { type: "section", text: { type: "mrkdwn",
         text: "The test had *27 failed requests* (81.3% success rate). Would you like me to rerun to check for persistent errors?"
       }},
       { type: "actions", elements: [
         { type: "button", text: { type: "plain_text", text: "✅ Yes, rerun" }, style: "primary", action_id: "rerun_yes" },
         { type: "button", text: { type: "plain_text", text: "❌ No" }, action_id: "rerun_no" }
       ]}
     ]
   })
   → "Message posted to Slack successfully."
   → Respond: "Posted execution result to Slack."
```

## Complete Example — Failing Test with Auto-Rerun (Headless)

```
User: "Run testable test with config id 26285. Run the test, and if it fails, automatically rerun and compare without asking for confirmation."

1. startExecution({ path_confId: 26285 })
   → Response: execution ID = 31000003

2. wait_for_execution({ execution_id: "31000003" })
   → "Execution #31000003 completed. Success: false. Duration: 312s. Config: Core v2 Production Configuration."

3. post_slack_message({
     channel: "C0APM332YAD",
     unfurl_links: false,
     attachments: [{
       color: "#e01e5a",
       blocks: [
         { type: "header", text: { type: "plain_text", text: "❌ On-Demand Jmeter Performance Test" } },
         { type: "section", fields: [
           { type: "mrkdwn", text: ":testable_io: *Test Suite: Core V2*" },
           { type: "mrkdwn", text: ":pencil2: *Environment: Production*" }
         ]},
         { type: "section", text: { type: "mrkdwn", text: ":pushpin: Test Status: FAILED" } },
         { type: "actions", elements: [
           { type: "button", text: { type: "plain_text", text: "View Testable Report" }, url: "https://a.testable.io/results/31000003" }
         ]}
       ]
     }]
   })
   → "Message posted to Slack successfully. ts=1775109200.401000, channel=C0APM332YAD"

4. Skip reaction (test failed).

5. SKIP Step 5 — auto-rerun requested, no single-run failure report or rerun prompt.

6. Read rerun skill → startExecution({ path_confId: 26285 })
   → Response: execution ID = 31000004 (rerun)
   wait_for_execution({ execution_id: "31000004" })
   → "Execution #31000004 completed. Success: true. Duration: 298s."

7. Read retrieval + compare skills.
   fetch_failed_results for both #31000003 and #31000004.
   Post comparison report as thread reply (using compare skill format):

   post_slack_message({
     channel: "C0APM332YAD",
     thread_ts: "1775109200.401000",
     text: "🔄 Comparison: #31000003 vs #31000004 (rerun)",
     unfurl_links: false,
     blocks: [ ... compare skill Block Kit format ... ]
   })
   → "Message posted to Slack successfully."
   → Respond: "Posted comparison to Slack."
```

---

## Message Posting Rules

1. **Thread management follows PROMPT.md rules** — if `SLACK_THREAD_TS` is set, the initial notification is a thread reply (include `thread_ts`). If not set, it is a top-level message (omit `thread_ts`).
2. **Failure report is always a thread reply** — use the `ts` from the initial message (captured in Step 3) as `thread_ts`.
3. **Use `attachments` with color** for the initial message — green for pass, red for fail.
4. **Omit top-level `blocks`** on the initial message — all Block Kit content is inside `attachments[].blocks`.
5. **Include top-level `blocks`** for thread replies (failure report) — no attachments needed for the report.
6. **Always capture `ts`** from the initial `post_slack_message` response — needed for reactions and threading regardless of whether it was top-level or a thread reply.
7. **GitHub Workflow button** — include only when a workflow URL is available. Otherwise, just show the Testable Report button.
8. **One message per step** — do NOT re-send or duplicate messages after a successful post.

---

## Tool Call Efficiency — CRITICAL

There is a **hard limit of 25 tool call rounds**. The full auto-rerun flow (execute → fail → rerun → compare → post) uses ~18 rounds minimum. To stay within budget:

### 1. Do NOT call `describe_tools` or `search_tools`

All tool parameters are documented in this skill file and the other skill files. Calling `describe_tools` wastes a round and adds unnecessary context. The PROMPT.md already says this — follow it strictly.

### 2. Batch independent tool calls in a single round

When multiple tool calls are independent (no data dependency between them), call them **all in the same round** instead of one per round. Examples:

| Instead of (3 rounds)                          | Do this (1 round)                                      |
| ---------------------------------------------- | ------------------------------------------------------ |
| Round 1: `addExecutionTags`                    | Round 1: `addExecutionTags` + `add_execution_note`     |
| Round 2: `add_execution_note`                  |                                                        |
| Round 3: `wait_for_execution`                  | Round 2: `wait_for_execution`                          |

| Instead of (3 rounds)                          | Do this (1 round)                                      |
| ---------------------------------------------- | ------------------------------------------------------ |
| Round 1: `read_skill_file("rerun")`            | Round 1: `read_skill_file("rerun")` + `read_skill_file("retrieval")` + `read_skill_file("compare")` |
| Round 2: `read_skill_file("retrieval")`        |                                                        |
| Round 3: `read_skill_file("compare")`          |                                                        |

| Instead of (2 rounds)                          | Do this (1 round)                                      |
| ---------------------------------------------- | ------------------------------------------------------ |
| Round 1: `fetch_failed_results(original)`      | Round 1: `fetch_failed_results(original)` + `fetch_failed_results(rerun)` |
| Round 2: `fetch_failed_results(rerun)`         |                                                        |

### 3. Only read additional skills AFTER determining the test failed

Do NOT preemptively read `rerun`, `retrieval`, or `compare` skills before knowing the test result. Read them only when needed:
- **Test passes** → no additional skill reads needed (just `add_slack_reaction` → done)
- **Test fails (standard flow)** → read `retrieval` + `reporting`
- **Test fails (auto-rerun flow)** → read `rerun`, then after rerun completes, read `retrieval` + `compare` together in one round

### Ideal Auto-Rerun Round Budget

| Round | Tool Calls |
| ----- | ---------- |
| 1     | `read_skill_file("execution")` |
| 2     | `startExecution` |
| 3     | `addExecutionTags` + `add_execution_note` (batched) |
| 4     | `wait_for_execution` |
| 5     | `post_slack_message` (initial notification with full attachments) |
| 6     | `read_skill_file("rerun")` (only if test failed) |
| 7     | `startExecution` (rerun) |
| 8     | `addExecutionTags` + `add_execution_note` (batched, rerun) |
| 9     | `wait_for_execution` (rerun) |
| 10    | `read_skill_file("retrieval")` + `read_skill_file("compare")` (batched) |
| 11    | `fetch_failed_results(original)` + `fetch_failed_results(rerun)` (batched) |
| 12    | `post_slack_message` (comparison report as thread reply) |
| **Total: 12 rounds** | **Well within 25-round limit** |
