#!/usr/bin/env node

const { validateRetryRuns } = require('./validate-thresholds');

// Parse command line arguments
const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('Usage: node cli-validate-retry-runs.js <runPrefix> <platform>');
  console.error('Example: node cli-validate-retry-runs.js lighthouse-staging-desktop desktop');
  process.exit(1);
}

const [runPrefix, platform] = args;

try {
  const passed = validateRetryRuns(runPrefix, platform);
  process.exit(passed ? 0 : 1);
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}
