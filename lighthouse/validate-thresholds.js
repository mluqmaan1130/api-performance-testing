const { calculateScores } = require('./calculate-scores');
const fs = require('fs');

const THRESHOLDS = {
  desktop: { performance: 80.0, accessibility: 89.0, 'best-practices': 80.0, seo: 69.0 },
  mobile: { performance: 45.0, accessibility: 89.0, 'best-practices': 80.0, seo: 69.0 }
};

function validateScores(scores, thresholds, platform, context = '') {
  console.log(`=== ${platform.toUpperCase()} ${context}Validation ===`);
  
  const results = Object.keys(thresholds).map(category => {
    const score = scores[category];
    const threshold = thresholds[category];
    const passed = score >= threshold;
    console.log(`${category}: ${score.toFixed(1)} (threshold: ${threshold}) - ${passed ? 'PASS' : 'FAIL'}`);
    return passed;
  });
  
  const allPassed = results.every(Boolean);
  const status = allPassed ? '✅ PASSED' : '❌ FAILED';
  console.log(`\n${status}: ${platform.toUpperCase()} ${context.toLowerCase()}validation`);
  
  return allPassed;
}

function validateThresholds(runPrefix, platform, numRuns = 5) {
  const { scores } = calculateScores(runPrefix, numRuns);
  const thresholds = THRESHOLDS[platform];
  
  if (!thresholds) throw new Error(`Unknown platform: ${platform}`);
  
  return validateScores(scores, thresholds, platform, 'Threshold ');
}

function validateRetryRuns(runPrefix, platform) {
  // Use median-based validation across all 5 runs (including retry runs)
  console.log(`\n=== ${platform.toUpperCase()} Final Validation (All 5 Runs) ===`);
  return validateThresholds(runPrefix, platform, 5);
}

function checkNeedsRetry(runPrefix, platform) {
  const { scores } = calculateScores(runPrefix, 3);
  const thresholds = THRESHOLDS[platform];
  
  return Object.keys(thresholds).some(category => scores[category] < thresholds[category]);
}

module.exports = { validateThresholds, validateRetryRuns, checkNeedsRetry, THRESHOLDS };
