#!/usr/bin/env node
/**
 * Zero-dependency HTML presentation static auditor.
 * Checks single-file self-containment, slide density budgets, keyboard navigation,
 * @media print / @page PDF export rules, prefers-reduced-motion, compositor-safe
 * motion, focus-visible rings, img alt attributes, and token-based color discipline.
 *
 * Works identically with `node` and `bun`.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SUPPORTED_EXTS = new Set([".html", ".htm"]);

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
  ".cache",
  ".vscode",
  "vendor",
]);

const DEFAULT_THRESHOLDS = {
  warnWordsPerSlide: 80,
  errorWordsPerSlide: 120,
  cjkCharsPerWordEquivalent: 2,
};

const LAYOUT_PROPS_SET = new Set([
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
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-width",
  "gap",
  "row-gap",
  "column-gap",
  "font-size",
  "flex-basis",
]);

const FONT_CDN_HOSTS = [
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "api.fontshare.com",
  "use.typekit.net",
  "rsms.me",
];

function loadMetricsConfig() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = resolve(here, "../references/metrics.json");
    if (existsSync(metricsPath)) {
      const data = JSON.parse(readFileSync(metricsPath, "utf8"));
      return {
        thresholds: {
          ...DEFAULT_THRESHOLDS,
          ...(data.densityBudgets?.auditWordThresholds ?? {}),
        },
        rulesById: new Map((data.auditRules ?? []).map((r) => [r.id, r])),
      };
    }
  } catch {
    // Fall back to built-in defaults if metrics.json is absent or moved standalone.
  }
  return { thresholds: { ...DEFAULT_THRESHOLDS }, rulesById: new Map() };
}

function parseArgs(argv) {
  const args = {
    targetPath: ".",
    json: false,
    strict: false,
    help: false,
    excludes: [],
    positionalSet: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      args.help = true;
    } else if (a === "--json") {
      args.json = true;
    } else if (a === "--strict") {
      args.strict = true;
    } else if (a === "--exclude" && i + 1 < argv.length) {
      args.excludes.push(
        ...argv[++i]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (a.startsWith("--exclude=")) {
      args.excludes.push(
        ...a
          .slice("--exclude=".length)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
    } else if (!a.startsWith("-") && !args.positionalSet) {
      args.targetPath = a;
      args.positionalSet = true;
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage: audit-deck.mjs [target-path] [options]

Audits an HTML presentation file or directory of .html decks for:
  - Single-file self-containment (unpinned/external scripts & stylesheets)
  - Slide count & per-slide word density (> 80 words warn, > 120 error)
  - Keyboard navigation handler presence
  - @media print & @page PDF export rules
  - @media (prefers-reduced-motion: reduce) support
  - transition: all & layout-thrashing animations
  - outline: none without :focus-visible replacement
  - <img> missing alt attribute
  - Hardcoded non-token colors outside :root definitions

Options:
  --json              Emit machine-readable JSON report
  --strict            Exit non-zero (1) when any error or warn finding is detected
  --exclude a,b,c     Comma-separated directory or relative path prefixes to skip
  -h, --help          Show this help message`);
}

function buildLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function offsetToLine(lineStarts, offset) {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineStarts[mid] <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Blank HTML comments while preserving newlines so line offsets remain exact.
 */
function stripHtmlCommentsPreservingLines(src) {
  return src.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "));
}

/**
 * Blank CSS /* ... *\/ comments while preserving newlines.
 */
function stripCssCommentsPreservingLines(css) {
  let out = "";
  let i = 0;
  const n = css.length;
  let quote = null;
  while (i < n) {
    const ch = css[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && i + 1 < n) {
        out += css[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }
    if (ch === "/" && css[i + 1] === "*") {
      out += "  ";
      i += 2;
      while (i < n) {
        if (css[i] === "*" && css[i + 1] === "/") {
          out += "  ";
          i += 2;
          break;
        }
        out += css[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * Parse opening/closing attributes cleanly for a single tag string.
 */
function parseAttrs(tagText) {
  const attrs = {};
  const attrRe = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  // Skip tag name at start
  const firstSpace = tagText.search(/\s/);
  if (firstSpace === -1) return attrs;
  const body = tagText.slice(firstSpace);
  let m;
  while ((m = attrRe.exec(body)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    attrs[key] = { value: val, hasValue: m[2] !== undefined || m[3] !== undefined || m[4] !== undefined };
  }
  return attrs;
}

function isRemoteUrl(url) {
  return /^(?:https?:)?\/\//i.test(url);
}

function isDataOrAnchor(url) {
  return /^(?:data:|blob:|mailto:|tel:|javascript:|#)/i.test(url);
}

function isFontCdnUrl(url) {
  const lower = url.toLowerCase();
  return FONT_CDN_HOSTS.some((h) => lower.includes(h));
}

function isPinnedRemoteUrl(url) {
  if (/(?:@latest|@next|@main|@master|\/latest\/)/i.test(url)) return false;
  return (
    /@v?\d+\.\d+/.test(url) ||
    /\/v?\d+\.\d+\.\d+(?:\/|$)/.test(url) ||
    /[?&](?:v|ver|version)=\d+(?:\.\d+)?/.test(url) ||
    /-\d+\.\d+\.\d+(?:\.min)?\.(?:js|css)(?:\?|$)/i.test(url)
  );
}

/**
 * Extract all <style> blocks with their character start offsets inside the HTML file.
 */
function extractTagBlocks(htmlNoComments, tagName) {
  const blocks = [];
  const openRe = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");
  const closeRe = new RegExp(`</${tagName}\\s*>`, "gi");
  let m;
  while ((m = openRe.exec(htmlNoComments)) !== null) {
    const attrs = parseAttrs(m[0]);
    const contentStart = m.index + m[0].length;
    closeRe.lastIndex = contentStart;
    const cm = closeRe.exec(htmlNoComments);
    if (!cm) break;
    blocks.push({
      tagStart: m.index,
      contentStart,
      contentEnd: cm.index,
      attrs,
      content: htmlNoComments.slice(contentStart, cm.index),
    });
    openRe.lastIndex = cm.index + cm[0].length;
  }
  return blocks;
}

/**
 * Find slides in HTML:
 * 1) Elements (<section>, <div>, <article>) whose class list contains exact token "slide".
 * 2) Fallback: direct element children of <deck-stage>.
 */
function extractSlides(htmlNoComments, lineStarts) {
  const slides = [];
  const tagTokenRe = /<\/?(section|div|article)\b[^>]*>/gi;
  const openStack = [];
  let m;

  while ((m = tagTokenRe.exec(htmlNoComments)) !== null) {
    const raw = m[0];
    const tag = m[1].toLowerCase();
    const isClose = raw.startsWith("</");
    if (!isClose) {
      const selfClosing = /\/\s*>$/.test(raw);
      if (selfClosing) continue;
      const attrs = parseAttrs(raw);
      const classTokens = (attrs.class?.value ?? "").split(/\s+/).filter(Boolean);
      const isSlide = classTokens.includes("slide");
      openStack.push({
        tag,
        isSlide,
        startIdx: m.index,
        contentStart: m.index + raw.length,
        line: offsetToLine(lineStarts, m.index),
        attrs,
      });
    } else {
      for (let i = openStack.length - 1; i >= 0; i--) {
        if (openStack[i].tag === tag) {
          const entry = openStack[i];
          openStack.length = i;
          if (entry.isSlide) {
            slides.push({
              index: slides.length + 1,
              line: entry.line,
              title: entry.attrs["data-title"]?.value || entry.attrs["data-label"]?.value || "",
              layout: entry.attrs["data-layout"]?.value || "",
              innerHtml: htmlNoComments.slice(entry.contentStart, m.index),
            });
          }
          break;
        }
      }
    }
  }

  // Fallback for <deck-stage> custom element children that omit class="slide"
  if (slides.length === 0) {
    const stageBlocks = extractTagBlocks(htmlNoComments, "deck-stage");
    for (const stage of stageBlocks) {
      const childTagRe = /<\/?(section|div|article)\b[^>]*>/gi;
      let depth = 0;
      let current = null;
      let cm;
      while ((cm = childTagRe.exec(stage.content)) !== null) {
        const raw = cm[0];
        const isClose = raw.startsWith("</");
        if (!isClose) {
          if (/\/\s*>$/.test(raw)) continue;
          if (depth === 0) {
            const attrs = parseAttrs(raw);
            current = {
              line: offsetToLine(lineStarts, stage.contentStart + cm.index),
              title: attrs["data-label"]?.value || attrs["data-title"]?.value || "",
              layout: attrs["data-layout"]?.value || "",
              contentStart: cm.index + raw.length,
            };
          }
          depth++;
        } else {
          depth = Math.max(0, depth - 1);
          if (depth === 0 && current) {
            slides.push({
              index: slides.length + 1,
              line: current.line,
              title: current.title,
              layout: current.layout,
              innerHtml: stage.content.slice(current.contentStart, cm.index),
            });
            current = null;
          }
        }
      }
    }
  }

  slides.sort((a, b) => a.line - b.line);
  slides.forEach((s, idx) => {
    s.index = idx + 1;
  });
  return slides;
}

/**
 * Strip balanced elements matching a class token (e.g. .notes, .speaker-notes)
 * so speaker notes do not inflate audience-facing slide word density counts.
 */
function stripHiddenNotesContainers(html) {
  let out = html;
  const noteTagRe = /<(aside|div|section|p)\b[^>]*\bclass\s*=\s*(?:"[^"]*\b(?:notes|speaker-notes)\b[^"]*"|'[^']*\b(?:notes|speaker-notes)\b[^']*')[^>]*>/i;
  let guard = 0;
  while (guard++ < 50) {
    const m = noteTagRe.exec(out);
    if (!m) break;
    const tag = m[1].toLowerCase();
    const start = m.index;
    let pos = start + m[0].length;
    let depth = 1;
    const pairRe = new RegExp(`</?${tag}\\b[^>]*>`, "gi");
    pairRe.lastIndex = pos;
    let pm;
    let end = out.length;
    while ((pm = pairRe.exec(out)) !== null) {
      if (pm[0].startsWith("</")) {
        depth--;
        if (depth === 0) {
          end = pm.index + pm[0].length;
          break;
        }
      } else if (!/\/\s*>$/.test(pm[0])) {
        depth++;
      }
    }
    out = out.slice(0, start) + " " + out.slice(end);
  }
  return out;
}

function countSlideWords(slideInnerHtml, cjkCharsPerWord) {
  let text = stripHiddenNotesContainers(slideInnerHtml);
  text = text.replace(/<script\b[\s\S]*?<\/script>/gi, " ");
  text = text.replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  text = text.replace(/<svg\b[\s\S]*?<\/svg>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&[a-z0-9#]+;/gi, " ");

  const cjkMatches = text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || [];
  const textWithoutCjk = text.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, " ");
  const latinTokens = textWithoutCjk.match(/[A-Za-z0-9][A-Za-z0-9'._/-]*/g) || [];

  const cjkWordEq = cjkMatches.length > 0 ? Math.ceil(cjkMatches.length / cjkCharsPerWord) : 0;
  return {
    words: latinTokens.length + cjkWordEq,
    latinWords: latinTokens.length,
    cjkChars: cjkMatches.length,
  };
}

/**
 * Replace balanced var(...) calls with a placeholder token so fallback hex literals
 * inside var(--bg, #fff) are never misflagged as hardcoded colors.
 */
function stripVarFunctions(value) {
  let out = "";
  let i = 0;
  while (i < value.length) {
    if (value.slice(i, i + 4).toLowerCase() === "var(") {
      let depth = 1;
      i += 4;
      while (i < value.length && depth > 0) {
        if (value[i] === "(") depth++;
        else if (value[i] === ")") depth--;
        i++;
      }
      out += "var(--_)";
    } else {
      out += value[i];
      i++;
    }
  }
  return out;
}

/**
 * Strip url(...) calls so data-URI SVGs or file names with hex strings aren't flagged.
 */
function stripUrlFunctions(value) {
  return value.replace(/\burl\s*\([^)]*\)/gi, "url(...)");
}

/**
 * Parse top-level CSS blocks from a clean (comment-stripped) stylesheet string.
 * Returns { selectorOrAtRule, body, bodyStartOffset, headerOffset }.
 */
function parseCssBlocks(css) {
  const blocks = [];
  let i = 0;
  const n = css.length;
  let quote = null;

  while (i < n) {
    // Skip whitespace
    while (i < n && /\s/.test(css[i])) i++;
    if (i >= n) break;

    const headerStart = i;
    while (i < n) {
      const ch = css[i];
      if (quote) {
        if (ch === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        i++;
        continue;
      }
      if (ch === "{") break;
      if (ch === ";") {
        // At-rule statement without block (e.g. @import)
        i++;
        break;
      }
      i++;
    }
    if (i >= n || css[i] !== "{") continue;

    const header = css.slice(headerStart, i).trim();
    const bodyStart = i + 1;
    i++;
    let depth = 1;
    while (i < n && depth > 0) {
      const ch = css[i];
      if (quote) {
        if (ch === "\\" && i + 1 < n) {
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        i++;
        continue;
      }
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
      i++;
    }
    const bodyEnd = depth === 0 ? i - 1 : n;
    blocks.push({
      header,
      headerOffset: headerStart,
      bodyStartOffset: bodyStart,
      body: css.slice(bodyStart, bodyEnd),
    });
  }
  return blocks;
}

function isTokenDefinitionHeader(header) {
  const h = header.toLowerCase();
  return (
    h === ":root" ||
    h.includes(":root") ||
    /^html(?:\[|$|\s|\.)/.test(h) ||
    h.includes("[data-theme") ||
    /^\.(?:dark|light|dark-mode|theme-|tpl-)/.test(h)
  );
}

function checkCssRules(cssRaw, baseOffsetInFile, lineStarts, push, options = {}) {
  const css = stripCssCommentsPreservingLines(cssRaw);
  const blocks = parseCssBlocks(css);

  let hasFocusVisibleReplacement = false;
  const focusVisibleRuleCheck = (blockList) => {
    for (const blk of blockList) {
      if (/:focus-visible\b/i.test(blk.header)) {
        const hasVisibleRing =
          (/\boutline\s*:\s*(?!none\b|0\b)[^;]+/i.test(blk.body) || /\bbox-shadow\s*:\s*(?!none\b)[^;]+/i.test(blk.body)) &&
          !/\boutline\s*:\s*(?:none|0)\b/i.test(blk.body);
        if (hasVisibleRing) return true;
      }
      if (/^@media\b/i.test(blk.header)) {
        if (focusVisibleRuleCheck(parseCssBlocks(blk.body))) return true;
      }
    }
    return false;
  };
  hasFocusVisibleReplacement = options.fileHasFocusVisibleReplacement || focusVisibleRuleCheck(blocks);

  const checkFlatDeclarations = (body, bodyOffset, allowTokenOnlyContext, inPrintMedia) => {
    // Strip nested inner blocks if any (though flat rules don't have them)
    const declRe = /(?:^|[;{])\s*([*A-Za-z_-][\w-]*)\s*:\s*([^;{}]+)/g;
    let dm;
    while ((dm = declRe.exec(body)) !== null) {
      const prop = dm[1].toLowerCase();
      const val = dm[2].trim();
      const absOffset = baseOffsetInFile + bodyOffset + dm.index;
      const line = offsetToLine(lineStarts, absOffset);

      // Skip custom property declarations (--bg: #fff)
      if (prop.startsWith("--")) continue;

      if (prop === "transition" || prop === "transition-property") {
        // Check transition: all
        const segments = val.split(",");
        for (const seg of segments) {
          const trimmedSeg = seg.trim();
          const firstToken = trimmedSeg.split(/\s+/)[0]?.toLowerCase() ?? "";
          if (firstToken === "all") {
            push("transition-all", line, "`transition: all` animates unintended properties; specify `transform` / `opacity`", `${prop}: ${val}`);
          } else if (LAYOUT_PROPS_SET.has(firstToken)) {
            push(
              "layout-thrashing-animation",
              line,
              `Transition animates layout-triggering property \`${firstToken}\`; swap to \`transform\` or \`clip-path\``,
              `${prop}: ${val}`
            );
          }
        }
      }

      if (prop === "transform" && /\bscale\s*\(\s*0(?:\s*[),]|$)/i.test(val)) {
        // Note: scale(0.95) has '.', scale(0) or scale(0, 0) matches above
        if (!/\bscale\s*\(\s*0\./.test(val)) {
          push("scale-zero-animation", line, "Avoid scaling from/to `scale(0)`; start entrances from `>= scale(0.90)`", `${prop}: ${val}`);
        }
      }

      if ((prop === "display" && val.toLowerCase() === "none") && allowTokenOnlyContext === "slide-selector") {
        push(
          "display-none-slide-hiding",
          line,
          "Avoid `display: none` on `.slide` (later flex/grid rules can override it); use `visibility: hidden; opacity: 0; pointer-events: none`",
          `${prop}: ${val}`
        );
      }

      // Hardcoded color check (skip inside @media print fallback where #fff/#000 page resets live)
      if (!inPrintMedia && !allowTokenOnlyContext) {
        const sanitized = stripUrlFunctions(stripVarFunctions(val));
        const colorMatch = sanitized.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch)\s*\(/i);
        if (colorMatch) {
          push(
            "hardcoded-color",
            line,
            `Hardcoded color \`${colorMatch[0]}\` outside :root tokens; use a semantic CSS variable (e.g. \`var(--accent)\`)`,
            `${prop}: ${val.slice(0, 60)}`
          );
        }
      }
    }
  };

  const walkBlocks = (blockList, parentOffset, inPrintMedia = false) => {
    for (const blk of blockList) {
      const headerLower = blk.header.toLowerCase();
      const absHeaderLine = offsetToLine(lineStarts, baseOffsetInFile + parentOffset + blk.headerOffset);

      if (headerLower.startsWith("@keyframes")) {
        const frames = parseCssBlocks(blk.body);
        for (const frame of frames) {
          const declRe = /(?:^|[;{])\s*([A-Za-z_-][\w-]*)\s*:\s*([^;{}]+)/g;
          let dm;
          while ((dm = declRe.exec(frame.body)) !== null) {
            const prop = dm[1].toLowerCase();
            const val = dm[2].trim();
            const line = offsetToLine(
              lineStarts,
              baseOffsetInFile + parentOffset + blk.bodyStartOffset + frame.bodyStartOffset + dm.index
            );
            if (LAYOUT_PROPS_SET.has(prop)) {
              push(
                "layout-thrashing-animation",
                line,
                `\`@keyframes\` animates layout property \`${prop}\`; prefer \`transform\`, \`opacity\`, or \`clip-path\``,
                `${blk.header} -> ${prop}: ${val}`
              );
            }
            if (prop === "transform" && /\bscale\s*\(\s*0(?:\s*[),]|$)/i.test(val) && !/\bscale\s*\(\s*0\./.test(val)) {
              push("scale-zero-animation", line, "`@keyframes` uses `scale(0)`; start entrances from `>= scale(0.90)`", `${prop}: ${val}`);
            }
          }
        }
        continue;
      }

      if (headerLower.startsWith("@media") || headerLower.startsWith("@supports") || headerLower.startsWith("@layer")) {
        const childPrint = inPrintMedia || /@media\b[^{]*\bprint\b/i.test(blk.header);
        const nested = parseCssBlocks(blk.body);
        walkBlocks(nested, parentOffset + blk.bodyStartOffset, childPrint);
        continue;
      }

      if (headerLower.startsWith("@page") || headerLower.startsWith("@font-face")) {
        continue;
      }

      // Focus outline check
      if (/\boutline(?:-width)?\s*:\s*(?:none|0)\b/i.test(blk.body)) {
        const isFocusVisibleRule = /:focus-visible\b/i.test(blk.header);
        const hasShadowRingInRule = /\bbox-shadow\s*:\s*(?!none\b)[^;]+/i.test(blk.body);
        if (isFocusVisibleRule && !hasShadowRingInRule) {
          push(
            "outline-none-no-replacement",
            absHeaderLine,
            "`:focus-visible` removes focus outline without providing a visible `box-shadow` ring",
            blk.header
          );
        } else if (!isFocusVisibleRule && !hasFocusVisibleReplacement && !hasShadowRingInRule) {
          push(
            "outline-none-no-replacement",
            absHeaderLine,
            "`outline: none` / `0` without a visible `:focus-visible` focus indicator",
            blk.header
          );
        }
      }

      const isTokenScope = isTokenDefinitionHeader(blk.header);
      const isBareSlideSelector = /(?:^|[\s,])\.slide(?:\s*$|[\s,{])/.test(blk.header);
      const contextFlag = isTokenScope ? true : isBareSlideSelector ? "slide-selector" : false;
      checkFlatDeclarations(blk.body, parentOffset + blk.bodyStartOffset, contextFlag, inPrintMedia);
    }
  };

  walkBlocks(blocks, 0, false);
}

export function auditDeckFile(absPath, relPath, thresholds, rulesById) {
  const raw = readFileSync(absPath, "utf8");
  const lineStarts = buildLineStarts(raw);
  const clean = stripHtmlCommentsPreservingLines(raw);
  const findings = [];
  const seenKeys = new Set();

  const push = (ruleId, line, message, snippet = "") => {
    const dedupKey = `${ruleId}:${line}:${message}`;
    if (seenKeys.has(dedupKey)) return;
    seenKeys.add(dedupKey);
    const meta = rulesById.get(ruleId);
    findings.push({
      file: relPath,
      line,
      ruleId,
      severity: meta?.severity ?? "warn",
      category: meta?.category ?? "general",
      message,
      snippet: snippet.replace(/\s+/g, " ").trim().slice(0, 120),
    });
  };

  const fileDir = dirname(absPath);
  const linkedLocalCssContents = [];
  const linkedLocalJsContents = [];

  // 1. Check external stylesheets & scripts
  const linkRe = /<link\b[^>]*>/gi;
  let m;
  while ((m = linkRe.exec(clean)) !== null) {
    const attrs = parseAttrs(m[0]);
    const rel = (attrs.rel?.value ?? "").toLowerCase();
    const href = (attrs.href?.value ?? "").trim();
    if (!href || isDataOrAnchor(href)) continue;
    if (!rel.split(/\s+/).includes("stylesheet")) continue;

    const line = offsetToLine(lineStarts, m.index);
    if (isRemoteUrl(href)) {
      if (isFontCdnUrl(href)) {
        push(
          "external-font-stylesheet",
          line,
          `External webfont stylesheet (${href}); verify system fallback fonts are defined for offline playback`,
          m[0]
        );
      } else if (!isPinnedRemoteUrl(href)) {
        push(
          "external-unpinned-asset",
          line,
          `Unpinned external stylesheet URL (${href}); inline CSS or pin an explicit version`,
          m[0]
        );
      } else {
        push(
          "external-remote-asset",
          line,
          `Remote stylesheet (${href}) breaks offline single-file portability; inline CSS for standalone decks`,
          m[0]
        );
      }
    } else {
      push(
        "non-self-contained-asset",
        line,
        `External local stylesheet (${href}) breaks single-file HTML portability; inline inside <style>`,
        m[0]
      );
      const localTarget = resolve(fileDir, href.split("?")[0].split("#")[0]);
      if (existsSync(localTarget)) {
        try {
          linkedLocalCssContents.push(readFileSync(localTarget, "utf8"));
        } catch {
          // ignore read error
        }
      } else {
        push("missing-local-asset", line, `Referenced stylesheet does not exist on disk: ${href}`, m[0]);
      }
    }
  }

  const scriptBlocks = extractTagBlocks(clean, "script");
  for (const sb of scriptBlocks) {
    const src = (sb.attrs.src?.value ?? "").trim();
    if (!src || isDataOrAnchor(src)) continue;
    const line = offsetToLine(lineStarts, sb.tagStart);
    if (isRemoteUrl(src)) {
      if (!isPinnedRemoteUrl(src)) {
        push(
          "external-unpinned-asset",
          line,
          `Unpinned external script URL (${src}); inline JS or pin an explicit version`,
          `<script src="${src}">`
        );
      } else {
        push(
          "external-remote-asset",
          line,
          `Remote script (${src}) breaks offline single-file portability; inline JS or omit if unused`,
          `<script src="${src}">`
        );
      }
    } else {
      push(
        "non-self-contained-asset",
        line,
        `External local script (${src}) breaks single-file HTML portability; inline inside <script>`,
        `<script src="${src}">`
      );
      const localTarget = resolve(fileDir, src.split("?")[0].split("#")[0]);
      if (existsSync(localTarget)) {
        try {
          linkedLocalJsContents.push(readFileSync(localTarget, "utf8"));
        } catch {
          // ignore
        }
      } else {
        push("missing-local-asset", line, `Referenced script does not exist on disk: ${src}`, `<script src="${src}">`);
      }
    }
  }

  // 2. Slide count & per-slide word-count density
  const slides = extractSlides(clean, lineStarts);
  const slideStats = [];
  if (slides.length === 0) {
    push("no-slides-found", 1, "No slides found (expected elements with class=\"slide\" or <deck-stage> children)");
  } else {
    for (const s of slides) {
      const counts = countSlideWords(s.innerHtml, thresholds.cjkCharsPerWordEquivalent);
      slideStats.push({ slide: s.index, line: s.line, title: s.title, ...counts });
      const label = s.title ? `Slide ${s.index} ("${s.title}")` : `Slide ${s.index}`;
      const cjkNote = counts.cjkChars > 0 ? ` [${counts.latinWords} Latin + ${counts.cjkChars} CJK chars]` : "";
      if (counts.words > thresholds.errorWordsPerSlide) {
        push(
          "slide-word-density-error",
          s.line,
          `${label} has ~${counts.words} words${cjkNote}, exceeding ${thresholds.errorWordsPerSlide}-word ceiling; split across slides`
        );
      } else if (counts.words > thresholds.warnWordsPerSlide) {
        push(
          "slide-word-density-warn",
          s.line,
          `${label} has ~${counts.words} words${cjkNote}, exceeding ${thresholds.warnWordsPerSlide}-word density target`
        );
      }
    }
  }

  // 3. Keyboard navigation check (inline scripts + linked local scripts)
  const inlineJs = scriptBlocks.filter((sb) => !sb.attrs.src).map((sb) => sb.content).join("\n");
  const allJs = [inlineJs, ...linkedLocalJsContents].join("\n");
  const hasKeyListener = /addEventListener\s*\(\s*['"]key(?:down|up|press)['"]|\.onkeydown\b/.test(allJs);
  const hasSlideKeyBindings =
    /(?:ArrowRight|ArrowLeft|PageDown|PageUp|Spacebar|\bSpace\b|keyCode\s*===?\s*(?:37|38|39|40|32)|['"]\s+['"])/.test(allJs);
  if (!(hasKeyListener && hasSlideKeyBindings)) {
    push(
      "missing-keyboard-nav",
      1,
      "Missing keyboard slide navigation handler (expected keydown listener handling ArrowLeft/ArrowRight/Space/PageUp/PageDown)"
    );
  }

  // 4 & 5. Inspect CSS (<style> blocks + linked local stylesheets)
  const styleBlocks = extractTagBlocks(clean, "style");
  const inlineCssCombined = styleBlocks.map((b) => b.content).join("\n");
  const allCssCombined = [inlineCssCombined, ...linkedLocalCssContents].join("\n");
  const allCssStripped = stripCssCommentsPreservingLines(allCssCombined);

  // @media print & @page (deck-stage.js injects @page dynamically in JS, so check allJs as well)
  const hasMediaPrint = /@media\b[^{]*\bprint\b/i.test(allCssStripped) || /@media\s+print\b/i.test(allJs);
  const hasAtPage = /@page\b/i.test(allCssStripped) || /@page\s*\{/i.test(allJs);
  if (!hasMediaPrint) {
    push("missing-print-styles", 1, "Missing `@media print` rules for clean 1-slide-per-page PDF export");
  }
  if (!hasAtPage) {
    push(
      "missing-print-page-rule",
      1,
      "Missing `@page` rule (e.g. `@page { size: 1920px 1080px; margin: 0; }`) for exact 16:9 landscape PDF export"
    );
  }

  // prefers-reduced-motion
  const hasAnimations =
    /\b(?:transition|animation)\s*:|@keyframes\b|\bclass\s*=\s*["'][^"']*\breveal\b|\bdata-anim\b/i.test(
      allCssStripped + "\n" + clean
    );
  const hasReducedMotion = /@media\b[^{]*prefers-reduced-motion\s*:\s*reduce/i.test(allCssStripped);
  if (hasAnimations && !hasReducedMotion) {
    push(
      "missing-reduced-motion",
      1,
      "Deck defines animations/transitions without an `@media (prefers-reduced-motion: reduce)` guard"
    );
  }

  // Check if deck has a valid :focus-visible replacement anywhere in combined CSS
  const fileHasFocusVisibleReplacement =
    /:focus-visible\s*\{[^}]*(?:\boutline\s*:\s*(?!none\b|0\b)[^;]+|\bbox-shadow\s*:\s*(?!none\b)[^;]+)/i.test(
      allCssStripped
    );

  // Inspect inline <style> blocks with accurate line numbers
  for (const sb of styleBlocks) {
    checkCssRules(sb.content, sb.contentStart, lineStarts, push, {
      fileHasFocusVisibleReplacement,
    });
  }

  // Inspect inline style="..." attributes on HTML elements
  const styleAttrRe = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = styleAttrRe.exec(clean)) !== null) {
    const val = m[1] ?? m[2] ?? "";
    const line = offsetToLine(lineStarts, m.index);
    const declRe = /(?:^|;)\s*([*A-Za-z_-][\w-]*)\s*:\s*([^;]+)/g;
    let dm;
    while ((dm = declRe.exec(val)) !== null) {
      const prop = dm[1].toLowerCase();
      const propVal = dm[2].trim();
      if (prop.startsWith("--")) continue;

      if (prop === "transition" || prop === "transition-property") {
        const firstToken = propVal.split(/\s+/)[0]?.toLowerCase() ?? "";
        if (firstToken === "all") {
          push("transition-all", line, "Inline `transition: all` detected; specify `transform` / `opacity`", m[0]);
        } else if (LAYOUT_PROPS_SET.has(firstToken)) {
          push(
            "layout-thrashing-animation",
            line,
            `Inline transition animates layout property \`${firstToken}\``,
            m[0]
          );
        }
      }
      if (/\boutline(?:-width)?\s*:\s*(?:none|0)\b/i.test(`${prop}:${propVal}`) && !fileHasFocusVisibleReplacement) {
        push("outline-none-no-replacement", line, "Inline `outline: none` without `:focus-visible` replacement", m[0]);
      }

      const sanitized = stripUrlFunctions(stripVarFunctions(propVal));
      const colorMatch = sanitized.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch)\s*\(/i);
      if (colorMatch) {
        push(
          "hardcoded-color",
          line,
          `Hardcoded inline color \`${colorMatch[0]}\`; reference a semantic CSS variable token`,
          `${prop}: ${propVal.slice(0, 50)}`
        );
      }
    }
  }

  // 7. Inline SVG/HTML checks: <img> missing alt, viewport zoom disabled
  // Blank <script> and <style> content before scanning HTML markup tags
  let htmlOnly = clean;
  for (let i = scriptBlocks.length - 1; i >= 0; i--) {
    const b = scriptBlocks[i];
    htmlOnly =
      htmlOnly.slice(0, b.contentStart) +
      htmlOnly.slice(b.contentStart, b.contentEnd).replace(/[^\n]/g, " ") +
      htmlOnly.slice(b.contentEnd);
  }
  for (let i = styleBlocks.length - 1; i >= 0; i--) {
    const b = styleBlocks[i];
    htmlOnly =
      htmlOnly.slice(0, b.contentStart) +
      htmlOnly.slice(b.contentStart, b.contentEnd).replace(/[^\n]/g, " ") +
      htmlOnly.slice(b.contentEnd);
  }

  const imgRe = /<img\b[^>]*>/gi;
  while ((m = imgRe.exec(htmlOnly)) !== null) {
    const attrs = parseAttrs(m[0]);
    if (!Object.prototype.hasOwnProperty.call(attrs, "alt")) {
      push("img-missing-alt", offsetToLine(lineStarts, m.index), "`<img>` missing `alt` attribute", m[0]);
    }
  }

  const metaRe = /<meta\b[^>]*>/gi;
  while ((m = metaRe.exec(htmlOnly)) !== null) {
    const attrs = parseAttrs(m[0]);
    if ((attrs.name?.value ?? "").toLowerCase() === "viewport") {
      const content = (attrs.content?.value ?? "").toLowerCase();
      if (/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\.0+)?\b/.test(content)) {
        push(
          "viewport-zoom-disabled",
          offsetToLine(lineStarts, m.index),
          "Viewport meta disables user pinch-zoom (`user-scalable=no` or `maximum-scale=1`)",
          m[0]
        );
      }
    }
  }

  // Also check CSS class "transition-all" or "outline-none" in HTML markup
  const utilityClassRe = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = utilityClassRe.exec(htmlOnly)) !== null) {
    const cls = m[1] ?? m[2] ?? "";
    const line = offsetToLine(lineStarts, m.index);
    if (/\btransition-all\b/.test(cls)) {
      push("transition-all", line, "Utility `transition-all` animates layout/paint properties; list explicit properties", m[0]);
    }
    if (/\boutline-none\b/.test(cls) && !/\bfocus-visible:/.test(cls) && !fileHasFocusVisibleReplacement) {
      push("outline-none-no-replacement", line, "`outline-none` without `focus-visible:` replacement", m[0]);
    }
  }

  findings.sort((a, b) => a.line - b.line || a.ruleId.localeCompare(b.ruleId));

  const totalWords = slideStats.reduce((sum, s) => sum + s.words, 0);
  const maxWords = slideStats.reduce((max, s) => Math.max(max, s.words), 0);

  return {
    file: relPath,
    slideCount: slides.length,
    avgWordsPerSlide: slides.length > 0 ? Math.round((totalWords / slides.length) * 10) / 10 : 0,
    maxWordsPerSlide: maxWords,
    slides: slideStats,
    findings,
  };
}

export function auditDecks(targetPath, extraExcludes = []) {
  const absTarget = resolve(targetPath);
  if (!existsSync(absTarget)) {
    throw new Error(`Target path does not exist: ${targetPath}`);
  }
  const { thresholds, rulesById } = loadMetricsConfig();
  const excludeSet = new Set([...IGNORED_DIRS, ...extraExcludes]);
  const stat = statSync(absTarget);
  const files = [];

  if (stat.isFile()) {
    const ext = extname(absTarget).toLowerCase();
    if (!SUPPORTED_EXTS.has(ext)) {
      throw new Error(`Unsupported file extension "${ext}" (expected .html or .htm)`);
    }
    files.push({ full: absTarget, rel: relative(process.cwd(), absTarget) || absTarget });
  } else {
    function walk(dir, rel = "") {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        if (excludeSet.has(ent.name)) continue;
        const full = join(dir, ent.name);
        const r = rel ? `${rel}/${ent.name}` : ent.name;
        if (extraExcludes.some((ex) => r === ex || r.startsWith(`${ex}/`))) continue;
        if (ent.isDirectory()) {
          walk(full, r);
        } else if (SUPPORTED_EXTS.has(extname(ent.name).toLowerCase())) {
          files.push({ full, rel: r });
        }
      }
    }
    walk(absTarget);
  }

  files.sort((a, b) => a.rel.localeCompare(b.rel));
  if (files.length === 0) {
    throw new Error(`No HTML deck files found under ${absTarget}; nothing was audited. Check the path and --exclude.`);
  }
  const decks = files.map((f) => auditDeckFile(f.full, f.rel, thresholds, rulesById));
  const allFindings = decks.flatMap((d) => d.findings);

  const bySeverity = { error: 0, warn: 0, info: 0 };
  const byRule = {};
  for (const f of allFindings) {
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
    byRule[f.ruleId] = (byRule[f.ruleId] ?? 0) + 1;
  }

  const totalSlides = decks.reduce((s, d) => s + d.slideCount, 0);

  return {
    targetPath: absTarget,
    summary: {
      decksScanned: decks.length,
      decksWithFindings: decks.filter((d) => d.findings.length > 0).length,
      totalSlides,
      totalFindings: allFindings.length,
      bySeverity,
      byRule,
    },
    decks: decks.map(({ slides: _slides, ...rest }) => ({
      ...rest,
      slideCount: rest.slideCount,
      slideWordCounts: _slides,
    })),
    findings: allFindings,
  };
}

function printHumanReport(report) {
  const s = report.summary;
  console.log(`HTML Presentation Deck Audit: ${report.targetPath}`);
  console.log(
    `Scanned ${s.decksScanned} deck(s) (${s.totalSlides} total slide(s)) | ` +
      `Findings: ${s.totalFindings} (${s.bySeverity.error} error, ${s.bySeverity.warn} warn, ${s.bySeverity.info} info)`
  );

  for (const deck of report.decks) {
    console.log(
      `\n## ${deck.file} — ${deck.slideCount} slide(s), avg ${deck.avgWordsPerSlide} words/slide (max ${deck.maxWordsPerSlide})`
    );
    if (deck.findings.length === 0) {
      console.log("  ✓ pass — zero presentation, export, motion, or accessibility findings.");
      continue;
    }
    for (const f of deck.findings) {
      const sevTag = f.severity === "error" ? "ERR " : f.severity === "warn" ? "WARN" : "INFO";
      console.log(`  [${sevTag}] ${f.file}:${f.line} - (${f.ruleId}) ${f.message}`);
    }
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
    const report = auditDecks(args.targetPath, args.excludes);
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReport(report);
    }
    if (args.strict && (report.summary.bySeverity.error > 0 || report.summary.bySeverity.warn > 0)) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`audit-deck error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
