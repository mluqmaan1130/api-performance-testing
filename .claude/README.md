# Agent Skills & Tools Catalog

**Last Updated**: May 11, 2026
**Platform**: Testable.io (JMeter-based API performance testing)

This directory contains agent skills and local tools for automating Testable.io performance test workflows — triggering runs, retrieving and classifying failures, posting Slack reports, comparing executions, and updating benchmarks.

---

## Directory Structure

```
.claude/
├── config.json                     # Shared thresholds (failure rate, severity, benchmark update)
├── skills/
│   ├── execution/SKILL.md          # Trigger test runs, poll completion, post initial Slack notification
│   ├── retrieval/SKILL.md          # Fetch response.csv, classify failures, apply threshold filter
│   ├── reporting/SKILL.md          # Format and post Slack Block Kit failure reports
│   ├── rerun/SKILL.md              # Retrigger a failed test run
│   ├── compare/SKILL.md            # Compare original vs rerun — persistent vs flaky classification
│   ├── discovery/SKILL.md          # Resolve test suite names, conf IDs, and execution IDs
│   ├── code-review/SKILL.md        # Review JMX, benchmark, mapping, and execution flag consistency
│   ├── benchmark-update/SKILL.md   # Propose benchmark CSV updates for marginal duration breaches
│   └── testable-html-report/
│       └── SKILL.md                # Generate the final combined daily HTML report
└── tools/
    ├── fetch-failed-results.js     # Download & pre-process response.csv → compact text block
    ├── wait-for-execution.js       # Poll execution until complete (15s interval, 30min timeout)
    └── add-execution-note.js       # Post a descriptive note to a Testable execution
```

---

## Skills Overview

| Skill | Description | Primary Use Case |
| --- | --- | --- |
| [execution](./skills/execution/SKILL.md) | Trigger a test run, poll for completion, post initial Slack notification with pass/fail status | "Run the Core V2 staging test" |
| [retrieval](./skills/retrieval/SKILL.md) | Fetch `response.csv` via `fetch_failed_results`, classify failures by type and severity, apply failure threshold filter | Analyzing a completed execution |
| [reporting](./skills/reporting/SKILL.md) | Format failure data into Slack Block Kit messages with severity labels, failure counts, and recommended actions | Posting structured failure summaries |
| [rerun](./skills/rerun/SKILL.md) | Retrigger a test config and wait for the new execution to complete | "Rerun execution #12345" |
| [compare](./skills/compare/SKILL.md) | Compare two executions side-by-side and classify failures as Persistent or Flaky | Post-rerun comparison reports |
| [discovery](./skills/discovery/SKILL.md) | Look up available test suites, map config names to IDs, and resolve ambiguous execution references | "Which conf ID is Core V2 Staging?" |
| [code-review](./skills/code-review/SKILL.md) | Review JMX, benchmark, mapping, endpoint label, and execution flag consistency across branch diffs | "Review this branch for mapping issues" |
| [benchmark-update](./skills/benchmark-update/SKILL.md) | Identify low-severity duration breaches that qualify for auto-update, propose new benchmark values with buffer | "Update the benchmark for this API" |
| [testable-html-report](./skills/testable-html-report/SKILL.md) | Generate the final combined daily HTML report from a runner manifest | "Generate the combined daily report" |

---

## Tools Overview

These are standalone Node.js CLI scripts used by the agent via shell commands. All require `TESTABLE_API_KEY` in the environment and import shared logic from `scripts/testable-client.js`.

| Tool | Usage | Output |
| --- | --- | --- |
| [fetch-failed-results.js](./tools/fetch-failed-results.js) | `node .claude/tools/fetch-failed-results.js <execution_id>` | Compact text block: execution metadata, per-resource failure counts with P95, and failed request CSV rows |
| [wait-for-execution.js](./tools/wait-for-execution.js) | `node .claude/tools/wait-for-execution.js <execution_id>` | `Execution #N completed. Success: true/false. Duration: Xs. Config: <name>.` |
| [add-execution-note.js](./tools/add-execution-note.js) | `node .claude/tools/add-execution-note.js <execution_id> "<note>"` | `Note added to execution #N.` |

All tools accept both positional and `--flag` style arguments. Progress is written to `stderr`; clean output to `stdout`.

---

## Skill Workflows

### Standard Execution Flow

```
execution skill
  └─→ startExecution (MCP)
  └─→ wait_for_execution (tool)
  └─→ post_slack_message — initial notification (pass/fail, colored sidebar)
        ├─ PASS: add_slack_reaction :tada: → DONE
        └─ FAIL: retrieval skill → reporting skill → post rerun prompt
```

### Auto-Rerun & Compare Flow (headless CI)

```
execution skill
  └─→ startExecution → wait_for_execution → post_slack_message
        └─ FAIL (skip single-run report):
              rerun skill → startExecution → wait_for_execution
              retrieval skill (both executions)
              compare skill → post_slack_message (thread reply)
```

### HTML Report Flow

```
testable-html-report skill
  └─→ Read the validated environment result manifest
  └─→ Render the final initial/rerun comparison and Testable run links
  └─→ Write reports/core_v2_<environment>_daily_report.html
```

---

## Decision Tree: Which Skill Do I Need?

| I want to... | Use |
| --- | --- |
| Trigger a new test run | [execution](./skills/execution/SKILL.md) |
| Wait for a running execution to finish | [execution](./skills/execution/SKILL.md) → `wait_for_execution` tool |
| Fetch and classify failures from a completed run | [retrieval](./skills/retrieval/SKILL.md) |
| Post a formatted failure report to Slack | [reporting](./skills/reporting/SKILL.md) |
| Rerun a test after a failure | [rerun](./skills/rerun/SKILL.md) |
| Compare an original run vs its rerun | [compare](./skills/compare/SKILL.md) |
| Review branch changes for JMX/benchmark/mapping consistency | [code-review](./skills/code-review/SKILL.md) |
| Find the conf ID for a test suite/environment | [discovery](./skills/discovery/SKILL.md) |
| Update a benchmark CSV for a marginal duration breach | [benchmark-update](./skills/benchmark-update/SKILL.md) |
| Generate the combined daily HTML report | [testable-html-report](./skills/testable-html-report/SKILL.md) |

---

## Configuration: `config.json`

Read by the `retrieval`, `compare`, `reporting`, and `benchmark-update` skills. Always load it before classifying failures.

| Key | Default | Description |
| --- | --- | --- |
| `testable.failure_threshold.failure_threshold_percent` | `50` | Only resources with >50% failure rate are included in reports |
| `testable.severity_thresholds.duration_breach_high_percent` | `50` | Duration >50% over benchmark → 🟠 High |
| `testable.severity_thresholds.duration_breach_medium_percent` | `10` | Duration 10–50% over benchmark → 🟡 Medium |
| `testable.severity_thresholds.duration_breach_low_percent` | `0` | Duration <10% over benchmark → ⚪ Low (auto-update candidate) |
| `testable.benchmark_update.auto_update_threshold_percent` | `10` | Max % over benchmark to qualify for auto-update |
| `testable.benchmark_update.buffer_percent` | `5` | Buffer % added on top of observed value when updating a benchmark |

---

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `TESTABLE_API_KEY` | Yes | Testable.io API key — used by all local tools and REST calls |
| `SLACK_BOT_TOKEN` | For Slack steps | Bot token with `chat:write` and `reactions:write` scopes |
| `SLACK_CHANNEL_ID` | For Slack steps | Target Slack channel ID |
| `SLACK_THREAD_TS` | Optional | If set, Slack messages are posted as thread replies to this timestamp |
| `SLACK_NOTIFY_TAG` | Optional | Slack user/group tag appended to persistent failure reports |
