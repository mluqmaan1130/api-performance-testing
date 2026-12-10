---
name: retrieval
description: >
  Use this skill to retrieve metrics, suite-level results, and error details from a specific execution.
  Uses the `fetch_failed_results` local tool which downloads the response.csv file from Testable,
  pre-filters to failed requests only, and returns a compact summary with failure messages for classification.
---

# 📊 Execution Result Retrieval & Summarization

Retrieve metrics, per-resource failure rates, and error details from a specific execution.

### Pre-requisite: Read `.claude/config.json`

Before retrieving results, **always read `.claude/config.json`** to load:
- `failure_threshold.failure_threshold_percent` — per-resource failure rate threshold (default: 50%)
- `severity_thresholds` — duration breach severity classification thresholds
- `benchmark_update` — auto-update thresholds for marginal breaches

These values are used in Step 2 (classification) and Step 3 (threshold filtering). Do NOT use hardcoded defaults.

### Step 1: Fetch Failed Results

Call the local tool `fetch_failed_results` with the execution ID:

```
fetch_failed_results({ execution_id: "<execution_id>" })
```

**What it returns:** A compact text block containing:

```
# Execution #30604169 — Scheduled run - Staging (Core V2)
# Result: FAIL | Threshold: 95.00% | Actual: 93.20%
# Total: 147 requests | Passed: 137 | Failed: 10 | Success rate: 93.2%
# Response times — P50: 647ms | P95: 2378ms | P99: 4044ms
# Link: https://a.testable.io/results/30604169
#
# Per-resource request counts:
# get /v1/client/system-status [Results]: 3/3 failed (100.0%) P95=1703ms
# post /v1/core/business/config [Results]: 0/6 failed (0.0%)
# get /kyc-pii/v1/kyc/token/example-kyc [Results]: 2/3 failed (66.7%) P95=1890ms
# ...
#
# Failed requests (10 rows):
elapsed,label,responseCode,success,failureMessage
1703,get /v1/client/system-status [Results],200,false,"The operation lasted too long: It took 1,703 milliseconds, but should not have lasted longer than 1,120 milliseconds."
2450,get /v1/client/system-status [Results],200,false,"The operation lasted too long: It took 2,450 milliseconds, but should not have lasted longer than 1,120 milliseconds."
305,post /v1/auth/login [Results],403,false,"Assertion error: code expected to contain /20\d/"
```

**What you get in one call:**
- Execution metadata (config name, pass/fail, threshold vs actual)
- Overall metrics (total requests, success rate, P50/P95/P99)
- Per-resource request counts (total and failed for EVERY resource), with `P95=Xms` appended for resources exceeding the >50% failure threshold
- Failed request CSV with `failureMessage` text for error classification

### Step 2: Classify Errors from the Failed CSV

Using the `failureMessage` column from the failed rows CSV, classify each failure:

| Priority | Match the `failureMessage` text against these patterns (in order) | Category | Label |
| -------- | ---------------------------------------------------------------- | -------- | ----- |
| 1st | Contains `"The operation lasted too long"` or `"lasted too long"` | Duration Breach | 🟡/🟠/⚪ Response time exceeded benchmark |
| 2nd | Contains `"code expected to contain"` or `"expected status code"` | HTTP Status Failure | 🔴 Non-2xx response code |
| 3rd | Contains `"text expected not to contain /errors/"` or `"expected not to contain"` | API Error Response | 🔴 API returning error content |
| 4th | None of the above patterns match | Unknown | 🔴 Assertion failure: (quote the actual error message) |

> **CRITICAL — Check for duration breaches FIRST.** Duration assertion failures are the most common failure type.

For **duration breach errors**, parse the actual and threshold values from the `failureMessage` to calculate:
- **Over By (ms):** `actual_ms - benchmark_ms`
- **Over By (%):** `(actual_ms - benchmark_ms) / benchmark_ms × 100`

**Severity classification for duration breaches** (uses `severity_thresholds` from `.claude/config.json`):

| Condition | Severity | Config Key |
| --------- | -------- | ---------- |
| HTTP status or API error assertion failed | 🔴 Critical | — |
| Duration breach > `duration_breach_high_percent`% over benchmark | 🟠 High | `severity_thresholds.duration_breach_high_percent` (default: 50) |
| Duration breach between `medium` and `high`% over benchmark | 🟡 Medium | `severity_thresholds.duration_breach_medium_percent` (default: 10) |
| Duration breach < `duration_breach_medium_percent`% over benchmark | ⚪ Low → **auto-update candidate** | `severity_thresholds.duration_breach_low_percent` (default: 0) |

### Step 3: Apply Failure Threshold

From the `# Per-resource request counts:` section, identify resources exceeding the failure threshold (>50% by default from `config.json`).

**Only resources above the threshold are included in failure tables, comparisons, and further analysis.** Resources below the threshold are excluded — they appear in overall metrics but are not considered actionable failures.

### Step 4: Get Debug Logs (If Needed)

Only when error details from the `failureMessage` are insufficient to determine root cause:

**MCP Command:**
```
getExecutionLogs
  path_executionId: <execution_id>
  query_level: "Debug"
  query_limit: 1000
```

Useful for auth failures, connection errors, or unexpected responses where the assertion message alone isn't enough.

---

## Fallback: MCP Tools — MANDATORY 4-STEP CHAIN if `fetch_failed_results` is unavailable/fails

> ⚠️ During MCP fallback,**You MUST complete ALL 4 steps below.** No single MCP call provides everything that `fetch_failed_results` returns. Stopping early (e.g., after step 2) will leave you without the assertion error text needed for severity classification.

If `fetch_failed_results` is unavailable (no response.csv found, infra failure, aborted run, or the tool is not registered in the current environment), use this 4-step MCP chain:

### Fallback Step 1: `getExecution` — Execution metadata + overall metrics

**Provides:** Execution ID, config name, pass/fail status, total request count, success/failure counts, response time percentiles (P50/P95/P99), link.

**Does NOT provide:** Per-resource failure rates, assertion error text.

### Fallback Step 2: `getExecutionFailedResults` — Per-request failure details

**Provides:** Individual failed requests with resource name, HTTP status code, latency, and assertion pass/fail counts.

> ⚠️ **`getExecutionFailedResults` does NOT return assertion error text.** It tells you _which_ requests failed and their latencies, but NOT _why_ they failed (no `failureMessage` equivalent). **You MUST proceed to steps 3–4 to get the error messages needed for classification.**


### Fallback Step 3: `getExecutionSuiteSummaries` — Per-resource request counts

**Provides:** Total request count (`count`), passed (`statePassed`), and failed (`stateFailed`) per suite/resource. Use these to calculate per-resource failure rates and apply the >50% failure threshold.

**Does NOT provide:** Assertion error text.

### Fallback Step 4: `getSuiteSummaryTests` — Assertion error messages (REQUIRED for classification)

**Provides:** The assertion error messages for each failed suite test. This is the **only** MCP tool that returns the error text needed for severity classification.

> **Field mapping:** In MCP fallback, the `failureMessage` column equivalent is:
> `getSuiteSummaryTests` → `errors[].suiteError.name`
>
> Example: `"Assertion Error: The operation lasted too long: It took 2,307 milliseconds, but should not have lasted longer than 2,290 milliseconds."`

**Call this for each suite where `stateFailed > 0` AND the resource exceeds the failure threshold (>50%).** Set `query_includeErrors: true`.

Parse the error text using the same classification rules from Step 2 of the primary flow (duration breach → parse actual/benchmark → calculate over-by %).

See the MCP Tool Parameters section below for exact parameter formats.

---

## MCP Tool Parameters (Fallback Only)

### `getExecution`
```json
{
  "path_executionId": 30577383
}
```

### `getExecutionFailedResults`
```json
{
  "path_executionId": 30574623,
  "query_limit": 100
}
```

### `getExecutionSuiteSummaries`
```json
{
  "path_executionId": 30574623
}
```

### `getSuiteSummaryTests`
```json
{
  "path_executionId": 30577383,
  "path_suiteId": 109807,
  "query_includeErrors": true
}
```

### `getExecutionLogs`
```json
{
  "path_executionId": 30574623,
  "query_level": "Debug",
  "query_limit": 1000
}
