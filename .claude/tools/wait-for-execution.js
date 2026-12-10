#!/usr/bin/env node
/**
 * wait-for-execution
 *
 * Polls a Testable execution until it completes (or times out after 30 minutes).
 * Polls every 15 seconds using the Testable REST API. Progress is written to stderr.
 *
 * Usage:
 *   node .claude/tools/wait-for-execution.js <execution_id>
 *   node .claude/tools/wait-for-execution.js --execution-id <execution_id>
 *
 * Output (stdout):
 *   Execution #<id> completed. Success: <true|false>. Duration: <N>s. Config: <name>.
 *
 * Environment:
 *   TESTABLE_API_KEY  — required
 *
 * Exit codes:
 *   0  execution completed (check "Success: false" in output for test failure)
 *   1  error (timeout, API failure, or missing args)
 */

import { pollExecution } from "../../scripts/testable-client.js";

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
    process.stderr.write("Usage: wait-for-execution.js <execution_id>\n");
    process.exit(1);
  }

  if (!process.env.TESTABLE_API_KEY) {
    process.stderr.write("Error: TESTABLE_API_KEY environment variable is not set\n");
    process.exit(1);
  }

  process.stderr.write(`[wait-for-execution] Waiting for execution #${executionId}...\n`);

  const result = await pollExecution(executionId);

  const message =
    `Execution #${executionId} completed. ` +
    `Success: ${result.success}. ` +
    `Duration: ${result.duration}s. ` +
    `Config: ${result.confName}.`;

  process.stdout.write(message + "\n");
}

main().catch((err) => {
  process.stderr.write(`[wait-for-execution] Error: ${err.message}\n`);
  process.exit(1);
});
