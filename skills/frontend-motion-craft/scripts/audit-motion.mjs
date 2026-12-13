#!/usr/bin/env node
/**
 * Zero-dependency frontend motion & micro-interaction static auditor.
 * Distilled from benjitaylor/skills and emilkowalski/skills.
 * Works with both `node` and `bun`.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_THRESHOLDS = {
  uiDurationWarnMs: 300,
  uiDurationErrorMs: 500,
  willChangeWarnMaxTotal: 6,
  willChangeWarnMaxPerFile: 2,
  maxAnimatedBlurPx: 20,
  minEntranceScale: 0.8,
  requireReducedMotionWhenAnimated: true,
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
  ".svelte-kit",
  ".astro",
  ".turbo",
  ".nx",
  ".cache",
  ".vscode",
  "vendor",
]);

const STYLE_EXTS = new Set([".css", ".scss", ".sass", ".less"]);
const SCRIPT_EXTS = new Set([".tsx", ".jsx", ".ts", ".js", ".mts", ".cts", ".mjs", ".cjs"]);
const SFC_EXTS = new Set([".vue", ".svelte"]);
const ALL_EXTS = new Set([...STYLE_EXTS, ...SCRIPT_EXTS, ...SFC_EXTS]);

const LAYOUT_PROPS_CSS = new Set([
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "top",
  "left",
  "right",
  "bottom",
  "inset",
  "inset-block",
  "inset-inline",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "margin-inline",
  "margin-block",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "padding-inline",
  "padding-block",
  "border-width",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "gap",
  "row-gap",
  "column-gap",
  "font-size",
  "flex-basis",
]);

const LAYOUT_PROPS_JS = new Set([
  "width",
  "height",
  "minWidth",
  "maxWidth",
  "minHeight",
  "maxHeight",
  "top",
  "left",
  "right",
  "bottom",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "marginInline",
  "marginBlock",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "paddingInline",
  "paddingBlock",
  "borderWidth",
  "gap",
  "rowGap",
  "columnGap",
  "fontSize",
  "flexBasis",
]);

const OVERLAY_EXEMPT_RE = /\b(modal|dialog|drawer|sheet|toast|banner|snackbar|reveal|hero|scroll|marquee|backdrop)\b/i;
const INTERRUPTIBLE_UI_RE = /\b(toast|tooltip|popover|dropdown|menu|select|toggle|switch)\b/i;
const POPOVER_ANCHORED_RE = /\b(popover|tooltip|dropdown|menu|select)\b/i;
const AMBIENT_KEYFRAME_RE = /(spin|rotate|pulse|shimmer|skeleton|marquee|blink|caret|orbit|loader|loading|bounce|float|wave)/i;

function loadThresholds() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = join(here, "..", "references", "metrics.json");
    if (existsSync(metricsPath)) {
      const parsed = JSON.parse(readFileSync(metricsPath, "utf8"));
      if (parsed?.auditThresholds) {
        return { ...DEFAULT_THRESHOLDS, ...parsed.auditThresholds };
      }
    }
  } catch {
    // Fall back to embedded defaults when references/metrics.json is unavailable.
  }
  return DEFAULT_THRESHOLDS;
}

function parseArgs(argv) {
  let targetPath = process.cwd();
  let positionalSet = false;
  let json = false;
  let strict = false;
  let help = false;
  let maxSamples = 50;
  const excludes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") json = true;
    else if (arg === "--strict") strict = true;
    else if (arg === "-h" || arg === "--help") help = true;
    else if (arg === "--exclude" && argv[i + 1]) {
      for (const part of argv[++i].split(",")) {
        if (part.trim()) excludes.push(part.trim());
      }
    } else if (arg === "--max-samples" && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) maxSamples = Math.floor(n);
    } else if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    } else if (!positionalSet) {
      targetPath = resolve(arg);
      positionalSet = true;
    } else {
      console.error(`Unexpected positional argument: ${arg}`);
      process.exit(2);
    }
  }

  return { targetPath, json, strict, help, excludes, maxSamples };
}

function printHelp() {
  console.log(`Usage: audit-motion.mjs [path/to/repo-or-file] [options]

Audit frontend codebases (.css, .scss, .sass, .less, .tsx, .jsx, .ts, .js, .vue, .svelte)
for UI motion, micro-interaction, performance, and accessibility anti-patterns.

Options:
  --json               Emit structured JSON report
  --strict             Exit non-zero (1) if any ERROR or WARN findings exist
  --exclude d1,d2      Comma-separated extra directory names to skip
  --max-samples N      Maximum findings printed in text mode (default: 50)
  -h, --help           Show this help text and exit

Checks performed:
  [ERROR] transition-all               transition: all / transition-all
  [ERROR] layout-thrashing-animation   Animating width/height/top/left/margin/padding/gap
  [ERROR] scale-zero-entrance          scale(0) / scale-0 / scale: 0 entrances
  [ERROR] ease-in-ui                   ease-in (excluding ease-in-out) on UI motion
  [WARN]  excessive-duration           Non-infinite UI transitions/animations > 500ms
  [WARN]  missing-reduced-motion       Motion present without prefers-reduced-motion support
  [WARN]  will-change-overuse          Universal *, layout props, or excessive will-change count
  [WARN]  ungated-hover-motion         CSS :hover transforms outside @media (hover: hover)
  [WARN]  css-var-per-frame            Parent setProperty('--...') inside drag/pointer/scroll/rAF
  [WARN]  keyframes-on-dynamic-ui      @keyframes animation on interruptible overlays/toggles
  [INFO]  ui-duration-over-300ms       General UI transitions 301-500ms (non-modal/drawer/toast)
  [INFO]  popover-center-origin        transform-origin: center on popover/dropdown/tooltip`);
}

function discoverFiles(targetPath, extraExcludes) {
  if (!existsSync(targetPath)) {
    throw new Error(`Target path does not exist: ${targetPath}`);
  }
  const st = statSync(targetPath);
  if (st.isFile()) {
    const ext = extname(targetPath).toLowerCase();
    return {
      rootDir: dirname(targetPath),
      files: ALL_EXTS.has(ext) ? [{ full: targetPath, rel: targetPath.split(sep).pop(), ext }] : [],
    };
  }

  const ignored = new Set([...IGNORED_DIRS, ...extraExcludes]);
  const files = [];

  function walk(dir) {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (ignored.has(entry.name)) continue;
        walk(join(dir, entry.name));
      } else if (entry.isFile()) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith(".d.ts") || lower.endsWith(".min.css") || lower.endsWith(".min.js")) continue;
        const ext = extname(lower);
        if (!ALL_EXTS.has(ext)) continue;
        const full = join(dir, entry.name);
        const rel = relative(targetPath, full).split(sep).join("/");
        files.push({ full, rel, ext });
      }
    }
  }

  walk(targetPath);
  if (files.length === 0) {
    throw new Error(`No frontend source files found under ${targetPath}; nothing was audited. Check the path and --exclude.`);
  }
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return { rootDir: targetPath, files };
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function indexToLine(lineStarts, index) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= index) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1;
}

function stripCssCommentsPreserveLines(input, allowLineComments = false) {
  let out = "";
  let i = 0;
  const n = input.length;

  while (i < n) {
    const ch = input[i];
    const next = input[i + 1];

    // Quoted strings
    if (ch === "'" || ch === '"') {
      const quote = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += input[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }

    // url(...) without quotes can contain https://
    if ((ch === "u" || ch === "U") && input.slice(i, i + 4).toLowerCase() === "url(") {
      out += input.slice(i, i + 4);
      i += 4;
      let depth = 1;
      while (i < n && depth > 0) {
        const c = input[i];
        if (c === "'" || c === '"') {
          const q = c;
          out += c;
          i++;
          while (i < n) {
            const sc = input[i];
            out += sc;
            if (sc === "\\" && i + 1 < n) {
              out += input[i + 1];
              i += 2;
              continue;
            }
            i++;
            if (sc === q) break;
          }
          continue;
        }
        if (c === "(") depth++;
        else if (c === ")") depth--;
        out += c;
        i++;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n) {
        if (input[i] === "*" && input[i + 1] === "/") {
          out += "  ";
          i += 2;
          break;
        }
        out += input[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }

    if (allowLineComments && ch === "/" && next === "/") {
      out += "  ";
      i += 2;
      while (i < n && input[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

const REGEX_PREV_KEYWORDS = new Set([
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
  "else",
  "do",
  "new",
  "export",
  "default",
]);
const REGEX_PREV_PUNCT = new Set(["(", "[", "{", ",", ";", ":", "=", "!", "&", "|", "?", "+", "-", "*", "%", "^", "~", "<", ">"]);

function stripJsCommentsPreserveLines(input) {
  let out = "";
  let i = 0;
  const n = input.length;
  let prevToken = "";
  let prevChar = "";

  while (i < n) {
    const ch = input[i];
    const next = input[i + 1];

    if (ch === "'" || ch === '"') {
      const q = ch;
      out += ch;
      i++;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += input[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === q) break;
      }
      prevToken = "STR";
      prevChar = q;
      continue;
    }

    if (ch === "`") {
      out += ch;
      i++;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += input[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === "`") break;
      }
      prevToken = "STR";
      prevChar = "`";
      continue;
    }

    if (ch === "/" && next === "/") {
      out += "  ";
      i += 2;
      while (i < n && input[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < n) {
        if (input[i] === "*" && input[i + 1] === "/") {
          out += "  ";
          i += 2;
          break;
        }
        out += input[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }

    if (
      ch === "/" &&
      next !== "/" &&
      next !== "*" &&
      (prevChar === "" || prevChar === "\n" || REGEX_PREV_PUNCT.has(prevChar) || REGEX_PREV_KEYWORDS.has(prevToken))
    ) {
      out += ch;
      i++;
      let inClass = false;
      while (i < n) {
        const c = input[i];
        out += c;
        if (c === "\\" && i + 1 < n) {
          out += input[i + 1];
          i += 2;
          continue;
        }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) {
          i++;
          break;
        } else if (c === "\n") {
          i++;
          break;
        }
        i++;
      }
      prevToken = "REGEX";
      prevChar = "/";
      continue;
    }

    out += ch;
    if (/[A-Za-z0-9_$]/.test(ch)) {
      let end = i + 1;
      while (end < n && /[A-Za-z0-9_$]/.test(input[end])) end++;
      const word = input.slice(i, end);
      out += input.slice(i + 1, end);
      prevToken = word;
      prevChar = input[end - 1];
      i = end;
      continue;
    }

    if (ch === "\n") {
      prevChar = "\n";
    } else if (!/\s/.test(ch)) {
      prevChar = ch;
      prevToken = ch;
    }
    i++;
  }

  return out;
}

function parseTimeToMs(token) {
  const m = /^(\d+(?:\.\d+)?|\.\d+)(ms|s)$/i.exec(token.trim());
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  return m[2].toLowerCase() === "ms" ? num : num * 1000;
}

function extractCssDurationsMs(value) {
  const matches = value.match(/(?:^|[\s,(])(?:\d+(?:\.\d+)?|\.\d+)(?:ms|s)\b/gi) || [];
  const results = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/^[\s,(]+/, "");
    const ms = parseTimeToMs(cleaned);
    if (ms !== null) results.push(ms);
  }
  return results;
}

function splitTopLevelCommas(str) {
  const parts = [];
  let current = "";
  let parenDepth = 0;
  let quote = null;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (quote) {
      current += c;
      if (c === "\\" && i + 1 < str.length) {
        current += str[++i];
      } else if (c === quote) {
        quote = null;
      }
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      current += c;
    } else if (c === "(") {
      parenDepth++;
      current += c;
    } else if (c === ")") {
      if (parenDepth > 0) parenDepth--;
      current += c;
    } else if (c === "," && parenDepth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += c;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function hasHoverCapabilityMedia(stack) {
  return stack.some((f) => f.isAtRule && /@media/i.test(f.header) && /hover\s*:\s*hover/i.test(f.header));
}

function isInsideReducedMotion(stack) {
  return stack.some((f) => f.isAtRule && /prefers-reduced-motion/i.test(f.header));
}

function isInsideStartingStyle(stack) {
  return stack.some((f) => f.isAtRule && /@starting-style/i.test(f.header));
}

function currentKeyframesFrame(stack) {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].isKeyframes) return stack[i];
  }
  return null;
}

function activeSelectorChain(stack) {
  const selectors = [];
  for (const frame of stack) {
    if (!frame.isAtRule) selectors.push(frame.header);
  }
  return selectors.join(" ").trim();
}

function stripStrings(text) {
  return text.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, " ");
}

function analyzeCssChunk(rawCss, fileRel, ctx, thresholds) {
  const stripped = stripCssCommentsPreserveLines(rawCss, ctx.allowLineComments);
  const lineStarts = buildLineStarts(stripped);
  const stack = [];
  let buf = "";
  let bufStart = 0;
  let quote = null;
  let parenDepth = 0;

  // Track ambient/infinite keyframe names so 1s infinite spinners aren't flagged as slow UI transitions.
  const infiniteKeyframeNames = new Set();
  const infMatches = stripped.matchAll(/animation(?:-name)?\s*:[^;{}]*\binfinite\b[^;{}]*/gi);
  for (const m of infMatches) {
    const words = m[0].replace(/animation(?:-name)?\s*:/i, "").split(/[\s,]+/);
    for (const w of words) {
      if (w && !/^(infinite|linear|ease|ease-in|ease-out|ease-in-out|forwards|backwards|both|alternate|alternate-reverse|normal|reverse|none|paused|running)$/i.test(w) && !/^\d/.test(w) && !w.includes("(")) {
        infiniteKeyframeNames.add(w);
      }
    }
  }

  function processDeclaration(rawDecl, declStartIndex) {
    const colonIdx = rawDecl.indexOf(":");
    if (colonIdx === -1) return;
    const prop = rawDecl.slice(0, colonIdx).trim().toLowerCase();
    const value = rawDecl.slice(colonIdx + 1).trim();
    if (!prop || !value || prop.startsWith("--")) return;

    const line = indexToLine(lineStarts, declStartIndex);
    const selector = activeSelectorChain(stack);
    const kfFrame = currentKeyframesFrame(stack);
    const inReduced = isInsideReducedMotion(stack);
    const inStarting = isInsideStartingStyle(stack);
    const valueLower = value.toLowerCase();
    const isInfinite = /\binfinite\b/.test(valueLower);

    if (prop === "transition" || prop === "transition-property" || prop === "animation" || prop === "animation-name") {
      if (valueLower !== "none" && valueLower !== "0s" && valueLower !== "0ms") {
        ctx.motionConstructCount++;
      }
    }

    if (inReduced) return;

    // 1. transition: all
    if ((prop === "transition" || prop === "transition-property") && splitTopLevelCommas(valueLower).some((seg) => /^all\b/.test(seg) || /\ball\b/.test(seg.split(/\s+/)[0] || ""))) {
      ctx.addFinding({
        rule: "transition-all",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: `${prop}: ${value.slice(0, 80)}`,
        message: "Avoid `transition: all`; list exact compositor properties (`transform`, `opacity`) instead.",
      });
    }

    // 2. Layout-thrashing properties
    if (prop === "transition" || prop === "transition-property") {
      const origSegs = splitTopLevelCommas(value);
      const lowerSegs = origSegs.map((s) => s.toLowerCase());
      for (let idx = 0; idx < lowerSegs.length; idx++) {
        const seg = lowerSegs[idx];
        const origSeg = origSegs[idx];
        const firstWord = seg.split(/\s+/)[0] || "";
        // Ignore zero-duration instant snaps (e.g. `height 0s`)
        const segDurations = extractCssDurationsMs(seg);
        if (segDurations.length > 0 && segDurations.every((d) => d === 0)) continue;
        if (LAYOUT_PROPS_CSS.has(firstWord)) {
          ctx.addFinding({
            rule: "layout-thrashing-animation",
            severity: "ERROR",
            file: fileRel,
            line,
            snippet: `${prop}: ${origSeg.slice(0, 70)}`,
            message: `Animating layout property \`${firstWord}\` forces Layout + Paint + Composite every frame; prefer \`transform\` or \`clip-path\`.`,
          });
        }
      }
    } else if (kfFrame && LAYOUT_PROPS_CSS.has(prop)) {
      ctx.addFinding({
        rule: "layout-thrashing-animation",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: `@keyframes ${kfFrame.keyframeName} { ${prop}: ${value.slice(0, 50)} }`,
        message: `Keyframes animating layout property \`${prop}\` trigger reflow on every tick; prefer \`transform\` or \`clip-path\`.`,
      });
    }

    // 3. ease-in on UI (strictly exclude ease-in-out)
    if (
      (prop === "transition" || prop === "transition-timing-function" || prop === "animation" || prop === "animation-timing-function") &&
      /\bease-in(?!-out)\b/i.test(valueLower)
    ) {
      ctx.addFinding({
        rule: "ease-in-ui",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: `${prop}: ${value.slice(0, 80)}`,
        message: "`ease-in` delays initial visual response and terminates abruptly; use custom `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) for entrances/exits.",
      });
    }

    // 4. Excessive durations (> 500ms error/warn; 301-500ms info on non-overlay UI)
    if (
      (prop === "transition" || prop === "transition-duration" || prop === "animation" || prop === "animation-duration") &&
      !isInfinite &&
      !AMBIENT_KEYFRAME_RE.test(valueLower) &&
      !(kfFrame && (AMBIENT_KEYFRAME_RE.test(kfFrame.keyframeName) || infiniteKeyframeNames.has(kfFrame.keyframeName)))
    ) {
      const origSegs = splitTopLevelCommas(value);
      const lowerSegs = origSegs.map((s) => s.toLowerCase());
      for (let idx = 0; idx < lowerSegs.length; idx++) {
        const seg = lowerSegs[idx];
        const origSeg = origSegs[idx];
        if (/\binfinite\b/.test(seg)) continue;
        // Skip deliberate hold-to-confirm pattern (`:active` + `linear` + `clip-path`)
        if (/:active\b/.test(selector) && /\bclip-path\b/.test(seg) && /\blinear\b/.test(seg)) continue;
        const times = extractCssDurationsMs(seg);
        if (times.length === 0) continue;
        const dur = times[0]; // first time token in CSS shorthand is duration (second is delay)
        if (dur > thresholds.uiDurationErrorMs) {
          ctx.addFinding({
            rule: "excessive-duration",
            severity: "WARN",
            file: fileRel,
            line,
            snippet: `${prop}: ${origSeg.slice(0, 70)}`,
            message: `Duration ${dur}ms exceeds ${thresholds.uiDurationErrorMs}ms UI upper bound (confirm whether this is an intentional marketing/demo beat).`,
          });
        } else if (dur > thresholds.uiDurationWarnMs && !OVERLAY_EXEMPT_RE.test(selector) && !OVERLAY_EXEMPT_RE.test(fileRel)) {
          ctx.addFinding({
            rule: "ui-duration-over-300ms",
            severity: "INFO",
            file: fileRel,
            line,
            snippet: `${prop}: ${origSeg.slice(0, 70)}`,
            message: `Duration ${dur}ms exceeds the 300ms interactive UI ceiling; keep non-modal/drawer/toast transitions at 150-250ms.`,
          });
        }
      }
    }

    // 5. scale(0) / scale: 0 entrances
    if (
      (prop === "transform" && /\bscale(?:3d)?\(\s*0(?:\.0+)?(?:\s*,\s*0(?:\.0+)?)*\s*\)/i.test(valueLower)) ||
      (prop === "scale" && /^0(?:\.0+)?(?:\s+0(?:\.0+)?)*$/.test(valueLower))
    ) {
      ctx.addFinding({
        rule: "scale-zero-entrance",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: `${prop}: ${value.slice(0, 80)}`,
        message: "Do not animate UI surfaces from `scale(0)`; start at `scale(0.95)` (range `0.90-0.98`) paired with `opacity: 0`.",
      });
    }

    // 6. will-change checks
    if (prop === "will-change") {
      ctx.willChangeCount++;
      ctx.willChangeLines.push({ file: fileRel, line, value: value.slice(0, 60) });
      const props = valueLower.split(/[\s,]+/).filter(Boolean);
      const isUniversal = /(?:^|[\s>+~])\*$/.test(selector) || selector.trim() === "*";
      const badProps = props.filter((p) => p === "all" || LAYOUT_PROPS_CSS.has(p));
      if (isUniversal || badProps.length > 0) {
        ctx.addFinding({
          rule: "will-change-overuse",
          severity: "WARN",
          file: fileRel,
          line,
          snippet: `${selector || "*"} { will-change: ${value} }`,
          message: isUniversal
            ? "Never apply `will-change` to universal selector `*`; promote only specific animating elements."
            : `Avoid \`will-change\` on \`${badProps.join(", ")}\`; reserve it narrowly for observed transform/opacity layer shifts.`,
        });
      }
    }

    // 7. Ungated :hover motion
    if (
      /:hover\b/i.test(selector) &&
      !hasHoverCapabilityMedia(stack) &&
      (prop === "transform" || prop === "scale" || prop === "translate" || prop === "rotate") &&
      valueLower !== "none"
    ) {
      ctx.addFinding({
        rule: "ungated-hover-motion",
        severity: "WARN",
        file: fileRel,
        line,
        snippet: `${selector} { ${prop}: ${value.slice(0, 60)} }`,
        message: "Wrap `:hover` spatial transforms in `@media (hover: hover) and (pointer: fine)` to prevent sticky hover states on touch taps.",
      });
    }

    // 8. Keyframes on rapidly-triggered/interruptible overlays
    if (
      !kfFrame &&
      !inStarting &&
      (prop === "animation" || prop === "animation-name") &&
      valueLower !== "none" &&
      INTERRUPTIBLE_UI_RE.test(selector) &&
      !AMBIENT_KEYFRAME_RE.test(valueLower)
    ) {
      ctx.addFinding({
        rule: "keyframes-on-dynamic-ui",
        severity: "WARN",
        file: fileRel,
        line,
        snippet: `${selector} { ${prop}: ${value.slice(0, 60)} }`,
        message: "Keyframes restart from zero on re-trigger; prefer CSS transitions (with `@starting-style`) or springs for dynamic overlays/toggles.",
      });
    }

    // 9. Popover/dropdown/tooltip transform-origin: center
    if (
      prop === "transform-origin" &&
      /^(center|50%(?:\s+50%)?)$/i.test(valueLower) &&
      POPOVER_ANCHORED_RE.test(selector) &&
      !/\b(modal|dialog|drawer|sheet)\b/i.test(selector)
    ) {
      ctx.addFinding({
        rule: "popover-center-origin",
        severity: "INFO",
        file: fileRel,
        line,
        snippet: `${selector} { transform-origin: ${value} }`,
        message: "Trigger-anchored popovers/menus/tooltips should scale from `var(--transform-origin)` or trigger edge rather than `center`.",
      });
    }

    // 10. Blur > 20px check on animated/transitioning filters
    if (prop === "filter" && /blur\(\s*(\d+(?:\.\d+)?)px\s*\)/i.test(valueLower)) {
      const m = /blur\(\s*(\d+(?:\.\d+)?)px\s*\)/i.exec(valueLower);
      const px = m ? Number(m[1]) : 0;
      if (px > thresholds.maxAnimatedBlurPx && (kfFrame || /\btransition\b/.test(rawCss.slice(Math.max(0, declStartIndex - 200), declStartIndex + 200)))) {
        ctx.addFinding({
          rule: "heavy-animated-blur",
          severity: "WARN",
          file: fileRel,
          line,
          snippet: `${prop}: ${value.slice(0, 60)}`,
          message: `Blur radius ${px}px exceeds ${thresholds.maxAnimatedBlurPx}px ceiling and hurts GPU fill-rate (especially in Safari).`,
        });
      }
    }
  }

  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (quote) {
      buf += ch;
      if (ch === "\\" && i + 1 < stripped.length) {
        buf += stripped[++i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === "(") {
      parenDepth++;
      buf += ch;
      continue;
    }
    if (ch === ")") {
      if (parenDepth > 0) parenDepth--;
      buf += ch;
      continue;
    }

    if (ch === "{" && parenDepth === 0) {
      const header = buf.trim();
      const isAtRule = header.startsWith("@");
      const kfMatch = /^@(?:-\w+-)?keyframes\s+([A-Za-z0-9_-]+)/i.exec(header);
      if (kfMatch) ctx.motionConstructCount++;
      stack.push({
        header,
        startLine: indexToLine(lineStarts, bufStart),
        isAtRule,
        isKeyframes: Boolean(kfMatch),
        keyframeName: kfMatch ? kfMatch[1] : "",
      });
      buf = "";
      bufStart = i + 1;
    } else if (ch === "}" && parenDepth === 0) {
      if (buf.trim()) {
        processDeclaration(buf, bufStart);
      }
      stack.pop();
      buf = "";
      bufStart = i + 1;
    } else if (ch === ";" && parenDepth === 0) {
      if (buf.trim()) {
        processDeclaration(buf, bufStart);
      }
      buf = "";
      bufStart = i + 1;
    } else {
      if (!buf.trim() && /\s/.test(ch)) {
        bufStart = i + 1;
      } else {
        buf += ch;
      }
    }
  }
}

function extractBalancedObject(text, openBraceIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openBraceIndex; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\" && i + 1 < text.length) i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      quote = c;
    } else if (c === "{") {
      depth++;
    } else if (c === "}") {
      depth--;
      if (depth === 0) return text.slice(openBraceIndex, i + 1);
    }
  }
  return text.slice(openBraceIndex, Math.min(text.length, openBraceIndex + 400));
}

function analyzeScriptAndMarkupChunk(rawCode, fileRel, ctx, thresholds) {
  const stripped = stripJsCommentsPreserveLines(rawCode);
  const lineStarts = buildLineStarts(stripped);

  // Check Tailwind classes inside strings/JSX/template markup
  const twRules = [
    {
      re: /(?:^|[\s"'`:!])(transition-all)(?=$|[\s"'`])/g,
      rule: "transition-all",
      severity: "ERROR",
      message: "Avoid Tailwind `transition-all`; specify `transition-transform`, `transition-opacity`, or explicit properties.",
    },
    {
      re: /(?:^|[\s"'`:!])(ease-in)(?=$|[\s"'`])/g,
      rule: "ease-in-ui",
      severity: "ERROR",
      message: "Avoid Tailwind `ease-in` on UI transitions; use `ease-out` or a custom cubic-bezier token.",
    },
    {
      re: /(?:^|[\s"'`:!])(scale-0)(?=$|[\s"'`])/g,
      rule: "scale-zero-entrance",
      severity: "ERROR",
      message: "Avoid Tailwind `scale-0`; start entrances at `scale-95` paired with `opacity-0`.",
    },
  ];

  for (const tw of twRules) {
    for (const m of stripped.matchAll(tw.re)) {
      const token = m[1];
      const beforeCtx = stripped.slice(Math.max(0, m.index - 24), m.index + 1);
      // Skip JS/TS object property values like `{ easing: 'ease-in' }` handled by WAAPI/Motion checks
      if (tw.rule === "ease-in-ui" && /(?:ease|easing)\s*:\s*['"`]?$/i.test(beforeCtx)) continue;
      const idx = m.index + m[0].indexOf(token);
      ctx.motionConstructCount++;
      ctx.addFinding({
        rule: tw.rule,
        severity: tw.severity,
        file: fileRel,
        line: indexToLine(lineStarts, idx),
        snippet: token,
        message: tw.message,
      });
    }
  }

  // Tailwind arbitrary transition properties e.g. transition-[width,height]
  for (const m of stripped.matchAll(/(?:^|[\s"'`:!])transition-\[([^\]]+)\]/g)) {
    ctx.motionConstructCount++;
    const props = m[1].split(/[,_]+/).map((p) => p.trim().toLowerCase());
    const bad = props.filter((p) => LAYOUT_PROPS_CSS.has(p));
    if (bad.length > 0) {
      ctx.addFinding({
        rule: "layout-thrashing-animation",
        severity: "ERROR",
        file: fileRel,
        line: indexToLine(lineStarts, m.index),
        snippet: m[0].trim(),
        message: `Tailwind \`transition-[${m[1]}]\` animates layout property \`${bad.join(", ")}\`; use \`transform\` or \`opacity\`.`,
      });
    }
  }

  // Tailwind duration-* > 500ms
  for (const m of stripped.matchAll(/(?:^|[\s"'`:!])duration-(\d+|\[[^\]]+\])(?=$|[\s"'`])/g)) {
    ctx.motionConstructCount++;
    const token = m[1];
    let ms = null;
    if (token.startsWith("[") && token.endsWith("]")) {
      ms = parseTimeToMs(token.slice(1, -1));
    } else if (/^\d+$/.test(token)) {
      ms = Number(token);
    }
    if (ms !== null && ms > thresholds.uiDurationErrorMs) {
      ctx.addFinding({
        rule: "excessive-duration",
        severity: "WARN",
        file: fileRel,
        line: indexToLine(lineStarts, m.index),
        snippet: m[0].trim(),
        message: `Tailwind duration ${ms}ms exceeds ${thresholds.uiDurationErrorMs}ms UI ceiling.`,
      });
    }
  }

  // Track presence of Tailwind transition/animate utilities
  if (/(?:^|[\s"'`:!])(transition|transition-(?:transform|opacity|colors|shadow)|animate-\w+)(?=$|[\s"'`])/m.test(stripped)) {
    ctx.motionConstructCount++;
  }

  // Inline React/CSS style object checks: transition: "all ...", willChange: "..."
  for (const m of stripped.matchAll(/\b(transition|transitionProperty)\s*:\s*['"`]\s*all\b([^'"`]*?)['"`]/gi)) {
    ctx.motionConstructCount++;
    ctx.addFinding({
      rule: "transition-all",
      severity: "ERROR",
      file: fileRel,
      line: indexToLine(lineStarts, m.index),
      snippet: m[0].slice(0, 80),
      message: "Avoid inline `transition: 'all'`; list exact animated properties.",
    });
  }

  for (const m of stripped.matchAll(/\bwillChange\s*:\s*['"`]([^'"`]+)['"`]/g)) {
    ctx.willChangeCount++;
    const val = m[1].trim().toLowerCase();
    const line = indexToLine(lineStarts, m.index);
    ctx.willChangeLines.push({ file: fileRel, line, value: val });
    const bad = val.split(/[\s,]+/).filter((p) => p === "all" || LAYOUT_PROPS_CSS.has(p));
    if (bad.length > 0) {
      ctx.addFinding({
        rule: "will-change-overuse",
        severity: "WARN",
        file: fileRel,
        line,
        snippet: m[0],
        message: `Avoid \`willChange\` on \`${bad.join(", ")}\`; restrict to observed transform/opacity layer shifts.`,
      });
    }
  }

  // Motion props: animate={{...}}, initial={{...}}, exit={{...}}, whileHover={{...}}, whileTap={{...}}
  for (const m of stripped.matchAll(/\b(initial|animate|exit|whileHover|whileTap|whileInView)\s*=\s*\{\s*\{/g)) {
    ctx.motionConstructCount++;
    const openBrace = stripped.indexOf("{", m.index + m[1].length + 1);
    const innerBrace = stripped.indexOf("{", openBrace + 1);
    if (innerBrace === -1) continue;
    const objText = extractBalancedObject(stripped, innerBrace);
    const line = indexToLine(lineStarts, m.index);

    for (const propMatch of objText.matchAll(/(?:^|[,{\s])([A-Za-z][A-Za-z0-9]*)\s*:/g)) {
      const key = propMatch[1];
      if (LAYOUT_PROPS_JS.has(key)) {
        ctx.addFinding({
          rule: "layout-thrashing-animation",
          severity: "ERROR",
          file: fileRel,
          line: indexToLine(lineStarts, innerBrace + propMatch.index),
          snippet: `${m[1]}={{ ${key}: ... }}`,
          message: `Animating \`${key}\` in Motion triggers layout on every frame (except measured accordion heights); prefer \`scale\`/\`clipPath\`/\`transform\`.`,
        });
      }
    }

    if (/\bscale\s*:\s*0(?![.\d])/m.test(objText)) {
      ctx.addFinding({
        rule: "scale-zero-entrance",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: `${m[1]}={{ scale: 0 }}`,
        message: "Avoid `scale: 0` in Motion states; start from `scale: 0.95` with `opacity: 0`.",
      });
    }
  }

  // Motion transition={{ ... }} (duration in seconds, ease: 'easeIn')
  for (const m of stripped.matchAll(/\btransition\s*=\s*\{\s*\{/g)) {
    ctx.motionConstructCount++;
    const openBrace = stripped.indexOf("{", m.index + "transition".length);
    const innerBrace = stripped.indexOf("{", openBrace + 1);
    if (innerBrace === -1) continue;
    const objText = extractBalancedObject(stripped, innerBrace);
    const line = indexToLine(lineStarts, m.index);

    if (/\bease\s*:\s*['"]easeIn['"]/i.test(objText)) {
      ctx.addFinding({
        rule: "ease-in-ui",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: objText.slice(0, 80).replace(/\s+/g, " "),
        message: "Avoid `easeIn` on UI motion; use `[0.23, 1, 0.32, 1]` (`easeOut`) instead.",
      });
    }

    const durMatch = /\bduration\s*:\s*(\d+(?:\.\d+)?|\.\d+)/.exec(objText);
    const isInfinite = /\brepeat\s*:\s*Infinity\b/.test(objText);
    if (durMatch && !isInfinite) {
      const sec = Number(durMatch[1]);
      const ms = Math.round(sec * 1000);
      if (ms > thresholds.uiDurationErrorMs) {
        ctx.addFinding({
          rule: "excessive-duration",
          severity: "WARN",
          file: fileRel,
          line,
          snippet: `transition={{ duration: ${sec} }} (${ms}ms)`,
          message: `Motion duration ${ms}ms exceeds ${thresholds.uiDurationErrorMs}ms UI upper bound.`,
        });
      }
    }
  }

  // WAAPI element.animate(keyframes, options)
  for (const m of stripped.matchAll(/\.animate\s*\(/g)) {
    ctx.motionConstructCount++;
    const snippet = stripped.slice(m.index, Math.min(stripped.length, m.index + 500));
    const line = indexToLine(lineStarts, m.index);
    if (/\beasing\s*:\s*['"]ease-in['"]/i.test(snippet)) {
      ctx.addFinding({
        rule: "ease-in-ui",
        severity: "ERROR",
        file: fileRel,
        line,
        snippet: "element.animate(..., { easing: 'ease-in' })",
        message: "Avoid `ease-in` in WAAPI options; use `cubic-bezier(0.23, 1, 0.32, 1)`.",
      });
    }
    const durMatch = /\bduration\s*:\s*(\d+(?:\.\d+)?)/.exec(snippet);
    const isInf = /\biterations\s*:\s*Infinity\b/.test(snippet);
    if (durMatch && !isInf) {
      const ms = Number(durMatch[1]);
      if (ms > thresholds.uiDurationErrorMs) {
        ctx.addFinding({
          rule: "excessive-duration",
          severity: "WARN",
          file: fileRel,
          line,
          snippet: `element.animate(..., { duration: ${ms} })`,
          message: `WAAPI duration ${ms}ms exceeds ${thresholds.uiDurationErrorMs}ms UI upper bound.`,
        });
      }
    }
  }

  // Tagged CSS template literals (css`...` or styled.x`...`)
  for (const m of stripped.matchAll(/(?:\bcss|\bstyled(?:\.[A-Za-z0-9_]+|\([^)]+\)))`([\s\S]*?)`/g)) {
    const templateBody = m[1];
    const prefixNewlines = "\n".repeat(indexToLine(lineStarts, m.index) - 1);
    analyzeCssChunk(prefixNewlines + templateBody, fileRel, { ...ctx, allowLineComments: true }, thresholds);
  }

  // Inherited CSS variable writes in pointer/drag/scroll/rAF contexts
  for (const m of stripped.matchAll(/\.style\.setProperty\s*\(\s*['"`](--[^'"`]+)['"`]/g)) {
    const windowBefore = stripped.slice(Math.max(0, m.index - 450), m.index);
    if (/\b(pointermove|touchmove|mousemove|onDrag|onPointerMove|onTouchMove|onScroll|requestAnimationFrame)\b/.test(windowBefore)) {
      ctx.addFinding({
        rule: "css-var-per-frame",
        severity: "WARN",
        file: fileRel,
        line: indexToLine(lineStarts, m.index),
        snippet: `style.setProperty('${m[1]}', ...)`,
        message: "Updating an inherited CSS variable per frame triggers descendant style recalculation; mutate `element.style.transform` directly.",
      });
    }
  }

  // Reduced motion detection in JS/TS
  if (/prefers-reduced-motion|useReducedMotion|reducedMotion/i.test(stripped)) {
    ctx.reducedMotionMatches++;
  }
}

function extractSfcBlocks(raw, ext) {
  const styles = [];
  const scripts = [];
  let strippedHtml = raw;

  for (const m of raw.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi)) {
    const startLine = lineAt(raw, m.index + m[0].indexOf(">") + 1);
    const pad = "\n".repeat(startLine - 1);
    styles.push({ text: pad + m[1], allowLineComments: /\blang\s*=\s*['"](?:scss|sass|less)['"]/i.test(m[0]) });
    strippedHtml = strippedHtml.replace(m[0], "\n".repeat(m[0].split("\n").length - 1));
  }
  for (const m of raw.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    const startLine = lineAt(raw, m.index + m[0].indexOf(">") + 1);
    const pad = "\n".repeat(startLine - 1);
    scripts.push(pad + m[1]);
    strippedHtml = strippedHtml.replace(m[0], "\n".repeat(m[0].split("\n").length - 1));
  }

  return { styles, scripts, template: strippedHtml, ext };
}

export function auditMotionRepo(targetPath, extraExcludes = [], thresholds = DEFAULT_THRESHOLDS) {
  const { rootDir, files } = discoverFiles(targetPath, extraExcludes);
  const findings = [];
  let motionConstructCount = 0;
  let reducedMotionMatches = 0;
  let totalWillChange = 0;
  const willChangeByFile = new Map();

  for (const file of files) {
    const raw = readFileSync(file.full, "utf8");
    const fileWillChangeLines = [];

    const ctx = {
      allowLineComments: file.ext === ".scss" || file.ext === ".sass" || file.ext === ".less",
      get motionConstructCount() {
        return motionConstructCount;
      },
      set motionConstructCount(v) {
        motionConstructCount = v;
      },
      get reducedMotionMatches() {
        return reducedMotionMatches;
      },
      set reducedMotionMatches(v) {
        reducedMotionMatches = v;
      },
      get willChangeCount() {
        return totalWillChange;
      },
      set willChangeCount(v) {
        totalWillChange = v;
      },
      willChangeLines: fileWillChangeLines,
      addFinding(f) {
        findings.push(f);
      },
    };

    if (STYLE_EXTS.has(file.ext)) {
      if (/prefers-reduced-motion/i.test(stripCssCommentsPreserveLines(raw, ctx.allowLineComments))) {
        reducedMotionMatches++;
      }
      analyzeCssChunk(raw, file.rel, ctx, thresholds);
    } else if (SCRIPT_EXTS.has(file.ext)) {
      analyzeScriptAndMarkupChunk(raw, file.rel, ctx, thresholds);
    } else if (SFC_EXTS.has(file.ext)) {
      const { styles, scripts, template } = extractSfcBlocks(raw, file.ext);
      for (const s of styles) {
        if (/prefers-reduced-motion/i.test(stripCssCommentsPreserveLines(s.text, s.allowLineComments))) {
          reducedMotionMatches++;
        }
        analyzeCssChunk(s.text, file.rel, { ...ctx, allowLineComments: s.allowLineComments }, thresholds);
      }
      for (const sc of scripts) {
        analyzeScriptAndMarkupChunk(sc, file.rel, ctx, thresholds);
      }
      analyzeScriptAndMarkupChunk(template, file.rel, ctx, thresholds);
    }

    if (fileWillChangeLines.length > 0) {
      willChangeByFile.set(file.rel, fileWillChangeLines);
      if (fileWillChangeLines.length > thresholds.willChangeWarnMaxPerFile) {
        findings.push({
          rule: "will-change-overuse",
          severity: "WARN",
          file: file.rel,
          line: fileWillChangeLines[0].line,
          snippet: `${fileWillChangeLines.length} will-change declarations in file`,
          message: `File defines ${fileWillChangeLines.length} \`will-change\` rules (threshold <= ${thresholds.willChangeWarnMaxPerFile}); avoid preemptive GPU layer promotion.`,
        });
      }
    }
  }

  if (totalWillChange > thresholds.willChangeWarnMaxTotal) {
    findings.push({
      rule: "will-change-overuse",
      severity: "WARN",
      file: "(repository)",
      line: 1,
      snippet: `${totalWillChange} total will-change declarations`,
      message: `Repository uses ${totalWillChange} \`will-change\` declarations (threshold <= ${thresholds.willChangeWarnMaxTotal}); add only for verified transform/opacity layer shifts.`,
    });
  }

  if (thresholds.requireReducedMotionWhenAnimated && motionConstructCount > 0 && reducedMotionMatches === 0) {
    findings.push({
      rule: "missing-reduced-motion",
      severity: "WARN",
      file: "(repository)",
      line: 1,
      snippet: `${motionConstructCount} motion construct(s), 0 reduced-motion guards`,
      message: "Animations/transitions detected without `prefers-reduced-motion` or `useReducedMotion()` support; preserve gentle opacity/color feedback while dropping spatial movement.",
    });
  }

  const deduped = [];
  const seenKeys = new Set();
  for (const f of findings) {
    const key = `${f.rule}|${f.file}|${f.line}|${f.snippet}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    deduped.push(f);
  }

  const severityOrder = { ERROR: 0, WARN: 1, INFO: 2 };
  deduped.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity] || a.file.localeCompare(b.file) || a.line - b.line);

  const countsBySeverity = { ERROR: 0, WARN: 0, INFO: 0 };
  const countsByRule = {};
  for (const f of deduped) {
    countsBySeverity[f.severity] = (countsBySeverity[f.severity] || 0) + 1;
    countsByRule[f.rule] = (countsByRule[f.rule] || 0) + 1;
  }

  return {
    targetPath,
    rootDir,
    scannedFiles: files.length,
    motionConstructs: motionConstructCount,
    reducedMotionSupport: reducedMotionMatches,
    willChangeTotal: totalWillChange,
    countsBySeverity,
    countsByRule,
    findings: deduped,
  };
}

function printHumanReport(report, maxSamples) {
  console.log(`Frontend Motion Craft Audit: ${report.targetPath}`);
  console.log(
    `Scanned: ${report.scannedFiles} file(s) | Motion constructs: ${report.motionConstructs} | ` +
      `Reduced-motion guards: ${report.reducedMotionSupport} | will-change: ${report.willChangeTotal}`
  );
  console.log(
    `Findings: ${report.countsBySeverity.ERROR} ERROR, ${report.countsBySeverity.WARN} WARN, ${report.countsBySeverity.INFO} INFO`
  );

  if (report.findings.length === 0) {
    console.log("\n[PASS] No motion anti-patterns detected.");
    return;
  }

  console.log("\nRule Summary:");
  for (const [rule, count] of Object.entries(report.countsByRule).sort((a, b) => b[1] - a[1])) {
    console.log(`  - ${rule.padEnd(28)} ${count}`);
  }

  const shown = report.findings.slice(0, maxSamples);
  console.log(`\nFindings (showing ${shown.length} of ${report.findings.length}):`);
  for (const f of shown) {
    console.log(`  [${f.severity.padEnd(5)}] ${f.file}:${f.line} (${f.rule})`);
    console.log(`          ${f.snippet}`);
    console.log(`          -> ${f.message}`);
  }
  if (report.findings.length > shown.length) {
    console.log(`\n  ... ${report.findings.length - shown.length} additional finding(s) omitted (pass --max-samples or --json).`);
  }
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  }
})();
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  try {
    const thresholds = loadThresholds();
    const report = auditMotionRepo(args.targetPath, args.excludes, thresholds);
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReport(report, args.maxSamples);
    }
    if (args.strict && (report.countsBySeverity.ERROR > 0 || report.countsBySeverity.WARN > 0)) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`audit-motion error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
