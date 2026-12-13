#!/usr/bin/env node
/**
 * Zero-dependency Go repository structural & idiomatic metrics auditor.
 * Works with both Node.js and Bun. Benchmarks against ../references/metrics.json.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_EXCLUDES = new Set([".git", "vendor", "node_modules", "testdata"]);
const GENERATED_HEADER_RE = /^\/\/ Code generated .* DO NOT EDIT\./m;
const STD_CONCURRENCY_TYPES = new Set([
  "sync.Mutex",
  "sync.RWMutex",
  "sync.WaitGroup",
  "sync.Once",
  "sync.Pool",
]);

/** Load corpus targets from ../references/metrics.json if available. */
function loadBenchmarkTargets() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = resolve(here, "..", "references", "metrics.json");
    const parsed = JSON.parse(readFileSync(metricsPath, "utf8"));
    return { targets: parsed.targets || {}, corpusAggregate: parsed.aggregate || null };
  } catch {
    return { targets: {}, corpusAggregate: null };
  }
}

/** Read module path from go.mod at repoRoot, if present. */
function readModulePath(repoRoot) {
  const modPath = join(repoRoot, "go.mod");
  if (!existsSync(modPath)) return "";
  const lines = readFileSync(modPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("module ")) {
      return line.slice("module ".length).trim().replace(/^"|"$/g, "");
    }
  }
  return "";
}

function isGeneratedFileName(fileName) {
  return (
    fileName.endsWith(".pb.go") ||
    fileName.endsWith("_gen.go") ||
    fileName.startsWith("zz_generated")
  );
}

/** Check whether a Go file carries the standard generated-code header before package. */
function hasGeneratedHeader(text) {
  const pkgIdx = text.search(/^\s*package\s+/m);
  const preamble = pkgIdx >= 0 ? text.slice(0, pkgIdx) : text.slice(0, 2048);
  return GENERATED_HEADER_RE.test(preamble);
}

function isExportedIdent(name) {
  if (!name || name === "_") return false;
  const ch = name.charCodeAt(0);
  return ch >= 65 && ch <= 90;
}

function isStdlibImport(impPath) {
  const slash = impPath.indexOf("/");
  const firstSeg = slash === -1 ? impPath : impPath.slice(0, slash);
  return !firstSeg.includes(".");
}

/**
 * Lexical tokenizer for Go source code.
 * Separates comments, strings, runes, identifiers, numbers, punctuation, and newlines.
 */
function tokenizeGo(src) {
  const tokens = [];
  const len = src.length;
  let i = 0;
  let line = 1;

  while (i < len) {
    const ch = src[i];

    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      continue;
    }
    if (ch === "\n") {
      tokens.push({ type: "nl", value: "\n", line, endLine: line });
      line++;
      i++;
      continue;
    }

    // Line comment
    if (ch === "/" && src[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < len && src[i] !== "\n") i++;
      tokens.push({ type: "comment", kind: "line", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    // Block comment
    if (ch === "/" && src[i + 1] === "*") {
      const start = i;
      const startLine = line;
      i += 2;
      while (i < len && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      if (i < len) i += 2;
      tokens.push({ type: "comment", kind: "block", value: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    // Interpreted string literal
    if (ch === '"') {
      const start = i;
      const startLine = line;
      i++;
      while (i < len) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          i++;
          break;
        }
        if (src[i] === "\n") line++;
        i++;
      }
      tokens.push({ type: "string", value: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    // Raw string literal
    if (ch === "`") {
      const start = i;
      const startLine = line;
      i++;
      while (i < len && src[i] !== "`") {
        if (src[i] === "\n") line++;
        i++;
      }
      if (i < len) i++;
      tokens.push({ type: "string", value: src.slice(start, i), line: startLine, endLine: line });
      continue;
    }

    // Rune literal
    if (ch === "'") {
      const start = i;
      i++;
      while (i < len) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === "'") {
          i++;
          break;
        }
        if (src[i] === "\n") line++;
        i++;
      }
      tokens.push({ type: "rune", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    // Identifier / keyword
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      const start = i;
      i++;
      while (i < len) {
        const c = src[i];
        if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_") {
          i++;
        } else {
          break;
        }
      }
      tokens.push({ type: "ident", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    // Number literal
    if (ch >= "0" && ch <= "9") {
      const start = i;
      i++;
      while (i < len && /[0-9a-fA-FxXoObB_.eEpP+-]/.test(src[i])) {
        if ((src[i] === "+" || src[i] === "-") && !/[eEpP]/.test(src[i - 1])) break;
        i++;
      }
      tokens.push({ type: "number", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    // Multi-char operators relevant to structural analysis
    const two = src.slice(i, i + 2);
    if (two === "<-" || two === ":=") {
      tokens.push({ type: "punct", value: two, line, endLine: line });
      i += 2;
      continue;
    }

    tokens.push({ type: "punct", value: ch, line, endLine: line });
    i++;
  }

  return tokens;
}

/**
 * Strip comments and redundant newlines, tracking whether each retained token
 * has an immediately preceding Go doc comment block.
 */
function prepareCodeStream(rawTokens) {
  const code = [];
  const docFlags = [];
  let pkgHasDoc = false;
  let seenPkg = false;

  // Walk raw tokens tracking contiguous doc comments immediately before lines.
  let commentGroupEndLine = -1;
  let commentHasText = false;

  for (let i = 0; i < rawTokens.length; i++) {
    const t = rawTokens[i];
    if (t.type === "comment") {
      const text = t.value.replace(/^\/\/|^\/\*|\*\/$/g, "").trim();
      if (commentGroupEndLine === t.line || commentGroupEndLine + 1 === t.line) {
        commentGroupEndLine = t.endLine;
        if (text.length > 0) commentHasText = true;
      } else {
        commentGroupEndLine = t.endLine;
        commentHasText = text.length > 0;
      }
      continue;
    }
    if (t.type === "nl") {
      // A blank line resets a doc comment group if it occurs after the comment group.
      if (commentGroupEndLine >= 0 && t.line > commentGroupEndLine) {
        commentGroupEndLine = -1;
        commentHasText = false;
      }
      code.push(t);
      docFlags.push(false);
      continue;
    }

    const hasAdjacentDoc =
      commentHasText &&
      commentGroupEndLine >= 0 &&
      (t.line === commentGroupEndLine || t.line === commentGroupEndLine + 1);

    if (!seenPkg && t.type === "ident" && t.value === "package") {
      seenPkg = true;
      pkgHasDoc = hasAdjacentDoc;
    }

    code.push(t);
    docFlags.push(hasAdjacentDoc);
    commentGroupEndLine = -1;
    commentHasText = false;
  }

  return { code, docFlags, pkgHasDoc };
}

function skipNL(code, idx) {
  while (idx < code.length && code[idx].type === "nl") idx++;
  return idx;
}

/** Find matching closing delimiter starting at openIdx (`(`, `{`, or `[`). */
function findMatching(code, openIdx, openCh, closeCh) {
  let depth = 0;
  for (let i = openIdx; i < code.length; i++) {
    const t = code[i];
    if (t.type === "punct") {
      if (t.value === openCh) depth++;
      else if (t.value === closeCh) {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function isDelimiter(t, val) {
  return t && t.type === "punct" && t.value === val;
}

function isIdent(t, val) {
  return t && t.type === "ident" && (val === undefined || t.value === val);
}

/** Count members inside an interface { ... } block, returning null if constraint-only. */
function parseInterfaceMembers(code, openBraceIdx, closeBraceIdx) {
  let members = 0;
  let hasConstraintOps = false;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let entryHasTokens = false;

  for (let i = openBraceIdx + 1; i < closeBraceIdx; i++) {
    const t = code[i];
    if (t.type === "punct") {
      if (t.value === "(") parenDepth++;
      else if (t.value === ")" && parenDepth > 0) parenDepth--;
      else if (t.value === "[") bracketDepth++;
      else if (t.value === "]" && bracketDepth > 0) bracketDepth--;
      else if (t.value === "{") braceDepth++;
      else if (t.value === "}" && braceDepth > 0) braceDepth--;
    }

    const atTop = parenDepth === 0 && bracketDepth === 0 && braceDepth === 0;
    if (atTop && (t.type === "nl" || isDelimiter(t, ";"))) {
      if (entryHasTokens) {
        members++;
        entryHasTokens = false;
      }
      continue;
    }

    if (atTop && t.type === "punct" && (t.value === "|" || t.value === "~")) {
      hasConstraintOps = true;
    }
    if (t.type !== "nl") {
      entryHasTokens = true;
    }
  }
  if (entryHasTokens) members++;
  if (hasConstraintOps) return null;
  return members;
}

/** Inspect top-level struct fields for sync primitives (Mutex, RWMutex, WaitGroup, Once, Pool). */
function countStructSyncFields(code, openBraceIdx, closeBraceIdx, counts) {
  let depth = 0;
  for (let i = openBraceIdx + 1; i < closeBraceIdx; i++) {
    const t = code[i];
    if (t.type === "punct") {
      if (t.value === "{" || t.value === "(" || t.value === "[") depth++;
      else if ((t.value === "}" || t.value === ")" || t.value === "]") && depth > 0) depth--;
    }
    if (depth === 0 && isIdent(t, "sync") && isDelimiter(code[i + 1], ".") && code[i + 2]?.type === "ident") {
      const qualified = `sync.${code[i + 2].value}`;
      if (STD_CONCURRENCY_TYPES.has(qualified)) {
        counts[qualified] = (counts[qualified] || 0) + 1;
      }
    }
  }
}

/** Check if parameter list tokens contain context.Context. */
function paramsContainContext(code, openParenIdx, closeParenIdx) {
  for (let i = openParenIdx + 1; i + 2 <= closeParenIdx; i++) {
    if (
      isIdent(code[i], "context") &&
      isDelimiter(code[i + 1], ".") &&
      isIdent(code[i + 2], "Context")
    ) {
      return true;
    }
  }
  return false;
}

/** Determine whether a function result slice ends with `error`. */
function resultsEndWithError(code, startIdx, endIdx) {
  const sigTokens = [];
  for (let i = startIdx; i < endIdx; i++) {
    if (code[i].type !== "nl") sigTokens.push(code[i]);
  }
  if (sigTokens.length === 0) return false;
  let last = sigTokens[sigTokens.length - 1];
  if (isDelimiter(last, ")") && sigTokens.length >= 2) {
    last = sigTokens[sigTokens.length - 2];
  }
  return isIdent(last, "error");
}

/** Parse a single Go file and merge structural metrics into `state`. */
function analyzeGoFile(filePath, relPath, isTest, modulePath, state) {
  const raw = readFileSync(filePath, "utf8");
  const normalized = raw.replace(/\r\n/g, "\n");
  if (hasGeneratedHeader(normalized)) {
    state.skippedGeneratedFiles++;
    return;
  }

  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const totalLines = lines.length;
  let nonBlankLines = 0;
  for (const l of lines) {
    if (l.trim() !== "") nonBlankLines++;
  }

  state.totalGoFiles++;
  if (isTest) {
    state.testFiles++;
    state.testLines += totalLines;
    state.testNonBlankLines += nonBlankLines;
  } else {
    state.sourceFiles++;
    state.sourceLines += totalLines;
    state.sourceNonBlankLines += nonBlankLines;
  }

  const rawTokens = tokenizeGo(normalized);
  const { code, docFlags, pkgHasDoc } = prepareCodeStream(rawTokens);

  const pkgDir = dirname(relPath);
  if (!isTest) {
    if (!state.packages.has(pkgDir)) {
      state.packages.set(pkgDir, {
        files: 0,
        hasDoc: false,
        imports: new Set(),
        extImports: new Set(),
      });
    }
    const pkgEntry = state.packages.get(pkgDir);
    pkgEntry.files++;
    if (pkgHasDoc) pkgEntry.hasDoc = true;
  }

  // Scan whole code token stream for body-level concurrency/error patterns
  for (let i = 0; i < code.length; i++) {
    const t = code[i];
    if (t.type !== "ident") continue;

    if (t.value === "go") {
      if (isTest) state.goStmtsTest++;
      else state.goStmtsSource++;
    } else if (!isTest && t.value === "select") {
      state.selectStmtsSource++;
    } else if (!isTest && t.value === "chan") {
      state.chanTokensSource++;
    } else if (t.value === "panic" && !isDelimiter(code[i - 1], ".") && isDelimiter(code[i + 1], "(")) {
      if (isTest) state.panicsTest++;
      else state.panicsSource++;
    } else if (!isTest && t.value === "recover" && !isDelimiter(code[i - 1], ".") && isDelimiter(code[i + 1], "(")) {
      state.recoversSource++;
    } else if (!isTest && t.value === "atomic" && !isDelimiter(code[i - 1], ".") && isDelimiter(code[i + 1], ".")) {
      state.atomicRefsSource++;
    } else if (
      !isTest &&
      t.value === "fmt" &&
      !isDelimiter(code[i - 1], ".") &&
      isDelimiter(code[i + 1], ".") &&
      isIdent(code[i + 2], "Errorf") &&
      isDelimiter(code[i + 3], "(")
    ) {
      state.fmtErrorfCalls++;
      const arg = code[skipNL(code, i + 4)];
      if (arg && arg.type === "string" && arg.value.includes("%w")) {
        state.fmtErrorfWrappedCalls++;
      }
    } else if (
      !isTest &&
      t.value === "errors" &&
      !isDelimiter(code[i - 1], ".") &&
      isDelimiter(code[i + 1], ".") &&
      code[i + 2]?.type === "ident" &&
      isDelimiter(code[i + 3], "(")
    ) {
      const m = code[i + 2].value;
      if (m === "Is") state.errorsIsCalls++;
      else if (m === "As") state.errorsAsCalls++;
      else if (m === "New") state.errorsNewCalls++;
      else if (m === "Join") state.errorsJoinCalls++;
    }
  }

  // Walk top-level declarations (brace depth 0)
  for (let i = 0; i < code.length; i++) {
    const t = code[i];
    if (t.type !== "ident") continue;

    // Import declarations (source files only)
    if (t.value === "import") {
      let j = skipNL(code, i + 1);
      const recordImport = (strTok) => {
        if (isTest || !strTok || strTok.type !== "string") return;
        const imp = strTok.value.slice(1, -1);
        if (imp === "C") return;
        const pkgEntry = state.packages.get(pkgDir);
        pkgEntry.imports.add(imp);
        if (!isStdlibImport(imp) && !(modulePath && imp.startsWith(modulePath))) {
          pkgEntry.extImports.add(imp);
        }
      };

      if (isDelimiter(code[j], "(")) {
        const closeIdx = findMatching(code, j, "(", ")");
        if (closeIdx > j) {
          for (let k = j + 1; k < closeIdx; k++) {
            if (code[k].type === "string") recordImport(code[k]);
          }
          i = closeIdx;
        }
      } else {
        while (j < code.length && code[j].type !== "nl" && !isDelimiter(code[j], ";")) {
          if (code[j].type === "string") recordImport(code[j]);
          j++;
        }
        i = j;
      }
      continue;
    }

    // Function or method declarations
    if (t.value === "func") {
      const startLine = t.line;
      const funcHasDoc = docFlags[i];
      let j = skipNL(code, i + 1);
      let isMethod = false;
      let isPtrRecv = false;

      if (isDelimiter(code[j], "(")) {
        isMethod = true;
        const recvEnd = findMatching(code, j, "(", ")");
        if (recvEnd < 0) continue;
        for (let k = j + 1; k < recvEnd; k++) {
          if (isDelimiter(code[k], "*")) {
            isPtrRecv = true;
            break;
          }
        }
        j = skipNL(code, recvEnd + 1);
      }

      if (code[j]?.type !== "ident") continue;
      const fnName = code[j].value;
      j = skipNL(code, j + 1);

      // Optional generic type parameters
      if (isDelimiter(code[j], "[")) {
        const typeParamEnd = findMatching(code, j, "[", "]");
        if (typeParamEnd < 0) continue;
        j = skipNL(code, typeParamEnd + 1);
      }

      if (!isDelimiter(code[j], "(")) continue;
      const paramsStart = j;
      const paramsEnd = findMatching(code, paramsStart, "(", ")");
      if (paramsEnd < 0) continue;

      const hasContext = paramsContainContext(code, paramsStart, paramsEnd);

      // Locate opening '{' of body (skipping inline interface{}/struct{} in return type) or end of signature
      let k = paramsEnd + 1;
      let bodyOpen = -1;
      while (k < code.length) {
        const cur = code[k];
        if (cur.type === "nl" || isDelimiter(cur, ";")) break;
        if (isDelimiter(cur, "(")) {
          const pEnd = findMatching(code, k, "(", ")");
          if (pEnd < 0) break;
          k = pEnd + 1;
          continue;
        }
        if (isDelimiter(cur, "[")) {
          const bEnd = findMatching(code, k, "[", "]");
          if (bEnd < 0) break;
          k = bEnd + 1;
          continue;
        }
        if ((isIdent(cur, "interface") || isIdent(cur, "struct")) && isDelimiter(code[skipNL(code, k + 1)], "{")) {
          const inlineOpen = skipNL(code, k + 1);
          const inlineClose = findMatching(code, inlineOpen, "{", "}");
          if (inlineClose < 0) break;
          k = inlineClose + 1;
          continue;
        }
        if (isDelimiter(cur, "{")) {
          bodyOpen = k;
          break;
        }
        k++;
      }

      const returnsError = resultsEndWithError(code, paramsEnd + 1, bodyOpen >= 0 ? bodyOpen : k);
      let bodyClose = -1;
      if (bodyOpen >= 0) {
        bodyClose = findMatching(code, bodyOpen, "{", "}");
        if (bodyClose >= 0) {
          const fnLen = code[bodyClose].line - startLine + 1;
          if (isTest) {
            state.funcLengthsTest.push(fnLen);
          } else {
            state.funcLengthsSource.push(fnLen);
            state.longestFuncs.push({ name: fnName, file: relPath, line: startLine, lines: fnLen });
          }
        }
      }

      if (!isTest) {
        if (isMethod) {
          if (isPtrRecv) state.pointerReceiverMethods++;
          else state.valueReceiverMethods++;
        }
        if (isExportedIdent(fnName)) {
          state.exportedFuncs++;
          if (funcHasDoc) state.exportedFuncsDoc++;
        } else {
          state.unexportedFuncs++;
        }
        if (returnsError) state.funcsReturningError++;
        if (hasContext) state.contextParamFuncs++;
      }

      if (bodyClose >= 0) i = bodyClose;
      continue;
    }

    // Type declarations (single or grouped)
    if (t.value === "type" && !isTest) {
      const groupDoc = docFlags[i];
      let j = skipNL(code, i + 1);

      const handleTypeSpec = (specIdx, singleSpec) => {
        if (code[specIdx]?.type !== "ident") return specIdx;
        const typeName = code[specIdx].value;
        const typeLine = code[specIdx].line;
        const specDoc = docFlags[specIdx] || (singleSpec && groupDoc);

        if (isExportedIdent(typeName)) {
          state.exportedTypes++;
          if (specDoc) state.exportedTypesDoc++;
        } else {
          state.unexportedTypes++;
        }

        let k = specIdx + 1;
        if (isDelimiter(code[k], "[")) {
          const tpEnd = findMatching(code, k, "[", "]");
          if (tpEnd >= 0) k = tpEnd + 1;
        }
        if (isDelimiter(code[k], "=")) k++;

        if (isIdent(code[k], "interface")) {
          const bStart = skipNL(code, k + 1);
          if (isDelimiter(code[bStart], "{")) {
            const bEnd = findMatching(code, bStart, "{", "}");
            if (bEnd >= 0) {
              const members = parseInterfaceMembers(code, bStart, bEnd);
              if (members !== null && members > 0) {
                state.interfaceMethods.push(members);
                state.largestInterfaces.push({
                  name: typeName,
                  file: relPath,
                  line: typeLine,
                  methods: members,
                });
              }
              return bEnd;
            }
          }
        } else if (isIdent(code[k], "struct")) {
          const bStart = skipNL(code, k + 1);
          if (isDelimiter(code[bStart], "{")) {
            const bEnd = findMatching(code, bStart, "{", "}");
            if (bEnd >= 0) {
              countStructSyncFields(code, bStart, bEnd, state.syncCounts);
              return bEnd;
            }
          }
        }
        return k - 1;
      };

      if (isDelimiter(code[j], "(")) {
        const closeIdx = findMatching(code, j, "(", ")");
        if (closeIdx > j) {
          let k = j + 1;
          while (k < closeIdx) {
            k = skipNL(code, k);
            if (k >= closeIdx) break;
            if (code[k].type === "ident") {
              k = handleTypeSpec(k, false) + 1;
              // Skip any remaining tokens on this type spec line at depth 0
              let d = 0;
              while (k < closeIdx) {
                const tk = code[k];
                if (tk.type === "punct") {
                  if (tk.value === "(" || tk.value === "{" || tk.value === "[") d++;
                  else if ((tk.value === ")" || tk.value === "}" || tk.value === "]") && d > 0) d--;
                }
                if (d === 0 && (tk.type === "nl" || isDelimiter(tk, ";"))) break;
                k++;
              }
            } else {
              k++;
            }
          }
          i = closeIdx;
        }
      } else {
        i = handleTypeSpec(j, true);
      }
      continue;
    }

    // Const / var declarations (single or grouped)
    if ((t.value === "const" || t.value === "var") && !isTest) {
      const groupDoc = docFlags[i];
      let j = skipNL(code, i + 1);

      const recordValueSpecLine = (startIdx, endLimit, singleSpec) => {
        const lineDoc = docFlags[startIdx] || (singleSpec && groupDoc);
        let k = startIdx;
        const names = [];
        while (k < endLimit) {
          const tk = code[k];
          if (tk.type === "nl" || isDelimiter(tk, ";") || isDelimiter(tk, "=")) break;
          if (tk.type === "ident") {
            names.push(tk.value);
            if (isDelimiter(code[k + 1], ",")) {
              k += 2;
              k = skipNL(code, k);
              continue;
            }
            break;
          }
          break;
        }
        for (const n of names) {
          if (n === "_") continue;
          if (isExportedIdent(n)) {
            state.exportedVars++;
            if (lineDoc) state.exportedVarsDoc++;
          } else {
            state.unexportedVars++;
          }
        }
      };

      if (isDelimiter(code[j], "(")) {
        const closeIdx = findMatching(code, j, "(", ")");
        if (closeIdx > j) {
          let k = j + 1;
          while (k < closeIdx) {
            k = skipNL(code, k);
            if (k >= closeIdx) break;
            if (code[k].type === "ident") {
              recordValueSpecLine(k, closeIdx, false);
            }
            let d = 0;
            while (k < closeIdx) {
              const tk = code[k];
              if (tk.type === "punct") {
                if (tk.value === "(" || tk.value === "{" || tk.value === "[") d++;
                else if ((tk.value === ")" || tk.value === "}" || tk.value === "]") && d > 0) d--;
              }
              if (d === 0 && (tk.type === "nl" || isDelimiter(tk, ";"))) {
                k++;
                break;
              }
              k++;
            }
          }
          i = closeIdx;
        }
      } else {
        recordValueSpecLine(j, code.length, true);
        let d = 0;
        let k = j;
        while (k < code.length) {
          const tk = code[k];
          if (tk.type === "punct") {
            if (tk.value === "(" || tk.value === "{" || tk.value === "[") d++;
            else if ((tk.value === ")" || tk.value === "}" || tk.value === "]") && d > 0) d--;
          }
          if (d === 0 && (tk.type === "nl" || isDelimiter(tk, ";"))) break;
          k++;
        }
        i = k;
      }
      continue;
    }

    // Skip over any unexpected top-level block braces cleanly (should not normally appear)
    if (isDelimiter(t, "{")) {
      const end = findMatching(code, i, "{", "}");
      if (end > i) i = end;
    }
  }
}

function summarize(values) {
  if (values.length === 0) {
    return { count: 0, min: 0, median: 0, mean: 0, p75: 0, p90: 0, p95: 0, max: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pct = (p) => {
    if (sorted.length === 1) return sorted[0];
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    const frac = idx - lo;
    return sorted[lo] * (1 - frac) + sorted[hi] * frac;
  };
  return {
    count: sorted.length,
    min: sorted[0],
    median: round2(pct(0.5)),
    mean: round2(sum / sorted.length),
    p75: round2(pct(0.75)),
    p90: round2(pct(0.9)),
    p95: round2(pct(0.95)),
    max: sorted[sorted.length - 1],
  };
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

function pct2(num, den) {
  return den === 0 ? 0 : round2((100 * num) / den);
}

/** Walk repository collecting non-generated .go files. */
function collectGoFiles(root, excludes, files = []) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (excludes.has(entry.name)) continue;
      collectGoFiles(join(root, entry.name), excludes, files);
    } else if (entry.isFile() && extname(entry.name) === ".go") {
      if (!isGeneratedFileName(entry.name)) {
        files.push(join(root, entry.name));
      }
    }
  }
  return files;
}

function gradeUpperBound(value, targetMax, warnAbove) {
  if (targetMax === undefined) return "INFO";
  if (value <= targetMax) return "PASS";
  if (warnAbove !== undefined && value <= warnAbove) return "WARN";
  return "REVIEW";
}

function gradeLowerBound(value, targetMin, warnBelow) {
  if (targetMin === undefined) return "INFO";
  if (value >= targetMin) return "PASS";
  if (warnBelow !== undefined && value >= warnBelow) return "WARN";
  return "REVIEW";
}

/** Run audit over targetDir and return structured report. */
export function auditGoRepo(targetDir, options = {}) {
  const absRoot = resolve(targetDir);
  if (!existsSync(absRoot)) {
    throw new Error(`Target directory does not exist: ${absRoot}`);
  }
  const excludes = new Set([...DEFAULT_EXCLUDES, ...(options.excludes || [])]);
  const modulePath = readModulePath(absRoot);

  const state = {
    skippedGeneratedFiles: 0,
    totalGoFiles: 0,
    sourceFiles: 0,
    testFiles: 0,
    sourceLines: 0,
    sourceNonBlankLines: 0,
    testLines: 0,
    testNonBlankLines: 0,
    packages: new Map(),
    funcLengthsSource: [],
    funcLengthsTest: [],
    longestFuncs: [],
    interfaceMethods: [],
    largestInterfaces: [],
    exportedFuncs: 0,
    exportedFuncsDoc: 0,
    unexportedFuncs: 0,
    exportedTypes: 0,
    exportedTypesDoc: 0,
    unexportedTypes: 0,
    exportedVars: 0,
    exportedVarsDoc: 0,
    unexportedVars: 0,
    funcsReturningError: 0,
    contextParamFuncs: 0,
    pointerReceiverMethods: 0,
    valueReceiverMethods: 0,
    panicsSource: 0,
    panicsTest: 0,
    recoversSource: 0,
    fmtErrorfCalls: 0,
    fmtErrorfWrappedCalls: 0,
    errorsIsCalls: 0,
    errorsAsCalls: 0,
    errorsNewCalls: 0,
    errorsJoinCalls: 0,
    goStmtsSource: 0,
    goStmtsTest: 0,
    selectStmtsSource: 0,
    chanTokensSource: 0,
    atomicRefsSource: 0,
    syncCounts: {
      "sync.Mutex": 0,
      "sync.RWMutex": 0,
      "sync.WaitGroup": 0,
      "sync.Once": 0,
      "sync.Pool": 0,
    },
  };

  const goFiles = collectGoFiles(absRoot, excludes);
  for (const absFile of goFiles) {
    const relPath = relative(absRoot, absFile).split(sep).join("/");
    const isTest = basename(absFile).endsWith("_test.go");
    analyzeGoFile(absFile, relPath, isTest, modulePath, state);
  }

  const pkgFileCounts = [];
  const pkgUniqueImports = [];
  const pkgUniqueExtImports = [];
  let documentedPackages = 0;
  for (const pkg of state.packages.values()) {
    pkgFileCounts.push(pkg.files);
    pkgUniqueImports.push(pkg.imports.size);
    pkgUniqueExtImports.push(pkg.extImports.size);
    if (pkg.hasDoc) documentedPackages++;
  }

  const funcSummary = summarize(state.funcLengthsSource);
  const funcPctLE30 = pct2(
    state.funcLengthsSource.filter((n) => n <= 30).length,
    state.funcLengthsSource.length
  );
  const funcPctLE50 = pct2(
    state.funcLengthsSource.filter((n) => n <= 50).length,
    state.funcLengthsSource.length
  );
  const funcPctGT100 = pct2(
    state.funcLengthsSource.filter((n) => n > 100).length,
    state.funcLengthsSource.length
  );

  const ifaceSummary = summarize(state.interfaceMethods);
  const ifacePct1 = pct2(
    state.interfaceMethods.filter((n) => n === 1).length,
    state.interfaceMethods.length
  );
  const ifacePctLE3 = pct2(
    state.interfaceMethods.filter((n) => n <= 3).length,
    state.interfaceMethods.length
  );
  const ifacePctLE5 = pct2(
    state.interfaceMethods.filter((n) => n <= 5).length,
    state.interfaceMethods.length
  );

  const totalFuncs = state.exportedFuncs + state.unexportedFuncs;
  const exportedAll = state.exportedFuncs + state.exportedTypes + state.exportedVars;
  const unexportedAll = state.unexportedFuncs + state.unexportedTypes + state.unexportedVars;
  const exportedDoc = state.exportedFuncsDoc + state.exportedTypesDoc + state.exportedVarsDoc;

  const testToSourceFileRatio = state.sourceFiles ? round2(state.testFiles / state.sourceFiles) : 0;
  const testToSourceLOCRatio = state.sourceLines ? round2(state.testLines / state.sourceLines) : 0;
  const panicsPerKLOC = state.sourceLines ? round2((1000 * state.panicsSource) / state.sourceLines) : 0;
  const goStmtsPerKLOC = state.sourceLines ? round2((1000 * state.goStmtsSource) / state.sourceLines) : 0;
  const selectPerKLOC = state.sourceLines ? round2((1000 * state.selectStmtsSource) / state.sourceLines) : 0;

  const pkgImportsSummary = summarize(pkgUniqueImports);
  const pkgExtImportsSummary = summarize(pkgUniqueExtImports);
  const filesPerPkgSummary = summarize(pkgFileCounts);

  const exportedDocCoveragePct = pct2(exportedDoc, exportedAll);
  const exportedTypeDocPct = pct2(state.exportedTypesDoc, state.exportedTypes);

  const { targets } = loadBenchmarkTargets();
  const checks = [
    {
      metric: "Function length median (lines)",
      value: funcSummary.median,
      target: `<= ${targets.func_length_median_lines?.target_max ?? 15}`,
      corpus_aggregate: targets.func_length_median_lines?.corpus_aggregate ?? 10,
      status: gradeUpperBound(
        funcSummary.median,
        targets.func_length_median_lines?.target_max ?? 15,
        targets.func_length_median_lines?.warn_above ?? 25
      ),
    },
    {
      metric: "Function length p90 (lines)",
      value: funcSummary.p90,
      target: `<= ${targets.func_length_p90_lines?.target_max ?? 55}`,
      corpus_aggregate: targets.func_length_p90_lines?.corpus_aggregate ?? 52,
      status: gradeUpperBound(
        funcSummary.p90,
        targets.func_length_p90_lines?.target_max ?? 55,
        targets.func_length_p90_lines?.warn_above ?? 70
      ),
    },
    {
      metric: "Functions <= 50 lines (%)",
      value: funcPctLE50,
      target: `>= ${targets.func_pct_le_50?.target_min ?? 85}%`,
      corpus_aggregate: targets.func_pct_le_50?.corpus_aggregate ?? 89.65,
      status: gradeLowerBound(
        funcPctLE50,
        targets.func_pct_le_50?.target_min ?? 85,
        targets.func_pct_le_50?.warn_below ?? 75
      ),
    },
    {
      metric: "Functions > 100 lines (%)",
      value: funcPctGT100,
      target: `<= ${targets.func_pct_gt_100?.target_max ?? 5.5}%`,
      corpus_aggregate: targets.func_pct_gt_100?.corpus_aggregate ?? 3.82,
      status: gradeUpperBound(
        funcPctGT100,
        targets.func_pct_gt_100?.target_max ?? 5.5,
        targets.func_pct_gt_100?.warn_above ?? 10
      ),
    },
    {
      metric: "Interface methods median",
      value: ifaceSummary.median,
      target: `<= ${targets.interface_methods_median?.target_max ?? 3}`,
      corpus_aggregate: targets.interface_methods_median?.corpus_aggregate ?? 2,
      status:
        ifaceSummary.count === 0
          ? "INFO"
          : gradeUpperBound(
              ifaceSummary.median,
              targets.interface_methods_median?.target_max ?? 3,
              targets.interface_methods_median?.warn_above ?? 5
            ),
    },
    {
      metric: "Interfaces <= 3 methods (%)",
      value: ifacePctLE3,
      target: `>= ${targets.interface_pct_le_3_methods?.target_min ?? 70}%`,
      corpus_aggregate: targets.interface_pct_le_3_methods?.corpus_aggregate ?? 80.27,
      status:
        ifaceSummary.count === 0
          ? "INFO"
          : gradeLowerBound(
              ifacePctLE3,
              targets.interface_pct_le_3_methods?.target_min ?? 70,
              targets.interface_pct_le_3_methods?.warn_below ?? 55
            ),
    },
    {
      metric: "Test-to-source LOC ratio",
      value: testToSourceLOCRatio,
      target: `>= ${targets.test_to_source_loc_ratio?.target_min ?? 0.7}`,
      corpus_aggregate: targets.test_to_source_loc_ratio?.corpus_aggregate ?? 1.59,
      status: gradeLowerBound(
        testToSourceLOCRatio,
        targets.test_to_source_loc_ratio?.target_min ?? 0.7,
        targets.test_to_source_loc_ratio?.warn_below ?? 0.4
      ),
    },
    {
      metric: "Panic density (per KLOC source)",
      value: panicsPerKLOC,
      target: `<= ${targets.panics_per_kloc_source?.target_max ?? 1.5}`,
      corpus_aggregate: targets.panics_per_kloc_source?.corpus_aggregate ?? 0.8,
      status: gradeUpperBound(
        panicsPerKLOC,
        targets.panics_per_kloc_source?.target_max ?? 1.5,
        targets.panics_per_kloc_source?.warn_above ?? 3.0
      ),
    },
    {
      metric: "Exported type doc coverage (%)",
      value: exportedTypeDocPct,
      target: `>= ${targets.exported_type_doc_pct?.target_min ?? 80}%`,
      corpus_aggregate: targets.exported_type_doc_pct?.corpus_aggregate ?? 85.14,
      status:
        state.exportedTypes === 0
          ? "INFO"
          : gradeLowerBound(
              exportedTypeDocPct,
              targets.exported_type_doc_pct?.target_min ?? 80,
              targets.exported_type_doc_pct?.warn_below ?? 60
            ),
    },
    {
      metric: "Exported symbol doc coverage (%)",
      value: exportedDocCoveragePct,
      target: `>= ${targets.exported_doc_coverage_pct?.target_min ?? 65}%`,
      corpus_aggregate: targets.exported_doc_coverage_pct?.corpus_aggregate ?? 67.75,
      status:
        exportedAll === 0
          ? "INFO"
          : gradeLowerBound(
              exportedDocCoveragePct,
              targets.exported_doc_coverage_pct?.target_min ?? 65,
              targets.exported_doc_coverage_pct?.warn_below ?? 45
            ),
    },
    {
      metric: "External imports p90 per package",
      value: pkgExtImportsSummary.p90,
      target: `<= ${targets.pkg_unique_ext_imports_p90?.target_max ?? 12}`,
      corpus_aggregate: targets.pkg_unique_ext_imports_p90?.corpus_aggregate ?? 11,
      status: gradeUpperBound(
        pkgExtImportsSummary.p90,
        targets.pkg_unique_ext_imports_p90?.target_max ?? 12,
        targets.pkg_unique_ext_imports_p90?.warn_above ?? 20
      ),
    },
  ];

  if (state.totalGoFiles === 0 && state.skippedGeneratedFiles === 0) {
    throw new Error(`No .go files found under ${absRoot}; nothing was audited. Check the path and --exclude.`);
  }
  state.longestFuncs.sort((a, b) => b.lines - a.lines);
  state.largestInterfaces.sort((a, b) => b.methods - a.methods);

  return {
    target: absRoot,
    module_path: modulePath || "(none)",
    files: {
      total_go_files: state.totalGoFiles,
      skipped_generated_files: state.skippedGeneratedFiles,
      source_files: state.sourceFiles,
      test_files: state.testFiles,
      test_to_source_file_ratio: testToSourceFileRatio,
      source_lines: state.sourceLines,
      source_non_blank_lines: state.sourceNonBlankLines,
      test_lines: state.testLines,
      test_non_blank_lines: state.testNonBlankLines,
      test_to_source_loc_ratio: testToSourceLOCRatio,
    },
    packages: {
      count: state.packages.size,
      documented_packages: documentedPackages,
      package_doc_coverage_pct: pct2(documentedPackages, state.packages.size),
      files_per_package: filesPerPkgSummary,
      unique_imports_per_package: pkgImportsSummary,
      unique_external_imports_per_package: pkgExtImportsSummary,
    },
    functions: {
      source: funcSummary,
      pct_le_30: funcPctLE30,
      pct_le_50: funcPctLE50,
      pct_gt_100: funcPctGT100,
      test: summarize(state.funcLengthsTest),
      funcs_returning_error: state.funcsReturningError,
      funcs_returning_error_pct: pct2(state.funcsReturningError, totalFuncs),
      context_param_funcs: state.contextParamFuncs,
      context_param_funcs_pct: pct2(state.contextParamFuncs, totalFuncs),
      pointer_receiver_methods: state.pointerReceiverMethods,
      value_receiver_methods: state.valueReceiverMethods,
      pointer_receiver_pct: pct2(
        state.pointerReceiverMethods,
        state.pointerReceiverMethods + state.valueReceiverMethods
      ),
      top_longest: state.longestFuncs.slice(0, 5),
    },
    interfaces: {
      non_empty_count: ifaceSummary.count,
      methods: ifaceSummary,
      pct_1_method: ifacePct1,
      pct_le_3_methods: ifacePctLE3,
      pct_le_5_methods: ifacePctLE5,
      largest: state.largestInterfaces.slice(0, 5),
    },
    symbols: {
      exported_all: exportedAll,
      unexported_all: unexportedAll,
      exported_symbol_ratio_pct: pct2(exportedAll, exportedAll + unexportedAll),
      exported_doc_coverage_pct: exportedDocCoveragePct,
      exported_func_doc_pct: pct2(state.exportedFuncsDoc, state.exportedFuncs),
      exported_type_doc_pct: exportedTypeDocPct,
      exported_var_const_doc_pct: pct2(state.exportedVarsDoc, state.exportedVars),
    },
    errors: {
      panics_source: state.panicsSource,
      panics_test: state.panicsTest,
      panics_per_kloc_source: panicsPerKLOC,
      recovers_source: state.recoversSource,
      fmt_errorf_calls: state.fmtErrorfCalls,
      fmt_errorf_wrapped_calls: state.fmtErrorfWrappedCalls,
      errors_is_calls: state.errorsIsCalls,
      errors_as_calls: state.errorsAsCalls,
      errors_new_calls: state.errorsNewCalls,
      errors_join_calls: state.errorsJoinCalls,
    },
    concurrency: {
      go_stmts_source: state.goStmtsSource,
      go_stmts_per_kloc_source: goStmtsPerKLOC,
      go_stmts_test: state.goStmtsTest,
      select_stmts_source: state.selectStmtsSource,
      select_stmts_per_kloc_source: selectPerKLOC,
      chan_tokens_source: state.chanTokensSource,
      atomic_refs_source: state.atomicRefsSource,
      sync_fields: state.syncCounts,
    },
    benchmark_checks: checks,
  };
}

function formatTextReport(r) {
  const lines = [];
  lines.push(`Go Idiomatic Audit: ${r.target}`);
  lines.push(`Module: ${r.module_path}`);
  lines.push(
    `Files: ${r.files.source_files} source (${r.files.source_lines.toLocaleString()} LOC), ` +
      `${r.files.test_files} test (${r.files.test_lines.toLocaleString()} LOC), ` +
      `skipped ${r.files.skipped_generated_files} generated`
  );
  lines.push(
    `Ratios: test/src files=${r.files.test_to_source_file_ratio}, test/src LOC=${r.files.test_to_source_loc_ratio}`
  );
  lines.push(
    `Packages: ${r.packages.count} (files/pkg median=${r.packages.files_per_package.median}, ` +
      `p90=${r.packages.files_per_package.p90}; unique imports p90=${r.packages.unique_imports_per_package.p90}, ` +
      `ext p90=${r.packages.unique_external_imports_per_package.p90})`
  );
  lines.push(
    `Functions (${r.functions.source.count}): median=${r.functions.source.median}L, ` +
      `mean=${r.functions.source.mean}L, p90=${r.functions.source.p90}L, p95=${r.functions.source.p95}L, ` +
      `<=50L=${r.functions.pct_le_50}%, >100L=${r.functions.pct_gt_100}%`
  );
  lines.push(
    `Interfaces (${r.interfaces.non_empty_count}): median=${r.interfaces.methods.median}, ` +
      `mean=${r.interfaces.methods.mean}, p90=${r.interfaces.methods.p90}, ` +
      `1-method=${r.interfaces.pct_1_method}%, <=3=${r.interfaces.pct_le_3_methods}%`
  );
  lines.push(
    `Symbols & Docs: exported=${r.symbols.exported_symbol_ratio_pct}% of symbols; ` +
      `doc coverage all=${r.symbols.exported_doc_coverage_pct}% (types=${r.symbols.exported_type_doc_pct}%, ` +
      `funcs=${r.symbols.exported_func_doc_pct}%)`
  );
  lines.push(
    `Errors: returning error=${r.functions.funcs_returning_error_pct}%, ` +
      `panics=${r.errors.panics_source} (${r.errors.panics_per_kloc_source}/KLOC), ` +
      `fmt.Errorf=%w ${r.errors.fmt_errorf_wrapped_calls}/${r.errors.fmt_errorf_calls}`
  );
  lines.push(
    `Concurrency (source): go=${r.concurrency.go_stmts_source} (${r.concurrency.go_stmts_per_kloc_source}/KLOC), ` +
      `select=${r.concurrency.select_stmts_source}, atomic=${r.concurrency.atomic_refs_source}, ` +
      `Mutex=${r.concurrency.sync_fields["sync.Mutex"]}, RWMutex=${r.concurrency.sync_fields["sync.RWMutex"]}, ` +
      `Pool=${r.concurrency.sync_fields["sync.Pool"]}`
  );

  lines.push("");
  lines.push("Benchmark Checks (vs 4-repo pre-AI corpus):");
  for (const c of r.benchmark_checks) {
    lines.push(
      `  [${c.status.padEnd(6)}] ${c.metric}: ${c.value} (target ${c.target}, corpus ${c.corpus_aggregate})`
    );
  }

  if (r.functions.top_longest.length > 0) {
    lines.push("");
    lines.push("Longest Source Functions:");
    for (const f of r.functions.top_longest) {
      lines.push(`  - ${f.lines}L  ${f.name} (${f.file}:${f.line})`);
    }
  }
  if (r.interfaces.largest.length > 0) {
    lines.push("");
    lines.push("Largest Named Interfaces:");
    for (const iface of r.interfaces.largest) {
      lines.push(`  - ${iface.methods} methods  ${iface.name} (${iface.file}:${iface.line})`);
    }
  }
  return lines.join("\n");
}

function parseCliArgs(argv) {
  let target = ".";
  let json = false;
  let help = false;
  const excludes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") json = true;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg === "--exclude" && argv[i + 1]) {
      for (const item of argv[++i].split(",")) {
        if (item.trim()) excludes.push(item.trim());
      }
    } else if (!arg.startsWith("-")) {
      target = arg;
    }
  }
  return { target, json, help, excludes };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log("Usage: audit-go.mjs [path] [--json] [--exclude dir1,dir2]");
    process.exit(0);
  }
  try {
    const report = auditGoRepo(args.target, { excludes: args.excludes });
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(formatTextReport(report));
    }
  } catch (err) {
    console.error(`audit-go error: ${err.message}`);
    process.exit(1);
  }
}
