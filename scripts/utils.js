/**
 * Shared formatting and math utilities used across scripts.
 */

/**
 * HTML-escape a value for safe insertion into HTML.
 * @param {*} s
 * @returns {string}
 */
export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Format a number with thousands separators, or return "—" for null/non-finite values.
 * @param {*} n
 * @returns {string}
 */
export function fmt(n) {
  return n == null || !Number.isFinite(Number(n)) ? "—" : Number(n).toLocaleString("en-US");
}

/**
 * Format a millisecond value with a "ms" suffix, or return "—" for null/non-finite values.
 * @param {*} ms
 * @returns {string}
 */
export function fmtMs(ms) {
  return ms == null || !Number.isFinite(Number(ms)) ? "—" : `${Number(ms).toLocaleString("en-US")}ms`;
}

/**
 * Linear interpolation quantile on a sorted-ascending array.
 * @param {number[]} sortedAsc
 * @param {number} p — 0..1
 * @returns {number}
 */
export function quantileSorted(sortedAsc, p) {
  if (sortedAsc.length === 0) return NaN;
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sortedAsc[lo];
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

/**
 * Parse a YYYY-MM-DD start/end pair into epoch ms boundaries.
 * @param {string} start — YYYY-MM-DD
 * @param {string} end   — YYYY-MM-DD
 * @returns {{ start: number, end: number }}
 */
export function buildHistoryOpts(start, end) {
  const parseDate = (str) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str))
      throw new Error(`Invalid date "${str}" — expected YYYY-MM-DD`);
    const [y, m, d] = str.split("-").map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31)
      throw new Error(`Invalid date "${str}"`);
    return [y, m, d];
  };
  const [sy, sm, sd] = parseDate(start);
  const [ey, em, ed] = parseDate(end);
  const startMs = Date.UTC(sy, sm - 1, sd, 0, 0, 0, 0);
  const endMs   = Date.UTC(ey, em - 1, ed, 23, 59, 59, 999);
  if (endMs < startMs) throw new Error(`--end "${end}" must not be before --start "${start}"`);
  return { start: startMs, end: endMs };
}
