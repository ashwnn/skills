#!/usr/bin/env node
/**
 * Zero-dependency PHP repository auditor calibrated against empirical benchmarks
 * from PHPUnit, PHPStan, Symfony, and Laravel.
 *
 * Works identically under `bun` and `node`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DEFAULT_METRICS_PATH = resolve(__dirname, "..", "references", "metrics.json");

const SKIP_DIRS = new Set([
  ".git",
  "vendor",
  "node_modules",
  "var",
  "storage",
  "bootstrap/cache",
  ".phpunit.cache",
  ".idea",
  ".vscode",
]);

const SUPERGLOBALS = new Set([
  "$_GET",
  "$_POST",
  "$_REQUEST",
  "$_SERVER",
  "$_SESSION",
  "$_COOKIE",
  "$_ENV",
  "$_FILES",
  "$GLOBALS",
]);

const BUILTIN_TYPES = new Set([
  "int",
  "float",
  "string",
  "bool",
  "array",
  "object",
  "callable",
  "iterable",
  "mixed",
  "void",
  "never",
  "null",
  "false",
  "true",
  "self",
  "static",
  "parent",
]);

function printHelp() {
  console.log(`Usage: audit-php.mjs [target-path] [options]

Audits a PHP repository against empirical benchmarks from pre-AI OSS
references (PHPUnit, PHPStan, Symfony, Laravel).

Options:
  --json              Emit machine-readable JSON output
  --strict            Exit with code 1 when any FLAG threshold fails
  --top <n>           Max outlier items per section (default: 5)
  --thresholds <path> Path to custom metrics.json thresholds file
  -h, --help          Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    target: ".",
    json: false,
    strict: false,
    top: 5,
    thresholds: DEFAULT_METRICS_PATH,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") opts.json = true;
    else if (a === "--strict") opts.strict = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--top" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n >= 0) opts.top = Math.floor(n);
    } else if (a === "--thresholds" && argv[i + 1]) {
      opts.thresholds = resolve(argv[++i]);
    } else if (!a.startsWith("-")) {
      opts.target = a;
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return opts;
}

function toPosix(p) {
  return p.split(sep).join("/");
}

function loadComposerHints(rootDir) {
  const composerPath = join(rootDir, "composer.json");
  const prodPrefixes = [];
  const devPrefixes = [];
  if (!existsSync(composerPath)) {
    return { prodPrefixes, devPrefixes };
  }
  try {
    const data = JSON.parse(readFileSync(composerPath, "utf8"));
    const collect = (section, out) => {
      if (!section || typeof section !== "object") return;
      for (const key of ["psr-4", "psr-0"]) {
        const map = section[key];
        if (map && typeof map === "object") {
          for (const v of Object.values(map)) {
            const list = Array.isArray(v) ? v : [v];
            for (const p of list) {
              if (typeof p === "string" && p.trim()) {
                out.push(p.replace(/^\.\//, "").replace(/\/+$/, "") + "/");
              }
            }
          }
        }
      }
      for (const key of ["classmap", "files"]) {
        const arr = section[key];
        if (Array.isArray(arr)) {
          for (const p of arr) {
            if (typeof p === "string" && p.trim()) {
              out.push(p.replace(/^\.\//, "").replace(/\/+$/, ""));
            }
          }
        }
      }
    };
    collect(data.autoload, prodPrefixes);
    collect(data["autoload-dev"], devPrefixes);
  } catch {
    // Ignore malformed composer.json and rely on path heuristics.
  }
  return { prodPrefixes, devPrefixes };
}

function walkRepo(rootDir) {
  const phpFiles = [];
  let phptCount = 0;

  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      if (SKIP_DIRS.has(entry.name)) continue;
      const full = join(dir, entry.name);
      const rel = toPosix(relative(rootDir, full));
      if (SKIP_DIRS.has(rel)) continue;
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        if (entry.name.endsWith(".php")) phpFiles.push({ full, rel });
        else if (entry.name.endsWith(".phpt")) phptCount++;
      }
    }
  }

  walk(rootDir);
  return { phpFiles, phptCount };
}

function matchesPrefix(relPosix, prefixes) {
  return prefixes.some((p) => (p.endsWith("/") ? relPosix.startsWith(p) : relPosix === p || relPosix.startsWith(p + "/")));
}

function classifyFile(relPosix, hints) {
  if (relPosix.endsWith(".blade.php") || relPosix.endsWith(".html.php") || relPosix.endsWith(".phtml")) {
    return "other";
  }
  if (/\/(Resources\/views|resources\/views|Resources\/config)\//i.test("/" + relPosix)) {
    return "other";
  }
  if (/\/Resources\/data\//i.test("/" + relPosix)) {
    return "generated";
  }
  if (/^(e2e|turbo-ext|stubs|build|compiler|apigen|changelog-generator|issue-bot|tools|config|config-stubs|bin|types|docs|examples|samples)\//.test(relPosix)) {
    return "other";
  }
  if (/^tests\/bench\//.test(relPosix)) {
    return "other";
  }
  if (/RegexParser\.php$/.test(relPosix)) {
    return "generated";
  }

  const inTests = /(^|\/)(tests?|Tests)(\/|$)/.test(relPosix);
  if (inTests) {
    if (/\/(_files|Fixtures?|fixtures?|data|nsrt|notAutoloaded|traits|tmp)\//i.test("/" + relPosix)) {
      return "fixture";
    }
    if (/(Test|TestCase)\.php$/.test(relPosix)) {
      return "testCase";
    }
    return "testHelper";
  }

  if (/(Test|TestCase)\.php$/.test(relPosix) && !/^src\//.test(relPosix)) {
    return "testCase";
  }

  if (/^(src|app|lib|packages|modules)\//.test(relPosix) || matchesPrefix(relPosix, hints.prodPrefixes)) {
    return "production";
  }

  if (matchesPrefix(relPosix, hints.devPrefixes)) {
    return "testHelper";
  }

  // Single-directory library roots containing top-level PHP source files
  if (!relPosix.includes("/") && !/^\./.test(relPosix) && !/(rector|pint|\.php-cs-fixer|preload|tally|phpstan-baseline)/i.test(relPosix)) {
    return "production";
  }

  return "other";
}

function isGeneratedSource(source) {
  const head = source.slice(0, 900);
  return /(@generated|automatically generated|do not edit|this file is generated|Generated by phplrt)/i.test(head);
}

function isIdentStart(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95 || code >= 128;
}

function isIdentCont(ch) {
  const code = ch.charCodeAt(0);
  return isIdentStart(ch) || (code >= 48 && code <= 57);
}

/**
 * Full PHP lexer tracking line numbers, comments, docblocks, attributes, strings,
 * heredocs/nowdocs, double-quoted interpolation, and lineHasCode flags.
 */
function tokenizePhp(src) {
  const tokens = [];
  const n = src.length;
  const totalLines = src.split("\n").length;
  const lineHasCode = new Uint8Array(totalLines + 2);
  let i = 0;
  let line = 1;
  let inPhp = false;

  const markCodeLine = (ln) => {
    if (ln >= 1 && ln <= totalLines) lineHasCode[ln] = 1;
  };

  while (i < n) {
    if (!inPhp) {
      const idx = src.indexOf("<?", i);
      if (idx === -1) {
        for (let k = i; k < n; k++) if (src[k] === "\n") line++;
        break;
      }
      for (let k = i; k < idx; k++) if (src[k] === "\n") line++;
      i = idx;
      if (src.slice(i, i + 5).toLowerCase() === "<?php" && !isIdentCont(src[i + 5] || "")) {
        inPhp = true;
        markCodeLine(line);
        i += 5;
        continue;
      }
      if (src.slice(i, i + 3) === "<?=") {
        inPhp = true;
        markCodeLine(line);
        tokens.push({ type: "echo_open", value: "<?=", line, endLine: line });
        i += 3;
        continue;
      }
      i += 2;
      continue;
    }

    const ch = src[i];

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      if (ch === "\n") line++;
      i++;
      continue;
    }

    if (ch === "?" && src[i + 1] === ">") {
      markCodeLine(line);
      inPhp = false;
      i += 2;
      continue;
    }

    if ((ch === "/" && src[i + 1] === "/") || (ch === "#" && src[i + 1] !== "[")) {
      while (i < n && src[i] !== "\n") {
        if (src[i] === "?" && src[i + 1] === ">") break;
        i++;
      }
      continue;
    }

    if (ch === "/" && src[i + 1] === "*") {
      const startLine = line;
      const start = i;
      const isDoc = src[i + 2] === "*" && src[i + 3] !== "/" && src[i + 3] !== "*";
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      if (i < n) i += 2;
      if (isDoc) {
        tokens.push({
          type: "docblock",
          value: src.slice(start, i),
          line: startLine,
          endLine: line,
        });
      }
      continue;
    }

    if (ch === "#" && src[i + 1] === "[") {
      const startLine = line;
      markCodeLine(line);
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        const c = src[i];
        if (c === "\n") {
          line++;
          i++;
          markCodeLine(line);
        } else if (c === "'" || c === '"') {
          const q = c;
          i++;
          while (i < n && src[i] !== q) {
            if (src[i] === "\\") i += 2;
            else {
              if (src[i] === "\n") line++;
              i++;
            }
          }
          if (i < n) i++;
        } else if (c === "/" && src[i + 1] === "/") {
          while (i < n && src[i] !== "\n") i++;
        } else if (c === "/" && src[i + 1] === "*") {
          i += 2;
          while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
            if (src[i] === "\n") line++;
            i++;
          }
          if (i < n) i += 2;
        } else if (c === "[") {
          depth++;
          i++;
        } else if (c === "]") {
          depth--;
          i++;
        } else {
          i++;
        }
      }
      tokens.push({ type: "attr", value: "#[...]", line: startLine, endLine: line });
      continue;
    }

    if (ch === "<" && src[i + 1] === "<" && src[i + 2] === "<") {
      let j = i + 3;
      while (j < n && (src[j] === " " || src[j] === "\t")) j++;
      let quote = "";
      if (src[j] === "'" || src[j] === '"') {
        quote = src[j];
        j++;
      }
      const idStart = j;
      if (j < n && isIdentStart(src[j])) {
        while (j < n && isIdentCont(src[j])) j++;
        const label = src.slice(idStart, j);
        if (quote && src[j] === quote) j++;
        while (j < n && (src[j] === " " || src[j] === "\t" || src[j] === "\r")) j++;
        if (src[j] === "\n") {
          const startLine = line;
          markCodeLine(line);
          i = j + 1;
          line++;
          while (i < n) {
            const lineStart = i;
            let eol = src.indexOf("\n", i);
            if (eol === -1) eol = n;
            const rawLine = src.slice(lineStart, eol).replace(/\r$/, "");
            const trimmed = rawLine.replace(/^[ \t]+/, "");
            if (
              trimmed.startsWith(label) &&
              (trimmed.length === label.length || !isIdentCont(trimmed[label.length]))
            ) {
              markCodeLine(line);
              i = lineStart + (rawLine.length - trimmed.length) + label.length;
              break;
            }
            if (rawLine.trim().length > 0) markCodeLine(line);
            i = eol + 1;
            if (eol < n) line++;
          }
          tokens.push({ type: "str", value: "<<<" + label, line: startLine, endLine: line });
          continue;
        }
      }
    }

    if (ch === "'") {
      const startLine = line;
      markCodeLine(line);
      i++;
      while (i < n) {
        const c = src[i];
        if (c === "\\") {
          if (src[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (c === "'") {
          i++;
          break;
        }
        if (c === "\n") {
          line++;
          markCodeLine(line);
        }
        i++;
      }
      tokens.push({ type: "str", value: "''", line: startLine, endLine: line });
      continue;
    }

    if (ch === '"') {
      const startLine = line;
      markCodeLine(line);
      i++;
      let interp = 0;
      while (i < n) {
        const c = src[i];
        if (c === "\\") {
          if (src[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (interp > 0) {
          if (c === "{") interp++;
          else if (c === "}") interp--;
          else if (c === "\n") {
            line++;
            markCodeLine(line);
          }
          i++;
          continue;
        }
        if ((c === "{" && src[i + 1] === "$") || (c === "$" && src[i + 1] === "{")) {
          interp = 1;
          i += 2;
          continue;
        }
        if (c === '"') {
          i++;
          break;
        }
        if (c === "\n") {
          line++;
          markCodeLine(line);
        }
        i++;
      }
      tokens.push({ type: "str", value: '""', line: startLine, endLine: line });
      continue;
    }

    if (ch === "`") {
      const startLine = line;
      markCodeLine(line);
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === "`") {
          i++;
          break;
        }
        if (src[i] === "\n") line++;
        i++;
      }
      tokens.push({ type: "backtick", value: "``", line: startLine, endLine: line });
      continue;
    }

    markCodeLine(line);

    if (ch === "$" && i + 1 < n && isIdentStart(src[i + 1])) {
      const start = i;
      i += 2;
      while (i < n && isIdentCont(src[i])) i++;
      tokens.push({ type: "var", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    if (isIdentStart(ch)) {
      const start = i;
      i++;
      while (i < n && isIdentCont(src[i])) i++;
      const val = src.slice(start, i);
      tokens.push({ type: "ident", value: val, lower: val.toLowerCase(), line, endLine: line });
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      const start = i;
      while (i < n && (isIdentCont(src[i]) || src[i] === ".")) i++;
      tokens.push({ type: "num", value: src.slice(start, i), line, endLine: line });
      continue;
    }

    const two = src.slice(i, i + 2);
    const three = src.slice(i, i + 3);
    if (three === "?->" || three === "..." || three === "===" || three === "!==" || three === "<=>") {
      tokens.push({ type: "op", value: three, line, endLine: line });
      i += 3;
      continue;
    }
    if (two === "::" || two === "->" || two === "=>" || two === "??" || two === "==" || two === "!=") {
      tokens.push({ type: "op", value: two, line, endLine: line });
      i += 2;
      continue;
    }

    tokens.push({ type: "punct", value: ch, line, endLine: line });
    i++;
  }

  return { tokens, totalLines, lineHasCode };
}

function parseParams(tokens, openIdx, closeIdx) {
  const params = [];
  let i = openIdx + 1;
  while (i < closeIdx) {
    let depth = 0;
    const paramToks = [];
    while (i < closeIdx) {
      const t = tokens[i];
      if (t.value === "(" || t.value === "[" || t.value === "{") depth++;
      else if (t.value === ")" || t.value === "]" || t.value === "}") depth--;
      else if (t.value === "," && depth === 0) {
        i++;
        break;
      }
      if (t.type !== "docblock" && t.type !== "attr") {
        paramToks.push(t);
      }
      i++;
    }
    if (paramToks.length === 0) continue;

    let varIdx = -1;
    let pDepth = 0;
    for (let k = 0; k < paramToks.length; k++) {
      const t = paramToks[k];
      if (t.value === "(" || t.value === "[") pDepth++;
      else if (t.value === ")" || t.value === "]") pDepth--;
      else if (pDepth === 0 && t.value === "=") break;
      else if (pDepth === 0 && t.type === "var") {
        varIdx = k;
      }
    }
    if (varIdx === -1) continue;

    let isPromoted = false;
    let isReadonly = false;
    const typeToks = [];
    for (let k = 0; k < varIdx; k++) {
      const t = paramToks[k];
      if (t.type === "ident" && (t.lower === "public" || t.lower === "protected" || t.lower === "private")) {
        isPromoted = true;
        if (paramToks[k + 1]?.value === "(") k += 3;
        continue;
      }
      if (t.type === "ident" && t.lower === "readonly") {
        isPromoted = true;
        isReadonly = true;
        continue;
      }
      if (t.value === "..." || t.value === "&") continue;
      typeToks.push(t);
    }

    const hasType = typeToks.length > 0;
    const hasClassType = typeToks.some((t) => t.type === "ident" && !BUILTIN_TYPES.has(t.lower));
    params.push({
      name: paramToks[varIdx].value,
      hasType,
      hasClassType,
      isPromoted,
      isReadonly,
    });
  }
  return params;
}

function classifyCatchTypes(typeStr, imports, currentNs) {
  const parts = typeStr.split("|").map((s) => s.trim()).filter(Boolean);
  let hasGlobalCatchAll = false;
  for (const part of parts) {
    const clean = part.replace(/^\?/, "");
    if (clean === "\\Throwable" || clean === "\\Exception") {
      hasGlobalCatchAll = true;
      continue;
    }
    if (clean.startsWith("\\")) continue;
    const base = clean.split("\\")[0];
    if (imports.has(base)) {
      const fqcn = imports.get(base);
      if (fqcn === "Throwable" || fqcn === "Exception" || fqcn === "\\Throwable" || fqcn === "\\Exception") {
        hasGlobalCatchAll = true;
      }
    } else if (!currentNs && (clean === "Throwable" || clean === "Exception")) {
      hasGlobalCatchAll = true;
    }
  }
  return { hasGlobalCatchAll, isMulti: parts.length > 1 };
}

function analyzePhpFile(source, relPosix) {
  const { tokens, totalLines, lineHasCode } = tokenizePhp(source);
  let fileSloc = 0;
  for (let ln = 1; ln <= totalLines; ln++) {
    if (lineHasCode[ln]) fileSloc++;
  }

  let hasStrictTypes = false;
  const namespaces = [];
  let currentNs = "";
  const imports = new Map();

  const types = [];
  const methods = [];
  const interfaceMethods = [];
  const properties = [];
  const catches = [];
  const flags = {
    eval: [],
    extract: [],
    global: [],
    superglobals: [],
    errorSuppression: [],
    backticks: [],
    throws: 0,
    traitUses: 0,
  };
  const docStats = {
    totalDocblocks: 0,
    withTemplate: 0,
    withGenericRelation: 0,
    withPhpstanOrPsalmTag: 0,
    withRichShape: 0,
  };

  const scopeStack = [];
  let pendingDoc = null;
  let pendingAttrs = [];
  let pendingModifiers = [];

  const currentScope = () => (scopeStack.length ? scopeStack[scopeStack.length - 1] : null);
  const inTypeBody = () => {
    const s = currentScope();
    return s && (s.kind === "class" || s.kind === "interface" || s.kind === "trait" || s.kind === "enum" || s.kind === "anon_class");
  };
  const inNamedTypeBody = () => {
    const s = currentScope();
    return s && (s.kind === "class" || s.kind === "interface" || s.kind === "trait" || s.kind === "enum");
  };
  const clearStmtPending = () => {
    pendingDoc = null;
    pendingAttrs = [];
    pendingModifiers = [];
  };

  const n = tokens.length;
  for (let i = 0; i < n; i++) {
    const t = tokens[i];
    const prev = i > 0 ? tokens[i - 1] : null;
    const next = i + 1 < n ? tokens[i + 1] : null;

    if (t.type === "docblock") {
      pendingDoc = t;
      docStats.totalDocblocks++;
      if (/@template(?:-covariant|-contravariant)?\b/.test(t.value)) docStats.withTemplate++;
      if (/@(?:implements|extends|use)\b/.test(t.value)) docStats.withGenericRelation++;
      if (/@(?:phpstan|psalm)-/.test(t.value)) docStats.withPhpstanOrPsalmTag++;
      if (/(?:list<|non-empty-string|non-empty-array|positive-int|class-string|callable\(|array<)/.test(t.value)) {
        docStats.withRichShape++;
      }
      continue;
    }

    if (t.type === "attr") {
      pendingAttrs.push(t);
      continue;
    }

    if (t.type === "punct" && t.value === "@") flags.errorSuppression.push(t.line);
    if (t.type === "backtick") flags.backticks.push(t.line);
    if (t.type === "var" && SUPERGLOBALS.has(t.value)) flags.superglobals.push({ name: t.value, line: t.line });
    if (t.type === "ident") {
      const isCall =
        next?.value === "(" &&
        prev?.value !== "->" &&
        prev?.value !== "?->" &&
        prev?.value !== "::" &&
        prev?.lower !== "function" &&
        prev?.lower !== "const";
      if (t.lower === "eval" && isCall) flags.eval.push(t.line);
      if (t.lower === "extract" && isCall) flags.extract.push(t.line);
      if (t.lower === "global" && next?.type === "var") flags.global.push(t.line);
      if (t.lower === "throw") flags.throws++;
    }

    if (t.type === "ident" && t.lower === "declare" && next?.value === "(") {
      let j = i + 2;
      let matched = false;
      while (j < n && tokens[j].value !== ")") {
        if (tokens[j].type === "ident" && tokens[j].lower === "strict_types" && tokens[j + 1]?.value === "=") {
          if (tokens[j + 2]?.value === "1") hasStrictTypes = true;
          matched = true;
        }
        j++;
      }
      if (matched) {
        clearStmtPending();
        i = j;
        continue;
      }
    }

    if (!currentScope() && t.type === "ident" && t.lower === "namespace" && prev?.value !== "\\") {
      let j = i + 1;
      const parts = [];
      while (j < n && tokens[j].value !== ";" && tokens[j].value !== "{") {
        if (tokens[j].type === "ident" || tokens[j].value === "\\") parts.push(tokens[j].value);
        j++;
      }
      const ns = parts.join("");
      namespaces.push(ns);
      currentNs = ns;
      clearStmtPending();
      if (tokens[j]?.value === "{") {
        scopeStack.push({ kind: "ns", startLine: t.line });
      }
      i = j;
      continue;
    }

    const sc = currentScope();
    if ((!sc || sc.kind === "ns") && t.type === "ident" && t.lower === "use" && prev?.value !== "->" && prev?.value !== "::") {
      let j = i + 1;
      let kind = "class";
      if (tokens[j]?.type === "ident" && (tokens[j].lower === "function" || tokens[j].lower === "const")) {
        kind = tokens[j].lower;
        j++;
      }
      if (kind === "class") {
        let prefix = "";
        let curParts = [];
        let alias = null;
        let inGroup = false;
        let sawAs = false;
        while (j < n && tokens[j].value !== ";") {
          const tk = tokens[j];
          if (tk.value === "{") {
            prefix = curParts.join("");
            curParts = [];
            inGroup = true;
          } else if (tk.value === "}" || tk.value === ",") {
            const full = (inGroup ? prefix : "") + curParts.join("");
            if (full) {
              const shortName = alias || full.split("\\").pop();
              imports.set(shortName, full.replace(/^\\/, ""));
            }
            curParts = [];
            alias = null;
            sawAs = false;
            if (tk.value === "}") inGroup = false;
          } else if (tk.type === "ident" && tk.lower === "as") {
            sawAs = true;
          } else if (tk.type === "ident" || tk.value === "\\") {
            if (sawAs) alias = tk.value;
            else curParts.push(tk.value);
          }
          j++;
        }
        const full = (inGroup ? prefix : "") + curParts.join("");
        if (full) {
          const shortName = alias || full.split("\\").pop();
          imports.set(shortName, full.replace(/^\\/, ""));
        }
      } else {
        while (j < n && tokens[j].value !== ";") j++;
      }
      clearStmtPending();
      i = j;
      continue;
    }

    if (inTypeBody() && t.type === "ident" && t.lower === "use") {
      let j = i + 1;
      let countTraits = 1;
      while (j < n && tokens[j].value !== ";" && tokens[j].value !== "{") {
        if (tokens[j].value === ",") countTraits++;
        j++;
      }
      if (!sc.isAnon) {
        flags.traitUses += countTraits;
        sc.ref.traitUseCount += countTraits;
      }
      if (tokens[j]?.value === "{") {
        let depth = 1;
        j++;
        while (j < n && depth > 0) {
          if (tokens[j].value === "{") depth++;
          else if (tokens[j].value === "}") depth--;
          j++;
        }
        j--;
      }
      clearStmtPending();
      i = j;
      continue;
    }

    if (t.type === "ident" && t.lower === "catch" && next?.value === "(") {
      let j = i + 2;
      const typeParts = [];
      let hasVar = false;
      while (j < n && tokens[j].value !== ")") {
        if (tokens[j].type === "var") hasVar = true;
        else if (!hasVar && (tokens[j].type === "ident" || tokens[j].value === "\\" || tokens[j].value === "|")) {
          typeParts.push(tokens[j].value);
        }
        j++;
      }
      const typeStr = typeParts.join("");
      const cls = classifyCatchTypes(typeStr, imports, currentNs);
      catches.push({ line: t.line, typeStr, nonCapturing: !hasVar, ...cls });
      i = j;
      continue;
    }

    if (
      (!sc || sc.kind === "ns" || inTypeBody()) &&
      t.type === "ident" &&
      (t.lower === "final" ||
        t.lower === "abstract" ||
        t.lower === "readonly" ||
        t.lower === "public" ||
        t.lower === "protected" ||
        t.lower === "private" ||
        t.lower === "static")
    ) {
      if ((t.lower === "private" || t.lower === "protected") && next?.value === "(" && tokens[i + 2]?.lower === "set") {
        pendingModifiers.push(`${t.lower}(set)`);
        i += 3;
        continue;
      }
      pendingModifiers.push(t.lower);
      continue;
    }

    if (t.type === "ident" && t.lower === "new") {
      let j = i + 1;
      while (j < n && (tokens[j].type === "attr" || tokens[j].type === "docblock")) j++;
      if (tokens[j]?.type === "ident" && tokens[j].lower === "class") {
        j++;
        if (tokens[j]?.value === "(") {
          let pd = 1;
          j++;
          while (j < n && pd > 0) {
            if (tokens[j].value === "(") pd++;
            else if (tokens[j].value === ")") pd--;
            j++;
          }
        }
        while (j < n && tokens[j].value !== "{") j++;
        if (tokens[j]?.value === "{") {
          scopeStack.push({ kind: "anon_class", isAnon: true, startLine: t.line });
          clearStmtPending();
          i = j;
          continue;
        }
      }
    }

    if (
      (!sc || sc.kind === "ns") &&
      t.type === "ident" &&
      (t.lower === "class" || t.lower === "interface" || t.lower === "trait" || t.lower === "enum") &&
      prev?.value !== "::" &&
      next?.type === "ident"
    ) {
      const kind = t.lower;
      const name = next.value;
      const mods = new Set(pendingModifiers);
      const doc = pendingDoc;
      let j = i + 2;
      let isBackedEnum = false;
      while (j < n && tokens[j].value !== "{") {
        if (kind === "enum" && tokens[j].value === ":") isBackedEnum = true;
        j++;
      }
      if (tokens[j]?.value === "{") {
        const typeObj = {
          kind,
          name,
          isFinal: mods.has("final"),
          isAbstract: mods.has("abstract"),
          isReadonly: mods.has("readonly"),
          isBackedEnum,
          hasDoc: Boolean(doc),
          startLine: t.line,
          endLine: t.line,
          sloc: 0,
          methodCount: 0,
          traitUseCount: 0,
          hasConstructor: false,
          constructorHasTypedDeps: false,
        };
        types.push(typeObj);
        scopeStack.push({ kind, ref: typeObj, openLine: tokens[j].line });
        clearStmtPending();
        i = j;
        continue;
      }
    }

    if (
      (!sc || sc.kind === "ns" || inTypeBody()) &&
      t.type === "ident" &&
      t.lower === "function" &&
      prev?.value !== "::" &&
      prev?.value !== "->"
    ) {
      let j = i + 1;
      if (tokens[j]?.value === "&") j++;
      if (tokens[j]?.type === "ident" && tokens[j + 1]?.value === "(") {
        const name = tokens[j].value;
        const nameLower = name.toLowerCase();
        const openParen = j + 1;
        let pDepth = 1;
        let k = openParen + 1;
        while (k < n && pDepth > 0) {
          if (tokens[k].value === "(") pDepth++;
          else if (tokens[k].value === ")") pDepth--;
          k++;
        }
        const closeParen = k - 1;
        const params = parseParams(tokens, openParen, closeParen);

        let hasReturnType = false;
        let r = closeParen + 1;
        if (tokens[r]?.value === ":") {
          hasReturnType = true;
          r++;
        }
        while (r < n && tokens[r].value !== "{" && tokens[r].value !== ";") r++;

        const mods = new Set(pendingModifiers);
        const visibility = mods.has("private") ? "private" : mods.has("protected") ? "protected" : "public";
        const isStatic = mods.has("static");
        const doc = pendingDoc;
        const owner = inNamedTypeBody() ? sc.ref : null;
        const inAnon = inTypeBody() && sc.isAnon;

        const sigObj = {
          name,
          lower: nameLower,
          ownerName: owner?.name ?? null,
          ownerKind: owner?.kind ?? null,
          visibility,
          isStatic,
          isTopLevel: !inTypeBody(),
          inAnon,
          hasDoc: Boolean(doc),
          params,
          hasReturnType,
          returnTypeEligible: nameLower !== "__construct" && nameLower !== "__destruct" && nameLower !== "__clone",
          startLine: t.line,
          endLine: tokens[r]?.line ?? t.line,
        };

        if (!inAnon && owner) {
          owner.methodCount++;
          if (nameLower === "__construct") {
            owner.hasConstructor = true;
            owner.constructorHasTypedDeps = params.some((p) => p.hasClassType);
            for (const p of params) {
              if (p.isPromoted) {
                properties.push({ line: t.line, hasType: p.hasType, isReadonly: p.isReadonly, isPromoted: true });
              }
            }
          }
        }

        clearStmtPending();
        if (tokens[r]?.value === "{") {
          scopeStack.push({
            kind: inTypeBody() ? "method" : "function",
            ref: sigObj,
            openLine: tokens[r].line,
          });
        } else if (tokens[r]?.value === ";" && !inAnon) {
          interfaceMethods.push(sigObj);
        }
        i = r;
        continue;
      } else {
        let k = j;
        if (tokens[k]?.value === "(") {
          let pd = 1;
          k++;
          while (k < n && pd > 0) {
            if (tokens[k].value === "(") pd++;
            else if (tokens[k].value === ")") pd--;
            k++;
          }
          while (k < n && tokens[k].value !== "{" && tokens[k].value !== ";") k++;
          if (tokens[k]?.value === "{") {
            scopeStack.push({ kind: "closure", startLine: t.line });
            clearStmtPending();
            i = k;
            continue;
          }
        }
      }
    }

    if (inTypeBody() && !sc.isAnon && t.type === "var" && pendingModifiers.length > 0) {
      const mods = new Set(pendingModifiers);
      let hasType = false;
      let pIdx = i - 1;
      if (tokens[pIdx]?.value === "&") pIdx--;
      const prevT = tokens[pIdx];
      if (
        prevT &&
        !(
          prevT.type === "ident" &&
          (prevT.lower === "public" ||
            prevT.lower === "protected" ||
            prevT.lower === "private" ||
            prevT.lower === "static" ||
            prevT.lower === "readonly" ||
            prevT.lower === "var")
        ) &&
        !(prevT.value === ")" && tokens[pIdx - 1]?.lower === "set")
      ) {
        hasType = true;
      }

      properties.push({ line: t.line, hasType, isReadonly: mods.has("readonly"), isPromoted: false });

      let j = i + 1;
      let exprDepth = 0;
      while (j < n) {
        const tk = tokens[j];
        if (tk.value === "(" || tk.value === "[") exprDepth++;
        else if (tk.value === ")" || tk.value === "]") exprDepth--;
        else if (exprDepth === 0 && tk.value === ";") {
          clearStmtPending();
          i = j;
          break;
        } else if (exprDepth === 0 && tk.value === "{") {
          clearStmtPending();
          scopeStack.push({ kind: "prop_hook", startLine: t.line });
          i = j;
          break;
        }
        j++;
      }
      continue;
    }

    if (t.type === "punct" && t.value === ";") {
      if (!sc || sc.kind === "ns" || inTypeBody()) clearStmtPending();
      continue;
    }

    if (t.type === "punct" && t.value === "{") {
      scopeStack.push({ kind: "block", openLine: t.line });
      continue;
    }

    if (t.type === "punct" && t.value === "}") {
      const popped = scopeStack.pop();
      if (!popped) continue;
      if ((popped.kind === "method" || popped.kind === "function") && !popped.ref.inAnon) {
        const sig = popped.ref;
        sig.endLine = t.line;
        sig.totalLines = sig.endLine - sig.startLine + 1;
        let bSloc = 0;
        if (popped.openLine === t.line) bSloc = 1;
        else {
          for (let ln = popped.openLine + 1; ln < t.line; ln++) {
            if (lineHasCode[ln]) bSloc++;
          }
        }
        sig.bodySloc = bSloc;
        methods.push(sig);
      } else if (popped.kind === "class" || popped.kind === "interface" || popped.kind === "trait" || popped.kind === "enum") {
        const tp = popped.ref;
        tp.endLine = t.line;
        let tSloc = 0;
        for (let ln = tp.startLine; ln <= t.line; ln++) {
          if (lineHasCode[ln]) tSloc++;
        }
        tp.sloc = tSloc;
      }
      clearStmtPending();
    }
  }

  const fileBase = basename(relPosix, ".php");
  const primaryMatch = types.some((tp) => tp.name === fileBase);
  const singleNamespace = namespaces.length === 1 && namespaces[0] !== "";

  return {
    relPosix,
    totalLines,
    fileSloc,
    hasStrictTypes,
    primaryMatch,
    singleNamespace,
    types,
    methods,
    interfaceMethods,
    properties,
    catches,
    flags,
    docStats,
  };
}

function stats(arr) {
  if (arr.length === 0) {
    return { count: 0, min: 0, median: 0, p75: 0, p90: 0, p95: 0, max: 0, mean: 0 };
  }
  const s = arr.slice().sort((a, b) => a - b);
  const pctAt = (p) => s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 === 1 ? s[mid] : Number(((s[mid - 1] + s[mid]) / 2).toFixed(1));
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    count: s.length,
    min: s[0],
    median,
    p75: pctAt(75),
    p90: pctAt(90),
    p95: pctAt(95),
    max: s[s.length - 1],
    mean: Number((sum / s.length).toFixed(1)),
  };
}

function pct(part, total) {
  return total === 0 ? 0 : Number(((part / total) * 100).toFixed(1));
}

function ratio(num, den) {
  return den === 0 ? 0 : Number((num / den).toFixed(2));
}

function perKloc(count, sloc) {
  return sloc === 0 ? 0 : Number(((count / sloc) * 1000).toFixed(2));
}

function evaluateBenchmarks(m, targets) {
  const checks = [];
  const push = (metric, status, actual, target, note = "") => {
    checks.push({ metric, status, actual, target, note });
  };

  if (m.inventory.production.files > 0 && m.inventory.test.files > 0) {
    const r = m.testRatios.testToSourceSlocRatio;
    const tMin = targets.testToSourceSlocRatio?.targetMin ?? 0.8;
    const fMin = targets.testToSourceSlocRatio?.flagBelow ?? 0.5;
    push(
      "Test-to-source SLOC ratio",
      r >= tMin ? "PASS" : r >= fMin ? "WARN" : "FLAG",
      `${r}x`,
      `>= ${tMin}x`,
      m.inventory.phptFiles > 0 ? `plus ${m.inventory.phptFiles} .phpt tests` : ""
    );
  } else if (m.inventory.production.files > 0) {
    push("Test-to-source SLOC ratio", "FLAG", "0.00x", `>= ${targets.testToSourceSlocRatio?.targetMin ?? 0.8}x`, "no tests detected");
  }

  const md = m.methods.bodySlocDist;
  if (md.count > 0) {
    const medMax = targets.methodBodySloc?.medianMax ?? 6;
    const p90Max = targets.methodBodySloc?.p90Max ?? 24;
    const gt50Max = targets.methodBodySloc?.gt50SlocMaxPct ?? 4;
    const pass = md.median <= medMax && md.p90 <= p90Max && m.methods.gt50SlocPct <= gt50Max;
    const warn = md.median <= 10 && md.p90 <= 35 && m.methods.gt50SlocPct <= 7;
    push(
      "Method body SLOC (med / p90 / >50)",
      pass ? "PASS" : warn ? "WARN" : "FLAG",
      `${md.median} / ${md.p90} / ${m.methods.gt50SlocPct}%`,
      `<= ${medMax} / <= ${p90Max} / <= ${gt50Max}%`
    );
  }

  if (m.interfaces.count > 0) {
    const im = m.interfaces.memberCountDist;
    const medMax = targets.interfaceMethodCount?.medianMax ?? 3;
    const smallMin = targets.interfaceMethodCount?.pctSmallLe3Min ?? 65;
    const pass = im.median <= medMax && m.interfaces.pctLe3 >= smallMin;
    const warn = im.median <= 5 && m.interfaces.pctLe3 >= 50;
    push(
      "Interface cohesion (med / <=3 methods)",
      pass ? "PASS" : warn ? "WARN" : "FLAG",
      `${im.median} / ${m.interfaces.pctLe3}%`,
      `<= ${medMax} / >= ${smallMin}%`
    );
  }

  const psr4Min = targets.psr4CohesionPct?.targetMin ?? 95;
  if (m.inventory.production.files > 0) {
    push(
      "PSR-4 file/type cohesion",
      m.architecture.psr4CohesivePct >= psr4Min ? "PASS" : m.architecture.psr4CohesivePct >= 80 ? "WARN" : "FLAG",
      `${m.architecture.psr4CohesivePct}%`,
      `>= ${psr4Min}%`
    );
  }

  if (m.documentation.publicMethodsTotal > 0) {
    const cMin = targets.publicContractCompletenessPct?.targetMin ?? 90;
    const cPct = m.documentation.publicMethodContractCompletePct;
    push(
      "Public contract completeness (native types or PHPDoc)",
      cPct >= cMin ? "PASS" : cPct >= 75 ? "WARN" : "FLAG",
      `${cPct}%`,
      `>= ${cMin}%`,
      `native=${m.documentation.publicMethodFullNativeTypedPct}%, doc=${m.documentation.publicMethodDocPct}%`
    );
  }

  const strictMin = targets.strictTypes?.greenfieldMinPct ?? 95;
  push(
    "declare(strict_types=1) adoption",
    m.strictness.strictTypesPct >= strictMin ? "PASS" : "WARN",
    `${m.strictness.strictTypesPct}%`,
    `>= ${strictMin}% (greenfield libs)`,
    m.strictness.strictTypesPct === 0 ? "coercive/BC boundary mode" : ""
  );

  const pMin = targets.nativeTyping?.typedParamsMinPct ?? 80;
  const rMin = targets.nativeTyping?.typedReturnsMinPct ?? 80;
  const prMin = targets.nativeTyping?.typedPropertiesMinPct ?? 85;
  const ntPass =
    m.strictness.typedParamsPct >= pMin &&
    m.strictness.typedReturnsPct >= rMin &&
    m.strictness.typedPropertiesPct >= prMin;
  push(
    "Native parameter / return / property types",
    ntPass ? "PASS" : m.strictness.typedParamsPct >= 50 || m.documentation.publicMethodDocPct >= 90 ? "WARN" : "FLAG",
    `${m.strictness.typedParamsPct}% / ${m.strictness.typedReturnsPct}% / ${m.strictness.typedPropertiesPct}%`,
    `>= ${pMin}% / >= ${rMin}% / >= ${prMin}%`
  );

  if (m.types.concreteClasses > 0) {
    const fMin = targets.finalConcreteClasses?.strictLibraryMinPct ?? 80;
    push(
      "final concrete classes",
      m.types.finalConcretePct >= fMin ? "PASS" : "WARN",
      `${m.types.finalConcretePct}%`,
      `>= ${fMin}% (strict libs)`,
      `${m.types.finalConcreteClasses}/${m.types.concreteClasses}`
    );
  }

  const specMin = targets.errorHandling?.specificCatchMinPct ?? 60;
  const caMax = targets.errorHandling?.catchAllMaxPer1kSloc ?? 1.5;
  if (m.defensiveAndErrors.totalCatches > 0) {
    const pass = m.defensiveAndErrors.catchSpecificPct >= specMin && m.defensiveAndErrors.catchAllPerKloc <= caMax;
    const warn = m.defensiveAndErrors.catchAllPerKloc <= 3.0;
    push(
      "Specific catches / global catch-all per 1k SLOC",
      pass ? "PASS" : warn ? "WARN" : "FLAG",
      `${m.defensiveAndErrors.catchSpecificPct}% / ${m.defensiveAndErrors.catchAllPerKloc}`,
      `>= ${specMin}% / <= ${caMax}`
    );
  }

  const atMax = targets.hygieneHazards?.errorSuppressionAtMaxPer1kSloc ?? 1.0;
  const atRate = m.defensiveAndErrors.errorSuppressionPerKloc;
  push(
    "@ error-suppression density",
    atRate <= atMax ? "PASS" : atRate <= 2.5 ? "WARN" : "FLAG",
    `${atRate}/1k SLOC (${m.defensiveAndErrors.errorSuppressionAtCount})`,
    `<= ${atMax}/1k SLOC`
  );

  const hazardTotal =
    m.defensiveAndErrors.evalCount +
    m.defensiveAndErrors.extractCount +
    m.defensiveAndErrors.globalKeywordCount +
    m.defensiveAndErrors.backtickCount;
  const hazardRate = perKloc(hazardTotal, m.inventory.production.sloc);
  push(
    "Dynamic hazards (eval / extract / global / backticks)",
    hazardTotal === 0 ? "PASS" : hazardRate <= 0.05 && hazardTotal <= 10 ? "WARN" : "FLAG",
    `${m.defensiveAndErrors.evalCount} / ${m.defensiveAndErrors.extractCount} / ${m.defensiveAndErrors.globalKeywordCount} / ${m.defensiveAndErrors.backtickCount}`,
    "0 / 0 / 0 / 0"
  );

  return checks;
}

function runAudit(targetPath, opts) {
  const absTarget = resolve(targetPath);
  if (!existsSync(absTarget)) {
    throw new Error(`Target path does not exist: ${absTarget}`);
  }

  const hints = loadComposerHints(absTarget);
  const { phpFiles, phptCount } = walkRepo(absTarget);
  if (phpFiles.length === 0) {
    throw new Error(`No .php files found under ${absTarget}; nothing was audited. Check the path and --exclude.`);
  }

  const inventory = {
    totalPhpFiles: phpFiles.length,
    phptFiles: phptCount,
    production: { files: 0, lines: 0, sloc: 0 },
    test: { files: 0, testCaseFiles: 0, testHelperFiles: 0, strictTypesFiles: 0, lines: 0, sloc: 0 },
    fixture: { files: 0 },
    generated: { files: 0 },
    other: { files: 0 },
  };

  const prodParsed = [];

  for (const { full, rel } of phpFiles) {
    const role = classifyFile(rel, hints);
    if (role === "fixture") {
      inventory.fixture.files++;
      continue;
    }
    if (role === "generated") {
      inventory.generated.files++;
      continue;
    }
    if (role === "other") {
      inventory.other.files++;
      continue;
    }

    const src = readFileSync(full, "utf8");
    if (role === "production" && isGeneratedSource(src)) {
      inventory.generated.files++;
      continue;
    }

    if (role === "testCase" || role === "testHelper") {
      const { totalLines, lineHasCode } = tokenizePhp(src);
      let sloc = 0;
      for (let ln = 1; ln <= totalLines; ln++) if (lineHasCode[ln]) sloc++;
      inventory.test.files++;
      if (/declare\s*\(\s*strict_types\s*=\s*1\s*\)/i.test(src.slice(0, 400))) {
        inventory.test.strictTypesFiles++;
      }
      if (role === "testCase") inventory.test.testCaseFiles++;
      else inventory.test.testHelperFiles++;
      inventory.test.lines += totalLines;
      inventory.test.sloc += sloc;
      continue;
    }

    const parsed = analyzePhpFile(src, rel);
    inventory.production.files++;
    inventory.production.lines += parsed.totalLines;
    inventory.production.sloc += parsed.fileSloc;
    prodParsed.push(parsed);
  }

  const allTypes = prodParsed.flatMap((p) => p.types.map((t) => ({ ...t, file: p.relPosix })));
  const allMethods = prodParsed.flatMap((p) => p.methods.map((m) => ({ ...m, file: p.relPosix })));
  const allProperties = prodParsed.flatMap((p) => p.properties);
  const allCatches = prodParsed.flatMap((p) => p.catches.map((c) => ({ ...c, file: p.relPosix })));

  const classes = allTypes.filter((t) => t.kind === "class");
  const concreteClasses = classes.filter((t) => !t.isAbstract);
  const finalConcreteClasses = concreteClasses.filter((t) => t.isFinal);
  const interfaces = allTypes.filter((t) => t.kind === "interface");
  const traits = allTypes.filter((t) => t.kind === "trait");
  const enums = allTypes.filter((t) => t.kind === "enum");

  const classMethods = allMethods.filter((m) => !m.isTopLevel);
  const bodySlocs = allMethods.map((m) => m.bodySloc);

  let totalParams = 0;
  let typedParams = 0;
  for (const m of allMethods) {
    for (const p of m.params) {
      totalParams++;
      if (p.hasType) typedParams++;
    }
  }
  const returnEligible = allMethods.filter((m) => m.returnTypeEligible);
  const typedReturns = returnEligible.filter((m) => m.hasReturnType).length;

  const publicMethods = classMethods.filter((m) => m.visibility === "public");
  const publicDocMethods = publicMethods.filter((m) => m.hasDoc).length;
  const publicFullNativeTypedMethods = publicMethods.filter(
    (m) => m.params.every((p) => p.hasType) && (!m.returnTypeEligible || m.hasReturnType)
  ).length;
  const publicContractCompleteMethods = publicMethods.filter(
    (m) => m.hasDoc || (m.params.every((p) => p.hasType) && (!m.returnTypeEligible || m.hasReturnType))
  ).length;
  const ifaceMethods = prodParsed.flatMap((p) => p.interfaceMethods).filter((m) => m.ownerKind === "interface");
  const ifaceDocMethods = ifaceMethods.filter((m) => m.hasDoc).length;

  const classesWithCtor = classes.filter((t) => t.hasConstructor);
  const classesWithTypedCtorDeps = classesWithCtor.filter((t) => t.constructorHasTypedDeps);
  const classesUsingTraits = allTypes.filter((t) => (t.kind === "class" || t.kind === "enum") && t.traitUseCount > 0).length;

  const prodSloc = inventory.production.sloc;
  const catchAllCount = allCatches.filter((c) => c.hasGlobalCatchAll).length;
  const catchSpecificCount = allCatches.length - catchAllCount;

  const errorSuppressions = prodParsed.flatMap((p) =>
    p.flags.errorSuppression.map((line) => ({ file: p.relPosix, line }))
  );
  const hazardLocations = [
    ...prodParsed.flatMap((p) => p.flags.eval.map((line) => ({ kind: "eval", file: p.relPosix, line }))),
    ...prodParsed.flatMap((p) => p.flags.extract.map((line) => ({ kind: "extract", file: p.relPosix, line }))),
    ...prodParsed.flatMap((p) => p.flags.global.map((line) => ({ kind: "global", file: p.relPosix, line }))),
    ...prodParsed.flatMap((p) => p.flags.backticks.map((line) => ({ kind: "backtick", file: p.relPosix, line }))),
  ];

  const metrics = {
    target: absTarget,
    inventory,
    testRatios: {
      testToSourceFileRatio: ratio(inventory.test.files, inventory.production.files),
      testToSourceSlocRatio: ratio(inventory.test.sloc, prodSloc),
    },
    strictness: {
      strictTypesFiles: prodParsed.filter((p) => p.hasStrictTypes).length,
      strictTypesPct: pct(prodParsed.filter((p) => p.hasStrictTypes).length, inventory.production.files),
      totalParams,
      typedParams,
      typedParamsPct: pct(typedParams, totalParams),
      returnEligibleMethods: returnEligible.length,
      typedReturns,
      typedReturnsPct: pct(typedReturns, returnEligible.length),
      totalProperties: allProperties.length,
      typedProperties: allProperties.filter((p) => p.hasType).length,
      typedPropertiesPct: pct(allProperties.filter((p) => p.hasType).length, allProperties.length),
      readonlyProperties: allProperties.filter((p) => p.isReadonly).length,
      readonlyPropertiesPct: pct(allProperties.filter((p) => p.isReadonly).length, allProperties.length),
      promotedProperties: allProperties.filter((p) => p.isPromoted).length,
    },
    types: {
      total: allTypes.length,
      documentedTypes: allTypes.filter((t) => t.hasDoc).length,
      typeDocPct: pct(allTypes.filter((t) => t.hasDoc).length, allTypes.length),
      classes: classes.length,
      concreteClasses: concreteClasses.length,
      finalConcreteClasses: finalConcreteClasses.length,
      finalConcretePct: pct(finalConcreteClasses.length, concreteClasses.length),
      abstractClasses: classes.length - concreteClasses.length,
      readonlyClasses: classes.filter((t) => t.isReadonly).length,
      readonlyClassPct: pct(classes.filter((t) => t.isReadonly).length, classes.length),
      interfaces: interfaces.length,
      traits: traits.length,
      enums: enums.length,
      slocDist: stats(allTypes.filter((t) => t.sloc > 0).map((t) => t.sloc)),
    },
    interfaces: {
      count: interfaces.length,
      marker0: interfaces.filter((i) => i.methodCount === 0).length,
      small1To3: interfaces.filter((i) => i.methodCount >= 1 && i.methodCount <= 3).length,
      medium4To7: interfaces.filter((i) => i.methodCount >= 4 && i.methodCount <= 7).length,
      large8Plus: interfaces.filter((i) => i.methodCount >= 8).length,
      pctLe3: pct(interfaces.filter((i) => i.methodCount <= 3).length, interfaces.length),
      memberCountDist: stats(interfaces.map((i) => i.methodCount)),
      largest: interfaces
        .slice()
        .sort((a, b) => b.methodCount - a.methodCount)
        .slice(0, opts.top)
        .map((i) => ({ name: i.name, methods: i.methodCount, file: i.file, line: i.startLine })),
    },
    methods: {
      totalImplemented: allMethods.length,
      staticClassMethods: classMethods.filter((m) => m.isStatic).length,
      staticMethodSharePct: pct(classMethods.filter((m) => m.isStatic).length, classMethods.length),
      bodySlocDist: stats(bodySlocs),
      totalLinesDist: stats(allMethods.map((m) => m.totalLines)),
      le20SlocPct: pct(bodySlocs.filter((x) => x <= 20).length, bodySlocs.length),
      gt50SlocPct: pct(bodySlocs.filter((x) => x > 50).length, bodySlocs.length),
      longest: allMethods
        .slice()
        .sort((a, b) => b.bodySloc - a.bodySloc)
        .slice(0, opts.top)
        .map((m) => ({
          name: m.ownerName ? `${m.ownerName}::${m.name}` : m.name,
          bodySloc: m.bodySloc,
          totalLines: m.totalLines,
          file: m.file,
          line: m.startLine,
        })),
    },
    architecture: {
      psr4CohesiveFiles: prodParsed.filter((p) => p.singleNamespace && p.primaryMatch).length,
      psr4CohesivePct: pct(prodParsed.filter((p) => p.singleNamespace && p.primaryMatch).length, inventory.production.files),
      classesWithConstructor: classesWithCtor.length,
      classesWithTypedDiDeps: classesWithTypedCtorDeps.length,
      diConstructorPct: pct(classesWithTypedCtorDeps.length, classesWithCtor.length),
      classesUsingTraits,
      classesUsingTraitsPct: pct(classesUsingTraits, classes.length + enums.length),
      traitUsesPerKloc: perKloc(prodParsed.reduce((a, p) => a + p.flags.traitUses, 0), prodSloc),
    },
    defensiveAndErrors: {
      totalCatches: allCatches.length,
      catchAllGlobalCount: catchAllCount,
      catchAllPerKloc: perKloc(catchAllCount, prodSloc),
      catchSpecificCount,
      catchSpecificPct: pct(catchSpecificCount, allCatches.length),
      totalThrows: prodParsed.reduce((a, p) => a + p.flags.throws, 0),
      throwsPerKloc: perKloc(prodParsed.reduce((a, p) => a + p.flags.throws, 0), prodSloc),
      errorSuppressionAtCount: errorSuppressions.length,
      errorSuppressionPerKloc: perKloc(errorSuppressions.length, prodSloc),
      errorSuppressionSample: errorSuppressions.slice(0, opts.top),
      evalCount: prodParsed.reduce((a, p) => a + p.flags.eval.length, 0),
      extractCount: prodParsed.reduce((a, p) => a + p.flags.extract.length, 0),
      globalKeywordCount: prodParsed.reduce((a, p) => a + p.flags.global.length, 0),
      backtickCount: prodParsed.reduce((a, p) => a + p.flags.backticks.length, 0),
      superglobalAccessCount: prodParsed.reduce((a, p) => a + p.flags.superglobals.length, 0),
      superglobalsPerKloc: perKloc(prodParsed.reduce((a, p) => a + p.flags.superglobals.length, 0), prodSloc),
      hazardLocations: hazardLocations.slice(0, opts.top),
    },
    documentation: {
      publicMethodsTotal: publicMethods.length,
      publicMethodDocPct: pct(publicDocMethods, publicMethods.length),
      publicMethodFullNativeTypedPct: pct(publicFullNativeTypedMethods, publicMethods.length),
      publicMethodContractCompletePct: pct(publicContractCompleteMethods, publicMethods.length),
      interfaceMethodsTotal: ifaceMethods.length,
      interfaceMethodDocPct: pct(ifaceDocMethods, ifaceMethods.length),
      genericsDocblocksPerKloc: perKloc(
        prodParsed.reduce((a, p) => a + p.docStats.withTemplate + p.docStats.withGenericRelation, 0),
        prodSloc
      ),
      phpstanPsalmTagsPerKloc: perKloc(
        prodParsed.reduce((a, p) => a + p.docStats.withPhpstanOrPsalmTag, 0),
        prodSloc
      ),
    },
  };

  let targets = {};
  if (existsSync(opts.thresholds)) {
    try {
      targets = JSON.parse(readFileSync(opts.thresholds, "utf8")).recommendedTargets || {};
    } catch {
      targets = {};
    }
  }
  metrics.benchmarks = evaluateBenchmarks(metrics, targets);
  return metrics;
}

function formatTextReport(m) {
  const lines = [];
  lines.push(`Idiomatic PHP Audit: ${m.target}`);
  lines.push("=".repeat(64));
  lines.push(
    `Inventory : ${m.inventory.production.files} prod files (${m.inventory.production.sloc} SLOC) | ${m.inventory.test.files} test files (${m.inventory.test.sloc} SLOC) | ${m.inventory.fixture.files} fixtures | ${m.inventory.generated.files} generated | ${m.inventory.other.files} other`
  );
  lines.push(
    `Test Ratio: ${m.testRatios.testToSourceFileRatio}x files, ${m.testRatios.testToSourceSlocRatio}x SLOC${m.inventory.phptFiles ? ` (+${m.inventory.phptFiles} .phpt)` : ""}`
  );
  lines.push(
    `Types     : ${m.types.total} total (cls:${m.types.classes}, iface:${m.types.interfaces}, trait:${m.types.traits}, enum:${m.types.enums}) | final concrete ${m.types.finalConcreteClasses}/${m.types.concreteClasses} (${m.types.finalConcretePct}%) | readonly cls ${m.types.readonlyClasses} (${m.types.readonlyClassPct}%) | SLOC med=${m.types.slocDist.median} p90=${m.types.slocDist.p90}`
  );
  lines.push(
    `Strictness: declare(strict_types=1) ${m.strictness.strictTypesPct}% | params ${m.strictness.typedParamsPct}% | returns ${m.strictness.typedReturnsPct}% | props ${m.strictness.typedPropertiesPct}% | readonly props ${m.strictness.readonlyPropertiesPct}% | promoted ${m.strictness.promotedProperties}`
  );
  lines.push(
    `Interfaces: ${m.interfaces.count} total (0:${m.interfaces.marker0}, 1-3:${m.interfaces.small1To3}, 4-7:${m.interfaces.medium4To7}, 8+:${m.interfaces.large8Plus}) | members med=${m.interfaces.memberCountDist.median} p90=${m.interfaces.memberCountDist.p90}`
  );
  lines.push(
    `Methods   : ${m.methods.totalImplemented} impl | body SLOC med=${m.methods.bodySlocDist.median} p90=${m.methods.bodySlocDist.p90} p95=${m.methods.bodySlocDist.p95} | <=20 SLOC: ${m.methods.le20SlocPct}%, >50 SLOC: ${m.methods.gt50SlocPct}%`
  );
  lines.push(
    `OOP/DI    : PSR-4 cohesion ${m.architecture.psr4CohesivePct}% | typed-dep ctors ${m.architecture.diConstructorPct}% | static methods ${m.methods.staticMethodSharePct}% | traits ${m.architecture.classesUsingTraitsPct}% cls (${m.architecture.traitUsesPerKloc}/1k)`
  );
  lines.push(
    `Contracts : public complete ${m.documentation.publicMethodContractCompletePct}% (full native ${m.documentation.publicMethodFullNativeTypedPct}%, PHPDoc ${m.documentation.publicMethodDocPct}%) | types doc ${m.types.typeDocPct}% | iface methods doc ${m.documentation.interfaceMethodDocPct}%`
  );
  lines.push(
    `Errors/Hyg: specific catches ${m.defensiveAndErrors.catchSpecificCount}/${m.defensiveAndErrors.totalCatches} (${m.defensiveAndErrors.catchSpecificPct}%) | catch-all ${m.defensiveAndErrors.catchAllPerKloc}/1k | @ ${m.defensiveAndErrors.errorSuppressionPerKloc}/1k | eval=${m.defensiveAndErrors.evalCount} extract=${m.defensiveAndErrors.extractCount} global=${m.defensiveAndErrors.globalKeywordCount} superglobals=${m.defensiveAndErrors.superglobalsPerKloc}/1k`
  );

  lines.push("\nBenchmark Checks:");
  for (const c of m.benchmarks) {
    const tag = c.status.padEnd(4, " ");
    const suffix = c.note ? ` (${c.note})` : "";
    lines.push(`  [${tag}] ${c.metric}: ${c.actual} [target: ${c.target}]${suffix}`);
  }

  if (m.defensiveAndErrors.hazardLocations.length > 0) {
    lines.push("\nDynamic Hazard Locations:");
    for (const h of m.defensiveAndErrors.hazardLocations) {
      lines.push(`  - [${h.kind}] ${h.file}:${h.line}`);
    }
  }
  if (m.defensiveAndErrors.errorSuppressionSample.length > 0) {
    lines.push("\n@ Error-Suppression Samples:");
    for (const s of m.defensiveAndErrors.errorSuppressionSample) {
      lines.push(`  - ${s.file}:${s.line}`);
    }
  }
  if (m.methods.longest.length > 0) {
    lines.push("\nLongest Implemented Methods (body SLOC):");
    for (const x of m.methods.longest) {
      lines.push(`  - ${x.bodySloc} SLOC (${x.totalLines} lines) ${x.name} @ ${x.file}:${x.line}`);
    }
  }
  if (m.interfaces.largest.length > 0 && m.interfaces.largest[0].methods > 5) {
    lines.push("\nLargest Interfaces:");
    for (const x of m.interfaces.largest) {
      lines.push(`  - ${x.methods} methods: ${x.name} @ ${x.file}:${x.line}`);
    }
  }
  return lines.join("\n");
}

try {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }
  const metrics = runAudit(opts.target, opts);
  if (opts.json) {
    console.log(JSON.stringify(metrics, null, 2));
  } else {
    console.log(formatTextReport(metrics));
  }
  if (opts.strict && metrics.benchmarks.some((b) => b.status === "FLAG")) {
    process.exit(1);
  }
} catch (err) {
  console.error(`audit-php error: ${err.message}`);
  process.exit(2);
}
