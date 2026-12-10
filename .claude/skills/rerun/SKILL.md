---
name: rerun
description: >
  Use this skill to retrigger a test execution, wait for completion using the wait_for_execution tool, and then compare results with the original run.
---

# Rerun

## When to Use
- User asks to **rerun** a test
- User says "rerun execution #12345", "retrigger the test", "run it again"

## Workflow

### Step 1: Get Execution Details
Call MCP tool `getExecution` **once** with the execution ID. Extract ALL of the following from the single response:
- `confId` (test configuration ID) — needed to trigger the rerun
- `confName` (configuration name)
- `tags[]` — array of tag objects (each has a `name` field) — needed to copy tags to the rerun
- `notes[]` — array of note objects (each has `contents` and `noteType` fields) — needed to copy notes to the rerun

### Step 2: Trigger the Rerun
Call MCP tool `startExecution` with `path_confId` set to the `confId` from Step 1.
Extract the new execution ID from the response.

```
startExecution({ path_confId: <confId> })
```

### Step 3: Tag and Annotate the Rerun

> **Do this IMMEDIATELY after Step 2** — before waiting for completion. The rerun execution ID exists as soon as `startExecution` returns, so tags and notes can be added while the test is still running. This saves tool call rounds for the comparison step later.

Copy the original execution's tags and note to the rerun execution.

#### 3a: Copy Tags
If the original execution has tags, add the same tags to the rerun using the `addExecutionTags` MCP tool:

```
addExecutionTags
  path_executionId: <rerun_exec_id>
  names: ["<tag1>", "<tag2>", ...]   # same tag names from original execution's tags[]
```

#### 3b: Copy Note with "- rerun" Suffix
If the original execution has notes, take the first note's `contents` and append ` - rerun` to it. Add this as a note on the rerun execution using the `add_execution_note` **local tool**:

```
add_execution_note({ execution_id: "<rerun_exec_id>", contents: "<original_note_contents> - rerun" })
```

> **⚠️ Do NOT use `make_http_request` for adding notes.** The `make_http_request` MCP tool cannot access the `TESTABLE_API_KEY` environment variable, so authentication will fail. Always use the `add_execution_note` local tool which handles authentication automatically.

> **If the original execution has no tags or notes**, skip the respective sub-step. Do not fail or ask the user — just proceed to Step 4.

### Step 4: Wait for Completion
Call local tool `wait_for_execution` with the new execution ID.
This polls automatically every 15s using the Testable REST API (no LLM tokens consumed).

```
wait_for_execution({ execution_id: "<new_exec_id>" })
```

Returns: `"Execution #<id> completed. Success: true/false. Duration: Xs."`

### Step 5: Compare
After the rerun completes, compare rerun results using the [`compare`](../compare/SKILL.md) skill. Output according to the guidelines in [`compare`](../compare/SKILL.md).

## Important Notes
- Use `wait_for_execution` for polling — do NOT poll manually with getExecution
- The wait tool handles polling internally and is free (no LLM tokens consumed)
- If the rerun times out (>15 min), report the timeout and provide the Testable link
- Estimated completion time: ~6-8 minutes for Core V2
- Step 3 (tag & annotate) should not block the wait or comparison — if tagging/note fails, log the error and proceed to Step 4

---

## MCP Tool Parameters

### `startExecution` (Step 2 — trigger the rerun)
```json
{
  "path_confId": 24652
}
```
| Parameter    | Type    | Required | Description                                                                |
| ------------ | ------- | -------- | -------------------------------------------------------------------------- |
| `path_confId` | integer | ✅        | Test configuration ID (extract `confId` from `getExecution` in Step 1)     |

### `addExecutionTags` (Step 3a — copy tags to rerun)
```json
{
  "path_executionId": 30711507,
  "names": ["Core"]
}
```
| Parameter          | Type      | Required | Description                                                                 |
| ------------------ | --------- | -------- | --------------------------------------------------------------------------- |
| `path_executionId` | integer   | ✅        | Execution ID of the rerun to tag                                            |
| `names`            | string[]  | ✅        | Array of tag names to add (extract from original execution's `tags[].name`) |

### `add_execution_note` — Local Tool (Step 3b — copy note to rerun)
```
add_execution_note({ execution_id: "30711507", contents: "Scheduled V2 API - rerun" })
```
| Parameter      | Type   | Required | Description                                                                    |
| -------------- | ------ | -------- | ------------------------------------------------------------------------------ |
| `execution_id` | string | ✅        | Execution ID of the rerun to add the note to                                   |
| `contents`     | string | ✅        | Note text — original note's `contents` with ` - rerun` appended               |

> This is a **local tool** (not MCP). It handles Testable API authentication automatically via `TESTABLE_API_KEY` env var.