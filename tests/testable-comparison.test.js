import test from "node:test";
import assert from "node:assert/strict";

import {
  assertionFromRow,
  buildFailureThreadReply,
  buildFinalNotification,
  compareResults,
  validateExecutionResults,
} from "../scripts/testable-slack-comparison-helper.js";

function resource(name, messages, responseCode = "200") {
  return {
    name,
    failRate: 100,
    p95: 1200,
    failedRows: messages.map((failureMessage) => ({ failureMessage, responseCode })),
  };
}

function execution(failingResources = []) {
  return {
    totalRequests: 3,
    resources: [{ name: "GET /health" }],
    failingResources,
  };
}

test("same endpoint and duration benchmark persists while measured durations remain distinct", () => {
  const initial = execution([resource("GET /health", [
    "The operation lasted too long: It took 1,200 milliseconds, but should not have lasted longer than 1,000 milliseconds.",
  ])]);
  const rerun = execution([resource("GET /health", [
    "The operation lasted too long: It took 1,350 milliseconds, but should not have lasted longer than 1,000 milliseconds.",
  ])]);

  const comparison = compareResults(initial, rerun);
  assert.equal(comparison.persistent.length, 1);
  assert.equal(comparison.persistent[0].initial.assertion.failures[0].overMs, 200);
  assert.equal(comparison.persistent[0].rerun.assertion.failures[0].overMs, 350);

  const reply = buildFailureThreadReply({
    persistent: comparison.persistent,
    operationalErrors: [],
  }, "C0ASVGPRDCM", "", "123.456");
  assert.equal(reply.attachments[0].blocks.some((block) => block.type === "table"), false);
  const durationBullet = reply.attachments[0].blocks.find((block) =>
    block.type === "section" && block.text?.text?.includes("*Average:*")
  );
  assert.equal(durationBullet.text.text,
    "• `GET /health`\n> *Average:* 1275ms vs 1000ms limit · +275ms (27.5% Medium) · 2 failed sample(s)"
  );
});

test("persistent duration averages render as one bullet per endpoint", () => {
  const initial = execution([
    resource("GET /health", [
      "The operation lasted too long: It took 1,200 milliseconds, but should not have lasted longer than 1,000 milliseconds.",
    ]),
    resource("POST /orders", [
      "The operation lasted too long: It took 800 milliseconds, but should not have lasted longer than 500 milliseconds.",
    ]),
  ]);
  const rerun = execution([
    resource("GET /health", [
      "The operation lasted too long: It took 1,400 milliseconds, but should not have lasted longer than 1,000 milliseconds.",
    ]),
    resource("POST /orders", [
      "The operation lasted too long: It took 900 milliseconds, but should not have lasted longer than 500 milliseconds.",
    ]),
  ]);
  const comparison = compareResults(initial, rerun);
  const reply = buildFailureThreadReply({
    persistent: comparison.persistent,
    operationalErrors: [],
  }, "C0ASVGPRDCM", "", "123.456");
  const bullets = reply.attachments[0].blocks.filter((block) =>
    block.type === "section" && block.text?.text?.startsWith("• `")
  );

  assert.equal(bullets.length, 2);
  assert.match(bullets[0].text.text, /\*Average:\*/);
  assert.match(bullets[1].text.text, /\*Average:\*/);
});

test("same endpoint with different assertion messages is non-persistent", () => {
  const initial = execution([resource("GET /health", ["payload expected to contain foo"])]);
  const rerun = execution([resource("GET /health", ["payload expected to contain bar"])]);
  const comparison = compareResults(initial, rerun);

  assert.equal(comparison.persistent.length, 0);
  assert.equal(comparison.initialOnly.length, 1);
  assert.equal(comparison.rerunOnly.length, 1);
});

test("response code is context and does not relabel an unrelated assertion", () => {
  const assertion = assertionFromRow({
    responseCode: "500",
    failureMessage: "payload expected to contain foo",
  });
  assert.equal(assertion.errorType, "assertion");
  assert.equal(assertion.responseCode, "500");
});

test("zero or missing request data is invalid even when an execution is marked successful", () => {
  assert.deepEqual(validateExecutionResults({
    success: true,
    totalRequests: 0,
    resources: [],
    failingResources: [],
  }, "Initial execution"), [
    "Initial execution: zero requests were executed",
    "Initial execution: no endpoint results were recorded",
  ]);
});

test("final Slack payload is a single red message with the configured channel and notify group", () => {
  const result = {
    environment: "production",
    configName: "Core V2 Production",
    finalVerdict: "red",
    initial: { executionId: 111, passed: false },
    rerun: { executionId: 222, passed: false },
    persistent: [],
    initialOnly: [],
    rerunOnly: [],
    operationalErrors: ["Initial execution: zero requests were executed"],
  };
  const payload = buildFinalNotification(result, "https://github.example/run/1", "C0BG560LAMU", "<!subteam^S0813KS4VL0>");

  assert.equal(payload.channel, "C0BG560LAMU");
  assert.equal(payload.attachments.length, 1);
  assert.equal("text" in payload, false);
  assert.doesNotMatch(JSON.stringify(payload), /S0813KS4VL0/);
  const initialActions = payload.attachments[0].blocks.find((block) => block.type === "actions");
  assert.deepEqual(initialActions.elements.map((element) => element.action_id), ["view_github"]);

  const withReport = buildFinalNotification(
    result,
    "https://github.example/run/1",
    "C0BG560LAMU",
    "<!subteam^S0813KS4VL0>",
    "https://github.example/artifacts/2"
  );
  const reportActions = withReport.attachments[0].blocks.find((block) => block.type === "actions");
  assert.deepEqual(reportActions.elements.map((element) => element.action_id), ["view_github", "view_report"]);
  assert.doesNotMatch(JSON.stringify(reportActions), /view_initial|view_rerun/);

  const reply = buildFailureThreadReply(result, "C0BG560LAMU", "<!subteam^S0813KS4VL0>", "123.456");
  assert.equal(reply.thread_ts, "123.456");
  assert.match(JSON.stringify(reply), /S0813KS4VL0/);
});
