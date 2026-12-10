---
name: testable-html-report
description: >-
  Generates the final combined Testable daily HTML report from a validated
  runner result manifest. Use when creating or reviewing the daily report.
---

# Testable Combined HTML Report

Generate one self-contained environment report from the manifest written by
`scripts/testable-runner.js`.

## Command

```bash
node scripts/testable-combined-report.js <result-manifest.json>
```

No Testable API key or additional API calls are required. The manifest already
contains the validated execution metrics and assertion comparison.

## Output

```text
reports/core_v2_<environment>_daily_report.html
```

The report must include:

- One final verdict across the initial run and optional rerun.
- Summary cards for each run with a direct Testable execution link.
- Result-validation errors, if any.
- Persistent assertions with initial and rerun evidence.
- Initial-only and rerun-only assertions.

Do not generate or embed separate per-execution HTML reports.
