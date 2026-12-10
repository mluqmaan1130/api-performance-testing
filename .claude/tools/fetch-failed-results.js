#!/usr/bin/env node
/**
 * fetch-failed-results
 *
 * Downloads and pre-processes the response.csv for a completed Testable execution.
 * Outputs a compact text block containing:
 *   - Execution metadata (config name, pass/fail, overall metrics)
 *   - Per-resource request counts with P95 for resources above the failure threshold
 *   - Failed request rows as CSV (for error classification)
 *
 * Usage:
 *   node .claude/tools/fetch-failed-results.js <execution_id>
 *   node .claude/tools/fetch-failed-results.js --execution-id <execution_id>
 *
 * Environment:
 *   TESTABLE_API_KEY  — required
 *
 * Exit codes:
 *   0  success (output on stdout)
 *   1  error   (message on stderr)
 */

import {
  getExecution,
  downloadResponseCsv,
  parseCSV,
  buildColMap,
} from "../../scripts/testable-client.js";

function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sortedArr.length) - 1;
  return sortedArr[Math.max(0, idx)];
}

function parseArgs(argv) {
  const flagIdx = argv.indexOf("--execution-id");
  if (flagIdx !== -1 && argv[flagIdx + 1]) return argv[flagIdx + 1];
  const positional = argv.find((a) => /^\d+$/.test(a));
  if (positional) return positional;
  return null;
}

async function main() {
  const executionId = parseArgs(process.argv.slice(2));

  if (!executionId) {
    process.stderr.write("Usage: fetch-failed-results.js <execution_id>\n");
    process.exit(1);
  }

  if (!process.env.TESTABLE_API_KEY) {
    process.stderr.write("Error: TESTABLE_API_KEY environment variable is not set\n");
    process.exit(1);
  }

  const FAILURE_THRESHOLD_PERCENT = 50;

  process.stderr.write(`[fetch-failed-results] Fetching execution #${executionId}...\n`);
  const execution = await getExecution(executionId);

  const confName = execution.confName ?? "Unknown Config";
  const success = execution.success ?? false;
  const link = `https://a.testable.io/results/${executionId}`;

  const csvContent = await downloadResponseCsv(executionId);

  if (!csvContent) {
    const lines = [
      `# Execution #${executionId} — ${confName}`,
      `# Result: ${success ? "PASS" : "FAIL"} | No response.csv found`,
      `# Link: ${link}`,
    ];
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }

  const { headers, rows } = parseCSV(csvContent);
  process.stderr.write(`[fetch-failed-results] Parsed ${rows.length} rows\n`);

  if (rows.length === 0) {
    const lines = [
      `# Execution #${executionId} — ${confName}`,
      `# Result: ${success ? "PASS" : "FAIL"} | Empty response.csv`,
      `# Link: ${link}`,
    ];
    process.stdout.write(lines.join("\n") + "\n");
    return;
  }

  const colMap = buildColMap(headers);

  // Overall metrics
  const allElapsed = rows
    .map((r) => parseInt((colMap.elapsed ? r[colMap.elapsed] : null) || r.elapsed || r.t || "0", 10))
    .filter((v) => !isNaN(v))
    .sort((a, b) => a - b);

  const totalRequests = rows.length;
  const passedRows = rows.filter((r) => r.success === "true");
  const passedCount = passedRows.length;
  const failedCount = totalRequests - passedCount;
  const successRate = totalRequests > 0 ? ((passedCount / totalRequests) * 100).toFixed(1) : "0.0";
  const p50 = percentile(allElapsed, 50);
  const p95 = percentile(allElapsed, 95);
  const p99 = percentile(allElapsed, 99);

  // Per-resource aggregation
  const byResource = {};
  for (const row of rows) {
    const label =
      (colMap.label ? row[colMap.label] : null) || row.label || row.lb || "unknown";
    if (!byResource[label]) {
      byResource[label] = { total: 0, failed: 0, elapsedValues: [], failedRows: [] };
    }
    byResource[label].total++;
    const elapsed = parseInt(
      (colMap.elapsed ? row[colMap.elapsed] : null) || row.elapsed || row.t || "0",
      10
    );
    if (!isNaN(elapsed)) byResource[label].elapsedValues.push(elapsed);
    if (row.success === "false") {
      byResource[label].failed++;
      byResource[label].failedRows.push({
        elapsed: isNaN(elapsed) ? 0 : elapsed,
        label,
        responseCode:
          (colMap.responseCode ? row[colMap.responseCode] : null) ||
          row.responseCode ||
          row.rc ||
          "",
        failureMessage:
          (colMap.failureMessage ? row[colMap.failureMessage] : null) ||
          row.failureMessage ||
          "",
      });
    }
  }

  // Build per-resource lines
  const resourceLines = [];
  const allFailedRows = [];

  for (const [name, counts] of Object.entries(byResource)) {
    const failRate = (counts.failed / counts.total) * 100;
    const sorted = counts.elapsedValues.slice().sort((a, b) => a - b);
    const resourceP95 = percentile(sorted, 95);

    let line = `# ${name}: ${counts.failed}/${counts.total} failed (${failRate.toFixed(1)}%)`;
    if (failRate > FAILURE_THRESHOLD_PERCENT) {
      line += ` P95=${resourceP95}ms`;
    }
    resourceLines.push(line);

    for (const fr of counts.failedRows) {
      allFailedRows.push(fr);
    }
  }

  // Failed CSV rows — escape commas/quotes in failureMessage
  const failedCsvRows = allFailedRows.map((r) => {
    const msg = r.failureMessage.includes(",") || r.failureMessage.includes('"')
      ? `"${r.failureMessage.replace(/"/g, '""')}"`
      : r.failureMessage;
    return `${r.elapsed},${r.label},${r.responseCode},false,${msg}`;
  });

  const output = [
    `# Execution #${executionId} — ${confName}`,
    `# Result: ${success ? "PASS" : "FAIL"} | Success rate: ${successRate}%`,
    `# Total: ${totalRequests} requests | Passed: ${passedCount} | Failed: ${failedCount}`,
    `# Response times — P50: ${p50}ms | P95: ${p95}ms | P99: ${p99}ms`,
    `# Link: ${link}`,
    `#`,
    `# Per-resource request counts (resources with >${FAILURE_THRESHOLD_PERCENT}% failure rate include P95):`,
    ...resourceLines,
    `#`,
    `# Failed requests (${allFailedRows.length} rows):`,
    "elapsed,label,responseCode,success,failureMessage",
    ...failedCsvRows,
  ].join("\n");

  process.stdout.write(output + "\n");
}

main().catch((err) => {
  process.stderr.write(`[fetch-failed-results] Error: ${err.message}\n`);
  process.exit(1);
});
