---
name: code-review
description: >
  Use this skill for repository code reviews, especially branches that change Testable JMeter
  .jmx files, benchmark .properties/.csv files, execution flags, endpoint labels, or
  scripts/trend-monitoring.json mappings. The review must check that endpoint names, HTTP
  methods, benchmark keys, DurationAssertion variables, and mapping entries stay in sync.
---

# Code Review

Review branches with a bug-finding mindset. Lead with actionable findings, ordered by severity, with file and line references. Keep summaries short.

## Required Cross-File Consistency Checks

When reviewing changes to `testable/`, `.jmx`, benchmarks, execution flags, or mapping/config files, always verify the related files still tally:

1. **JMX sampler label and HTTP method**
   - For each changed `HTTPSamplerProxy`, compare `testname` with `HTTPSampler.method` and `HTTPSampler.path`.
   - A sampler named `post /path` must use method `POST`; a sampler named `get /path` must use method `GET`.
   - If the sampler label changes, search for the old and new labels across the repo.

2. **Benchmark assertion variable**
   - For each changed `DurationAssertion.duration`, confirm the variable exists in the relevant benchmark file.
   - For each endpoint added/renamed/removed in JMX, confirm the corresponding benchmark key is added/renamed/removed where applicable.
   - Check both staging and production benchmark files when the endpoint exists in both environments:
     - `testable/test_config/v2/core/benchmark_staging.properties`
     - `testable/test_config/v2/core/benchmark_prod.properties`

3. **Trend-monitoring mappings**
   - Check `scripts/trend-monitoring.json` `endpoint_to_benchmark_mappings`.
   - Endpoint mapping keys must match the JMX sampler labels that appear in results.
   - Mapping values must match existing benchmark keys exactly.
   - If a benchmark key changes, update every mapping value that points to it.

4. **Duplicate and malformed benchmark entries**
   - Scan benchmark files for duplicate keys.
   - Watch for accidental spaces around values, e.g. `key= 810`, unless existing code explicitly trims values.
   - Run `git diff --check` to catch whitespace issues introduced by the branch.

## Suggested Commands

Use these as starting points and adapt to the changed files:

```bash
git diff --name-status origin/master...HEAD
git diff --stat origin/master...HEAD
rg -n "old_endpoint|new_endpoint|benchmark_key" testable scripts .claude
xmllint --noout testable/test_scripts/v2/core_regression.jmx
node -e "const fs=require('fs'); JSON.parse(fs.readFileSync('scripts/trend-monitoring.json','utf8')); console.log('json ok')"
git diff --check origin/master...HEAD
```

Duplicate benchmark key check:

```bash
awk -F= 'NF && $1 !~ /^#/ { key=FILENAME ":" $1; if (seen[key]++) print FILENAME ":" NR ": duplicate " $1; if ($2 ~ /^ / || $2 ~ / $/) print FILENAME ":" NR ": whitespace value for " $1 " -> [" $2 "]" }' testable/test_config/**/*.properties
```

## Review Output

For each issue, include:
- Severity (`P1`, `P2`, `P3`)
- Exact file and line
- What is inconsistent
- What should be updated to restore the mapping

If no issues are found, say that clearly and mention which consistency checks were run.
