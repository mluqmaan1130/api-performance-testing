#!/usr/bin/env node
/** Add the uploaded HTML artifact link to an existing final Slack verdict. */

import { readFileSync } from "fs";
import { buildFinalNotification } from "./testable-slack-comparison-helper.js";
import { updateSlackMessage } from "./slack-client.js";

const [manifestPath, reportUrl] = process.argv.slice(2);
if (!manifestPath || !reportUrl) {
  console.error("Usage: node testable-slack-report-link.js <result-manifest.json> <report-url>");
  process.exit(1);
}

const result = JSON.parse(readFileSync(manifestPath, "utf8"));
if (!result.slackMessageTs) {
  throw new Error("Result manifest has no Slack message timestamp to update");
}

const channel = process.env.SLACK_CHANNEL_ID;
if (!channel) throw new Error("SLACK_CHANNEL_ID environment variable is not set");

const payload = buildFinalNotification(result, result.githubRunUrl, channel, "", reportUrl);
await updateSlackMessage({ ...payload, ts: result.slackMessageTs });
