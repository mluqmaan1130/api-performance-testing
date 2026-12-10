/**
 * Slack API client for CI scripts.
 *
 * Throws on error so the CI runner can fail fast.
 * Uses native fetch (Node.js >= 20, no npm dependencies).
 */

function getToken() {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) throw new Error("SLACK_BOT_TOKEN environment variable is not set");
  return token;
}

/**
 * Post a message to Slack using the chat.postMessage API.
 *
 * @param {object} payload — full chat.postMessage payload (channel, blocks, attachments, etc.)
 * @returns {Promise<object>} Slack API response
 */
export async function postSlackMessage(payload) {
  const res = await fetch("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ unfurl_links: false, ...payload }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Slack postMessage error: ${data.error}`);
  console.error(`[slack] Posted message ts=${data.ts} channel=${data.channel}`);
  return data;
}

/**
 * Update an existing Slack message using the chat.update API.
 *
 * @param {object} payload — full chat.update payload (channel, ts, blocks, attachments, etc.)
 * @returns {Promise<object>} Slack API response
 */
export async function updateSlackMessage(payload) {
  const res = await fetch("https://slack.com/api/chat.update", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ unfurl_links: false, ...payload }),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`Slack chat.update error: ${data.error}`);
  console.error(`[slack] Updated message ts=${data.ts} channel=${data.channel}`);
  return data;
}

/**
 * Add an emoji reaction to a Slack message.
 *
 * @param {string} channel
 * @param {string} timestamp
 * @param {string} reaction — emoji name without colons (e.g. "tada")
 */
export async function addSlackReaction(channel, timestamp, reaction) {
  const res = await fetch("https://slack.com/api/reactions.add", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getToken()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ channel, timestamp, name: reaction }),
  });
  const data = await res.json();
  if (!data.ok && data.error !== "already_reacted") {
    console.error(`[slack] Reaction warning: ${data.error}`);
  }
}

// ── Block Kit: table blocks (same rules as scripts/table.py) ─────────────
// @see https://docs.slack.dev/reference/block-kit/blocks/table-block/

/** Slack: at most 100 rows per table block (including the header row). */
const MAX_TABLE_ROWS = 100;

/**
 * Build one or more `table` blocks (chunked; header repeated per chunk).
 *
 * @param {string[]} headers
 * @param {string[][]} dataRows
 * @param {Array<Record<string, unknown>|null>|null} [columnSettings] — `null` entry → `{ is_wrapped: true }`
 * @returns {object[]}
 */
export function slackTableBlocksFromRows(headers, dataRows, columnSettings = null) {
  if (!headers.length) return [];

  const n = headers.length;
  const headerRowObj = headers.map((h) => ({ type: "raw_text", text: h || " " }));

  const colSettings =
    columnSettings == null
      ? Array.from({ length: n }, () => ({ is_wrapped: true }))
      : Array.from({ length: n }, (_, i) =>
          columnSettings[i] != null ? columnSettings[i] : { is_wrapped: true }
        );

  const maxDataRows = MAX_TABLE_ROWS - 1;
  /** @type {object[]} */
  const blocks = [];
  const total = Math.max(dataRows.length, 1);

  for (let chunkStart = 0; chunkStart < total; chunkStart += maxDataRows) {
    const chunk = dataRows.slice(chunkStart, chunkStart + maxDataRows);
    const tableRows = [headerRowObj];
    for (const row of chunk) {
      tableRows.push(row.map((cell) => ({ type: "raw_text", text: cell || " " })));
    }
    blocks.push({
      type: "table",
      column_settings: colSettings,
      rows: tableRows,
    });
  }

  return blocks;
}
