const fs = require('fs');

const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];

function getMedian(scores) {
  const sorted = [...scores].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function loadReports(runPrefix, numRuns) {
  const reports = [];
  for (let i = 1; i <= numRuns; i++) {
    const filePath = `./${runPrefix}-run${i}.report.json`;
    if (fs.existsSync(filePath)) {
      reports.push(JSON.parse(fs.readFileSync(filePath)));
    }
  }
  if (reports.length === 0) {
    throw new Error(`No report files found with prefix: ${runPrefix}`);
  }
  return reports;
}

function calculateScores(runPrefix, numRuns) {
  const reports = loadReports(runPrefix, numRuns);
  
  const scores = CATEGORIES.reduce((acc, category) => {
    const categoryScores = reports.map(r => r.categories[category].score * 100);
    acc[category] = getMedian(categoryScores);
    return acc;
  }, {});
  
  return { scores, reports };
}

function displayScores(scores, reports, platform, numRuns) {
  const isRetry = numRuns > 3;
  console.log(`=== ${platform.toUpperCase()} ${isRetry ? 'Final ' : ''}Median Scores${isRetry ? ` (${numRuns} runs)` : ''} ===`);
  
  CATEGORIES.forEach(category => {
    const label = category === 'best-practices' ? 'Best Practices' : 
                  category.charAt(0).toUpperCase() + category.slice(1);
    console.log(`${label}: ${scores[category].toFixed(1)}`);
  });
  
  console.log(`\n=== ${platform.toUpperCase()} ${isRetry ? 'All ' : ''}Individual Run Scores ===`);
  reports.forEach((report, i) => {
    const runScores = CATEGORIES.map(cat => {
      const abbrev = cat === 'performance' ? 'Perf' :
                    cat === 'accessibility' ? 'Access' :
                    cat === 'best-practices' ? 'BP' : 'SEO';
      return `${abbrev}=${(report.categories[cat].score * 100).toFixed(1)}`;
    });
    console.log(`Run ${i + 1}: ${runScores.join(', ')}`);
  });
}

module.exports = { calculateScores, displayScores };
