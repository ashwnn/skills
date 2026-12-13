#!/usr/bin/env node
// Zero-dependency Rust repository auditor grounded in empirical benchmarks from
// ripgrep, Tokio, Serde, and Hyper. Works with both `bun` and `node`.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_TARGETS = {
  fnSpanMedianMax: 12,
  fnSpanP90Max: 30,
  fnSpanP95Max: 50,
  traitMethodsMedianMax: 3,
  traitMethodsP90Max: 10,
  pubDocCoverageMinPct: 90,
  restrictedPubShareMinPct: 30,
  prodUnwrapPerKlocMax: 3.0,
  prodUnwrapOrExpectPerKlocMax: 5.0,
  prodPanicPerKlocMax: 2.0,
  prodClonePerKlocMax: 8.0,
  unsafeSafetyCoverageMinPct: 100,
  unsafeBlocksPerKlocWarnAbove: 5.0,
  testToProdSlocRatioMin: 0.6,
};

function loadTargets() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = join(here, "..", "references", "metrics.json");
    if (existsSync(metricsPath)) {
      const parsed = JSON.parse(readFileSync(metricsPath, "utf8"));
      if (parsed?.recommendedTargets) {
        return { ...DEFAULT_TARGETS, ...parsed.recommendedTargets };
      }
    }
  } catch {
    // Fall back to embedded targets if references/metrics.json is unavailable.
  }
  return DEFAULT_TARGETS;
}

function parseArgs(argv) {
  let targetDir = process.cwd();
  let json = false;
  let strict = false;
  let help = false;
  let positionalSet = false;

  for (const arg of argv) {
    if (arg === "--json") json = true;
    else if (arg === "--strict") strict = true;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    } else if (!positionalSet) {
      targetDir = resolve(arg);
      positionalSet = true;
    } else {
      console.error(`Unexpected extra argument: ${arg}`);
      process.exit(2);
    }
  }
  return { targetDir, json, strict, help };
}

function walkFiles(dir) {
  const rsFiles = [];
  const cargoFiles = [];
  function walk(cur) {
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      if (entry.name === "target" || entry.name === ".git" || entry.name === "node_modules") continue;
      const full = join(cur, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        if (entry.name.endsWith(".rs")) rsFiles.push(full);
        else if (entry.name === "Cargo.toml") cargoFiles.push(full);
      }
    }
  }
  walk(dir);
  return { rsFiles, cargoFiles };
}

function classifyFile(relPosix) {
  if (/^(.*\/)?tests-build\/tests\/(fail|pass)\//.test(relPosix) || /^(.*\/)?test_suite\/tests\/ui\//.test(relPosix)) {
    return "ui_test";
  }
  if (
    /^(.*\/)?(tests|tests-integration|tests-build|test_suite)(\/|$)/.test(relPosix) ||
    /(^|\/)(tests?|.*_tests?)\.rs$/.test(relPosix) ||
    /(^|\/)testutil\.rs$/.test(relPosix) ||
    /(^|\/)(mocks?|.*_mock|mock_.*)\.rs$/.test(relPosix) ||
    /(^|\/)loom_.*\.rs$/.test(relPosix) ||
    /\/src\/loom\/mocked\.rs$/.test(relPosix)
  ) {
    return "test";
  }
  if (/^(.*\/)?benches(\/|$)/.test(relPosix)) return "bench";
  if (/^(.*\/)?examples(\/|$)/.test(relPosix)) return "example";
  if (/^(.*\/)?(fuzz|stress-test)(\/|$)/.test(relPosix)) return "fuzz";
  if (/^(.*\/)?build\.rs$/.test(relPosix)) return "build";
  return "prod";
}

function isIdentStart(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}
function isIdentCont(ch) {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function tokenizeRust(src) {
  const tokens = [];
  const n = src.length;
  let i = 0;
  let line = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count; k++) {
      if (src[i] === "\n") line++;
      i++;
    }
  };

  while (i < n) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    if (ch === "/" && src[i + 1] === "/") {
      const startLine = line;
      const start = i;
      const isOuterDoc = src[i + 2] === "/" && src[i + 3] !== "/";
      const isInnerDoc = src[i + 2] === "!";
      while (i < n && src[i] !== "\n") advance();
      tokens.push({
        type: isOuterDoc ? "doc_outer" : isInnerDoc ? "doc_inner" : "comment",
        text: src.slice(start, i),
        line: startLine,
        endLine: startLine,
      });
      continue;
    }

    if (ch === "/" && src[i + 1] === "*") {
      const startLine = line;
      const start = i;
      const isOuterDoc = src[i + 2] === "*" && src[i + 3] !== "*" && src[i + 3] !== "/";
      const isInnerDoc = src[i + 2] === "!";
      advance(2);
      let depth = 1;
      while (i < n && depth > 0) {
        if (src[i] === "/" && src[i + 1] === "*") {
          depth++;
          advance(2);
        } else if (src[i] === "*" && src[i + 1] === "/") {
          depth--;
          advance(2);
        } else {
          advance();
        }
      }
      tokens.push({
        type: isOuterDoc ? "doc_outer" : isInnerDoc ? "doc_inner" : "comment",
        text: src.slice(start, i),
        line: startLine,
        endLine: line,
      });
      continue;
    }

    if (
      (ch === "r" && (src[i + 1] === '"' || src[i + 1] === "#")) ||
      ((ch === "b" || ch === "c") && src[i + 1] === "r" && (src[i + 2] === '"' || src[i + 2] === "#"))
    ) {
      let j = i + (ch === "r" ? 1 : 2);
      let hashes = 0;
      while (src[j] === "#") {
        hashes++;
        j++;
      }
      if (src[j] === '"') {
        const startLine = line;
        const start = i;
        advance(j - i + 1);
        while (i < n) {
          if (src[i] === '"') {
            let ok = true;
            for (let h = 1; h <= hashes; h++) {
              if (src[i + h] !== "#") {
                ok = false;
                break;
              }
            }
            if (ok) {
              advance(1 + hashes);
              break;
            }
          }
          advance();
        }
        tokens.push({ type: "string", text: src.slice(start, i), line: startLine, endLine: line });
        continue;
      }
    }

    if ((ch === "b" || ch === "c") && src[i + 1] === '"') {
      const startLine = line;
      const start = i;
      advance(2);
      while (i < n && src[i] !== '"') {
        if (src[i] === "\\") advance(2);
        else advance();
      }
      if (src[i] === '"') advance();
      tokens.push({ type: "string", text: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      const start = i;
      advance();
      while (i < n && src[i] !== '"') {
        if (src[i] === "\\") advance(2);
        else advance();
      }
      if (src[i] === '"') advance();
      tokens.push({ type: "string", text: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    if (ch === "b" && src[i + 1] === "'") {
      const startLine = line;
      const start = i;
      advance(2);
      if (src[i] === "\\") {
        advance(2);
        while (i < n && src[i] !== "'" && src[i] !== "\n") advance();
        if (src[i] === "'") advance();
      } else if (i < n && src[i] !== "\n") {
        advance();
        if (src[i] === "'") advance();
      }
      tokens.push({ type: "char", text: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    if (ch === "'") {
      const startLine = line;
      const start = i;
      if (src[i + 1] === "\\") {
        advance(2);
        while (i < n && src[i] !== "'" && src[i] !== "\n") advance();
        if (src[i] === "'") advance();
        tokens.push({ type: "char", text: src.slice(start, i), line: startLine, endLine: line });
        continue;
      }
      if (i + 2 < n && src[i + 1] !== "'" && src[i + 1] !== "\n" && src[i + 2] === "'") {
        advance(3);
        tokens.push({ type: "char", text: src.slice(start, i), line: startLine, endLine: line });
        continue;
      }
      advance();
      while (i < n && isIdentCont(src[i])) advance();
      tokens.push({ type: "lifetime", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }

    if (ch === "r" && src[i + 1] === "#" && isIdentStart(src[i + 2])) {
      const startLine = line;
      const start = i;
      advance(2);
      while (i < n && isIdentCont(src[i])) advance();
      tokens.push({ type: "ident", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }

    if (isIdentStart(ch)) {
      const startLine = line;
      const start = i;
      while (i < n && isIdentCont(src[i])) advance();
      tokens.push({ type: "ident", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      const startLine = line;
      const start = i;
      while (i < n && (isIdentCont(src[i]) || (src[i] === "." && src[i + 1] >= "0" && src[i + 1] <= "9"))) {
        advance();
      }
      tokens.push({ type: "number", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }

    const two = src.slice(i, i + 2);
    if (two === "::" || two === "->" || two === "=>" || two === ".." || two === "==" || two === "!=" || two === "<=" || two === ">=") {
      tokens.push({ type: "punct", text: two, line, endLine: line });
      advance(2);
      continue;
    }

    tokens.push({ type: "punct", text: ch, line, endLine: line });
    advance();
  }
  return tokens;
}

function analyzeFile(filePath, relPosix) {
  const src = readFileSync(filePath, "utf8");
  const lines = src.split(/\r?\n/);
  const fileKind = classifyFile(relPosix);

  if (fileKind === "ui_test") {
    return { fileKind, totalLines: lines.length, prodSloc: 0, testSloc: lines.filter((l) => l.trim() !== "").length, skipped: true };
  }

  const tokens = tokenizeRust(src);
  const codeTokens = [];
  const codeLines = new Set();

  for (let idx = 0; idx < tokens.length; idx++) {
    const t = tokens[idx];
    if (t.type !== "comment" && t.type !== "doc_outer" && t.type !== "doc_inner") {
      for (let l = t.line; l <= t.endLine; l++) codeLines.add(l);
      codeTokens.push({ ...t, rawIdx: idx });
    }
  }

  const matchingBrace = new Map();
  const braceStack = [];
  for (let i = 0; i < codeTokens.length; i++) {
    if (codeTokens[i].text === "{") braceStack.push(i);
    else if (codeTokens[i].text === "}" && braceStack.length > 0) matchingBrace.set(braceStack.pop(), i);
  }

  function parseAttribute(i) {
    if (codeTokens[i]?.text !== "#") return null;
    let j = i + 1;
    if (codeTokens[j]?.text === "!") j++;
    if (codeTokens[j]?.text !== "[") return null;
    let depth = 0;
    const parts = [];
    while (j < codeTokens.length) {
      const txt = codeTokens[j].text;
      parts.push(txt);
      if (txt === "[") depth++;
      else if (txt === "]") {
        depth--;
        if (depth === 0) break;
      }
      j++;
    }
    return { endIdx: j, text: parts.join(" ") };
  }

  const isTokenInTest = new Array(codeTokens.length).fill(fileKind === "test");
  let testFnCount = 0;

  if (fileKind === "prod" || fileKind === "test") {
    let pendingTestAttr = false;
    let pendingCfgTest = false;
    for (let i = 0; i < codeTokens.length; i++) {
      const t = codeTokens[i];
      if (t.text === "#") {
        const attr = parseAttribute(i);
        if (attr) {
          const isInner = codeTokens[i + 1]?.text === "!";
          if (!isInner) {
            if (/\bcfg\s*\(\s*(all\s*\(\s*)?test\b/.test(attr.text) || /\bcfg\s*\(\s*(all\s*\(\s*)?loom\b/.test(attr.text)) {
              pendingCfgTest = true;
            }
            if (/^\[\s*(::\s*)?([a-zA-Z0-9_]+\s*::\s*)*test(\s*\(.*\))?\s*\]$/.test(attr.text)) {
              pendingTestAttr = true;
            }
          }
          if (pendingTestAttr || pendingCfgTest) {
            for (let k = i; k <= attr.endIdx; k++) isTokenInTest[k] = true;
          }
          i = attr.endIdx;
          continue;
        }
      }
      if (pendingTestAttr || pendingCfgTest) {
        isTokenInTest[i] = true;
        if (["pub", "async", "unsafe", "const", "default", "extern"].includes(t.text) || t.type === "string") continue;
        if (t.text === "(" && codeTokens[i - 1]?.text === "pub") {
          while (i < codeTokens.length && codeTokens[i].text !== ")") {
            isTokenInTest[i] = true;
            i++;
          }
          if (i < codeTokens.length) isTokenInTest[i] = true;
          continue;
        }
        if (t.text === "fn" && pendingTestAttr) testFnCount++;

        let parenDepth = 0;
        let angleDepth = 0;
        let j = i;
        while (j < codeTokens.length) {
          isTokenInTest[j] = true;
          const jt = codeTokens[j].text;
          if (jt === "(") parenDepth++;
          else if (jt === ")") parenDepth--;
          else if (jt === "<" && parenDepth === 0) angleDepth++;
          else if (jt === ">" && parenDepth === 0 && angleDepth > 0) angleDepth--;
          else if (jt === ";" && parenDepth === 0) break;
          else if (jt === "{" && parenDepth === 0) {
            const close = matchingBrace.get(j);
            if (close !== undefined) {
              for (let k = j; k <= close; k++) isTokenInTest[k] = true;
              j = close;
            }
            break;
          }
          j++;
        }
        pendingTestAttr = false;
        pendingCfgTest = false;
        i = j;
      }
    }
  }

  let prodSloc = 0,
    testSloc = 0;
  const lineIsTest = new Set();
  for (let i = 0; i < codeTokens.length; i++) {
    if (isTokenInTest[i]) {
      for (let l = codeTokens[i].line; l <= codeTokens[i].endLine; l++) lineIsTest.add(l);
    }
  }
  for (const l of codeLines) {
    if (fileKind === "prod") {
      if (lineIsTest.has(l)) testSloc++;
      else prodSloc++;
    } else if (fileKind === "test") testSloc++;
  }

  const fnDetails = [];
  const traitDetails = [];
  const pubItems = { total: 0, documented: 0, docHidden: 0, pubCrateOrRestricted: 0, undocSamples: [] };
  const unsafeStats = { blocksProd: 0, blocksWithSafetyLabel: 0, blocksWithAnyComment: 0, fnsProd: 0, missingSafetySamples: [] };
  const panicOps = {
    prod: { unwrap: 0, expect: 0, panic: 0, clone: 0, arcClone: 0 },
    test: { unwrap: 0, expect: 0, panic: 0, clone: 0, arcClone: 0 },
  };
  const unwrapSamples = [];
  const pubFnParams = {
    borrowedStr: 0,
    ownedString: 0,
    borrowedSlice: 0,
    ownedVec: 0,
    borrowedPath: 0,
    ownedPathBuf: 0,
    genericBoundAsRefInto: 0,
    cow: 0,
  };

  function inspectPrecedingDocs(codeIdx) {
    let r = codeTokens[codeIdx].rawIdx - 1;
    let hasDoc = false;
    let hasDocHidden = false;
    let bracketDepth = 0;
    let minLineAllowed = codeTokens[codeIdx].line - 1;

    while (r >= 0) {
      const rt = tokens[r];
      if (bracketDepth > 0) {
        if (rt.text === "]") bracketDepth++;
        else if (rt.text === "[") bracketDepth--;
        if (rt.text === "hidden" && tokens[r - 1]?.text === "(" && tokens[r - 2]?.text === "doc") hasDocHidden = true;
        if (rt.text === "doc" && tokens[r + 1]?.text === "=") hasDoc = true;
        if (bracketDepth === 0) {
          if (tokens[r - 1]?.text === "#") r--;
          minLineAllowed = tokens[r].line - 1;
        }
        r--;
        continue;
      }
      if (rt.type === "doc_outer" || rt.type === "comment") {
        if (rt.endLine >= minLineAllowed - 1) {
          if (rt.type === "doc_outer") hasDoc = true;
          minLineAllowed = rt.line - 1;
          r--;
          continue;
        }
        break;
      }
      if (rt.text === "]") {
        bracketDepth = 1;
        r--;
        continue;
      }
      break;
    }
    return { hasDoc, hasDocHidden };
  }

  function checkUnsafeBlockSafety(unsafeCodeIdx, braceCodeIdx) {
    const unsafeLine = codeTokens[unsafeCodeIdx].line;
    const closeCodeIdx = matchingBrace.get(braceCodeIdx);
    const blockEndRaw = closeCodeIdx !== undefined ? codeTokens[closeCodeIdx].rawIdx : codeTokens[braceCodeIdx].rawIdx + 1;
    const blockStartRaw = codeTokens[braceCodeIdx].rawIdx;
    let hasSafetyLabel = false;
    let hasAnyComment = false;

    for (let r = blockStartRaw + 1; r < blockEndRaw; r++) {
      const rt = tokens[r];
      if (rt.type === "comment" || rt.type === "doc_outer") {
        hasAnyComment = true;
        if (/\bsafety\s*:/i.test(rt.text)) hasSafetyLabel = true;
      }
    }

    let r = codeTokens[unsafeCodeIdx].rawIdx - 1;
    let paren = 0,
      bracket = 0,
      brace = 0,
      stmtMinLine = unsafeLine;
    while (r >= 0) {
      const rt = tokens[r];
      if (rt.line < unsafeLine - 15) break;
      if (rt.type === "comment" || rt.type === "doc_outer") {
        if (rt.endLine >= stmtMinLine - 2) {
          hasAnyComment = true;
          if (/\bsafety\s*:/i.test(rt.text)) hasSafetyLabel = true;
          stmtMinLine = Math.min(stmtMinLine, rt.line);
        }
        r--;
        continue;
      }
      if (rt.text === ")") paren++;
      else if (rt.text === "(") {
        if (paren > 0) paren--;
        else break;
      } else if (rt.text === "]") bracket++;
      else if (rt.text === "[") {
        if (bracket > 0) bracket--;
        else break;
      } else if (rt.text === "}") {
        if (brace === 0 && paren === 0) break;
        brace++;
      } else if (rt.text === "{") {
        if (brace > 0) brace--;
        else break;
      } else if (rt.text === ";" && paren === 0 && brace === 0) break;
      else stmtMinLine = Math.min(stmtMinLine, rt.line);
      r--;
    }

    while (r >= 0) {
      const rt = tokens[r];
      if ((rt.type === "comment" || rt.type === "doc_outer") && rt.endLine >= stmtMinLine - 2) {
        hasAnyComment = true;
        if (/\bsafety\s*:/i.test(rt.text)) hasSafetyLabel = true;
        stmtMinLine = rt.line;
        r--;
        continue;
      }
      break;
    }
    return { hasSafetyLabel, hasAnyComment };
  }

  const inMacroDef = new Array(codeTokens.length).fill(false);
  for (let i = 0; i < codeTokens.length; i++) {
    if (codeTokens[i].text === "macro_rules" && codeTokens[i + 1]?.text === "!") {
      let j = i + 2;
      if (codeTokens[j]?.type === "ident") j++;
      if (codeTokens[j]?.text === "{") {
        const close = matchingBrace.get(j);
        if (close !== undefined) {
          for (let k = i; k <= close; k++) inMacroDef[k] = true;
          i = close;
        }
      }
    }
  }

  for (let i = 0; i < codeTokens.length; i++) {
    const t = codeTokens[i];
    const inTest = isTokenInTest[i];
    const bucket = inTest ? panicOps.test : panicOps.prod;

    if (!inMacroDef[i] && (fileKind === "prod" || fileKind === "test")) {
      if (t.text === "." && codeTokens[i + 1]?.type === "ident" && codeTokens[i + 2]?.text === "(") {
        const method = codeTokens[i + 1].text;
        if (method === "unwrap") {
          bucket.unwrap++;
          if (!inTest && fileKind === "prod" && unwrapSamples.length < 10) unwrapSamples.push(`${relPosix}:${t.line}`);
        } else if (method === "expect") bucket.expect++;
        else if (method === "clone") bucket.clone++;
      } else if (t.text === "panic" && codeTokens[i + 1]?.text === "!") bucket.panic++;
      else if (t.text === "Arc" && codeTokens[i + 1]?.text === "::" && codeTokens[i + 2]?.text === "clone" && codeTokens[i + 3]?.text === "(") {
        bucket.arcClone++;
      }
    }

    if (fileKind !== "prod" || inTest || inMacroDef[i]) continue;

    if (t.text === "unsafe") {
      const next = codeTokens[i + 1]?.text;
      if (next === "{") {
        unsafeStats.blocksProd++;
        const safety = checkUnsafeBlockSafety(i, i + 1);
        if (safety.hasSafetyLabel) unsafeStats.blocksWithSafetyLabel++;
        else if (unsafeStats.missingSafetySamples.length < 10) unsafeStats.missingSafetySamples.push(`${relPosix}:${t.line}`);
        if (safety.hasAnyComment) unsafeStats.blocksWithAnyComment++;
      } else if (next === "fn") unsafeStats.fnsProd++;
    }

    if (t.text === "pub") {
      if (codeTokens[i + 1]?.text === "(") {
        pubItems.pubCrateOrRestricted++;
      } else {
        let j = i + 1;
        while (j < codeTokens.length && ["const", "async", "unsafe", "default", "extern"].includes(codeTokens[j].text)) {
          if (codeTokens[j].text === "extern" && codeTokens[j + 1]?.type === "string") j += 2;
          else j++;
        }
        const itemKw = codeTokens[j]?.text;
        if (
          ["fn", "struct", "enum", "trait", "type", "static", "mod"].includes(itemKw) ||
          (itemKw === "const" && codeTokens[j + 1]?.type === "ident")
        ) {
          const docs = inspectPrecedingDocs(i);
          if (docs.hasDocHidden) pubItems.docHidden++;
          else {
            pubItems.total++;
            if (docs.hasDoc) pubItems.documented++;
            else if (pubItems.undocSamples.length < 10) {
              pubItems.undocSamples.push(`${relPosix}:${t.line} pub ${itemKw} ${codeTokens[j + 1]?.text ?? ""}`);
            }
          }
        }
      }
    }

    if (t.text === "trait" && codeTokens[i + 1]?.type === "ident" && codeTokens[i - 1]?.text !== "dyn" && codeTokens[i - 1]?.text !== ":") {
      let isTraitDef = true;
      for (let b = i - 1; b >= Math.max(0, i - 6); b--) {
        const bt = codeTokens[b].text;
        if (bt === ";" || bt === "}" || bt === "{") break;
        if (bt === "impl" || bt === ":") {
          isTraitDef = false;
          break;
        }
      }
      if (isTraitDef) {
        const traitName = codeTokens[i + 1].text;
        let j = i + 2,
          angle = 0,
          paren = 0;
        while (j < codeTokens.length) {
          const jt = codeTokens[j].text;
          if (jt === "(") paren++;
          else if (jt === ")") paren--;
          else if (jt === "<" && paren === 0) angle++;
          else if (jt === ">" && paren === 0 && angle > 0) angle--;
          else if (jt === "{" && paren === 0 && angle === 0) break;
          else if (jt === ";" && paren === 0 && angle === 0) {
            j = -1;
            break;
          }
          j++;
        }
        if (j > 0 && codeTokens[j]?.text === "{") {
          const close = matchingBrace.get(j);
          if (close !== undefined) {
            let d = 1,
              methods = 0;
            for (let k = j + 1; k < close; k++) {
              const kt = codeTokens[k].text;
              if (kt === "{") d++;
              else if (kt === "}") d--;
              else if (d === 1 && kt === "fn" && codeTokens[k + 1]?.type === "ident") methods++;
            }
            traitDetails.push({ name: traitName, methods, file: relPosix, line: t.line });
          }
        }
      }
    }

    if (t.text === "fn" && codeTokens[i + 1]?.type === "ident") {
      const fnName = codeTokens[i + 1].text;
      let j = i + 2,
        paren = 0,
        angle = 0,
        paramStart = -1,
        paramEnd = -1;
      while (j < codeTokens.length) {
        const jt = codeTokens[j].text;
        if (jt === "(") {
          if (paren === 0 && angle === 0 && paramStart === -1) paramStart = j;
          paren++;
        } else if (jt === ")") {
          paren--;
          if (paren === 0 && angle === 0 && paramEnd === -1) paramEnd = j;
        } else if (jt === "<" && paren === 0) angle++;
        else if (jt === ">" && paren === 0 && angle > 0) angle--;
        else if (jt === "{" && paren === 0 && angle === 0) break;
        else if (jt === ";" && paren === 0 && angle === 0) {
          j = -1;
          break;
        }
        j++;
      }
      if (j > 0 && codeTokens[j]?.text === "{") {
        const close = matchingBrace.get(j);
        if (close !== undefined) {
          const spanLines = codeTokens[close].line - t.line + 1;
          fnDetails.push({ name: fnName, spanLines, file: relPosix, line: t.line });

          const isPubFn = codeTokens[i - 1]?.text === "pub" || codeTokens[i - 2]?.text === "pub" || codeTokens[i - 3]?.text === "pub";
          if (isPubFn && paramStart > 0 && paramEnd > paramStart) {
            const pTokens = codeTokens.slice(paramStart + 1, paramEnd);
            const params = [];
            let cur = [],
              pd = 0,
              ad = 0,
              bd = 0;
            for (const pt of pTokens) {
              if (pt.text === "(") pd++;
              else if (pt.text === ")") pd--;
              else if (pt.text === "<") ad++;
              else if (pt.text === ">") ad = Math.max(0, ad - 1);
              else if (pt.text === "[") bd++;
              else if (pt.text === "]") bd--;
              if (pt.text === "," && pd === 0 && ad === 0 && bd === 0) {
                params.push(cur);
                cur = [];
              } else cur.push(pt);
            }
            if (cur.length > 0) params.push(cur);
            for (const prm of params) {
              const colonIdx = prm.findIndex((x) => x.text === ":");
              if (colonIdx === -1) continue;
              const ty = prm.slice(colonIdx + 1).map((x) => x.text).join(" ");
              if (/^&\s*(mut\s+)?('[a-zA-Z0-9_]+\s+)?str$/.test(ty)) pubFnParams.borrowedStr++;
              else if (/^String$/.test(ty)) pubFnParams.ownedString++;
              else if (/^&\s*(mut\s+)?('[a-zA-Z0-9_]+\s+)?\[/.test(ty)) pubFnParams.borrowedSlice++;
              else if (/^Vec\s*</.test(ty)) pubFnParams.ownedVec++;
              else if (/^&\s*('[a-zA-Z0-9_]+\s+)?(std\s*::\s*path\s*::\s*)?Path$/.test(ty)) pubFnParams.borrowedPath++;
              else if (/^(std\s*::\s*path\s*::\s*)?PathBuf$/.test(ty)) pubFnParams.ownedPathBuf++;
              else if (/\bAsRef\s*<|\bInto\s*</.test(ty)) pubFnParams.genericBoundAsRefInto++;
              else if (/^(std\s*::\s*borrow\s*::\s*|alloc\s*::\s*borrow\s*::\s*)?Cow\s*</.test(ty)) pubFnParams.cow++;
            }
          }
        }
      }
    }
  }

  return {
    fileKind,
    totalLines: lines.length,
    prodSloc,
    testSloc,
    testFnCount,
    fnDetails,
    traitDetails,
    pubItems,
    unsafeStats,
    panicOps,
    unwrapSamples,
    pubFnParams,
  };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(sorted.length - 1, idx))];
}

function median(sorted) {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function auditRepo(targetDir, targets) {
  const { rsFiles, cargoFiles } = walkFiles(targetDir);
  if (rsFiles.length === 0) {
    throw new Error(`No .rs files found under ${targetDir}; nothing was audited. Check the path and --exclude.`);
  }

  let prodSloc = 0,
    testSloc = 0,
    testFnCount = 0;
  const filesByKind = { prod: 0, test: 0, ui_test: 0, bench: 0, example: 0, fuzz: 0, build: 0 };
  const allFns = [];
  const allTraits = [];
  const pubItems = { total: 0, documented: 0, docHidden: 0, pubCrateOrRestricted: 0, undocSamples: [] };
  const unsafeStats = { blocksProd: 0, blocksWithSafetyLabel: 0, blocksWithAnyComment: 0, fnsProd: 0, missingSafetySamples: [] };
  const panicOps = { prod: { unwrap: 0, expect: 0, panic: 0, clone: 0, arcClone: 0 }, test: { unwrap: 0, expect: 0, panic: 0, clone: 0, arcClone: 0 } };
  const unwrapSamples = [];
  const pubFnParams = { borrowedStr: 0, ownedString: 0, borrowedSlice: 0, ownedVec: 0, borrowedPath: 0, ownedPathBuf: 0, genericBoundAsRefInto: 0, cow: 0 };

  for (const f of rsFiles) {
    const relPosix = relative(targetDir, f).split(sep).join("/");
    const res = analyzeFile(f, relPosix);
    filesByKind[res.fileKind] = (filesByKind[res.fileKind] || 0) + 1;
    prodSloc += res.prodSloc;
    testSloc += res.testSloc;
    if (res.skipped) continue;
    testFnCount += res.testFnCount;
    allFns.push(...res.fnDetails);
    allTraits.push(...res.traitDetails);
    pubItems.total += res.pubItems.total;
    pubItems.documented += res.pubItems.documented;
    pubItems.docHidden += res.pubItems.docHidden;
    pubItems.pubCrateOrRestricted += res.pubItems.pubCrateOrRestricted;
    for (const s of res.pubItems.undocSamples) if (pubItems.undocSamples.length < 10) pubItems.undocSamples.push(s);
    unsafeStats.blocksProd += res.unsafeStats.blocksProd;
    unsafeStats.blocksWithSafetyLabel += res.unsafeStats.blocksWithSafetyLabel;
    unsafeStats.blocksWithAnyComment += res.unsafeStats.blocksWithAnyComment;
    unsafeStats.fnsProd += res.unsafeStats.fnsProd;
    for (const s of res.unsafeStats.missingSafetySamples) if (unsafeStats.missingSafetySamples.length < 10) unsafeStats.missingSafetySamples.push(s);
    for (const k of Object.keys(panicOps.prod)) {
      panicOps.prod[k] += res.panicOps.prod[k];
      panicOps.test[k] += res.panicOps.test[k];
    }
    for (const s of res.unwrapSamples) if (unwrapSamples.length < 10) unwrapSamples.push(s);
    for (const k of Object.keys(pubFnParams)) pubFnParams[k] += res.pubFnParams[k];
  }

  const fnSpans = allFns.map((x) => x.spanLines).sort((a, b) => a - b);
  const traitCounts = allTraits.map((x) => x.methods).sort((a, b) => a - b);
  const kloc = Math.max(0.001, prodSloc / 1000);
  const testKloc = Math.max(0.001, testSloc / 1000);

  const summary = {
    targetDir,
    cargoTomlCount: cargoFiles.length,
    totalRsFiles: rsFiles.length,
    filesByKind,
    prodSloc,
    testSloc,
    testToProdSlocRatio: Number((testSloc / Math.max(1, prodSloc)).toFixed(2)),
    testFnCount,
    functions: {
      count: allFns.length,
      medianLines: median(fnSpans),
      p75Lines: percentile(fnSpans, 75),
      p90Lines: percentile(fnSpans, 90),
      p95Lines: percentile(fnSpans, 95),
      maxLines: fnSpans[fnSpans.length - 1] ?? 0,
      longestTop5: [...allFns].sort((a, b) => b.spanLines - a.spanLines).slice(0, 5),
    },
    traits: {
      count: allTraits.length,
      methodsMedian: median(traitCounts),
      methodsP90: percentile(traitCounts, 90),
      methodsMax: traitCounts[traitCounts.length - 1] ?? 0,
      zeroOrOneMethodCount: traitCounts.filter((x) => x <= 1).length,
      largestTop5: [...allTraits].sort((a, b) => b.methods - a.methods).slice(0, 5),
    },
    pubApi: {
      publicItems: pubItems.total,
      documentedPublicItems: pubItems.documented,
      docCoveragePct: pubItems.total === 0 ? 100 : Number(((pubItems.documented / pubItems.total) * 100).toFixed(1)),
      restrictedPubItems: pubItems.pubCrateOrRestricted,
      restrictedShareOfAllPubPct: Number(
        ((pubItems.pubCrateOrRestricted / Math.max(1, pubItems.total + pubItems.pubCrateOrRestricted)) * 100).toFixed(1)
      ),
      undocumentedSamples: pubItems.undocSamples,
    },
    unsafeDiscipline: {
      blocksProd: unsafeStats.blocksProd,
      fnsProd: unsafeStats.fnsProd,
      unsafeBlocksPerProdKloc: Number((unsafeStats.blocksProd / kloc).toFixed(2)),
      safetyLabelCoveragePct:
        unsafeStats.blocksProd === 0 ? 100 : Number(((unsafeStats.blocksWithSafetyLabel / unsafeStats.blocksProd) * 100).toFixed(1)),
      anyCommentCoveragePct:
        unsafeStats.blocksProd === 0 ? 100 : Number(((unsafeStats.blocksWithAnyComment / unsafeStats.blocksProd) * 100).toFixed(1)),
      missingSafetySamples: unsafeStats.missingSafetySamples,
    },
    panicAndClone: {
      prodCounts: panicOps.prod,
      prodPerKloc: {
        unwrap: Number((panicOps.prod.unwrap / kloc).toFixed(2)),
        expect: Number((panicOps.prod.expect / kloc).toFixed(2)),
        unwrapOrExpect: Number(((panicOps.prod.unwrap + panicOps.prod.expect) / kloc).toFixed(2)),
        panic: Number((panicOps.prod.panic / kloc).toFixed(2)),
        clone: Number((panicOps.prod.clone / kloc).toFixed(2)),
        arcClone: Number((panicOps.prod.arcClone / kloc).toFixed(2)),
      },
      testUnwrapOrExpectPerKloc: Number(((panicOps.test.unwrap + panicOps.test.expect) / testKloc).toFixed(2)),
      prodUnwrapSamples: unwrapSamples,
    },
    pubFnParams,
  };

  const checks = [
    {
      name: "Function length (p90)",
      actual: `${summary.functions.p90Lines} lines`,
      target: `<= ${targets.fnSpanP90Max} lines`,
      status: summary.functions.p90Lines <= targets.fnSpanP90Max ? "PASS" : "WARN",
    },
    {
      name: "Trait methods (median)",
      actual: `${summary.traits.methodsMedian}`,
      target: `<= ${targets.traitMethodsMedianMax}`,
      status: summary.traits.methodsMedian <= targets.traitMethodsMedianMax ? "PASS" : "WARN",
    },
    {
      name: "Public item doc coverage",
      actual: `${summary.pubApi.docCoveragePct}%`,
      target: `>= ${targets.pubDocCoverageMinPct}%`,
      status: summary.pubApi.docCoveragePct >= targets.pubDocCoverageMinPct ? "PASS" : "WARN",
    },
    {
      name: "Restricted pub(...) share",
      actual: `${summary.pubApi.restrictedShareOfAllPubPct}%`,
      target: `>= ${targets.restrictedPubShareMinPct}%`,
      status: summary.pubApi.restrictedShareOfAllPubPct >= targets.restrictedPubShareMinPct ? "PASS" : "WARN",
    },
    {
      name: "Prod .unwrap() density",
      actual: `${summary.panicAndClone.prodPerKloc.unwrap}/KLOC`,
      target: `<= ${targets.prodUnwrapPerKlocMax}/KLOC`,
      status: summary.panicAndClone.prodPerKloc.unwrap <= targets.prodUnwrapPerKlocMax ? "PASS" : "WARN",
    },
    {
      name: "Prod .clone() density",
      actual: `${summary.panicAndClone.prodPerKloc.clone}/KLOC`,
      target: `<= ${targets.prodClonePerKlocMax}/KLOC`,
      status: summary.panicAndClone.prodPerKloc.clone <= targets.prodClonePerKlocMax ? "PASS" : "WARN",
    },
    {
      name: "unsafe {} SAFETY comment coverage",
      actual: `${summary.unsafeDiscipline.safetyLabelCoveragePct}%`,
      target: `>= ${targets.unsafeSafetyCoverageMinPct}%`,
      status: summary.unsafeDiscipline.safetyLabelCoveragePct >= targets.unsafeSafetyCoverageMinPct ? "PASS" : "WARN",
    },
    {
      name: "Test-to-prod SLOC ratio",
      actual: `${summary.testToProdSlocRatio}`,
      target: `>= ${targets.testToProdSlocRatioMin}`,
      status: summary.testToProdSlocRatio >= targets.testToProdSlocRatioMin ? "PASS" : "WARN",
    },
  ];

  return { summary, checks, targets };
}

function printHumanReport({ summary, checks }) {
  console.log(`Rust Repository Audit: ${summary.targetDir}`);
  console.log(
    `Files: ${summary.totalRsFiles} .rs (${summary.cargoTomlCount} Cargo.toml) | Prod SLOC: ${summary.prodSloc} | Test SLOC: ${summary.testSloc} (ratio ${summary.testToProdSlocRatio}, ${summary.testFnCount} #[test] fns)`
  );
  console.log("");
  console.log("Benchmark Checks:");
  for (const c of checks) {
    console.log(`  [${c.status}] ${c.name.padEnd(34)} ${String(c.actual).padEnd(14)} (target: ${c.target})`);
  }
  console.log("");
  console.log(
    `Functions (${summary.functions.count}): median=${summary.functions.medianLines}L, p90=${summary.functions.p90Lines}L, p95=${summary.functions.p95Lines}L, max=${summary.functions.maxLines}L`
  );
  console.log(
    `Traits (${summary.traits.count}): median=${summary.traits.methodsMedian} methods, p90=${summary.traits.methodsP90}, <=1 method=${summary.traits.zeroOrOneMethodCount}/${summary.traits.count}`
  );
  console.log(
    `Public API: ${summary.pubApi.documentedPublicItems}/${summary.pubApi.publicItems} documented (${summary.pubApi.docCoveragePct}%), restricted pub(...) share=${summary.pubApi.restrictedShareOfAllPubPct}%`
  );
  console.log(
    `unsafe: ${summary.unsafeDiscipline.blocksProd} blocks (${summary.unsafeDiscipline.unsafeBlocksPerProdKloc}/KLOC), ${summary.unsafeDiscipline.fnsProd} unsafe fn, SAFETY comment=${summary.unsafeDiscipline.safetyLabelCoveragePct}%`
  );
  console.log(
    `Prod panic/clone per KLOC: unwrap=${summary.panicAndClone.prodPerKloc.unwrap}, expect=${summary.panicAndClone.prodPerKloc.expect}, panic=${summary.panicAndClone.prodPerKloc.panic}, clone=${summary.panicAndClone.prodPerKloc.clone} (test unwrap/expect=${summary.panicAndClone.testUnwrapOrExpectPerKloc}/KLOC)`
  );
  console.log(
    `pub fn params: &str=${summary.pubFnParams.borrowedStr} vs String=${summary.pubFnParams.ownedString} | &[T]=${summary.pubFnParams.borrowedSlice} vs Vec=${summary.pubFnParams.ownedVec} | AsRef/Into=${summary.pubFnParams.genericBoundAsRefInto}`
  );

  if (summary.panicAndClone.prodUnwrapSamples.length > 0) {
    console.log(`\nSample prod .unwrap() sites (${summary.panicAndClone.prodUnwrapSamples.length} shown):`);
    for (const s of summary.panicAndClone.prodUnwrapSamples) console.log(`  - ${s}`);
  }
  if (summary.unsafeDiscipline.missingSafetySamples.length > 0) {
    console.log(`\nSample unsafe {} without '// SAFETY:' (${summary.unsafeDiscipline.missingSafetySamples.length} shown):`);
    for (const s of summary.unsafeDiscipline.missingSafetySamples) console.log(`  - ${s}`);
  }
  if (summary.pubApi.undocumentedSamples.length > 0) {
    console.log(`\nSample undocumented pub items (${summary.pubApi.undocumentedSamples.length} shown):`);
    for (const s of summary.pubApi.undocumentedSamples) console.log(`  - ${s}`);
  }
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log("Usage: audit-rust.mjs [path/to/rust-repo] [--json] [--strict]");
  process.exit(0);
}

let result;
try {
  result = auditRepo(args.targetDir, loadTargets());
} catch (err) {
  console.error(`audit-rust error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}

if (args.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  printHumanReport(result);
}

if (args.strict && result.checks.some((c) => c.status !== "PASS")) {
  process.exit(1);
}
