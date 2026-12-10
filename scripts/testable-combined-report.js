#!/usr/bin/env node
/**
 * Builds one self-contained daily HTML artifact from a runner result manifest.
 * The report contains the final comparison and links to the Testable runs.
 */

import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { esc, fmt } from "./utils.js";

const manifestPath = process.argv[2];
if (!manifestPath) {
  console.error("Usage: node scripts/testable-combined-report.js <result-manifest.json>");
  process.exit(1);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const reportsDir = resolve(__dirname, "../reports");
const result = JSON.parse(readFileSync(resolve(manifestPath), "utf8"));
mkdirSync(reportsDir, { recursive: true });

function metricCard(label, execution) {
  if (!execution) return "";
  const runUrl = `https://a.testable.io/results/${encodeURIComponent(execution.executionId)}`;
  return `<div class="card">
    <div class="eyebrow">${esc(label)}</div>
    <div class="run-title">Execution #${esc(execution.executionId)}</div>
    <div class="run-status ${execution.passed ? "green" : "red"}">${execution.passed ? "PASS" : "FAIL"}</div>
    <div class="metrics"><span>${fmt(execution.totalRequests)} requests</span><span>${esc(execution.successRate)}% success</span><span>P95 ${fmt(execution.p95)}ms</span></div>
    <a class="run-link" href="${runUrl}" target="_blank" rel="noopener noreferrer">View Testable run ↗</a>
  </div>`;
}

function failureRows(side) {
  if (!side) return `<span class="muted">Not present</span>`;
  const assertion = side.assertion;
  if (assertion.errorType !== "duration") {
    const codes = [...new Set(assertion.failures.map((f) => f.responseCode).filter(Boolean))];
    return `${assertion.failures.length} failed request(s)${codes.length ? ` · HTTP ${esc(codes.join(", "))}` : ""}`;
  }
  return `<table><thead><tr><th>#</th><th>Actual</th><th>Benchmark</th><th>Over by</th><th>Over %</th></tr></thead><tbody>${assertion.failures.map((failure, index) => `<tr>
    <td>${index + 1}</td>
    <td>${fmt(failure.actualMs)}ms</td>
    <td>${fmt(failure.benchmarkMs)}ms</td>
    <td class="red">+${fmt(Math.max(0, failure.overMs))}ms</td>
    <td class="red">${failure.overPct == null ? "—" : `${Math.max(0, failure.overPct).toFixed(1)}%`}</td>
  </tr>`).join("")}</tbody></table>`;
}

function assertionList(title, items, tone) {
  if (!items.length) return "";
  return `<section><h2>${esc(title)} <span class="count">${items.length}</span></h2>${items.map((item) => `<details ${tone === "persistent" ? "open" : ""}>
    <summary><span class="pill ${tone}">${tone === "persistent" ? "PERSISTENT" : "NON-PERSISTENT"}</span><code>${esc(item.name)}</code></summary>
    <div class="detail"><div class="assertion"><strong>Assertion</strong><code>${esc(item.message)}</code></div>
      <div class="side"><h3>Initial run</h3>${failureRows(item.initial)}</div>
      <div class="side"><h3>Rerun</h3>${failureRows(item.rerun)}</div>
    </div>
  </details>`).join("")}</section>`;
}

const redVerdict = result.finalVerdict === "red";
const output = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(result.configName)} Daily Performance Report</title>
<style>
:root{--bg:#0f1117;--surface:#1a1d27;--surface2:#222637;--border:#30364b;--text:#e5e7ef;--muted:#9299ad;--green:#22d3a0;--red:#f05c6e;--accent:#6f8cff}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.55 Inter,system-ui,sans-serif}.hero{padding:34px 5vw;background:linear-gradient(135deg,#181c2e,#202642);border-bottom:1px solid var(--border)}.wrap{max-width:1400px;margin:auto;padding:28px 5vw}.verdict{font-size:13px;font-weight:800;letter-spacing:.08em}.verdict.red,.red{color:var(--red)}.verdict.green,.green{color:var(--green)}h1{margin:8px 0 4px;font-size:30px}.subtitle,.muted{color:var(--muted)}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px;margin:24px 0}.card,section,details{background:var(--surface);border:1px solid var(--border);border-radius:12px}.card{padding:18px}.eyebrow{color:var(--muted);font-size:11px;text-transform:uppercase}.run-title{font-size:18px;font-weight:700;margin:5px 0}.run-status{font-weight:800}.metrics{display:flex;gap:14px;flex-wrap:wrap;color:var(--muted);margin-top:10px}.run-link{display:inline-block;margin-top:16px;color:#b8c4ff;text-decoration:none;font-weight:700}.run-link:hover{text-decoration:underline}section{padding:20px;margin:18px 0}h2{margin:0 0 15px}.count{font-size:12px;color:var(--muted)}details{background:var(--surface2);margin:10px 0;overflow:hidden}summary{cursor:pointer;padding:14px;display:flex;align-items:center;gap:10px}.pill{font-size:10px;font-weight:800;padding:3px 7px;border-radius:20px}.pill.persistent{color:var(--red);background:rgba(240,92,110,.14)}.pill.non-persistent{color:var(--green);background:rgba(34,211,160,.12)}code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}.detail{padding:0 16px 16px}.assertion{display:grid;gap:5px;padding:12px;background:#151823;border-radius:8px}.side{margin-top:14px}.side h3{font-size:12px;color:var(--muted);text-transform:uppercase}table{width:100%;border-collapse:collapse;margin-top:7px}th,td{text-align:left;padding:8px;border-bottom:1px solid var(--border)}.ops{border-color:rgba(240,92,110,.5)}.ops li{margin:5px 0}
</style></head><body>
<header class="hero"><div class="verdict ${result.finalVerdict}">${redVerdict ? "❌ FAILED" : "✅ PASSED"}</div><h1>${esc(result.configName)}</h1><div class="subtitle">${esc(result.environment)} · one final verdict across initial run${result.rerun ? " and rerun" : ""}</div></header>
<main class="wrap">
  <div class="cards">${metricCard("Initial run", result.initial)}${metricCard("Rerun", result.rerun)}</div>
  ${result.operationalErrors.length ? `<section class="ops"><h2>Result validation errors</h2><ul>${result.operationalErrors.map((error) => `<li>${esc(error)}</li>`).join("")}</ul></section>` : ""}
  ${assertionList("Persistent assertion failures", result.persistent, "persistent")}
  ${assertionList("Initial-only assertions", result.initialOnly, "non-persistent")}
  ${assertionList("Rerun-only assertions", result.rerunOnly, "non-persistent")}
</main></body></html>`;

const safeEnvironment = String(result.environment || "custom").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const outPath = resolve(reportsDir, `core_v2_${safeEnvironment}_daily_report.html`);
writeFileSync(outPath, output, "utf8");
console.error(`[combined-report] Written to ${outPath}`);
console.log(outPath);
