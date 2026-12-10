#!/usr/bin/env node

const { calculateScores, displayScores } = require('./calculate-scores');

// Parse command line arguments
const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('Usage: node cli-calculate-scores.js <runPrefix> <platform> [numRuns]');
  console.error('Example: node cli-calculate-scores.js lighthouse-staging-desktop desktop 3');
  process.exit(1);
}

const [runPrefix, platform, numRunsArg] = args;
const numRuns = numRunsArg ? parseInt(numRunsArg) : 5;

try {
  const { scores, reports } = calculateScores(runPrefix, numRuns);
  displayScores(scores, reports, platform, reports.length);
} catch (error) {
  console.error('Error:', error.message);
  process.exit(1);
}
