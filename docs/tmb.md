# TMB Login & Auth Regression — Performance Tests

This document covers the JMeter test setup, folder structure, configuration, and execution details for the **TMB (Token Mediating Backend) Login & Auth** performance test suite.

---

## Directory Structure

The following folder structure is required for the TMB test script to run correctly. All paths are relative to the repository root.

```
testable/
├── test_scripts/
│   └── login_and_auth/
│       └── tmb_regression.jmx          # TMB login & auth test script
│
└── test_config/
    └── login_and_auth/
        └── tmb/
            ├── execution_flags.csv     # Flags to enable/disable TMB test flows
            └── median_1_vu.csv         # Benchmark median duration values (1 VU baseline)
```

> **Important:** The JMeter scripts use **relative paths** to reference CSV files. The working directory when running JMeter must be the **repository root** (i.e., the folder containing `testable/`), or the paths must be adjusted accordingly.

---

## Test Script

**Location:** `testable/test_scripts/login_and_auth/tmb_regression.jmx`

This script tests the Token Management Bearer (TMB) authentication and session management APIs. It reads its configuration from two CSV files:

- `testable/test_config/login_and_auth/tmb/execution_flags.csv` — controls which test flows are active
- `testable/test_config/login_and_auth/tmb/median_1_vu.csv` — provides median duration thresholds for performance assertions

---

## Configuration Files

### `testable/test_config/login_and_auth/tmb/execution_flags.csv`

Controls which TMB API flows are executed during the test run.

| Variable | Default | Description |
|---|---|---|
| `execute_tmb_flow` | `true` | Master toggle for the entire TMB test flow |
| `execute_get_authorize` | `true` | Enables the GET `/authorize` endpoint test |
| `execute_post_authorize` | `true` | Enables the POST `/authorize` endpoint test |
| `execute_get_sessions_active` | `true` | Enables the GET `/sessions/active` endpoint test |
| `execute_hydra_flow` | `false` | Enables the Hydra OAuth flow (disabled by default) |
| `execute_logout` | `true` | Enables the logout endpoint test |

> **Note:** Setting `execute_tmb_flow` to `false` will skip **all** TMB tests regardless of other flags.

### `testable/test_config/login_and_auth/tmb/median_1_vu.csv`

Contains the **baseline median response time** (in milliseconds) for each TMB API, measured at **1 Virtual User**. These values are used as performance thresholds in assertions.

| Variable | Value (ms) | Description |
|---|---|---|
| `get_authorize_median` | `100` | Median response time for GET `/authorize` |
| `post_authorize_median` | `400` | Median response time for POST `/authorize` |
| `get_sessions_active_median` | `100` | Median response time for GET `/sessions/active` |

---

## Updating Benchmark Values

Benchmark (median) values represent the **expected response time** at 1 Virtual User under normal conditions. These are used in JMeter assertions to flag regressions.

### When to update

- After a confirmed infrastructure or application performance improvement
- After a baseline re-measurement on a stable environment
- When a new API endpoint is added to the test suite

### How to update

1. Open `testable/test_config/login_and_auth/tmb/median_1_vu.csv`
2. Update the relevant median value (in milliseconds):
   ```csv
   get_authorize_median,100
   post_authorize_median,400
   get_sessions_active_median,100
   ```
3. Commit and push the change with a note explaining the new baseline.

---

## Updating Execution Flags

Execution flags allow you to selectively enable or disable specific test flows without modifying the JMeter script itself.

Edit `testable/test_config/login_and_auth/tmb/execution_flags.csv`:

```csv
execute_tmb_flow,true
execute_get_authorize,true
execute_post_authorize,true
execute_get_sessions_active,true
execute_hydra_flow,false     # disabled by default — set to true to enable
execute_logout,true
```

> **Note:** Setting `execute_tmb_flow` to `false` will skip **all** TMB tests regardless of other flags.

---

## Running in GitHub Workflow

The TMB JMeter tests are triggered via GitHub Actions using the **Testable.io V1 Performance Tests** workflow (shared with the V1 WebSocket and REST suites).

🔗 Workflow file: [`.github/workflows/testable_ws_v1.yml`](../.github/workflows/testable_ws_v1.yml)

🔗 Run it: [Testable.io V1 Performance Tests — Actions](https://github.com/example-org/api-performance-testing/actions/workflows/testable_ws_v1.yml)

### How it works

1. **Prerequisite check** — If the target environment is a QA box (`*.example.dev`), the workflow verifies that the `qa-script-runner-service` is healthy by creating a test account. This step is skipped for production environments.
2. **Trigger test** — The workflow calls the Testable.io API to trigger the `TMB` test suite against the specified environment.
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

> **For TMB**, select `test_suite = TMB`.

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
jmeter -t testable/test_scripts/login_and_auth/tmb_regression.jmx
```

> Ensure you run this command from the **repository root** so that relative CSV file paths resolve correctly.

### Non-GUI mode (CI)

```bash
jmeter -n -t testable/test_scripts/login_and_auth/tmb_regression.jmx -l results.jtl
```

### Common issues

| Issue | Likely cause | Fix |
|---|---|---|
| `FileNotFoundException` for CSV | Wrong working directory | Run JMeter from the repo root |
| All tests skipped | `execute_tmb_flow` set to `false` | Check `testable/test_config/login_and_auth/tmb/execution_flags.csv` |
| Assertion failures on all APIs | Benchmark values too low | Re-measure baseline and update `testable/test_config/login_and_auth/tmb/median_1_vu.csv` |
| Auth/token errors | Invalid or expired credentials | Verify test account credentials in JMeter User Defined Variables |

### Viewing results

- In GUI mode, add a **View Results Tree** or **Summary Report** listener to the test plan
- In non-GUI mode (CI), results are written to the output file specified via `-l results.jtl`
- Use JMeter's HTML report generator for a full dashboard:
  ```bash
  jmeter -g results.jtl -o report/
  ```
