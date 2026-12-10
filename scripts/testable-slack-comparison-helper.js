/**
 * Assertion-level comparison and final Slack message builders for the daily
 * Testable cron. Persistence is based on endpoint + assertion fingerprint;
 * HTTP response codes are diagnostic context only.
 */

import { readFileSync } from "fs";

const config = JSON.parse(
  readFileSync(new URL("../.claude/config.json", import.meta.url), "utf8")
).testable;

export const SEVERITY = {
  HIGH: config.severity_thresholds.duration_breach_high_percent,
  MEDIUM: config.severity_thresholds.duration_breach_medium_percent,
};

function cleanMessage(message) {
  return String(message || "")
    .replace(/^Assertion Error:\s*/i, "")
    .replace(/^Assertion error:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseDuration(message) {
  const actualMatch = message.match(/(?:It took|took)\s+([\d,]+)\s+milliseconds/i);
  const benchmarkMatch = message.match(/should not have lasted longer than\s+([\d,]+)\s+milliseconds/i);
  if (!benchmarkMatch) return null;

  const actualMs = actualMatch ? parseInt(actualMatch[1].replace(/,/g, ""), 10) : null;
  const benchmarkMs = parseInt(benchmarkMatch[1].replace(/,/g, ""), 10);
  const overMs = actualMs === null ? null : actualMs - benchmarkMs;
  const overPct = overMs === null || benchmarkMs <= 0 ? null : (overMs / benchmarkMs) * 100;
  return { actualMs, benchmarkMs, overMs, overPct };
}

export function assertionFromRow(row) {
  const message = cleanMessage(row?.failureMessage);
  if (!message) return null;

  if (/lasted too long/i.test(message)) {
    const duration = parseDuration(message);
    if (duration) {
      return {
        fingerprint: `duration|benchmark=${duration.benchmarkMs}`,
        message: `Response time should not exceed ${duration.benchmarkMs}ms`,
        errorType: "duration",
        responseCode: row.responseCode || "",
        ...duration,
      };
    }
  }

  let errorType = "assertion";
  if (/code expected to contain|expected status code/i.test(message)) errorType = "http_assertion";
  else if (/expected not to contain|text expected not to contain \/errors\//i.test(message)) errorType = "api_assertion";

  return {
    fingerprint: `${errorType}|${message.toLowerCase()}`,
    message,
    errorType,
    responseCode: row.responseCode || "",
    actualMs: null,
    benchmarkMs: null,
    overMs: null,
    overPct: null,
  };
}

function groupAssertions(resource) {
  const assertions = new Map();
  let missingMessageCount = 0;

  for (const row of resource.failedRows || []) {
    const assertion = assertionFromRow(row);
    if (!assertion) {
      missingMessageCount++;
      continue;
    }
    if (!assertions.has(assertion.fingerprint)) {
      assertions.set(assertion.fingerprint, {
        fingerprint: assertion.fingerprint,
        message: assertion.message,
        errorType: assertion.errorType,
        benchmarkMs: assertion.benchmarkMs,
        failures: [],
      });
    }
    assertions.get(assertion.fingerprint).failures.push({
      actualMs: assertion.actualMs,
      benchmarkMs: assertion.benchmarkMs,
      overMs: assertion.overMs,
      overPct: assertion.overPct,
      responseCode: assertion.responseCode,
      rawMessage: cleanMessage(row.failureMessage),
    });
  }

  return { assertions, missingMessageCount };
}

function side(resource, assertion) {
  return {
    failRate: resource.failRate,
    p95: resource.p95,
    assertion,
  };
}

export function validateExecutionResults(data, label = "execution") {
  const errors = [];
  if (!data) return [`${label}: no result data was returned`];
  if (data.noCsv) errors.push(`${label}: response.csv was not produced`);
  if (data.emptyCsv) errors.push(`${label}: response.csv contained no request rows`);
  if (!Number.isFinite(data.totalRequests) || data.totalRequests <= 0) {
    errors.push(`${label}: zero requests were executed`);
  }
  if (!Array.isArray(data.resources) || data.resources.length === 0) {
    errors.push(`${label}: no endpoint results were recorded`);
  }
  return [...new Set(errors)];
}

export function compareResults(data1, data2) {
  const failing1 = new Map(data1.failingResources.map((r) => [r.name, r]));
  const failing2 = new Map(data2.failingResources.map((r) => [r.name, r]));
  const allNames = new Set([...failing1.keys(), ...failing2.keys()]);
  const persistent = [];
  const initialOnly = [];
  const rerunOnly = [];
  const comparisonErrors = [];

  for (const name of allNames) {
    const r1 = failing1.get(name);
    const r2 = failing2.get(name);
    const g1 = r1 ? groupAssertions(r1) : { assertions: new Map(), missingMessageCount: 0 };
    const g2 = r2 ? groupAssertions(r2) : { assertions: new Map(), missingMessageCount: 0 };

    if (g1.missingMessageCount > 0) {
      comparisonErrors.push(`Initial run: ${name} has ${g1.missingMessageCount} failed request(s) without an assertion message`);
    }
    if (g2.missingMessageCount > 0) {
      comparisonErrors.push(`Rerun: ${name} has ${g2.missingMessageCount} failed request(s) without an assertion message`);
    }

    const fingerprints = new Set([...g1.assertions.keys(), ...g2.assertions.keys()]);
    for (const fingerprint of fingerprints) {
      const a1 = g1.assertions.get(fingerprint);
      const a2 = g2.assertions.get(fingerprint);
      const base = { name, fingerprint, message: (a1 || a2).message, errorType: (a1 || a2).errorType };
      if (a1 && a2) {
        persistent.push({ ...base, initial: side(r1, a1), rerun: side(r2, a2) });
      } else if (a1) {
        initialOnly.push({ ...base, initial: side(r1, a1), rerun: null });
      } else {
        rerunOnly.push({ ...base, initial: null, rerun: side(r2, a2) });
      }
    }
  }

  return { persistent, initialOnly, rerunOnly, flaky: [...initialOnly, ...rerunOnly], comparisonErrors };
}

function severity(overPct) {
  if (overPct === null) return "Unknown";
  if (overPct > SEVERITY.HIGH) return "High";
  if (overPct > SEVERITY.MEDIUM) return "Medium";
  return "Low";
}

function assertionSideLine(label, value) {
  if (!value) return `*${label}:* ✅ not present`;
  const codes = [...new Set(value.assertion.failures.map((f) => f.responseCode).filter(Boolean))];
  return `*${label}:* ${value.assertion.failures.length} failure(s)${codes.length ? ` · HTTP ${codes.join(", ")}` : ""}`;
}

function assertionBlock(item) {
  const text = [
    `\`${item.name}\``,
    `> *Assertion:* ${item.message}`,
    `> ${assertionSideLine("Initial", item.initial)}`,
    `> ${assertionSideLine("Rerun", item.rerun)}`,
  ].join("\n");
  return { type: "section", text: { type: "mrkdwn", text: text.slice(0, 3000) } };
}

function average(values) {
  const numeric = values.filter(Number.isFinite);
  return numeric.length ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : null;
}

function durationAverageBlock(item) {
  const failures = [
    ...(item.initial?.assertion?.failures || []),
    ...(item.rerun?.assertion?.failures || []),
  ];
  const actualMs = average(failures.map((failure) => failure.actualMs));
  const benchmarkMs = average(failures.map((failure) => failure.benchmarkMs));
  const overMs = average(failures.map((failure) => failure.overMs));
  const overPct = average(failures.map((failure) => failure.overPct));
  const value = (number, suffix = "ms") => Number.isFinite(number) ? `${Math.round(number)}${suffix}` : "n/a";
  const breach = Number.isFinite(overMs) && Number.isFinite(overPct)
    ? `+${value(Math.max(0, overMs))} (${Math.max(0, overPct).toFixed(1)}% ${severity(overPct)})`
    : "n/a";

  const text = [
    `• \`${item.name}\``,
    `> *Average:* ${value(actualMs)} vs ${value(benchmarkMs)} limit · ${breach} · ${failures.length} failed sample(s)`,
  ].join("\n");
  return { type: "section", text: { type: "mrkdwn", text } };
}

export function buildFinalNotification(result, githubRunUrl, channel, notifyTag, reportUrl = "") {
  const red = result.finalVerdict === "red";
  const status = red ? "FAILED" : "PASSED";
  const emoji = red ? "❌" : "✅";
  const color = red ? "#e01e5a" : "#2eb886";
  const executionFields = [
    { type: "mrkdwn", text: `*Environment:* ${result.environment}` },
    { type: "mrkdwn", text: `*Final status:* ${status}` },
  ];
  executionFields.push(result.initial
    ? { type: "mrkdwn", text: `*Initial:* <https://a.testable.io/results/${result.initial.executionId}|#${result.initial.executionId}> — ${result.initial.passed ? "PASS" : "FAIL"}` }
    : { type: "mrkdwn", text: "*Initial:* not started" });
  if (result.rerun) {
    executionFields.push({ type: "mrkdwn", text: `*Rerun:* <https://a.testable.io/results/${result.rerun.executionId}|#${result.rerun.executionId}> — ${result.rerun.passed ? "PASS" : "FAIL"}` });
  }

  const blocks = [
    { type: "header", text: { type: "plain_text", text: `${emoji} Daily Cron JMeter Performance Test` } },
    { type: "section", fields: executionFields },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Persistent assertions:* ${result.persistent.length}` },
        { type: "mrkdwn", text: `*Non-persistent assertions:* ${result.initialOnly.length + result.rerunOnly.length}` },
      ],
    },
  ];

  if (result.operationalErrors.length) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `🚨 *Result validation failed*\n${result.operationalErrors.map((e) => `> ${e}`).join("\n").slice(0, 2850)}` },
    });
  }

  if (result.persistent.length) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: "Persistent assertion details are posted in the message thread." }],
    });
  } else if (result.rerun) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: "The initial run failed, but no matching endpoint + assertion fingerprint persisted on rerun." }],
    });
  }

  const actions = [];
  if (githubRunUrl) actions.push({ type: "button", text: { type: "plain_text", text: "GitHub run" }, url: githubRunUrl, action_id: "view_github" });
  if (reportUrl) actions.push({ type: "button", text: { type: "plain_text", text: "HTML report" }, url: reportUrl, action_id: "view_report" });
  if (actions.length) blocks.push({ type: "actions", elements: actions });

  return {
    channel,
    unfurl_links: false,
    attachments: [{ color, blocks }],
  };
}

export function buildFailureThreadReply(result, channel, notifyTag, threadTs) {
  const blocks = [
    {
      type: "header",
      text: { type: "plain_text", text: result.persistent.length ? "🚨 Persistent Assertion Details" : "🚨 Result Validation Error" },
    },
  ];

  if (result.persistent.length) {
    blocks.push({
      type: "context",
      elements: [{ type: "mrkdwn", text: "The endpoint and normalized assertion fingerprint failed in both executions." }],
    });
    const durationItems = result.persistent.filter((item) => item.errorType === "duration");
    const otherItems = result.persistent.filter((item) => item.errorType !== "duration");
    const displayedDurationItems = durationItems.slice(0, 40);
    const displayedOtherItems = otherItems.slice(0, Math.max(0, 40 - displayedDurationItems.length));
    if (displayedDurationItems.length) {
      blocks.push({
        type: "section",
        text: { type: "mrkdwn", text: "*Persistent duration breaches*" },
      });
      for (const item of displayedDurationItems) blocks.push(durationAverageBlock(item));
    }
    for (const item of displayedOtherItems) blocks.push(assertionBlock(item));

    const omitted = Math.max(0, durationItems.length - displayedDurationItems.length)
      + Math.max(0, otherItems.length - displayedOtherItems.length);
    if (omitted > 0) {
      blocks.push({
        type: "context",
        elements: [{ type: "mrkdwn", text: `${omitted} additional persistent assertion(s) omitted; see the HTML report.` }],
      });
    }
  }

  if (result.operationalErrors.length) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: result.operationalErrors.map((error) => `> ${error}`).join("\n").slice(0, 3000) },
    });
  }

  if (notifyTag) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: `🚨 *Attention required* — cc ${notifyTag}` },
    });
  }

  return {
    channel,
    thread_ts: threadTs,
    unfurl_links: false,
    attachments: [{ color: "#e01e5a", blocks }],
  };
}
