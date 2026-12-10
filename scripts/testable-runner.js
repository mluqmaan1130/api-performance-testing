#!/usr/bin/env node
/**
 * Daily Testable runner. Runs once, reruns on a valid failed execution, writes
 * one environment result manifest, and posts exactly one final Slack verdict.
 */

import { writeFileSync } from "fs";
import { startExecution, addExecutionTags, addExecutionNote, pollExecution, fetchResults } from "./testable-client.js";
import { postSlackMessage } from "./slack-client.js";
import { buildFailureThreadReply, buildFinalNotification, compareResults, validateExecutionResults } from "./testable-slack-comparison-helper.js";

const RESULT_FILE = "/tmp/testable-run-result.json";

function getArg(flag) {
  const args = process.argv.slice(2);
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : null;
}

const confId = parseInt(getArg("--conf-id"), 10);
const tag = getArg("--tag");
const note = getArg("--note");
const environment = getArg("--environment") || "custom";
const githubRunUrl = getArg("--github-run-url");

if (!confId) {
  console.error("Usage: node testable-runner.js --conf-id <id> --environment <name> [--tag <tag>] [--note <note>] [--github-run-url <url>]");
  process.exit(1);
}

const missing = ["TESTABLE_API_KEY", "SLACK_BOT_TOKEN", "SLACK_CHANNEL_ID"].filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Missing required environment variables: ${missing.join(", ")}`);
  process.exit(1);
}

const CHANNEL = process.env.SLACK_CHANNEL_ID;
const rawTag = process.env.SLACK_NOTIFY_TAG || "";
const NOTIFY_TAG = rawTag
  ? rawTag.startsWith("S") ? `<!subteam^${rawTag}>` : `<@${rawTag}>`
  : "";
const startedExecutionIds = [];
const completedRuns = [];
let slackAttempted = false;

async function annotate(executionId, isRerun = false) {
  await Promise.all([
    tag
      ? addExecutionTags(executionId, [tag]).catch((error) => console.error(`[testable-runner] Tag warning: ${error.message}`))
      : Promise.resolve(),
    note
      ? addExecutionNote(executionId, isRerun ? `${note} - rerun` : note)
        .catch((error) => console.error(`[testable-runner] Note warning: ${error.message}`))
      : Promise.resolve(),
  ]);
}

function executionSummary(executionId, poll, data) {
  return {
    executionId,
    passed: Boolean(poll.success),
    totalRequests: data.totalRequests || 0,
    passedCount: data.passedCount || 0,
    failedCount: data.failedCount || 0,
    successRate: data.successRate || "0.0",
    p50: data.p50 || 0,
    p95: data.p95 || 0,
    p99: data.p99 || 0,
  };
}

async function startAndWait(isRerun = false) {
  console.error(`[testable-runner] Starting ${isRerun ? "rerun" : "initial execution"} for confId=${confId}...`);
  const started = await startExecution(confId);
  const executionId = started.id ?? started.executionId;
  if (!executionId) throw new Error(`startExecution returned no ID: ${JSON.stringify(started)}`);
  startedExecutionIds.push(executionId);

  console.error(`[testable-runner] ${isRerun ? "Rerun" : "Execution"} started: #${executionId}`);
  const annotation = annotate(executionId, isRerun);
  const poll = await pollExecution(executionId);
  await annotation;
  console.error(`[testable-runner] #${executionId} completed — ${poll.success ? "PASSED" : "FAILED"} (${poll.duration}s)`);
  const data = await fetchResults(executionId);
  const completed = { executionId, poll, data };
  completedRuns.push(completed);
  return completed;
}

async function run() {
  const initialRun = await startAndWait(false);
  const initialValidation = validateExecutionResults(initialRun.data, "Initial execution");
  let rerunRun = null;
  let comparison = { persistent: [], initialOnly: [], rerunOnly: [], comparisonErrors: [] };
  const operationalErrors = [...initialValidation];

  if (initialValidation.length === 0 && !initialRun.poll.success) {
    rerunRun = await startAndWait(true);
    const rerunValidation = validateExecutionResults(rerunRun.data, "Rerun execution");
    operationalErrors.push(...rerunValidation);
    if (rerunValidation.length === 0) {
      comparison = compareResults(initialRun.data, rerunRun.data);
      operationalErrors.push(...comparison.comparisonErrors);
    }
  }

  const finalVerdict = operationalErrors.length > 0 || comparison.persistent.length > 0 ? "red" : "green";
  const result = {
    schemaVersion: 1,
    environment,
    confId: String(confId),
    configName: initialRun.poll.confName || tag || `Config #${confId}`,
    finalVerdict,
    initial: executionSummary(initialRun.executionId, initialRun.poll, initialRun.data),
    rerun: rerunRun ? executionSummary(rerunRun.executionId, rerunRun.poll, rerunRun.data) : null,
    persistent: comparison.persistent,
    initialOnly: comparison.initialOnly,
    rerunOnly: comparison.rerunOnly,
    operationalErrors: [...new Set(operationalErrors)],
    githubRunUrl,
  };

  writeFileSync(RESULT_FILE, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  console.error(`[testable-runner] Result manifest written to ${RESULT_FILE}`);
  slackAttempted = true;
  const parentMessage = await postSlackMessage(buildFinalNotification(result, githubRunUrl, CHANNEL, NOTIFY_TAG));
  result.slackMessageTs = parentMessage.ts;
  writeFileSync(RESULT_FILE, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  if (result.persistent.length > 0 || result.operationalErrors.length > 0) {
    try {
      await postSlackMessage(buildFailureThreadReply(result, CHANNEL, NOTIFY_TAG, parentMessage.ts));
    } catch (error) {
      const deliveryError = `Slack failure thread could not be posted: ${error.message}`;
      console.error(`[testable-runner] ${deliveryError}`);
      result.operationalErrors = [...new Set([...result.operationalErrors, deliveryError])];
      writeFileSync(RESULT_FILE, `${JSON.stringify(result, null, 2)}\n`, "utf8");
      process.exitCode = 1;
      return;
    }
  }
  console.error(`[testable-runner] Final ${finalVerdict.toUpperCase()} top-level verdict posted to ${environment} channel ${CHANNEL}`);

  if (finalVerdict === "red") {
    console.error(`[testable-runner] Failing job: ${result.persistent.length} persistent assertion(s), ${result.operationalErrors.length} operational error(s)`);
    process.exitCode = 2;
  }
}

run().catch(async (error) => {
  console.error(`[testable-runner] Fatal error: ${error.stack || error.message}`);
  const knownInitial = completedRuns[0]
    ? executionSummary(completedRuns[0].executionId, completedRuns[0].poll, completedRuns[0].data)
    : startedExecutionIds[0]
      ? { executionId: startedExecutionIds[0], passed: false, totalRequests: 0, passedCount: 0, failedCount: 0, successRate: "0.0", p50: 0, p95: 0, p99: 0 }
      : null;
  const knownRerun = completedRuns[1]
    ? executionSummary(completedRuns[1].executionId, completedRuns[1].poll, completedRuns[1].data)
    : startedExecutionIds[1]
      ? { executionId: startedExecutionIds[1], passed: false, totalRequests: 0, passedCount: 0, failedCount: 0, successRate: "0.0", p50: 0, p95: 0, p99: 0 }
      : null;
  const fallback = {
    schemaVersion: 1,
    environment,
    confId: String(confId),
    configName: completedRuns[0]?.poll.confName || tag || `Config #${confId}`,
    finalVerdict: "red",
    initial: knownInitial,
    rerun: knownRerun,
    persistent: [],
    initialOnly: [],
    rerunOnly: [],
    operationalErrors: [`Runner failure: ${error.message}`],
    githubRunUrl,
  };
  writeFileSync(RESULT_FILE, `${JSON.stringify(fallback, null, 2)}\n`, "utf8");
  if (!slackAttempted) {
    try {
      slackAttempted = true;
      const parentMessage = await postSlackMessage(buildFinalNotification(fallback, githubRunUrl, CHANNEL, NOTIFY_TAG));
      fallback.slackMessageTs = parentMessage.ts;
      writeFileSync(RESULT_FILE, `${JSON.stringify(fallback, null, 2)}\n`, "utf8");
      await postSlackMessage(buildFailureThreadReply(fallback, CHANNEL, NOTIFY_TAG, parentMessage.ts));
    } catch (slackError) {
      console.error(`[testable-runner] Could not post fatal verdict to Slack: ${slackError.message}`);
    }
  }
  process.exitCode = 1;
});
