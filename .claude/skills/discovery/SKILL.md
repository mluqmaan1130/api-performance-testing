---
name: discovery
description: >
  Use this skill to discover available test suites, clarify what the user wants to analyze, and identify the correct execution to retrieve results from. Handles test case lookup, environment/config disambiguation, and execution ID resolution.
---

# 🔎 Test Suite Discovery & Run Selection

Discover available test suites, clarify what the user wants, and identify the correct execution to analyze.

## Step 1: Discover Available Test Suites

**MCP Command:**
```
getTestCaseScenarios
  path_testCaseId: <test_case_id>    # e.g., 21502 for "Core"
  query_down: true                    # include child entities (configurations)
  query_includeHistory: true          # include run history
```

**What this returns:**
- List of scenarios (e.g., "Core", "Core_Temp", "AI POC")
- Each scenario's `configurations[]` array — these are the run configs
- Each configuration has: `testType` ("Load" or "Monitor"), `name`, `lastRunExecutionId`, `lastRunAt`

**Known test case IDs:**

| Test Case | ID    | Scenarios               |
| --------- | ----- | ----------------------- |
| Core (V2) | 21502 | Core, Core_Temp, AI POC |

> **Note:** To discover test case IDs for other suites, use `retrieveMonitors` or browse the Testable workspace hierarchy.

## Step 2: Clarify with User — Questions to Ask

Before proceeding, confirm these details with the user:

| Question                                      | Why It Matters                                                                                | Example Values                              |
| --------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **Which test suite?**                         | Multiple scenarios may exist under one test case                                              | "Core", "Core_Temp", "AI POC"               |
| **Load test or monitor test?**                | Same scenario can have both Load and Monitor configs with different execution characteristics | `testType: "Load"` vs `testType: "Monitor"` |
| **Which environment?**                        | Configs are split by environment                                                              | "Staging", "Production"                     |
| **Most recent run, or a specific execution?** | User may want a particular historical run                                                     | "most recent" or execution ID               |

**Example disambiguation — Core V2 Load test configurations:**

| Config Name                  | Config ID | Environment | Schedule                      | Last Run   |
| ---------------------------- | --------- | ----------- | ----------------------------- | ---------- |
| `Core_v2_Configuration`      | 24652     | Staging     | Adhoc / GitHub Actions        | 2026-03-19 |
| `Scheduled run - Staging`    | 25230     | Staging     | Every 10min (23:00-01:00 UTC) | 2026-03-24 |
| `Scheduled run - Production` | 24997     | Production  | Every 10min (21:00-23:00 UTC) | 2026-03-24 |
| `Adhoc core staging`         | 25611     | Staging     | Disabled                      | 2026-02-12 |
| `Dedicated core Staging`     | 25453     | Staging     | Disabled                      | 2026-02-03 |

**Monitor test configuration:**

| Config Name                   | Config ID | Environment | Schedule                 | Last Run   |
| ----------------------------- | --------- | ----------- | ------------------------ | ---------- |
| `Test monitor - Core Staging` | 26178     | Staging     | Every 10min (continuous) | 2026-03-24 |

## Step 3: Identify the Correct Execution

**From Step 1 results**, locate the configuration matching the user's criteria and extract:
- `lastRunExecutionId` — the most recent execution ID
- `lastRunAt` — timestamp of the last run
- `testType` — confirm "Load" or "Monitor"

**Example:** User asks for "most recent load test of Core V2 Staging"
→ Filter configurations where `testType == "Load"` and name contains "Staging"
→ Pick the one with the most recent `lastRunAt`
→ Result: `Scheduled run - Staging` (confId: 25230, lastRunExecutionId: **30548843**)

**MCP Tools:** `getTestCaseScenarios`

---

## MCP Tool Parameters

### `getTestCaseScenarios`
```json
{
  "path_testCaseId": 21502,
  "query_down": true,
  "query_includeHistory": true
}
```
| Parameter              | Type    | Required | Description                                                |
| ---------------------- | ------- | -------- | ---------------------------------------------------------- |
| `path_testCaseId`      | integer | ✅        | Test case ID (e.g., 21502 for Core)                        |
| `query_down`           | boolean | ✅        | Set `true` to include configurations                       |
| `query_includeHistory` | boolean | ✅        | Set `true` to include `lastRunExecutionId` and `lastRunAt` |