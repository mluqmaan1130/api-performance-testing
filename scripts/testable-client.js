/**
 * Testable.io REST API client + result processing.
 *
 * All calls authenticate via TESTABLE_API_KEY from process.env.
 * Uses native fetch (Node.js >= 20, no npm dependencies).
 */

import { readFileSync } from "fs";

const BASE_URL = "https://api.testable.io";

function getApiKey() {
  const key = process.env.TESTABLE_API_KEY;
  if (!key) throw new Error("TESTABLE_API_KEY environment variable is not set");
  return key;
}

function authHeaders() {
  return { "X-Testable-Key": getApiKey(), Accept: "application/json" };
}

function jsonHeaders() {
  return { ...authHeaders(), "Content-Type": "application/json" };
}

// ── Executions ────────────────────────────────────────────────────────────

export async function startExecution(confId) {
  const res = await fetch(`${BASE_URL}/test-confs/${confId}/executions`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`startExecution(${confId}): HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

export async function getExecution(executionId) {
  const res = await fetch(`${BASE_URL}/executions/${executionId}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`getExecution(${executionId}): HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

export async function addExecutionTags(executionId, names) {
  const res = await fetch(`${BASE_URL}/executions/${executionId}/tags`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({ names }),
  });
  if (!res.ok) throw new Error(`addExecutionTags(${executionId}): HTTP ${res.status} ${res.statusText}`);
}

export async function addExecutionNote(executionId, contents) {
  const res = await fetch(`${BASE_URL}/executions/${executionId}/notes`, {
    method: "POST",
    headers: jsonHeaders(),
    body: JSON.stringify({ contents, noteType: "Description" }),
  });
  if (!res.ok) throw new Error(`addExecutionNote(${executionId}): HTTP ${res.status} ${res.statusText}`);
  return res.json();
}

// ── Polling ───────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 15_000;
const MAX_POLL_MS = 30 * 60_000;

export async function pollExecution(executionId) {
  const start = Date.now();
  let pollCount = 0;

  while (Date.now() - start < MAX_POLL_MS) {
    pollCount++;
    const elapsed = Math.round((Date.now() - start) / 1000);
    console.error(`[poll] #${pollCount} for execution #${executionId} (${elapsed}s elapsed)`);

    try {
      const res = await fetch(`${BASE_URL}/executions/${executionId}`, { headers: authHeaders() });
      if (res.ok) {
        const data = await res.json();
        if (data.completed === true) {
          const duration = Math.round((Date.now() - start) / 1000);
          return {
            success: data.success ?? false,
            confName: data.confName ?? `Config #${executionId}`,
            duration,
          };
        }
      } else {
        console.error(`[poll] HTTP ${res.status} — retrying...`);
      }
    } catch (err) {
      console.error(`[poll] Error: ${err.message} — retrying...`);
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  throw new Error(`Execution #${executionId} did not complete within 30 minutes`);
}

// ── Test configuration (trend monitoring) ───────────────────────────────

/**
 * Fetch all resources for a test configuration.
 * @param {number|string} confId
 * @returns {Promise<object[]>}
 */
export async function getTestConfResources(confId) {
  const url = `${BASE_URL}/test-confs/${confId}/resources?limit=200`;
  let res;
  try {
    res = await fetch(url, { headers: authHeaders() });
  } catch (e) {
    const c = e && e.cause;
    console.error(
      `[testable] getTestConfResources(${confId}) ${e && e.message}${c != null ? ` — cause: ${c && typeof c === "object" && "message" in c ? c.message : String(c)}` : ""}`
    );
    throw e;
  }
  if (!res.ok) {
    throw new Error(`Failed to fetch resources for confId ${confId}: HTTP ${res.status} ${res.statusText}`);
  }
  return res.json();
}

/**
 * Convert ISO date string or epoch ms to Unix epoch milliseconds (UTC).
 */
function toEpochMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  const t = Date.parse(String(value));
  if (Number.isNaN(t)) throw new Error(`Invalid date or timestamp: ${value}`);
  return t;
}

/**
 * Per-resource summary history across past executions (requires down=true for metrics[]).
 *
 * @param {number|string} confId
 * @param {number|string} resourceId
 * @param {number|object} options - If a number: last N runs (API default "recent" window). Else:
 *   - `limit` — max rows (with `period` or alone for last N runs)
 *   - `period` — `"recent"` | `"7d"` | `"1m"` | `"3m"` (see Testable API; ignores start/end)
 *   - `start` — epoch ms or ISO string; optional `end` (defaults to now)
 * @returns {Promise<object[]>}
 */
export async function getTestConfSummaryHistory(confId, resourceId, options) {
  const url = new URL(`${BASE_URL}/test-confs/${confId}/summary-history`);
  if (resourceId != null) url.searchParams.set("resourceId", String(resourceId));
  url.searchParams.set("down", "true");

  const opts = typeof options === "number" ? { limit: options } : options && typeof options === "object" ? options : { limit: 100 };

  if (opts.period) {
    url.searchParams.set("period", String(opts.period));
    url.searchParams.set("limit", String(opts.limit ?? -1));
  } else if (opts.start != null) {
    const startMs = toEpochMs(opts.start);
    const endMs = opts.end != null ? toEpochMs(opts.end) : Date.now();
    url.searchParams.set("start", String(startMs));
    url.searchParams.set("end", String(endMs));
    url.searchParams.set("limit", String(opts.limit ?? -1));
  } else {
    url.searchParams.set("limit", String(opts.limit ?? 100));
  }

  let res;
  try {
    res = await fetch(url.toString(), { headers: authHeaders() });
  } catch (e) {
    const c = e && e.cause;
    console.error(
      `[testable] getTestConfSummaryHistory(confId ${confId}${resourceId != null ? `, resourceId ${resourceId}` : ""}) ${e && e.message}${c != null ? ` — cause: ${c && typeof c === "object" && "message" in c ? c.message : String(c)}` : ""}`
    );
    throw e;
  }
  if (!res.ok) {
    throw new Error(
      `Failed to fetch summary history for confId ${confId}${resourceId != null ? ` resourceId ${resourceId}` : ""}: HTTP ${res.status} ${res.statusText}`
    );
  }
  return res.json();
}

// ── Output files ──────────────────────────────────────────────────────────

/**
 * Download the response.csv (or response.jtl) for a completed execution.
 *
 * @param {number|string} executionId
 * @returns {Promise<string|null>} CSV text, or `null` if no response file exists.
 */
export async function downloadResponseCsv(executionId) {
  const listRes = await fetch(`${BASE_URL}/executions/${executionId}/output-files?limit=100`, { headers: authHeaders() });
  if (!listRes.ok) throw new Error(`listOutputFiles(${executionId}): HTTP ${listRes.status}`);
  const data = await listRes.json();
  const files = data.files ?? data.list ?? (Array.isArray(data) ? data : []);

  const target = files.find(
    (f) =>
      (f.name && (f.name === "response.csv" || f.name === "response.jtl")) ||
      (f.fileName && (f.fileName === "response.csv" || f.fileName === "response.jtl"))
  );
  if (!target) {
    console.error(`[testable] No response.csv found for execution #${executionId}`);
    return null;
  }

  const fileId = target.id ?? target.fileId;
  console.error(`[testable] Downloading ${target.name ?? target.fileName} (file #${fileId})...`);
  const fileRes = await fetch(`${BASE_URL}/output-files/${fileId}/download`, { headers: { "X-Testable-Key": getApiKey() } });
  if (!fileRes.ok) throw new Error(`downloadOutputFile(${fileId}): HTTP ${fileRes.status}`);
  return fileRes.text();
}

// ── Result processing ─────────────────────────────────────────────────────

const FAILURE_THRESHOLD_PERCENT = JSON.parse(
  readFileSync(new URL("../.claude/config.json", import.meta.url), "utf8")
).testable.failure_threshold.failure_threshold_percent;

function parseCSVLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') { current += '"'; i++; }
        else inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { fields.push(current); current = ""; }
      else current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export function parseCSV(csvContent) {
  const lines = csvContent.split("\n").filter((l) => l.trim());
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseCSVLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = parseCSVLine(lines[i]);
    if (fields.length < headers.length) continue;
    const row = {};
    for (let j = 0; j < headers.length; j++) row[headers[j]] = fields[j] ?? "";
    rows.push(row);
  }
  return { headers, rows };
}

function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sortedArr.length) - 1;
  return sortedArr[Math.max(0, idx)];
}

export function buildColMap(headers) {
  const cols = ["elapsed", "label", "responseCode", "success", "failureMessage"];
  const colMap = {};
  for (const col of cols) {
    const found = headers.find(
      (h) =>
        h.toLowerCase() === col.toLowerCase() ||
        (col === "elapsed" && h === "t") ||
        (col === "label" && h === "lb") ||
        (col === "responseCode" && h === "rc")
    );
    if (found) colMap[col] = found;
  }
  return colMap;
}

/**
 * Fetch and process execution results into a structured object.
 *
 * @param {string|number} executionId
 * @returns {Promise<object>} Structured result with failingResources[] for comparison
 */
export async function fetchResults(executionId) {
  console.error(`[testable] Fetching execution #${executionId}...`);
  const execution = await getExecution(executionId);

  const confName = execution.confName ?? "Unknown Config";
  const success = execution.success ?? false;
  const link = `https://a.testable.io/results/${executionId}`;

  const csvContent = await downloadResponseCsv(executionId);

  if (!csvContent) {
    console.error(`[testable] No response.csv for #${executionId}`);
    return { executionId, confName, success, link, noCsv: true, totalRequests: 0, resources: [], failingResources: [] };
  }

  const { headers, rows } = parseCSV(csvContent);
  console.error(`[testable] Parsed ${rows.length} rows for #${executionId}`);

  if (rows.length === 0) {
    return { executionId, confName, success, link, emptyCsv: true, totalRequests: 0, resources: [], failingResources: [] };
  }

  const colMap = buildColMap(headers);

  const times = rows
    .map((r) => parseInt((colMap.elapsed ? r[colMap.elapsed] : null) || r.elapsed || r.t || "0", 10))
    .filter((v) => !isNaN(v))
    .sort((a, b) => a - b);
  const totalRequests = rows.length;
  const passedRows = rows.filter((r) => r.success === "true");
  const byResource = {};

  for (const row of rows) {
    const label = (colMap.label ? row[colMap.label] : null) || row.label || row.lb || "unknown";
    if (!byResource[label]) byResource[label] = { total: 0, failed: 0, elapsedValues: [], failedRows: [] };

    byResource[label].total++;
    const elapsed = parseInt((colMap.elapsed ? row[colMap.elapsed] : null) || row.elapsed || row.t || "0", 10);
    if (!isNaN(elapsed)) byResource[label].elapsedValues.push(elapsed);

    if (row.success === "false") {
      byResource[label].failed++;
      byResource[label].failedRows.push({
        elapsed: isNaN(elapsed) ? 0 : elapsed,
        label,
        responseCode: (colMap.responseCode ? row[colMap.responseCode] : null) || row.responseCode || row.rc || "",
        failureMessage: (colMap.failureMessage ? row[colMap.failureMessage] : null) || row.failureMessage || "",
      });
    }
  }

  const resources = Object.entries(byResource).map(([name, counts]) => {
    const failRate = (counts.failed / counts.total) * 100;
    const sorted = counts.elapsedValues.slice().sort((a, b) => a - b);
    return { name, total: counts.total, failed: counts.failed, failRate, p95: percentile(sorted, 95), failedRows: counts.failedRows };
  });

  const failingResources = resources.filter((r) => r.failRate > FAILURE_THRESHOLD_PERCENT);
  console.error(`[testable] #${executionId}: ${failingResources.length} resources above ${FAILURE_THRESHOLD_PERCENT}% threshold`);

  return {
    executionId, confName, success, link, totalRequests,
    passedCount: passedRows.length,
    failedCount: totalRequests - passedRows.length,
    successRate: totalRequests > 0 ? ((passedRows.length / totalRequests) * 100).toFixed(1) : "0.0",
    p50: percentile(times, 50),
    p95: percentile(times, 95),
    p99: percentile(times, 99),
    resources,
    failingResources,
  };
}
