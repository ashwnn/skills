#!/usr/bin/env node
/**
 * Zero-dependency TypeScript repository auditor grounded in empirical benchmarks
 * from Zod, TanStack Query, Vue Core, and RxJS. Works with both `bun` and `node`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_TARGETS = {
  fnSpanMedianMax: 15,
  fnSpanP90Max: 55,
  fnLe30PctMin: 75,
  tsIgnorePerKlocMax: 0.25,
  asAnyPerKlocMax: 4.0,
  valueAnyPerKlocMax: 7.0,
  asUnknownAsPerKlocMax: 1.5,
  nonNullExprPerKlocMax: 6.0,
  unknownToCastAnyRatioMin: 1.0,
  namedExportShareMinPct: 95.0,
  typeOnlyImportMinPct: 20.0,
  exportJsDocRecommendedPct: 75.0,
  testToProdSlocRatioMin: 0.8,
};

const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".nuxt",
  ".turbo",
  ".nx",
  ".tshy",
  ".configs",
  ".vscode",
  ".claude",
  ".codex",
  ".agents",
]);

const REGEX_PREV_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "delete",
  "void",
  "typeof",
  "instanceof",
  "in",
  "of",
  "await",
  "yield",
  "else",
  "do",
  "new",
  "export",
  "default",
]);
const REGEX_DISALLOW_PREV_PUNCT = new Set([")", "]", "}", "++", "--", "<"]);
const PREFIX_BANG_PREV_PUNCT = new Set([
  "=",
  "(",
  "[",
  "{",
  ",",
  ";",
  ":",
  "?",
  "!",
  "&&",
  "||",
  "??",
  "+",
  "-",
  "*",
  "/",
  "%",
  "**",
  "<",
  "<=",
  ">",
  ">=",
  "==",
  "!=",
  "===",
  "!==",
  "&",
  "|",
  "^",
  "~",
  "<<",
  ">>",
  ">>>",
  "=>",
  "...",
  "${",
  "+=",
  "-=",
  "*=",
  "/=",
  "&&=",
  "||=",
  "??=",
]);
const EXPR_START_KEYWORDS = new Set([
  "return",
  "throw",
  "case",
  "yield",
  "await",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "instanceof",
  "else",
  "do",
  "export",
  "default",
  "new",
  "extends",
  "as",
  "satisfies",
]);
const CONTROL_FLOW_KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "with",
  "else",
  "try",
  "finally",
  "do",
  "return",
  "throw",
  "new",
  "typeof",
  "void",
  "delete",
  "await",
  "yield",
  "case",
  "super",
  "import",
  "export",
]);
const DISCRIMINANT_KEYS = new Set([
  "type",
  "kind",
  "status",
  "code",
  "tag",
  "_tag",
  "state",
  "mode",
  "action",
  "event",
  "success",
  "ok",
  "tagType",
  "isError",
  "isSuccess",
]);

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
    // Fall back to embedded defaults when references/metrics.json is unavailable.
  }
  return DEFAULT_TARGETS;
}

function parseArgs(argv) {
  let targetDir = process.cwd();
  let json = false;
  let strict = false;
  let help = false;
  let positionalSet = false;
  const excludes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") json = true;
    else if (arg === "--strict") strict = true;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg === "--exclude" && argv[i + 1]) {
      for (const item of argv[++i].split(",")) {
        if (item.trim()) excludes.push(item.trim());
      }
    } else if (arg.startsWith("-")) {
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
  return { targetDir, json, strict, help, excludes };
}

function isIdentStart(ch) {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_" || ch === "$";
}
function isIdentCont(ch) {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function classifyFile(relPosix, headText) {
  if (/\.d\.[cm]?ts$/.test(relPosix)) return "dts";
  if (/\.gen\.[cm]?tsx?$|\.generated\.[cm]?tsx?$/.test(relPosix)) return "generated";
  if (/^(?:\/\/|\/\*)\s*(?:Code generated|This file (?:was|is) auto-generated|@generated)\b/im.test(headText)) {
    return "generated";
  }
  if (/(^|\/)(docs|docs-v3|examples|integrations|wiki|rfcs)(\/|$)/.test(relPosix)) return "docs_examples";
  if (/^apps\/[^/]*\.dev(\/|$)/.test(relPosix)) return "docs_examples";
  if (/^packages-private\/(sfc-playground|template-explorer|vite-debug)(\/|$)/.test(relPosix)) return "docs_examples";
  if (/^packages\/(bench|tsc|treeshake|integration)(\/|$)/.test(relPosix)) return "bench_integration";
  if (/(^|\/)(__benchmarks__|bench|benchmarks)(\/|$)/.test(relPosix)) return "bench";
  if (/(^|\/)__testfixtures__(\/|$)/.test(relPosix)) return "fixture";
  if (/^scripts\//.test(relPosix) || /\.config\.[cm]?tsx?$/.test(relPosix) || /(^|\/)play\.ts$/.test(relPosix)) {
    return "tooling";
  }
  if (/\.(test-d|spec-d)\.[cm]?tsx?$/.test(relPosix) || /(^|\/)(dts-test|dts-built-test|spec-dtslint)(\/|$)/.test(relPosix)) {
    return "type_test";
  }
  if (
    /\.(test|spec)\.[cm]?tsx?$/.test(relPosix) ||
    /(^|\/)(__tests__|tests?|spec)(\/|$)/.test(relPosix) ||
    /(^|\/)test-[^/]+\.[cm]?tsx?$/.test(relPosix) ||
    /^packages\/(query-test-utils|test)(\/|$)/.test(relPosix)
  ) {
    return "test";
  }
  return "prod";
}

function tokenizeTS(src) {
  const tokens = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  let braceDepth = 0;
  const templateStack = [];
  let lastNonComment = null;

  const advance = (count = 1) => {
    for (let k = 0; k < count; k++) {
      if (src[i] === "\n") line++;
      i++;
    }
  };
  const pushToken = (tok) => {
    tokens.push(tok);
    if (tok.type !== "comment" && tok.type !== "jsdoc") lastNonComment = tok;
  };

  if (src.startsWith("#!")) {
    const start = i;
    while (i < n && src[i] !== "\n") advance();
    pushToken({ type: "comment", text: src.slice(start, i), line: 1, endLine: 1 });
  }

  const scanTemplate = (startIdx, startLine, isContinuation) => {
    let chunkStart = startIdx;
    let chunkStartLine = startLine;
    while (i < n) {
      const ch = src[i];
      if (ch === "\\") {
        advance(i + 1 < n ? 2 : 1);
        continue;
      }
      if (ch === "`") {
        advance();
        pushToken({ type: "template", text: src.slice(chunkStart, i), line: chunkStartLine, endLine: line, continuation: isContinuation });
        return;
      }
      if (ch === "$" && src[i + 1] === "{") {
        pushToken({ type: "template", text: src.slice(chunkStart, i), line: chunkStartLine, endLine: line, continuation: isContinuation });
        const pLine = line;
        advance(2);
        templateStack.push(braceDepth);
        braceDepth++;
        pushToken({ type: "punct", text: "${", line: pLine, endLine: pLine });
        return;
      }
      advance();
    }
    pushToken({ type: "template", text: src.slice(chunkStart, i), line: chunkStartLine, endLine: line, continuation: isContinuation });
  };

  const canStartRegex = () => {
    if (!lastNonComment) return true;
    const { type, text } = lastNonComment;
    if (type === "number" || type === "string" || type === "template" || type === "regex") return false;
    if (type === "ident") return REGEX_PREV_KEYWORDS.has(text);
    if (type === "punct") return !REGEX_DISALLOW_PREV_PUNCT.has(text);
    return false;
  };

  while (i < n) {
    const ch = src[i];
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      const start = i;
      const startLine = line;
      while (i < n && src[i] !== "\n") advance();
      pushToken({ type: "comment", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const start = i;
      const startLine = line;
      const isJsDoc = src[i + 2] === "*" && src[i + 3] !== "*" && src[i + 3] !== "/";
      advance(2);
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) advance();
      if (i < n) advance(2);
      pushToken({ type: isJsDoc ? "jsdoc" : "comment", text: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = i;
      const startLine = line;
      advance();
      while (i < n && src[i] !== quote && src[i] !== "\n") {
        if (src[i] === "\\") advance(i + 1 < n ? 2 : 1);
        else advance();
      }
      if (src[i] === quote) advance();
      pushToken({ type: "string", text: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }
    if (ch === "`") {
      const start = i;
      const startLine = line;
      advance();
      scanTemplate(start, startLine, false);
      continue;
    }
    if (ch === "/" && canStartRegex()) {
      const savedI = i;
      const savedLine = line;
      const start = i;
      const startLine = line;
      advance();
      let inClass = false;
      let closed = false;
      while (i < n && src[i] !== "\n") {
        const rc = src[i];
        if (rc === "\\") {
          advance(i + 1 < n && src[i + 1] !== "\n" ? 2 : 1);
          continue;
        }
        if (rc === "[") { inClass = true; advance(); continue; }
        if (rc === "]") { inClass = false; advance(); continue; }
        if (rc === "/" && !inClass) {
          advance();
          while (i < n && ((src[i] >= "a" && src[i] <= "z") || (src[i] >= "A" && src[i] <= "Z"))) advance();
          closed = true;
          break;
        }
        advance();
      }
      if (closed) {
        pushToken({ type: "regex", text: src.slice(start, i), line: startLine, endLine: line });
        continue;
      }
      i = savedI;
      line = savedLine;
    }
    if (isIdentStart(ch)) {
      const start = i;
      const startLine = line;
      while (i < n && isIdentCont(src[i])) advance();
      pushToken({ type: "ident", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }
    if ((ch >= "0" && ch <= "9") || (ch === "." && src[i + 1] >= "0" && src[i + 1] <= "9")) {
      const start = i;
      const startLine = line;
      while (
        i < n &&
        (isIdentCont(src[i]) ||
          src[i] === "." ||
          ((src[i] === "+" || src[i] === "-") && (src[i - 1] === "e" || src[i - 1] === "E")))
      ) {
        advance();
      }
      pushToken({ type: "number", text: src.slice(start, i), line: startLine, endLine: startLine });
      continue;
    }
    if (ch === "{") {
      braceDepth++;
      pushToken({ type: "punct", text: "{", line, endLine: line });
      advance();
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      pushToken({ type: "punct", text: "}", line, endLine: line });
      advance();
      if (templateStack.length > 0 && templateStack[templateStack.length - 1] === braceDepth) {
        templateStack.pop();
        scanTemplate(i, line, true);
      }
      continue;
    }
    const three = src.slice(i, i + 3);
    if (three === "===" || three === "!==" || three === "..." || three === "&&=" || three === "||=" || three === "??=" || three === ">>>") {
      pushToken({ type: "punct", text: three, line, endLine: line });
      advance(3);
      continue;
    }
    const two = src.slice(i, i + 2);
    if (
      two === "==" || two === "!=" || two === "<=" || two === ">=" || two === "=>" ||
      two === "&&" || two === "||" || two === "??" || two === "?." || two === "++" ||
      two === "--" || two === "**" || two === "+=" || two === "-=" || two === "*=" ||
      two === "/=" || two === "<<" || two === ">>"
    ) {
      pushToken({ type: "punct", text: two, line, endLine: line });
      advance(2);
      continue;
    }
    pushToken({ type: "punct", text: ch, line, endLine: line });
    advance();
  }
  return tokens;
}

function isTypeKeywordPosition(codeTokens, idx) {
  const prev = codeTokens[idx - 1];
  const next = codeTokens[idx + 1];
  if (!prev) return false;
  if (prev.text === "." || prev.text === "?.") return false;
  if (prev.text === "{" || prev.text === "," || prev.text === ";") {
    if (next?.text === ":" || (next?.text === "?" && codeTokens[idx + 2]?.text === ":")) return false;
  }
  if (prev.text === "const" || prev.text === "let" || prev.text === "var" || prev.text === "function") return false;
  if (next?.text === ":" || next?.text === "=" || (next?.text === "?" && codeTokens[idx + 2]?.text === ":")) {
    if (prev.text === "(" || prev.text === "," || prev.text === "public" || prev.text === "private" || prev.text === "protected" || prev.text === "readonly") {
      return false;
    }
  }
  return (
    prev.text === ":" || prev.text === "<" || prev.text === "|" || prev.text === "&" ||
    prev.text === "as" || prev.text === "is" || prev.text === "extends" || prev.text === "infer" ||
    prev.text === "readonly" || prev.text === "satisfies" || prev.text === "=" || prev.text === "(" ||
    prev.text === "[" || prev.text === "," || prev.text === "=>" || prev.text === "?"
  );
}

function classifyAnyUsage(codeTokens, idx, inTypeDeclFn) {
  const prev = codeTokens[idx - 1];
  const next = codeTokens[idx + 1];
  const prev2 = codeTokens[idx - 2];

  if (prev?.text === "as") return "castAny";
  if (prev?.text === "<" && next?.text === ">") {
    if (prev2 && prev2.type === "ident" && !EXPR_START_KEYWORDS.has(prev2.text)) return "genericAny";
    return "castAny";
  }
  if (prev?.text === "extends") return "genericAny";
  let angleBal = 0;
  for (let k = idx - 1; k >= Math.max(0, idx - 18); k--) {
    const tk = codeTokens[k].text;
    if (tk === ">" || tk === ";" || tk === "{" || tk === "}") {
      if (tk === ">") angleBal++;
      else break;
    } else if (tk === "<") {
      if (angleBal === 0) return "genericAny";
      angleBal--;
    }
  }
  if (next?.text === "[" && codeTokens[idx + 2]?.text === "]" && codeTokens[idx + 3]?.text === ")" && codeTokens[idx + 4]?.text === "=>") {
    return "genericAny";
  }
  if (inTypeDeclFn(idx)) return "genericAny";
  return "valueAny";
}

function analyzeFile(filePath, relPosix) {
  const src = readFileSync(filePath, "utf8");
  const fileKind = classifyFile(relPosix, src.slice(0, 512));
  const tokens = tokenizeTS(src);

  const codeTokens = [];
  const codeLines = new Set();
  const commentTokens = [];
  const leadingJsDocByNextCodeIdx = new Map();

  let pendingJsDoc = null;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "jsdoc") {
      pendingJsDoc = t;
      commentTokens.push(t);
    } else if (t.type === "comment") {
      commentTokens.push(t);
    } else {
      const codeIdx = codeTokens.length;
      if (pendingJsDoc) {
        leadingJsDocByNextCodeIdx.set(codeIdx, pendingJsDoc);
        pendingJsDoc = null;
      }
      codeTokens.push({ ...t, rawIdx: i });
      for (let l = t.line; l <= t.endLine; l++) codeLines.add(l);
    }
  }

  const matchingBrace = new Map();
  const matchingParen = new Map();
  const braceParent = new Map();
  const braceStack = [];
  const parenStack = [];

  for (let i = 0; i < codeTokens.length; i++) {
    const txt = codeTokens[i].text;
    if (txt === "{" || txt === "${") {
      if (braceStack.length > 0) braceParent.set(i, braceStack[braceStack.length - 1]);
      braceStack.push(i);
    } else if (txt === "}" && braceStack.length > 0) {
      matchingBrace.set(braceStack.pop(), i);
    } else if (txt === "(") {
      parenStack.push(i);
    } else if (txt === ")" && parenStack.length > 0) {
      matchingParen.set(parenStack.pop(), i);
    }
  }

  function skipAnglesForward(idx) {
    if (codeTokens[idx]?.text !== "<") return idx;
    let depth = 0;
    let j = idx;
    while (j < codeTokens.length) {
      const txt = codeTokens[j].text;
      if (txt === "<") depth++;
      else if (txt === ">") { depth--; if (depth === 0) return j + 1; }
      else if (txt === "{" || txt === "}" || txt === ";") return idx;
      j++;
    }
    return idx;
  }

  function skipTypeAnnotationToBraceOrSemi(idx) {
    if (codeTokens[idx]?.text !== ":") return idx;
    let j = idx + 1;
    let pDepth = 0, bDepth = 0, kDepth = 0, aDepth = 0;
    while (j < codeTokens.length) {
      const txt = codeTokens[j].text;
      if (txt === "(") pDepth++;
      else if (txt === ")") { if (pDepth === 0) break; pDepth--; }
      else if (txt === "[") bDepth++;
      else if (txt === "]") bDepth = Math.max(0, bDepth - 1);
      else if (txt === "<") aDepth++;
      else if (txt === ">") aDepth = Math.max(0, aDepth - 1);
      else if (txt === "{") {
        if (pDepth === 0 && bDepth === 0 && aDepth === 0) {
          const prevTxt = codeTokens[j - 1]?.text;
          if (prevTxt === ":" || prevTxt === "=>" || prevTxt === "|" || prevTxt === "&") {
            const close = matchingBrace.get(j);
            if (close !== undefined) { kDepth++; j = close + 1; continue; }
          }
          return j;
        }
        kDepth++;
      } else if (txt === "}") { if (kDepth === 0) break; kDepth--; }
      else if (pDepth === 0 && bDepth === 0 && kDepth === 0 && aDepth === 0) {
        if (txt === ";" || txt === "=") return j;
        if (txt === "=>" && codeTokens[j + 1]?.text === "{") return j;
      }
      j++;
    }
    return j;
  }

  const blockKind = new Map();
  for (const [openIdx] of matchingBrace.entries()) {
    let kind = "code";
    let k = openIdx - 1;
    let steps = 0;
    while (k >= 0 && steps < 40) {
      const kt = codeTokens[k].text;
      if (kt === ";" || kt === "{" || kt === "}") break;
      if (kt === "interface") { kind = "interface"; break; }
      if (kt === "type" && (k === 0 || codeTokens[k - 1].text === "export" || codeTokens[k - 1].text === "declare" || codeTokens[k - 1].text === ";" || codeTokens[k - 1].text === "}" || codeTokens[k - 1].endLine < codeTokens[k].line)) {
        kind = "type"; break;
      }
      if (kt === "enum") { kind = "enum"; break; }
      if (kt === "class") { kind = "class"; break; }
      if (kt === "namespace") { kind = "namespace"; break; }
      if (kt === "=>") { kind = "code"; break; }
      k--;
      steps++;
    }
    blockKind.set(openIdx, kind);
  }

  const enclosingBrace = new Array(codeTokens.length).fill(-1);
  {
    const stk = [];
    for (let i = 0; i < codeTokens.length; i++) {
      const txt = codeTokens[i].text;
      if (txt === "{" || txt === "${") {
        enclosingBrace[i] = stk.length > 0 ? stk[stk.length - 1] : -1;
        stk.push(i);
      } else if (txt === "}") {
        if (stk.length > 0) stk.pop();
        enclosingBrace[i] = stk.length > 0 ? stk[stk.length - 1] : -1;
      } else {
        enclosingBrace[i] = stk.length > 0 ? stk[stk.length - 1] : -1;
      }
    }
  }

  function inTypeDecl(idx) {
    let b = enclosingBrace[idx];
    while (b !== -1) {
      const bk = blockKind.get(b);
      if (bk === "interface" || bk === "type" || bk === "enum") return true;
      b = braceParent.get(b) ?? -1;
    }
    return false;
  }

  const functions = [];
  const seenOpenBraces = new Set();

  function recordFunction(name, kind, startLine, openBraceIdx, named) {
    if (seenOpenBraces.has(openBraceIdx)) return;
    const closeBraceIdx = matchingBrace.get(openBraceIdx);
    if (closeBraceIdx === undefined) return;
    seenOpenBraces.add(openBraceIdx);
    const endLine = codeTokens[closeBraceIdx].endLine;
    functions.push({ file: relPosix, name, kind, named, startLine, endLine, spanLines: endLine - startLine + 1 });
  }

  for (let i = 0; i < codeTokens.length; i++) {
    const t = codeTokens[i];
    if (inTypeDecl(i)) continue;

    if (t.text === "function" && codeTokens[i - 1]?.text !== "." && codeTokens[i - 1]?.text !== "?.") {
      let j = i + 1;
      if (codeTokens[j]?.text === "*") j++;
      let fnName = "<anonymous>";
      if (codeTokens[j]?.type === "ident") { fnName = codeTokens[j].text; j++; }
      j = skipAnglesForward(j);
      if (codeTokens[j]?.text === "(") {
        const closeP = matchingParen.get(j);
        if (closeP !== undefined) {
          const afterP = skipTypeAnnotationToBraceOrSemi(closeP + 1);
          if (codeTokens[afterP]?.text === "{") {
            const startLine = codeTokens[i - 1]?.text === "async" ? codeTokens[i - 1].line : t.line;
            recordFunction(fnName, "function", startLine, afterP, fnName !== "<anonymous>");
          }
        }
      }
      continue;
    }

    if (t.text === "=>" && codeTokens[i + 1]?.text === "{") {
      let looksLikeType = false;
      let k = i - 1;
      let pDepth = 0, aDepth = 0, bDepth = 0;
      let stmtStartLine = t.line;
      let assignedName = null;
      while (k >= 0) {
        const kt = codeTokens[k];
        if (kt.text === ")") pDepth++;
        else if (kt.text === "(") { if (pDepth === 0) break; pDepth--; }
        else if (kt.text === "]") bDepth++;
        else if (kt.text === "[") { if (bDepth === 0) break; bDepth--; }
        else if (kt.text === ">") aDepth++;
        else if (kt.text === "<") { if (aDepth > 0) aDepth--; }
        else if (pDepth === 0 && bDepth === 0 && aDepth === 0) {
          if (kt.text === ";" || kt.text === "{" || kt.text === "}" || kt.text === "return" || kt.text === ",") break;
          if (kt.text === "=" && codeTokens[k - 1]?.type === "ident") {
            assignedName = codeTokens[k - 1].text;
            stmtStartLine = codeTokens[k - 1].line;
            break;
          }
          if (kt.text === "=" && codeTokens[k - 1]?.text === ":") {
            let m = k - 1, tDepth = 0;
            while (m >= 0) {
              const mt = codeTokens[m].text;
              if (mt === ")" || mt === "]" || mt === "}" || mt === ">") tDepth++;
              else if (mt === "(" || mt === "[" || mt === "{" || mt === "<") tDepth = Math.max(0, tDepth - 1);
              else if (tDepth === 0 && mt === ":" && codeTokens[m - 1]?.type === "ident") {
                assignedName = codeTokens[m - 1].text;
                stmtStartLine = codeTokens[m - 1].line;
                break;
              } else if (tDepth === 0 && (mt === ";" || mt === "{" || mt === "}")) break;
              m--;
            }
            break;
          }
          if (kt.text === "type" && (k === 0 || codeTokens[k - 1].text === "export" || codeTokens[k - 1].text === ";" || codeTokens[k - 1].text === "}")) {
            looksLikeType = true;
            break;
          }
        }
        k--;
      }
      const closeB = matchingBrace.get(i + 1);
      if (closeB !== undefined && codeTokens[closeB + 1]?.text === "=") looksLikeType = true;
      if (!looksLikeType) {
        if (!assignedName) {
          let back = i - 1;
          while (back >= 0 && codeTokens[back].text !== ")" && codeTokens[back].text !== ";" && codeTokens[back].text !== "{") {
            if (codeTokens[back].type === "ident" && codeTokens[back - 1]?.text !== ":") {
              stmtStartLine = codeTokens[back].line;
              break;
            }
            back--;
          }
          if (back >= 0 && codeTokens[back].text === ")") {
            let d = 0;
            while (back >= 0) {
              if (codeTokens[back].text === ")") d++;
              else if (codeTokens[back].text === "(") { d--; if (d === 0) { stmtStartLine = codeTokens[back].line; break; } }
              back--;
            }
          }
        }
        recordFunction(assignedName || "<arrow>", "arrow", stmtStartLine, i + 1, Boolean(assignedName));
      }
      continue;
    }

    const enc = enclosingBrace[i];
    const encKind = enc === -1 ? "top" : blockKind.get(enc);
    if (t.type === "ident" && !CONTROL_FLOW_KEYWORDS.has(t.text) && (encKind === "class" || encKind === "code")) {
      const prev = codeTokens[i - 1];
      const prevOk =
        !prev || prev.text === "{" || prev.text === ";" || prev.text === "," || prev.text === "}" ||
        ["async", "static", "public", "private", "protected", "override", "get", "set", "*"].includes(prev.text) ||
        prev.endLine < t.line;
      if (prevOk && prev?.text !== "new" && prev?.text !== "." && prev?.text !== "?." && prev?.text !== "function") {
        let j = skipAnglesForward(i + 1);
        if (codeTokens[j]?.text === "(") {
          const closeP = matchingParen.get(j);
          if (closeP !== undefined) {
            const afterP = skipTypeAnnotationToBraceOrSemi(closeP + 1);
            if (codeTokens[afterP]?.text === "{") {
              const encPrev = enc >= 0 ? codeTokens[enc - 1]?.text : "";
              const isObjLiteral =
                encKind === "class" || encPrev === "=" || encPrev === "return" || encPrev === "(" ||
                encPrev === "," || encPrev === ":" || encPrev === "=>" || encPrev === "[";
              if (isObjLiteral && (!prev || prev.text === "{" || prev.text === ";" || prev.text === "," || prev.text === "}" || prev.endLine < t.line || ["async", "static", "public", "private", "protected", "override", "get", "set", "*"].includes(prev.text))) {
                if (codeTokens[afterP - 1]?.text !== "=>") {
                  recordFunction(t.text, encKind === "class" ? "method" : "obj_method", t.line, afterP, true);
                }
              }
            }
          }
        }
      }
    }
  }

  let tsIgnore = 0, tsExpectError = 0, tsNocheck = 0;
  const tsIgnoreSamples = [];
  for (const c of commentTokens) {
    if (/@ts-ignore\b/.test(c.text)) {
      tsIgnore++;
      if (tsIgnoreSamples.length < 5) tsIgnoreSamples.push(`${relPosix}:${c.line}`);
    }
    if (/@ts-expect-error\b/.test(c.text)) tsExpectError++;
    if (/@ts-nocheck\b/.test(c.text)) tsNocheck++;
  }

  let explicitAny = 0, castAny = 0, genericAny = 0, valueAny = 0;
  let asUnknownAs = 0, explicitUnknown = 0;
  let nonNullExpr = 0, definiteAssignBang = 0;
  const asAnySamples = [], doubleCastSamples = [], nonNullSamples = [], emptyCatchSamples = [];

  for (let i = 0; i < codeTokens.length; i++) {
    const t = codeTokens[i];
    const prev = codeTokens[i - 1];
    const next = codeTokens[i + 1];

    if (t.text === "any" && isTypeKeywordPosition(codeTokens, i)) {
      explicitAny++;
      const cat = classifyAnyUsage(codeTokens, i, inTypeDecl);
      if (cat === "castAny") {
        castAny++;
        if (asAnySamples.length < 5) asAnySamples.push(`${relPosix}:${t.line}`);
      } else if (cat === "genericAny") genericAny++;
      else valueAny++;
    } else if (t.text === "unknown" && isTypeKeywordPosition(codeTokens, i)) {
      explicitUnknown++;
      if (prev?.text === "as" && next?.text === "as") {
        asUnknownAs++;
        if (doubleCastSamples.length < 5) doubleCastSamples.push(`${relPosix}:${t.line}`);
      }
    } else if (t.text === "!") {
      const sameLineAsPrev = prev && prev.endLine === t.line;
      const isPrefixPrev =
        !prev || !sameLineAsPrev || PREFIX_BANG_PREV_PUNCT.has(prev.text) ||
        (prev.type === "ident" && EXPR_START_KEYWORDS.has(prev.text));
      if (!isPrefixPrev) {
        if (next?.text === ":") definiteAssignBang++;
        else {
          nonNullExpr++;
          if (nonNullSamples.length < 5) nonNullSamples.push(`${relPosix}:${t.line} (${prev.text}!)`);
        }
      }
    }
  }

  let interfaceDecls = 0, typeAliasDecls = 0, enumDecls = 0;
  let unionTypeAliases = 0, discriminatedUnionDecls = 0;
  let readonlyTokens = 0, readonlyHelpers = 0, asConstCount = 0;
  let typeMemberCount = 0, readonlyTypeMemberCount = 0;

  const typesWithDiscriminant = new Set();
  for (const [openIdx, closeIdx] of matchingBrace.entries()) {
    const bk = blockKind.get(openIdx);
    if (bk === "interface" || bk === "type") {
      let name = null;
      for (let k = openIdx - 1; k >= Math.max(0, openIdx - 30); k--) {
        if ((codeTokens[k].text === "interface" || codeTokens[k].text === "type") && codeTokens[k + 1]?.type === "ident") {
          name = codeTokens[k + 1].text;
          break;
        }
      }
      if (name) {
        for (let k = openIdx + 1; k < closeIdx - 2; k++) {
          const kt = codeTokens[k];
          if (DISCRIMINANT_KEYS.has(kt.text) && codeTokens[k + 1]?.text === ":") {
            const val = codeTokens[k + 2];
            if (val && (val.type === "string" || val.text === "true" || val.text === "false" || val.type === "number" || codeTokens[k + 3]?.text === ".")) {
              typesWithDiscriminant.add(name);
              break;
            }
          }
        }
      }
      let depth = 0, atPropStart = true;
      for (let k = openIdx + 1; k < closeIdx; k++) {
        const tk = codeTokens[k].text;
        if (tk === "{" || tk === "(" || tk === "[") { depth++; atPropStart = false; continue; }
        if (tk === "}" || tk === ")" || tk === "]") { depth--; continue; }
        if (depth === 0) {
          if (tk === ";" || tk === ",") { atPropStart = true; continue; }
          if (atPropStart) {
            if (tk === "readonly") { readonlyTypeMemberCount++; typeMemberCount++; atPropStart = false; }
            else if (codeTokens[k].type === "ident" && (codeTokens[k + 1]?.text === ":" || (codeTokens[k + 1]?.text === "?" && codeTokens[k + 2]?.text === ":"))) {
              typeMemberCount++;
              atPropStart = false;
            } else if (tk === "[") atPropStart = false;
          } else if (codeTokens[k].endLine < (codeTokens[k + 1]?.line ?? codeTokens[k].endLine)) {
            if (tk !== "|" && tk !== "&" && tk !== ":" && tk !== "?") atPropStart = true;
          }
        }
      }
    }
  }

  let totalImports = 0, typeOnlyImports = 0;
  let namedExports = 0, defaultExports = 0, typeExports = 0, reExports = 0;
  let exportSymbolsTotal = 0, exportSymbolsDocumented = 0;
  const seenExportOverloads = new Set();
  let abortSignals = 0, teardownPatterns = 0, catchCount = 0, emptyCatchCount = 0;

  for (let i = 0; i < codeTokens.length; i++) {
    const t = codeTokens[i];
    const prev = codeTokens[i - 1];
    const next = codeTokens[i + 1];
    const isStmtBoundary =
      !prev || prev.text === ";" || prev.text === "{" || prev.text === "}" ||
      prev.text === "export" || prev.text === "declare" || prev.text === "const" || prev.endLine < t.line;

    if (t.text === "readonly" && prev?.text !== "." && prev?.text !== "?.") readonlyTokens++;
    if ((t.text === "Readonly" || t.text === "ReadonlyArray" || t.text === "ReadonlyMap" || t.text === "ReadonlySet") && next?.text === "<") readonlyHelpers++;
    if (t.text === "const" && prev?.text === "as") asConstCount++;

    const atTopLevel = enclosingBrace[i] === -1;
    if (atTopLevel && t.text === "interface" && next?.type === "ident") interfaceDecls++;
    else if (atTopLevel && t.text === "enum" && next?.type === "ident") enumDecls++;
    else if (atTopLevel && t.text === "type" && next?.type === "ident" && (isStmtBoundary || prev?.text === "export" || prev?.text === "declare")) {
      typeAliasDecls++;
      let k = i + 2;
      if (codeTokens[k]?.text === "<") k = skipAnglesForward(k);
      if (codeTokens[k]?.text === "=") {
        let m = k + 1, pDepth = 0, bDepth = 0, kDepth = 0, aDepth = 0;
        let topPipes = 0, hasDiscriminantField = false, discVariantRefs = 0;
        while (m < codeTokens.length) {
          const mt = codeTokens[m];
          if (mt.text === "(") pDepth++;
          else if (mt.text === ")") pDepth = Math.max(0, pDepth - 1);
          else if (mt.text === "[") bDepth++;
          else if (mt.text === "]") bDepth = Math.max(0, bDepth - 1);
          else if (mt.text === "{") kDepth++;
          else if (mt.text === "}") kDepth = Math.max(0, kDepth - 1);
          else if (mt.text === "<") aDepth++;
          else if (mt.text === ">") aDepth = Math.max(0, aDepth - 1);
          else if (pDepth === 0 && bDepth === 0 && kDepth === 0 && aDepth === 0) {
            if (mt.text === ";") break;
            if (
              m > k + 1 && mt.line > codeTokens[m - 1].endLine &&
              ["export", "import", "function", "class", "interface", "type", "const", "let", "var", "enum", "declare"].includes(mt.text) &&
              codeTokens[m - 1].text !== "|" && codeTokens[m - 1].text !== "&" && codeTokens[m - 1].text !== "="
            ) break;
            if (mt.text === "|") topPipes++;
            if (mt.type === "ident" && typesWithDiscriminant.has(mt.text)) discVariantRefs++;
          } else if (kDepth === 1 && pDepth === 0 && bDepth === 0) {
            if (
              DISCRIMINANT_KEYS.has(mt.text) && codeTokens[m + 1]?.text === ":" &&
              (codeTokens[m + 2]?.type === "string" || codeTokens[m + 2]?.text === "true" || codeTokens[m + 2]?.text === "false" || codeTokens[m + 2]?.type === "number" || codeTokens[m + 3]?.text === ".")
            ) hasDiscriminantField = true;
          }
          m++;
        }
        if (topPipes >= 1) {
          unionTypeAliases++;
          if (hasDiscriminantField || discVariantRefs >= 2) discriminatedUnionDecls++;
        }
      }
    }

    if (atTopLevel && t.text === "import" && next?.text !== "(") {
      totalImports++;
      if (next?.text === "type") typeOnlyImports++;
      else if (next?.text === "{") {
        const closeB = matchingBrace.get(i + 1);
        if (closeB !== undefined) {
          let allType = true, hasSpec = false;
          for (let k = i + 2; k < closeB; k++) {
            if (codeTokens[k].text === ",") continue;
            if (codeTokens[k].text === "type") { hasSpec = true; continue; }
            if (codeTokens[k - 1]?.text === "type" || codeTokens[k - 1]?.text === "as" || codeTokens[k + 1]?.text === "as") continue;
            allType = false;
            break;
          }
          if (allType && hasSpec) typeOnlyImports++;
        }
      }
    }

    if (atTopLevel && t.text === "export") {
      if (next?.text === "default") defaultExports++;
      else if (next?.text === "type" && (codeTokens[i + 2]?.text === "{" || codeTokens[i + 2]?.text === "*")) {
        typeExports++; reExports++;
      } else if (next?.text === "{" || next?.text === "*") {
        reExports++;
      } else {
        namedExports++;
        if (next?.text === "type" || next?.text === "interface") typeExports++;
        let k = i + 1;
        if (codeTokens[k]?.text === "declare") k++;
        if (codeTokens[k]?.text === "async") k++;
        const declKw = codeTokens[k]?.text;
        let symName = null;
        if (["function", "class", "interface", "type", "enum"].includes(declKw)) {
          let nk = k + 1;
          if (codeTokens[nk]?.text === "*") nk++;
          symName = codeTokens[nk]?.type === "ident" ? codeTokens[nk].text : null;
        } else if (declKw === "const" || declKw === "let" || declKw === "var") {
          symName = codeTokens[k + 1]?.type === "ident" ? codeTokens[k + 1].text : null;
        } else if (declKw === "abstract" && codeTokens[k + 1]?.text === "class") {
          symName = codeTokens[k + 2]?.type === "ident" ? codeTokens[k + 2].text : null;
        }
        if (symName) {
          const hasJsDoc = leadingJsDocByNextCodeIdx.has(i);
          if (declKw === "function") {
            const key = `${symName}@fn`;
            if (!seenExportOverloads.has(key)) {
              seenExportOverloads.add(key);
              exportSymbolsTotal++;
              if (hasJsDoc) exportSymbolsDocumented++;
            }
          } else {
            exportSymbolsTotal++;
            if (hasJsDoc) exportSymbolsDocumented++;
          }
        }
      }
    }

    if (t.text === "AbortSignal" || t.text === "AbortController") abortSignals++;
    if ((t.text === "addTeardown" || t.text === "onScopeDispose" || t.text === "unsubscribe" || t.text === "dispose" || t.text === "destroy") && (next?.text === "(" || prev?.text === ".")) teardownPatterns++;
    if (t.text === "catch" && (next?.text === "(" || next?.text === "{")) {
      catchCount++;
      if (next?.text === "{" && matchingBrace.get(i + 1) === i + 2) {
        emptyCatchCount++;
        if (emptyCatchSamples.length < 5) emptyCatchSamples.push(`${relPosix}:${t.line}`);
      } else if (next?.text === "(") {
        const closeP = matchingParen.get(i + 1);
        if (closeP !== undefined && codeTokens[closeP + 1]?.text === "{" && matchingBrace.get(closeP + 1) === closeP + 2) {
          emptyCatchCount++;
          if (emptyCatchSamples.length < 5) emptyCatchSamples.push(`${relPosix}:${t.line}`);
        }
      }
    }
  }

  return {
    fileKind,
    relPosix,
    sloc: codeLines.size,
    functions,
    safety: { tsIgnore, tsExpectError, tsNocheck, explicitAny, castAny, genericAny, valueAny, asUnknownAs, explicitUnknown, nonNullExpr, definiteAssignBang },
    samples: { tsIgnoreSamples, asAnySamples, doubleCastSamples, nonNullSamples, emptyCatchSamples },
    types: { interfaceDecls, typeAliasDecls, enumDecls, unionTypeAliases, discriminatedUnionDecls, readonlyTokens, readonlyHelpers, asConstCount, typeMemberCount, readonlyTypeMemberCount },
    modules: { totalImports, typeOnlyImports, namedExports, defaultExports, typeExports, reExports, exportSymbolsTotal, exportSymbolsDocumented },
    asyncError: { abortSignals, teardownPatterns, catchCount, emptyCatchCount },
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
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

function readTsConfigInfo(targetDir) {
  const candidates = ["tsconfig.json", "tsconfig.base.json", ".configs/tsconfig.base.json"];
  for (const rel of candidates) {
    const p = join(targetDir, rel);
    if (!existsSync(p)) continue;
    try {
      const text = readFileSync(p, "utf8");
      const strictTrue = /"strict"\s*:\s*true/.test(text);
      const noUncheckedIndexedAccess = /"noUncheckedIndexedAccess"\s*:\s*true/.test(text);
      const isolatedModules = /"isolatedModules"\s*:\s*true/.test(text);
      const noImplicitOverride = /"noImplicitOverride"\s*:\s*true/.test(text);
      if (strictTrue || noUncheckedIndexedAccess || isolatedModules) {
        return { path: rel, strictTrue, noUncheckedIndexedAccess, isolatedModules, noImplicitOverride };
      }
    } catch {
      // Ignore malformed/commented tsconfig.
    }
  }
  return null;
}

export function auditRepo(targetDir, targets, extraExcludes = []) {
  if (!existsSync(targetDir)) {
    throw new Error(`Target directory does not exist: ${targetDir}`);
  }
  const excludeSet = new Set([...IGNORED_DIRS, ...extraExcludes]);
  const files = [];

  function walk(dir, rel = "") {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (excludeSet.has(ent.name)) continue;
      const full = join(dir, ent.name);
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (extraExcludes.some((ex) => r === ex || r.startsWith(`${ex}/`))) continue;
      if (ent.isDirectory()) walk(full, r);
      else if (/\.(ts|tsx|mts|cts)$/.test(ent.name)) files.push({ full, rel: r });
    }
  }
  walk(targetDir);
  if (files.length === 0) {
    throw new Error(`No TypeScript files found under ${targetDir}; nothing was audited. Check the path and --exclude.`);
  }

  const fileCounts = {};
  const prod = [], test = [], typeTest = [];
  for (const f of files) {
    const res = analyzeFile(f.full, f.rel);
    fileCounts[res.fileKind] = (fileCounts[res.fileKind] || 0) + 1;
    if (res.fileKind === "prod") prod.push(res);
    else if (res.fileKind === "test") test.push(res);
    else if (res.fileKind === "type_test") typeTest.push(res);
  }

  const sumBy = (arr, fn) => arr.reduce((a, x) => a + fn(x), 0);
  const prodSloc = sumBy(prod, (r) => r.sloc);
  const testSloc = sumBy(test, (r) => r.sloc);
  const typeTestSloc = sumBy(typeTest, (r) => r.sloc);
  const totalTestSloc = testSloc + typeTestSloc;
  const kloc = Math.max(0.001, prodSloc / 1000);
  const testToProdSlocRatio = Number((totalTestSloc / Math.max(1, prodSloc)).toFixed(2));

  const namedFns = prod.flatMap((r) => r.functions.filter((f) => f.named));
  const spans = namedFns.map((f) => f.spanLines).sort((a, b) => a - b);
  const fnMedian = median(spans);
  const fnP90 = percentile(spans, 90);
  const fnP95 = percentile(spans, 95);
  const fnLe30Pct = namedFns.length === 0 ? 100 : Number(((spans.filter((x) => x <= 30).length / spans.length) * 100).toFixed(1));
  const longestTop5 = [...namedFns].sort((a, b) => b.spanLines - a.spanLines).slice(0, 5);

  const safety = {
    tsIgnore: sumBy(prod, (r) => r.safety.tsIgnore),
    tsExpectError: sumBy(prod, (r) => r.safety.tsExpectError),
    tsNocheck: sumBy(prod, (r) => r.safety.tsNocheck),
    explicitAny: sumBy(prod, (r) => r.safety.explicitAny),
    castAny: sumBy(prod, (r) => r.safety.castAny),
    genericAny: sumBy(prod, (r) => r.safety.genericAny),
    valueAny: sumBy(prod, (r) => r.safety.valueAny),
    asUnknownAs: sumBy(prod, (r) => r.safety.asUnknownAs),
    explicitUnknown: sumBy(prod, (r) => r.safety.explicitUnknown),
    nonNullExpr: sumBy(prod, (r) => r.safety.nonNullExpr),
    definiteAssignBang: sumBy(prod, (r) => r.safety.definiteAssignBang),
    testTsExpectError: sumBy(test, (r) => r.safety.tsExpectError) + sumBy(typeTest, (r) => r.safety.tsExpectError),
  };

  const perKloc = {
    tsIgnore: Number((safety.tsIgnore / kloc).toFixed(2)),
    tsExpectError: Number((safety.tsExpectError / kloc).toFixed(2)),
    castAny: Number((safety.castAny / kloc).toFixed(2)),
    valueAny: Number((safety.valueAny / kloc).toFixed(2)),
    genericAny: Number((safety.genericAny / kloc).toFixed(2)),
    explicitAny: Number((safety.explicitAny / kloc).toFixed(2)),
    asUnknownAs: Number((safety.asUnknownAs / kloc).toFixed(2)),
    explicitUnknown: Number((safety.explicitUnknown / kloc).toFixed(2)),
    nonNullExpr: Number((safety.nonNullExpr / kloc).toFixed(2)),
    unknownToCastAnyRatio: safety.castAny === 0 ? (safety.explicitUnknown > 0 ? 999 : 1) : Number((safety.explicitUnknown / safety.castAny).toFixed(2)),
  };

  const namedExports = sumBy(prod, (r) => r.modules.namedExports);
  const defaultExports = sumBy(prod, (r) => r.modules.defaultExports);
  const totalExports = namedExports + defaultExports;
  const namedExportSharePct = totalExports === 0 ? 100 : Number(((namedExports / totalExports) * 100).toFixed(1));
  const totalImports = sumBy(prod, (r) => r.modules.totalImports);
  const typeOnlyImports = sumBy(prod, (r) => r.modules.typeOnlyImports);
  const typeOnlyImportPct = totalImports === 0 ? 100 : Number(((typeOnlyImports / totalImports) * 100).toFixed(1));
  const exportSymbolsTotal = sumBy(prod, (r) => r.modules.exportSymbolsTotal);
  const exportSymbolsDocumented = sumBy(prod, (r) => r.modules.exportSymbolsDocumented);
  const exportJsDocCoveragePct = exportSymbolsTotal === 0 ? 100 : Number(((exportSymbolsDocumented / exportSymbolsTotal) * 100).toFixed(1));

  const types = {
    interfaceDecls: sumBy(prod, (r) => r.types.interfaceDecls),
    typeAliasDecls: sumBy(prod, (r) => r.types.typeAliasDecls),
    enumDecls: sumBy(prod, (r) => r.types.enumDecls),
    unionTypeAliases: sumBy(prod, (r) => r.types.unionTypeAliases),
    discriminatedUnionDecls: sumBy(prod, (r) => r.types.discriminatedUnionDecls),
    readonlyPerKloc: Number(((sumBy(prod, (r) => r.types.readonlyTokens) + sumBy(prod, (r) => r.types.readonlyHelpers)) / kloc).toFixed(2)),
    asConstCount: sumBy(prod, (r) => r.types.asConstCount),
  };

  const asyncError = {
    abortSignals: sumBy(prod, (r) => r.asyncError.abortSignals),
    teardownPatterns: sumBy(prod, (r) => r.asyncError.teardownPatterns),
    catchCount: sumBy(prod, (r) => r.asyncError.catchCount),
    emptyCatchCount: sumBy(prod, (r) => r.asyncError.emptyCatchCount),
  };

  const checks = [
    { name: "Test-to-prod SLOC ratio", actual: `${testToProdSlocRatio}x`, target: `>= ${targets.testToProdSlocRatioMin}x`, status: testToProdSlocRatio >= targets.testToProdSlocRatioMin ? "PASS" : "WARN" },
    { name: "Function span (median)", actual: `${fnMedian}L`, target: `<= ${targets.fnSpanMedianMax}L`, status: fnMedian <= targets.fnSpanMedianMax ? "PASS" : "WARN" },
    { name: "Function span (p90)", actual: `${fnP90}L`, target: `<= ${targets.fnSpanP90Max}L`, status: fnP90 <= targets.fnSpanP90Max ? "PASS" : "WARN" },
    { name: "Functions <= 30L", actual: `${fnLe30Pct}%`, target: `>= ${targets.fnLe30PctMin}%`, status: fnLe30Pct >= targets.fnLe30PctMin ? "PASS" : "WARN" },
    { name: "@ts-ignore density", actual: `${perKloc.tsIgnore}/KLOC`, target: `<= ${targets.tsIgnorePerKlocMax}/KLOC`, status: perKloc.tsIgnore <= targets.tsIgnorePerKlocMax ? "PASS" : "WARN" },
    { name: "as any cast density", actual: `${perKloc.castAny}/KLOC`, target: `<= ${targets.asAnyPerKlocMax}/KLOC`, status: perKloc.castAny <= targets.asAnyPerKlocMax ? "PASS" : "WARN" },
    { name: "Value : any density", actual: `${perKloc.valueAny}/KLOC`, target: `<= ${targets.valueAnyPerKlocMax}/KLOC`, status: perKloc.valueAny <= targets.valueAnyPerKlocMax ? "PASS" : "WARN" },
    { name: "as unknown as density", actual: `${perKloc.asUnknownAs}/KLOC`, target: `<= ${targets.asUnknownAsPerKlocMax}/KLOC`, status: perKloc.asUnknownAs <= targets.asUnknownAsPerKlocMax ? "PASS" : "WARN" },
    { name: "Postfix ! density", actual: `${perKloc.nonNullExpr}/KLOC`, target: `<= ${targets.nonNullExprPerKlocMax}/KLOC`, status: perKloc.nonNullExpr <= targets.nonNullExprPerKlocMax ? "PASS" : "WARN" },
    { name: "unknown : as any ratio", actual: safety.castAny === 0 ? "inf (0 castAny)" : `${perKloc.unknownToCastAnyRatio}x`, target: `>= ${targets.unknownToCastAnyRatioMin}x`, status: perKloc.unknownToCastAnyRatio >= targets.unknownToCastAnyRatioMin ? "PASS" : "WARN" },
    { name: "Named export share", actual: `${namedExportSharePct}%`, target: `>= ${targets.namedExportShareMinPct}%`, status: namedExportSharePct >= targets.namedExportShareMinPct ? "PASS" : "WARN" },
    { name: "import type share", actual: `${typeOnlyImportPct}%`, target: `>= ${targets.typeOnlyImportMinPct}% (info)`, status: typeOnlyImportPct >= targets.typeOnlyImportMinPct ? "PASS" : "INFO" },
    { name: "Export JSDoc coverage", actual: `${exportJsDocCoveragePct}%`, target: `>= ${targets.exportJsDocRecommendedPct}% (SDK target)`, status: exportJsDocCoveragePct >= targets.exportJsDocRecommendedPct ? "PASS" : "INFO" },
  ];

  const samples = {
    tsIgnore: prod.flatMap((r) => r.samples.tsIgnoreSamples).slice(0, 5),
    asAny: prod.flatMap((r) => r.samples.asAnySamples).slice(0, 5),
    doubleCast: prod.flatMap((r) => r.samples.doubleCastSamples).slice(0, 5),
    nonNull: prod.flatMap((r) => r.samples.nonNullSamples).slice(0, 5),
    emptyCatch: prod.flatMap((r) => r.samples.emptyCatchSamples).slice(0, 5),
  };

  return {
    targetDir,
    tsconfig: readTsConfigInfo(targetDir),
    files: { prodFiles: prod.length, testFiles: test.length, typeTestFiles: typeTest.length, byKind: fileCounts },
    sloc: { prodSloc, testSloc, typeTestSloc, totalTestSloc, testToProdSlocRatio },
    functions: { count: namedFns.length, medianLines: fnMedian, p90Lines: fnP90, p95Lines: fnP95, le30Pct: fnLe30Pct, longestTop5 },
    safety: { counts: safety, perKloc },
    types,
    modules: { totalImports, typeOnlyImports, typeOnlyImportPct, namedExports, defaultExports, namedExportSharePct, exportSymbolsTotal, exportSymbolsDocumented, exportJsDocCoveragePct },
    asyncError,
    checks,
    samples,
  };
}

function printHumanReport(r) {
  console.log(`TypeScript Repository Audit: ${r.targetDir}`);
  if (r.tsconfig) {
    console.log(`tsconfig (${r.tsconfig.path}): strict=${r.tsconfig.strictTrue}, noUncheckedIndexedAccess=${r.tsconfig.noUncheckedIndexedAccess}, isolatedModules=${r.tsconfig.isolatedModules}`);
  }
  console.log(
    `Files: ${r.files.prodFiles} prod, ${r.files.testFiles} test, ${r.files.typeTestFiles} type-test | ` +
    `SLOC: prod=${r.sloc.prodSloc.toLocaleString()}, test=${r.sloc.totalTestSloc.toLocaleString()} (ratio ${r.sloc.testToProdSlocRatio}x)`
  );
  console.log("");
  console.log("Benchmark Checks (vs. Zod / TanStack Query / Vue Core / RxJS corpus):");
  for (const c of r.checks) {
    console.log(`  [${c.status.padEnd(4)}] ${c.name.padEnd(26)} ${String(c.actual).padEnd(18)} (target: ${c.target})`);
  }
  console.log("");
  console.log(`Functions (${r.functions.count}): median=${r.functions.medianLines}L, p90=${r.functions.p90Lines}L, p95=${r.functions.p95Lines}L, <=30L=${r.functions.le30Pct}%`);
  console.log(
    `Type safety (/KLOC): @ts-ignore=${r.safety.perKloc.tsIgnore}, @ts-expect-error=${r.safety.perKloc.tsExpectError} (tests: ${r.safety.counts.testTsExpectError}), ` +
    `as any=${r.safety.perKloc.castAny}, : any=${r.safety.perKloc.valueAny}, generic any=${r.safety.perKloc.genericAny}, ` +
    `unknown=${r.safety.perKloc.explicitUnknown}, !=${r.safety.perKloc.nonNullExpr}`
  );
  console.log(
    `Type modeling: interface=${r.types.interfaceDecls}, type=${r.types.typeAliasDecls}, enum=${r.types.enumDecls}, ` +
    `unions=${r.types.unionTypeAliases} (disc=${r.types.discriminatedUnionDecls}), readonly=${r.types.readonlyPerKloc}/KLOC, as const=${r.types.asConstCount}`
  );
  console.log(
    `Modules & lifecycle: namedExports=${r.modules.namedExports} vs default=${r.modules.defaultExports} (${r.modules.namedExportSharePct}%), ` +
    `import type=${r.modules.typeOnlyImportPct}%, export JSDoc=${r.modules.exportJsDocCoveragePct}%, ` +
    `AbortSignal=${r.asyncError.abortSignals}, teardown=${r.asyncError.teardownPatterns}, emptyCatch=${r.asyncError.emptyCatchCount}/${r.asyncError.catchCount}`
  );

  if (r.functions.longestTop5.length > 0) {
    console.log("\nLongest Functions:");
    for (const f of r.functions.longestTop5) console.log(`  - ${String(f.spanLines).padStart(4)}L  ${f.name} (${f.file}:${f.startLine})`);
  }
  if (r.samples.tsIgnore.length > 0) {
    console.log("\nSample @ts-ignore sites:");
    for (const s of r.samples.tsIgnore) console.log(`  - ${s}`);
  }
  if (r.samples.asAny.length > 0) {
    console.log("\nSample `as any` sites:");
    for (const s of r.samples.asAny) console.log(`  - ${s}`);
  }
  if (r.samples.emptyCatch.length > 0) {
    console.log("\nSample empty `catch {}` sites:");
    for (const s of r.samples.emptyCatch) console.log(`  - ${s}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: audit-typescript.mjs [path/to/ts-repo] [--json] [--strict] [--exclude dir1,dir2]");
    process.exit(0);
  }
  try {
    const targets = loadTargets();
    const report = auditRepo(args.targetDir, targets, args.excludes);
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReport(report);
    }
    if (args.strict && report.checks.some((c) => c.status === "WARN")) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`audit-typescript error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
