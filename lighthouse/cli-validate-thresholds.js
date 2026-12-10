#!/usr/bin/env node

const { validateThresholds } = require('./validate-thresholds');

// Parse command line arguments
const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('Usage: node cli-validate-thresholds.js <runPrefix> <platform> [numRuns]');
  console.error('Example: node cli-validate-thresholds.js lighthouse-staging-desktop desktop 3');
  process.exit(1);
}

const [runPrefix, platform, numRunsArg] = args;
const numRuns = numRunsArg ? parseInt(numRunsArg) : 5;

try {
  const passed = validateThresholds(runPrefix, platform, numRuns);
  process.exit(passed ? 0 : 1);
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}
