"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const api = require("../js/prostate-biopsy-report.js");

const root = path.resolve(__dirname, "..");

let failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log("ok  " + name);
  } catch (err) {
    failed++;
    console.error("FAIL  " + name);
    console.error("  " + (err && err.stack ? err.stack : err));
  }
}

function prefix(index, count) {
  const romans = api.ROMANS;
  let max = 0;
  for (let i = 0; i < count; i++) {
    max = Math.max(max, ("-" + romans[i] + ".").length);
  }
  const label = "-" + romans[index] + ".";
  return label + " ".repeat(Math.max(1, max + 2 - label.length));
}

function negativeLine(index, count) {
  return prefix(index, count) + "Negative for high grade prostatic intraepithelial neoplasia or malignancy;";
}

function allNegativeLines(count) {
  const lines = [];
  for (let i = 0; i < count; i++) lines.push(negativeLine(i, count));
  return lines.join("\n");
}

function adenoCore(primary, secondary, involvement) {
  return { result: "adenocarcinoma", primary: primary, secondary: secondary, involvement: involvement || "" };
}

test("preview composer is identical to the live js copy", () => {
  const live = fs.readFileSync(path.join(root, "js/prostate-biopsy-report.js"), "utf8");
  const preview = fs.readFileSync(path.join(root, "preview/prostate-biopsy-report.js"), "utf8");
  assert.strictEqual(preview, live);
});

test("grade group table from Gleason patterns", () => {
  assert.strictEqual(api.gradeGroup(3, 3), 1);
  assert.strictEqual(api.gradeGroup(3, 4), 2);
  assert.strictEqual(api.gradeGroup(4, 3), 3);
  assert.strictEqual(api.gradeGroup(4, 4), 4);
  assert.strictEqual(api.gradeGroup(3, 5), 4);
  assert.strictEqual(api.gradeGroup(5, 3), 4);
  assert.strictEqual(api.gradeGroup(4, 5), 5);
  assert.strictEqual(api.gradeGroup(5, 4), 5);
  assert.strictEqual(api.gradeGroup(5, 5), 5);
  assert.strictEqual(api.gradeGroup(3, null), null);
  assert.strictEqual(api.gradeGroup(2, 3), null);
});

test("one positive core (II = 3+4, < 5%) with mixed findings", () => {
  const state = api.initialState();
  state.cores[1] = adenoCore(3, 4, "< 5%");
  state.findings = { lvi: "none", pni: "present", idc: "none", cribriform: "present" };
  const text = api.composeReport(state);
  const expected = [
    "The findings from (I) to (VI) are summarized as follows:",
    "Sections show cores of prostatic tissue. Acinar adenocarcinoma is present in (II) only. Perineural invasion is present. Cribriform glands are present. Lymphovascular invasion and intraductal carcinoma are not identified. The details of Gleason score, ISUP grade group, and proportion of tumor involvement in each specimen are as listed follows:-",
    negativeLine(0, 6),
    prefix(1, 6) + "Gleason Score 7(3+4), Grade Group 2, < 5%;",
    negativeLine(2, 6),
    negativeLine(3, 6),
    negativeLine(4, 6),
    negativeLine(5, 6),
  ].join("\n");
  assert.strictEqual(text, expected);
});

test("all cores negative: no details sentence and no ancillary finding sentences", () => {
  const text = api.composeReport(api.initialState());
  const expected = [
    "The findings from (I) to (VI) are summarized as follows:",
    "Sections show cores of prostatic tissue. No evidence of high grade prostatic intraepithelial neoplasia or malignancy is seen.",
    allNegativeLines(6),
  ].join("\n");
  assert.strictEqual(text, expected);
  assert.doesNotMatch(text, /Acinar adenocarcinoma/);
  assert.doesNotMatch(text, /as listed follows/);
  assert.doesNotMatch(text, /Lymphovascular invasion|Perineural invasion|Intraductal carcinoma|Cribriform glands/);
  assert.doesNotMatch(text, /Gleason Score/);
});

test("I+II and IV–VI positive uses present in (I) and (II), and (IV) to (VI)", () => {
  const state = api.initialState();
  [0, 1, 3, 4, 5].forEach(function (i) {
    state.cores[i] = adenoCore(3, 3, "10%");
  });
  state.findings = api.typicalState().findings;
  const text = api.composeReport(state);
  assert.match(text, /Acinar adenocarcinoma is present in \(I\) and \(II\), and \(IV\) to \(VI\)\./);
  assert.doesNotMatch(text, /present in \(III\)/);
});

test("all four findings not identified combine into one sentence", () => {
  const text = api.composeFindings({ lvi: "none", pni: "none", idc: "none", cribriform: "none" });
  assert.strictEqual(
    text,
    "Lymphovascular invasion, perineural invasion, intraductal carcinoma, and cribriform glands are not identified."
  );
  const typical = api.composeReport(api.typicalState());
  assert.match(typical, /Acinar adenocarcinoma is present in \(II\) only\./);
  assert.match(
    typical,
    /Lymphovascular invasion, perineural invasion, intraductal carcinoma, and cribriform glands are not identified\./
  );
  assert.match(typical, /Gleason Score 7\(3\+4\), Grade Group 2, 50%;/);
});

test("mixed present findings stay in canonical order, then combined negatives", () => {
  const text = api.composeFindings({ lvi: "none", pni: "present", idc: "none", cribriform: "present" });
  assert.strictEqual(
    text,
    "Perineural invasion is present. Cribriform glands are present. Lymphovascular invasion and intraductal carcinoma are not identified."
  );
  assert.strictEqual(
    api.composeFindings({ lvi: "present", pni: "none", idc: "present", cribriform: "none" }),
    "Lymphovascular invasion is present. Intraductal carcinoma is present. Perineural invasion and cribriform glands are not identified."
  );
  assert.strictEqual(
    api.composeFindings({ lvi: "present", pni: "present", idc: "present", cribriform: "present" }),
    "Lymphovascular invasion is present. Perineural invasion is present. Intraductal carcinoma is present. Cribriform glands are present."
  );
});

test("unselected findings are treated as not identified once cancer is present", () => {
  const state = api.initialState();
  state.cores[0] = adenoCore(3, 3, "20%");
  const text = api.composeReport(state);
  assert.match(
    text,
    /Lymphovascular invasion, perineural invasion, intraductal carcinoma, and cribriform glands are not identified\./
  );
  const defaulted = api.applyCancerFindingDefaults(state);
  assert.deepStrictEqual(defaulted.findings, { lvi: "none", pni: "none", idc: "none", cribriform: "none" });
});

test("free-text involvement is copied unchanged, including < 5%", () => {
  const state = api.typicalState();
  state.cores[1].involvement = "< 5%";
  assert.match(api.composeReport(state), /Grade Group 2, < 5%;/);
  state.cores[1].involvement = "50%";
  assert.match(api.composeReport(state), /Grade Group 2, 50%;/);
  state.cores[1].involvement = "";
  assert.match(api.composeReport(state), /Grade Group 2;/);
  assert.doesNotMatch(api.composeReport(state), /Grade Group 2, ;/);
});

test("add and remove cores change the from (I) to (N) heading", () => {
  let state = api.initialState();
  assert.match(api.composeReport(state), /The findings from \(I\) to \(VI\) are summarized as follows:/);
  state = api.addCore(state);
  state.cores[6].result = "negative";
  assert.strictEqual(state.coreCount, 7);
  assert.match(api.composeReport(state), /The findings from \(I\) to \(VII\) are summarized as follows:/);
  state = api.removeCore(state);
  state = api.removeCore(state);
  assert.strictEqual(state.coreCount, 5);
  assert.match(api.composeReport(state), /The findings from \(I\) to \(V\) are summarized as follows:/);
  state = api.setCoreCount(state, 12);
  state.cores.forEach(function (c) { c.result = "negative"; });
  assert.match(api.composeReport(state), /The findings from \(I\) to \(XII\) are summarized as follows:/);
  assert.strictEqual(api.addCore(state).coreCount, 12);
  assert.strictEqual(api.removeCore(api.setCoreCount(state, 1)).coreCount, 1);
});

test("incomplete adenocarcinoma is omitted from the present-in sentence and has no invented Gleason score", () => {
  const state = api.initialState();
  state.cores[1] = { result: "adenocarcinoma", primary: 3, secondary: null, involvement: "50%" };
  const text = api.composeReport(state);
  assert.doesNotMatch(text, /Acinar adenocarcinoma is present/);
  assert.doesNotMatch(text, /Gleason Score/);
  assert.doesNotMatch(text, /as listed follows/);
  assert.match(text, /Adenocarcinoma;/);
  state.cores[0] = adenoCore(3, 4, "10%");
  const mixed = api.composeReport(state);
  assert.match(mixed, /present in \(I\) only\./);
  assert.match(mixed, /Gleason Score 7\(3\+4\), Grade Group 2, 10%;/);
  assert.match(mixed, /Adenocarcinoma;/);
});

test("distribution: singles, pairs, ranges, and Oxford and", () => {
  assert.strictEqual(
    api.formatDistribution([1], api.ROMANS),
    "Acinar adenocarcinoma is present in (II) only."
  );
  assert.strictEqual(
    api.formatDistribution([1, 3], api.ROMANS),
    "Acinar adenocarcinoma is present in (II) and (IV)."
  );
  assert.strictEqual(
    api.formatDistribution([0, 2, 4], api.ROMANS),
    "Acinar adenocarcinoma is present in (I), (III), and (V)."
  );
  assert.strictEqual(
    api.formatDistribution([0, 1], api.ROMANS),
    "Acinar adenocarcinoma is present in (I) and (II)."
  );
  assert.strictEqual(
    api.formatDistribution([0, 1, 2], api.ROMANS),
    "Acinar adenocarcinoma is present in (I) to (III)."
  );
  assert.strictEqual(
    api.formatDistribution([0, 1, 3, 4, 5], api.ROMANS),
    "Acinar adenocarcinoma is present in (I) and (II), and (IV) to (VI)."
  );
  assert.strictEqual(
    api.formatDistribution([0, 2, 3, 4], api.ROMANS),
    "Acinar adenocarcinoma is present in (I), and (III) to (V)."
  );
});

test("cleared state yields an empty report; initial state is all-negative I–VI", () => {
  assert.strictEqual(api.composeReport(api.clearedState()), "");
  assert.strictEqual(api.hasAnySelection(api.clearedState()), false);
  assert.ok(api.hasAnySelection(api.initialState()));
  assert.strictEqual(api.initialState().coreCount, 6);
  assert.ok(api.initialState().cores.every(function (c) { return c.result === "negative"; }));
});

test("findings and details sentences are omitted when every core is negative, even if findings were set", () => {
  const state = api.initialState();
  state.findings = { lvi: "present", pni: "present", idc: "none", cribriform: "none" };
  const text = api.composeReport(state);
  assert.doesNotMatch(text, /Lymphovascular invasion|Perineural invasion|as listed follows|Acinar adenocarcinoma/);
  assert.match(text, /No evidence of high grade prostatic intraepithelial neoplasia or malignancy is seen\./);
});

if (failed) {
  console.error("\n" + failed + " failed");
  process.exit(1);
}
console.log("\nAll prostate composer tests passed");
