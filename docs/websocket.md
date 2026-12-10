# V1 WebSocket (WSS) Regression — Performance Tests

This document covers the JMeter test setup, folder structure, configuration, and execution details for the **V1 Example WebSocket API** performance test suite.

---

## Directory Structure

The following folder structure is required for the V1 WebSocket test script to run correctly. All paths are relative to the repository root.

```
testable/
├── test_scripts/
│   └── v1/
│       ├── wss_regression.jmx          # WebSocket regression test script
│       └── rest_regression.jmx         # REST regression test script
│
├── test_config/
│   └── v1/
│       └── ws/
│           ├── execution_flags.csv     # Flags to enable/disable WSS test groups
│           └── median_1_vu.csv         # Benchmark median duration values (1 VU baseline)
│
└── test_data/
    └── v1/
        └── ws/
            ├── contracts_for.csv               # Contract symbols for testing
            ├── exchange_rates_currencies.csv   # Currency pairs for exchange rate tests
            ├── landing_company_details.csv     # Landing company detail queries
            ├── landing_company.csv             # Landing company queries
            └── residence_list_queries.csv      # Residence list query data
```

> **Important:** The JMeter scripts use **relative paths** to reference CSV files. The working directory when running JMeter must be the **repository root** (i.e., the folder containing `testable/`), or the paths must be adjusted accordingly.

---

## Test Script

**Location:** `testable/test_scripts/v1/wss_regression.jmx`

This script tests the V1 Example WebSocket API endpoints. It reads its configuration from two CSV files:

- `testable/test_config/v1/ws/execution_flags.csv` — controls which test thread groups are active
- `testable/test_config/v1/ws/median_1_vu.csv` — provides the median duration thresholds used for performance assertions

---

## Configuration Files

### `testable/test_config/v1/ws/execution_flags.csv`

Controls which API test groups are executed. Set a flag to `true` to enable the test group, or `false` to skip it.

| Variable | Default | Description |
|---|---|---|
| *(see file)* | `true`/`false` | Each row controls a specific WebSocket API test group |

Example format:
```csv
execute_<api_name>,true
```

### `testable/test_config/v1/ws/median_1_vu.csv`

Contains the **baseline median response time** (in milliseconds) for each API, measured at **1 Virtual User**. These values are used as performance thresholds in assertions.

| Variable | Value (ms) | Description |
|---|---|---|
| *(see file)* | integer | Median duration for the named API at 1 VU |

Example format:
```csv
<api_name>_median,<value_in_ms>
```

---

## Test Data Files

Located in `testable/test_data/v1/ws/`, these CSV files provide parameterised input data for the WebSocket API requests:

| File | Description |
|---|---|
| `contracts_for.csv` | Trading symbols used in `contracts_for` API calls |
| `exchange_rates_currencies.csv` | Currency pairs for exchange rate API tests |
| `landing_company_details.csv` | Country/region inputs for landing company details |
| `landing_company.csv` | Country inputs for landing company API |
| `residence_list_queries.csv` | Query parameters for the residence list API |

---

## Updating Benchmark Values

Benchmark (median) values represent the **expected response time** at 1 Virtual User under normal conditions. These are used in JMeter assertions to flag regressions.

### When to update

- After a confirmed infrastructure or application performance improvement
- After a baseline re-measurement on a stable environment
- When a new API is added to the test suite

### How to update

1. Open `testable/test_config/v1/ws/median_1_vu.csv`
2. Update the value (in milliseconds) for the relevant API variable:
   ```csv
   <api_name>_median,<new_value_in_ms>
   ```
3. Commit and push the change with a note explaining the new baseline.

---

## Updating Execution Flags

Execution flags allow you to selectively enable or disable specific test groups without modifying the JMeter script itself.

Edit `testable/test_config/v1/ws/execution_flags.csv`:

```csv
execute_<api_name>,true    # set to false to skip this test group
```

---

## Running in GitHub Workflow

The V1 WSS JMeter tests are triggered via GitHub Actions using the **Testable.io V1 Performance Tests** workflow.

🔗 Workflow file: [`.github/workflows/testable_ws_v1.yml`](../.github/workflows/testable_ws_v1.yml)

🔗 Run it: [Testable.io V1 Performance Tests — Actions](https://github.com/example-org/api-performance-testing/actions/workflows/testable_ws_v1.yml)

### How it works

1. **Prerequisite check** — If the target environment is a QA box (`*.example.dev`), the workflow verifies that the `qa-script-runner-service` is healthy by creating a test account. This step is skipped for production environments.
2. **Trigger test** — The workflow calls the Testable.io API to trigger the `BE_REGRESSION` test suite against the specified environment.
3. **Monitor** — The workflow polls Testable.io every 10 seconds until the test run completes.
4. **Tag & annotate** — The run is tagged with the test suite name and annotated with the BE tag version for traceability.
5. **Report** — A summary with pass/fail status and a link to the Testable.io report is published to the GitHub Actions step summary.

### Triggering the workflow

1. Navigate to the **Actions** tab in GitHub
2. Select **Testable.io V1 Performance Tests**
3. Click **Run workflow** and fill in the required inputs

### Workflow inputs

| Input | Required | Default | Description |
|---|---|---|---|
| `test_suite` | ✅ | `BE_REGRESSION` | Test suite to run. Choose from: `BE_REGRESSION` (WebSocket), `TMB`, `BE_REST` |
| `test_env` | ✅ | `qa66.example.dev` | Target environment hostname. Use `qa66.example.dev` for QA or `green.examplews.com` for production |
| `tag_version` | ✅ | `V20250000_0` | BE release tag version used to annotate the test run result (e.g. `V20250115_1`) |

> **For WSS regression**, select `test_suite = BE_REGRESSION`.

### Environment values

| Environment | Hostname |
|---|---|
| QA (default) | `qa66.example.dev` |
| Production | `green.examplews.com` |

---

## Debugging

### JMeter GUI mode

For local debugging, run the script in **GUI mode** from the **repository root**:

```bash
jmeter -t testable/test_scripts/v1/wss_regression.jmx
```

> Ensure you run this command from the **repository root** so that relative CSV file paths resolve correctly.

### Non-GUI mode (CI)

```bash
jmeter -n -t testable/test_scripts/v1/wss_regression.jmx -l results.jtl
```

### Common issues

| Issue | Likely cause | Fix |
|---|---|---|
| `FileNotFoundException` for CSV | Wrong working directory | Run JMeter from the repo root |
| All tests skipped | Execution flags all set to `false` | Check `testable/test_config/v1/ws/execution_flags.csv` |
| Assertion failures on all APIs | Benchmark values too low | Re-measure baseline and update `testable/test_config/v1/ws/median_1_vu.csv` |
| WebSocket connection refused | Wrong target host/environment | Verify JMeter User Defined Variables for host/port |

### Viewing results

- In GUI mode, add a **View Results Tree** or **Summary Report** listener to the test plan
- In non-GUI mode (CI), results are written to the output file specified via `-l results.jtl`
- Use JMeter's HTML report generator for a full dashboard:
  ```bash
  jmeter -g results.jtl -o report/
  ```
