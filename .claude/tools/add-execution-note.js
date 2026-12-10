#!/usr/bin/env node
/**
 * add-execution-note
 *
 * Adds a descriptive note to a Testable execution via the REST API.
 *
 * Usage:
 *   node .claude/tools/add-execution-note.js <execution_id> "<note_text>"
 *   node .claude/tools/add-execution-note.js --execution-id <id> --contents "<text>"
 *
 * Output (stdout):
 *   Note added to execution #<id>.
 *
 * Environment:
 *   TESTABLE_API_KEY  — required
 *
 * Exit codes:
 *   0  success
 *   1  error
 */

import { addExecutionNote } from "../../scripts/testable-client.js";

function parseArgs(argv) {
  const idFlagIdx = argv.indexOf("--execution-id");
  const contentsFlagIdx = argv.indexOf("--contents");

  if (idFlagIdx !== -1 && contentsFlagIdx !== -1) {
    return {
      executionId: argv[idFlagIdx + 1] ?? null,
      contents: argv[contentsFlagIdx + 1] ?? null,
    };
  }

  // Positional: first numeric arg is execution ID, remaining joined as contents
  const positionalArgs = argv.filter((a) => !a.startsWith("--"));
  const executionId = positionalArgs.find((a) => /^\d+$/.test(a)) ?? null;
  const contentsArgs = positionalArgs.filter((a) => !/^\d+$/.test(a));
  const contents = contentsArgs.length > 0 ? contentsArgs.join(" ") : null;

  return { executionId, contents };
}

async function main() {
  const { executionId, contents } = parseArgs(process.argv.slice(2));

  if (!executionId || !contents) {
    process.stderr.write(
      'Usage: add-execution-note.js <execution_id> "<note_text>"\n' +
      "       add-execution-note.js --execution-id <id> --contents \"<text>\"\n"
    );
    process.exit(1);
  }

  if (!process.env.TESTABLE_API_KEY) {
    process.stderr.write("Error: TESTABLE_API_KEY environment variable is not set\n");
    process.exit(1);
  }

  process.stderr.write(`[add-execution-note] Adding note to execution #${executionId}...\n`);

  await addExecutionNote(executionId, contents);

  process.stdout.write(`Note added to execution #${executionId}.\n`);
}

main().catch((err) => {
  process.stderr.write(`[add-execution-note] Error: ${err.message}\n`);
  process.exit(1);
});
