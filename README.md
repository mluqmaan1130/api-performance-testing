# Performance Testing Hub

A comprehensive performance testing framework featuring automated Lighthouse V2 testing and JMeter scripts for web application performance monitoring and analysis.

## 🚀 Features

### Lighthouse V2 Framework
- **Automated Performance Testing**: Daily Lighthouse audits for desktop and mobile
- **Smart Retry Logic**: Intelligent retry mechanism with dual validation strategies
- **Rich Reporting**: Comprehensive GitHub summaries with detailed breakdowns
- **Slack Integration**: Automated notifications with workflow status

### Testable.io + JMeter Test Suites
- **Regression Testing**: Automated test suites for API validation
- **Multi-Protocol Support**: REST and WebSocket testing capabilities
- **Data-Driven Testing**: CSV-based test data management
- **Testable Integration**: Cloud-based performance testing support

## � Repository Structure

```
performance-testing-hub/
├── .github/workflows/          # GitHub Actions workflows
│   ├── lighthouse_v2.yml      # Lighthouse V2 automated testing
│   ├── testable_api_v2.yml    # API testing workflows
│   └── testable_ws_v1.yml     # WebSocket testing workflows
├── agent/                     # AI agent (LLM + MCP for Testable.io)
│   ├── config.json           # Thresholds & severity settings
│   ├── PROMPT.md             # Master system prompt
│   ├── skills/               # On-demand skill files
│   └── src/                  # Agent source code
├── lighthouseV2/              # Lighthouse V2 framework
│   ├── calculate-scores.js    # Score calculation utilities
│   ├── validate-thresholds.js # Threshold validation logic
│   └── cli-*.js              # CLI wrapper scripts
└── testable/                  # JMeter test configurations
    ├── test_scripts/         # JMeter test files (.jmx)
    ├── test_config/          # Execution configurations
    └── test_data/            # CSV test data files
```

## �🔧 Lighthouse V2 Framework

### Performance Thresholds

| Platform | Performance | Accessibility | Best Practices | SEO |
| -------- | ----------- | ------------- | -------------- | --- |
| Desktop  | ≥79         | ≥89           | ≥78            | ≥69 |
| Mobile   | ≥45         | ≥89           | ≥79            | ≥69 |

### How It Works

1. **Initial Testing**: Runs 3 Lighthouse audits for both desktop and mobile
2. **Threshold Validation**: Checks median scores against performance thresholds
3. **Smart Retry**: If thresholds aren't met, runs 2 additional tests
4. **Dual Validation**: 
   - Standard runs: Median-based validation
   - Retry runs: Individual run validation (any single run passing = test passes)
5. **Reporting**: Generates comprehensive GitHub summaries and Slack notifications

### Scheduling

- **Automated**: Daily at 6:00 AM Malaysia Time (22:00 UTC)
- **Manual**: Can be triggered via GitHub Actions UI

## 🧪 Testable.io + JMeter Testing

### V1 API Testing — WebSocket (WSS) Regression
The V1 Example API suite covers **WebSocket (WSS) regression** tests driven by JMeter scripts with CSV-based configuration.

🔗 See [`docs/websocket.md`](docs/websocket.md)

### TMB Login & Auth Testing
The TMB suite covers **Token Mediating Backend (TMB) authentication and session** tests driven by JMeter scripts with CSV-based configuration.

🔗 See [`docs/tmb.md`](docs/tmb.md)

### V2 API Testing
CFD, P2P, and Wallets focused tests

### Checking Testable Results & Errors
For a step-by-step guide on navigating Testable.io after a workflow run — including how to read assertions, identify failures, and resolve common error scenarios — see:

🔗 [`docs/testable.md`](docs/testable.md)

### Running in GitHub Workflow

All JMeter-based test suites are triggered via **GitHub Actions workflow**.

#### How to trigger

1. Go to the **Actions** tab in GitHub
2. Click the target workflow for the test suite
3. Click **Run workflow**, select the branch, and fill in the inputs above

> For suite-specific details (folder structure, config files, debugging), see the linked docs for each suite above.

Here are the workflow links for quick reference:

- 🔗 [V1 workflow](https://github.com/example-org/performance-testing-hub/actions/workflows/testable_ws_v1.yml)
- 🔗 [TMB workflow](https://github.com/example-org/performance-testing-hub/actions/workflows/testable_ws_v1.yml)

### Running JMeter Tests Locally

```bash
# Command line execution
jmeter -n -t testable/test_scripts/v1/rest_regression.jmx -l results.jtl

# With custom properties
jmeter -n -t testable/test_scripts/v2/wallets_regression.jmx -Jusers=50 -Jrampup=300
```

#### ⚠️ Running v2 tests locally

Benchmark and other environment variables are stored through `.properties` file. You need to load these variables through `-q /path/to/properties` argument.

```bash
jmeter -t testable/test_scripts/v2/core_regression.jmx
    -q testable/test_config/v2/core/env_staging.properties
    -q testable/test_config/v2/core/benchmark_staging.properties
    -q testable/test_config/v2/core/execution_flags.properties
```

## 📊 Monitoring & Reporting

### Lighthouse Reports
- **GitHub Step Summary**: Rich markdown tables with detailed metrics
- **Artifact Storage**: HTML and JSON reports preserved for analysis
- **Slack Notifications**: Real-time alerts with pass/fail status

### Adding New Tests

- **Lighthouse**: Modify thresholds in `lighthouseV2/validate-thresholds.js`
- **JMeter**: Create new `.jmx` files in `testable/test_scripts/`

## � Performance Benchmarks

### Typical Results
- **Desktop Performance**: 75-85 (Target: ≥79)
- **Mobile Performance**: 40-50 (Target: ≥45)
- **Accessibility**: 85-95 (Target: ≥89)
- **Best Practices**: 80-90 (Target: ≥80)

### Load Testing Baselines
- **API Response Time**: <200ms (95th percentile)
- **WebSocket Connection**: <100ms establishment
- **Concurrent Users**: 1000+ supported

---

**Built with ❤️ by the QA AutoOps Team**
