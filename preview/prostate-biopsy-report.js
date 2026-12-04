"use strict";

/**
 * Prostate small-biopsy report composer.
 * Wording follows Eric Fu's requested prostate core-biopsy phrasing,
 * including American "tumor" and "are as listed follows:-".
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ProstateBiopsyReport = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const MIN_CORES = 1;
  const MAX_CORES = 12;
  const DEFAULT_CORES = 6;
  const PATTERNS = [3, 4, 5];

  const FINDINGS = [
    { key: "lvi", noun: "Lymphovascular invasion", nounLower: "lymphovascular invasion", presentVerb: "is", absentVerb: "is" },
    { key: "pni", noun: "Perineural invasion", nounLower: "perineural invasion", presentVerb: "is", absentVerb: "is" },
    { key: "idc", noun: "Intraductal carcinoma", nounLower: "intraductal carcinoma", presentVerb: "is", absentVerb: "is" },
    { key: "cribriform", noun: "Cribriform glands", nounLower: "cribriform glands", presentVerb: "are", absentVerb: "are" },
  ];

  function emptyCore() {
    return { result: null, primary: null, secondary: null, involvement: "" };
  }

  function negativeCore() {
    return { result: "negative", primary: null, secondary: null, involvement: "" };
  }

  function copyCore(core) {
    return {
      result: core && core.result ? core.result : null,
      primary: core && core.primary != null ? core.primary : null,
      secondary: core && core.secondary != null ? core.secondary : null,
      involvement: core && core.involvement != null ? String(core.involvement) : "",
    };
  }

  function emptyFindings() {
    return { lvi: null, pni: null, idc: null, cribriform: null };
  }

  function noneFindings() {
    return { lvi: "none", pni: "none", idc: "none", cribriform: "none" };
  }

  function copyFindings(src) {
    const out = emptyFindings();
    FINDINGS.forEach(function (f) {
      out[f.key] = src && src[f.key] ? src[f.key] : null;
    });
    return out;
  }

  function makeCores(count, factory) {
    const n = clampCoreCount(count);
    const cores = [];
    for (let i = 0; i < n; i++) cores.push(factory ? factory(i) : emptyCore());
    return cores;
  }

  function clampCoreCount(n) {
    const x = Number(n);
    if (!x || x < MIN_CORES) return MIN_CORES;
    if (x > MAX_CORES) return MAX_CORES;
    return Math.floor(x);
  }

  function initialState() {
    return {
      coreCount: DEFAULT_CORES,
      cores: makeCores(DEFAULT_CORES, negativeCore),
      findings: emptyFindings(),
    };
  }

  function clearedState() {
    return {
      coreCount: DEFAULT_CORES,
      cores: makeCores(DEFAULT_CORES, emptyCore),
      findings: emptyFindings(),
    };
  }

  function typicalState() {
    const state = initialState();
    state.cores[1] = { result: "adenocarcinoma", primary: 3, secondary: 4, involvement: "50%" };
    state.findings = noneFindings();
    return state;
  }

  function normalizeState(input) {
    const src = input || {};
    const count = clampCoreCount(src.coreCount != null ? src.coreCount : (src.cores && src.cores.length) || DEFAULT_CORES);
    const cores = makeCores(count, emptyCore);
    const incoming = Array.isArray(src.cores) ? src.cores : [];
    for (let i = 0; i < count; i++) {
      if (incoming[i]) cores[i] = copyCore(incoming[i]);
    }
    return {
      coreCount: count,
      cores: cores,
      findings: copyFindings(src.findings),
    };
  }

  function setCoreCount(state, count) {
    const next = normalizeState(state);
    const n = clampCoreCount(count);
    if (n > next.cores.length) {
      while (next.cores.length < n) next.cores.push(emptyCore());
    } else if (n < next.cores.length) {
      next.cores = next.cores.slice(0, n);
    }
    next.coreCount = n;
    return next;
  }

  function addCore(state) {
    const cur = normalizeState(state);
    return setCoreCount(cur, cur.coreCount + 1);
  }

  function removeCore(state) {
    const cur = normalizeState(state);
    return setCoreCount(cur, cur.coreCount - 1);
  }

  function hasAdenocarcinoma(state) {
    return normalizeState(state).cores.some(function (c) {
      return c.result === "adenocarcinoma";
    });
  }

  function findingsAllUnset(findings) {
    return FINDINGS.every(function (f) {
      return !findings || !findings[f.key];
    });
  }

  function applyCancerFindingDefaults(state) {
    const next = normalizeState(state);
    if (hasAdenocarcinoma(next) && findingsAllUnset(next.findings)) {
      next.findings = noneFindings();
    }
    return next;
  }

  function isCompletePositive(core) {
    return (
      core &&
      core.result === "adenocarcinoma" &&
      PATTERNS.indexOf(Number(core.primary)) !== -1 &&
      PATTERNS.indexOf(Number(core.secondary)) !== -1
    );
  }

  function gradeGroup(primary, secondary) {
    const a = Number(primary);
    const b = Number(secondary);
    if (PATTERNS.indexOf(a) === -1 || PATTERNS.indexOf(b) === -1) return null;
    const score = a + b;
    if (a === 3 && b === 3) return 1;
    if (a === 3 && b === 4) return 2;
    if (a === 4 && b === 3) return 3;
    if (score === 8) return 4;
    if (score === 9 || score === 10) return 5;
    return null;
  }

  function completePositiveIndices(state) {
    const s = normalizeState(state);
    const idxs = [];
    s.cores.forEach(function (core, i) {
      if (isCompletePositive(core)) idxs.push(i);
    });
    return idxs;
  }

  function formatRun(start, end, romans) {
    if (start === end) return "(" + romans[start] + ")";
    if (end === start + 1) return "(" + romans[start] + ") and (" + romans[end] + ")";
    return "(" + romans[start] + ") to (" + romans[end] + ")";
  }

  function runsFromIndices(idxs) {
    if (!idxs.length) return [];
    const runs = [];
    let start = idxs[0];
    let prev = idxs[0];
    for (let i = 1; i < idxs.length; i++) {
      const n = idxs[i];
      if (n === prev + 1) {
        prev = n;
        continue;
      }
      runs.push([start, prev]);
      start = prev = n;
    }
    runs.push([start, prev]);
    return runs;
  }

  function joinRuns(parts, runs) {
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) {
      const firstSingle = runs[0][0] === runs[0][1];
      const secondSingle = runs[1][0] === runs[1][1];
      if (firstSingle && secondSingle) return parts[0] + " and " + parts[1];
      return parts[0] + ", and " + parts[1];
    }
    return parts.slice(0, -1).join(", ") + ", and " + parts[parts.length - 1];
  }

  function formatDistribution(indices, romans) {
    const list = (indices || []).slice().sort(function (a, b) { return a - b; });
    if (!list.length) return "";
    const used = romans || ROMANS;
    const runs = runsFromIndices(list);
    const parts = runs.map(function (run) {
      return formatRun(run[0], run[1], used);
    });
    if (parts.length === 1 && runs[0][0] === runs[0][1]) {
      return "Acinar adenocarcinoma is present in " + parts[0] + " only.";
    }
    return "Acinar adenocarcinoma is present in " + joinRuns(parts, runs) + ".";
  }

  function listNouns(items, firstCap) {
    const names = items.map(function (f, i) {
      return i === 0 && firstCap ? f.noun : f.nounLower;
    });
    if (names.length === 1) return names[0];
    if (names.length === 2) return names[0] + " and " + names[1];
    return names.slice(0, -1).join(", ") + ", and " + names[names.length - 1];
  }

  function composeFindings(findings) {
    const present = [];
    const absent = [];
    FINDINGS.forEach(function (f) {
      if (findings && findings[f.key] === "present") present.push(f);
      else absent.push(f);
    });
    if (present.length === 0) {
      return "Lymphovascular invasion, perineural invasion, intraductal carcinoma, and cribriform glands are not identified.";
    }
    const sentences = present.map(function (f) {
      return f.noun + " " + f.presentVerb + " present.";
    });
    if (absent.length === 1) {
      const f = absent[0];
      sentences.push(f.noun + " " + f.absentVerb + " not identified.");
    } else if (absent.length > 1) {
      sentences.push(listNouns(absent, true) + " are not identified.");
    }
    return sentences.join(" ");
  }

  function hasAnySelection(state) {
    const s = normalizeState(state);
    const coreSelected = s.cores.some(function (c) {
      return c.result || c.primary || c.secondary || String(c.involvement || "").trim();
    });
    const findingSelected = FINDINGS.some(function (f) {
      return s.findings[f.key];
    });
    return coreSelected || findingSelected;
  }

  function allExplicitlyNegative(state) {
    const s = normalizeState(state);
    return s.cores.every(function (c) {
      return c.result === "negative";
    });
  }

  function prefixWidth(count) {
    let max = 0;
    for (let i = 0; i < count; i++) {
      const len = ("-" + ROMANS[i] + ".").length;
      if (len > max) max = len;
    }
    return max + 2;
  }

  function corePrefix(index, count) {
    const label = "-" + ROMANS[index] + ".";
    const width = prefixWidth(count);
    return label + " ".repeat(Math.max(1, width - label.length));
  }

  function involvementText(raw) {
    return String(raw == null ? "" : raw).trim();
  }

  function formatCoreLine(core, index, count) {
    const prefix = corePrefix(index, count);
    if (isCompletePositive(core)) {
      const a = Number(core.primary);
      const b = Number(core.secondary);
      const group = gradeGroup(a, b);
      let line = prefix + "Gleason Score " + (a + b) + "(" + a + "+" + b + "), Grade Group " + group;
      const inv = involvementText(core.involvement);
      if (inv) line += ", " + inv;
      return line + ";";
    }
    if (core.result === "adenocarcinoma") {
      return prefix + "Adenocarcinoma;";
    }
    if (core.result === "negative") {
      return prefix + "Negative for high grade prostatic intraepithelial neoplasia or malignancy;";
    }
    return prefix.trimEnd() + ";";
  }

  function composeReport(input) {
    const state = normalizeState(input);
    if (!hasAnySelection(state)) return "";

    const first = ROMANS[0];
    const last = ROMANS[state.coreCount - 1];
    const heading = "The findings from (" + first + ") to (" + last + ") are summarized as follows:";
    const positives = completePositiveIndices(state);
    const hasCancer = positives.length > 0;

    const prose = ["Sections show cores of prostatic tissue."];
    if (hasCancer) {
      prose.push(formatDistribution(positives, ROMANS));
      prose.push(composeFindings(state.findings));
      prose.push("The details of Gleason score, ISUP grade group, and proportion of tumor involvement in each specimen are as listed follows:-");
    } else if (allExplicitlyNegative(state)) {
      prose.push("No evidence of high grade prostatic intraepithelial neoplasia or malignancy is seen.");
    }

    const lines = [];
    for (let i = 0; i < state.coreCount; i++) {
      if (!hasCancer && !allExplicitlyNegative(state) && !state.cores[i].result) {
        continue;
      }
      lines.push(formatCoreLine(state.cores[i], i, state.coreCount));
    }

    const parts = [heading, prose.join(" ")];
    if (lines.length) parts.push(lines.join("\n"));
    return parts.join("\n");
  }

  return {
    ROMANS: ROMANS,
    MIN_CORES: MIN_CORES,
    MAX_CORES: MAX_CORES,
    DEFAULT_CORES: DEFAULT_CORES,
    PATTERNS: PATTERNS,
    FINDINGS: FINDINGS,
    initialState: initialState,
    clearedState: clearedState,
    typicalState: typicalState,
    normalizeState: normalizeState,
    setCoreCount: setCoreCount,
    addCore: addCore,
    removeCore: removeCore,
    applyCancerFindingDefaults: applyCancerFindingDefaults,
    hasAdenocarcinoma: hasAdenocarcinoma,
    isCompletePositive: isCompletePositive,
    gradeGroup: gradeGroup,
    formatDistribution: formatDistribution,
    composeFindings: composeFindings,
    composeReport: composeReport,
    hasAnySelection: hasAnySelection,
  };
});
