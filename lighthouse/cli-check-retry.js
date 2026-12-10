#!/usr/bin/env node

const { checkNeedsRetry } = require('./validate-thresholds');

// Parse command line arguments
const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('Usage: node cli-check-retry.js <runPrefix> <platform>');
  console.error('Example: node cli-check-retry.js lighthouse-staging-desktop desktop');
  process.exit(1);
}

const [runPrefix, platform] = args;

try {
  const needsRetry = checkNeedsRetry(runPrefix, platform);
  process.stdout.write(needsRetry ? 'true' : 'false');
  process.exit(0);
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}
