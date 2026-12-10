# Viewing Testable.io Results After Running the GitHub Workflow

## Getting started
`Testable+JMeter` is a low code alternative for [K6 Grafana](https://wikijs.example.cloud/en/Quality-Assurance/trello-documentation/robot-framework/k6-grafana#k6-grafana-cloud) to run performance and load testing. You need to have the following to view performance test results in Testable:

1. Access to [Testable organization](https://a.testable.io/account/organizations/12780).
    - Contact `@qa_automation_ops` in Slack to request access

## Running the test

> Run Testable tests using Github workflow. See [`README.md`](/README.md)

## Checking the test results
1. Login to [Testable](https://a.testable.io/).

2. Click on the first test run results in `Recent Test Runs` section
    - You can also click on the `View testable report` link from Github workflow run to directly open the Testable results.

3. In the `Results` tab, scroll to the `Results` and `Assertions` sections. In `Assertions`, click on `Errors Only` to filter the assertion results
    - You can also click sort by `Name` to arrange the API calls alphabetically.

4. Failed `[Mandatory] duration assertion` MUST not be more than 50%. See [Common Scenarios](#common-scenarios) section.

---

## Updating benchmarks

APIs that fail by minimal margin from the benchmark might simply need to update the benchmark. Refer to the suite-specific documentation for instructions on updating benchmark values:

- 🔗 [`v1`](websocket.md) — V1 WebSocket
- 🔗 [`TMB`](tmb.md) — TMB Login & Auth

---

## Common Scenarios

| Scenario | Where to look | Action |
|---|---|---|
| **prerequisite** step failed for **v1** and **TMB** | Github Actions job logs | This fails if QA box failed to get successful response for `qa-script-runner-service`. Login to QA box and run docker restart for the service. See [Endpoint to run script for automation test - Debugging](https://wikijs.example.cloud/en/Quality-Assurance/automation/new-page#debugging) for the full command and more info. |
| No results / report link missing | GitHub Actions job logs | Check if the Testable.io API call succeeded; look for API errors or authentication failures |
| API response time is higher than benchmark | Testable results page | Rerun the test and compare results. If the same API consistently fails with a large gap from the benchmark, escalate to the developers or release team. If the API passes on rerun, consider it as passed. |
| API fails to access test environments | Testable results page → **Test Runners** tab | Check if the IP address of the test runner instance is correct by opening the **Test Runners** tab in the results page. This is critical for v1 and TMB test suites. |
