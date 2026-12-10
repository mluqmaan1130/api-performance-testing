# API Performance Testing

A comprehensive API performance testing framework featuring JMeter scripts for API validation and performance monitoring.

## 🚀 Features

### Testable.io + JMeter Test Suites
- **Regression Testing**: Automated test suites for API validation
- **Multi-Protocol Support**: REST and WebSocket testing capabilities
- **Data-Driven Testing**: CSV-based test data management
- **Testable Integration**: Cloud-based API performance testing support

## 📁 Repository Structure

```
api-performance-testing/
├── .github/workflows/          # GitHub Actions workflows
│   ├── testable_api_v2.yml    # API testing workflows
│   └── testable_ws_v1.yml     # WebSocket testing workflows
├── .claude/                   # AI agent (LLM + MCP for Testable.io)
│   ├── config.json           # Thresholds & severity settings
│   ├── skills/               # On-demand skill files
│   └── tools/                # Helper scripts
├── scripts/                   # Testable.io & Slack helper scripts
├── testable/                  # JMeter test configurations
│   ├── test_scripts/         # JMeter test files (.jmx)
│   ├── test_config/          # Execution configurations
│   └── test_data/            # CSV test data files
└── tests/                     # Node test suite
```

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

- 🔗 [V1 workflow](https://github.com/example-org/api-performance-testing/actions/workflows/testable_ws_v1.yml)
- 🔗 [TMB workflow](https://github.com/example-org/api-performance-testing/actions/workflows/testable_ws_v1.yml)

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

### Adding New Tests

- **JMeter**: Create new `.jmx` files in `testable/test_scripts/`

## 📈 Performance Benchmarks

### Load Testing Baselines
- **API Response Time**: <200ms (95th percentile)
- **WebSocket Connection**: <100ms establishment
- **Concurrent Users**: 1000+ supported

---

**Built with ❤️ by the QA AutoOps Team**
