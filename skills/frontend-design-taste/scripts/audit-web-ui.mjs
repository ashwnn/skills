#!/usr/bin/env node
/**
 * Zero-dependency Web UI taste, optical polish, accessibility, and ergonomics auditor.
 * Grounded in references/metrics.json thresholds. Works with both `bun` and `node`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SUPPORTED_EXTS = new Set([".tsx", ".jsx", ".html", ".vue", ".svelte", ".css"]);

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
  ".cache",
  ".vscode",
  ".claude",
  ".codex",
  ".agents",
  "vendor",
]);

const DEFAULT_THRESHOLDS = {
  inlineStyleDeclsPerTagMax: 3,
};

function loadMetricsConfig() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = resolve(here, "../references/metrics.json");
    if (existsSync(metricsPath)) {
      const data = JSON.parse(readFileSync(metricsPath, "utf8"));
      return {
        thresholds: {
          ...DEFAULT_THRESHOLDS,
          ...(data.thresholds?.surfacesAndTokens ?? {}),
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
  console.log(`Usage: audit-web-ui.mjs [target-path] [options]

Audits .tsx, .jsx, .html, .vue, .svelte, and .css files for visual taste,
optical craft, accessibility, forms, layout stability, and mobile ergonomics.

Options:
  --json              Emit machine-readable JSON output
  --strict            Exit non-zero when any error-severity finding is detected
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
  return lo; // 1-based line number
}

/**
 * Strip comments while replacing removed characters with spaces (preserving newlines)
 * so character offsets and 1-based line numbers remain invariant.
 */
function stripCommentsPreservingLines(src, ext) {
  const out = [];
  const n = src.length;
  let i = 0;
  let quote = null;

  const pushBlanked = (start, end) => {
    for (let k = start; k < end; k++) {
      out.push(src[k] === "\n" ? "\n" : " ");
    }
  };

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];

    if (quote) {
      out.push(ch);
      if (ch === "\\") {
        if (i + 1 < n) {
          out.push(src[i + 1]);
          i += 2;
          continue;
        }
      } else if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === "'" || ch === '"' || (ext !== ".css" && ch === "`")) {
      quote = ch;
      out.push(ch);
      i++;
      continue;
    }

    if (ext !== ".css" && ch === "<" && src.startsWith("<!--", i)) {
      const end = src.indexOf("-->", i + 4);
      const stop = end === -1 ? n : end + 3;
      pushBlanked(i, stop);
      i = stop;
      continue;
    }

    if (ext !== ".css" && ch === "{" && src.startsWith("{/*", i)) {
      const end = src.indexOf("*/}", i + 3);
      const stop = end === -1 ? n : end + 3;
      pushBlanked(i, stop);
      i = stop;
      continue;
    }

    if (ch === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? n : end + 2;
      pushBlanked(i, stop);
      i = stop;
      continue;
    }

    if (ext !== ".css" && ch === "/" && next === "/") {
      const prevChar = i > 0 ? src[i - 1] : "\n";
      // Avoid stripping URLs like https:// or file:// inside JSX/HTML text.
      if (prevChar !== ":" && prevChar !== "/") {
        const end = src.indexOf("\n", i + 2);
        const stop = end === -1 ? n : end;
        pushBlanked(i, stop);
        i = stop;
        continue;
      }
    }

    out.push(ch);
    i++;
  }
  return out.join("");
}

/**
 * Brace- and quote-aware tag extractor for HTML/JSX/Vue/Svelte.
 * Handles JSX expressions like onClick={() => x > 1} without terminating early on `>`.
 */
function extractOpenTags(src, lineStarts, tagNameSet) {
  const tags = [];
  const n = src.length;
  let i = 0;

  while (i < n) {
    if (src[i] !== "<") {
      i++;
      continue;
    }
    const next = src[i + 1];
    if (!next || !/[A-Za-z]/.test(next)) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n && /[A-Za-z0-9:_-]/.test(src[j])) j++;
    const tagName = src.slice(i + 1, j);
    if (!tagNameSet.has(tagName)) {
      i = j;
      continue;
    }
    const afterName = src[j];
    if (afterName && !/[\s/>]/.test(afterName)) {
      i = j;
      continue;
    }

    let braceDepth = 0;
    let quote = null;
    let k = j;
    let closed = false;
    while (k < n) {
      const c = src[k];
      if (quote) {
        if (c === "\\") {
          k += 2;
          continue;
        }
        if (c === quote) quote = null;
        k++;
        continue;
      }
      if (c === "'" || c === '"' || c === "`") {
        quote = c;
        k++;
        continue;
      }
      if (c === "{") {
        braceDepth++;
        k++;
        continue;
      }
      if (c === "}") {
        if (braceDepth > 0) braceDepth--;
        k++;
        continue;
      }
      if (c === ">" && braceDepth === 0) {
        closed = true;
        break;
      }
      k++;
    }

    if (!closed) {
      i = j;
      continue;
    }

    const fullTag = src.slice(i, k + 1);
    const selfClosing = src[k - 1] === "/";
    const attrsRaw = src.slice(j, selfClosing ? k - 1 : k);
    tags.push({
      tagName,
      attrsRaw,
      fullTag,
      startIdx: i,
      endIdx: k + 1,
      line: offsetToLine(lineStarts, i),
      selfClosing,
    });
    i = k + 1;
  }
  return tags;
}

function findMatchingCloseOffset(src, tag) {
  if (tag.selfClosing) return tag.endIdx;
  const openRe = new RegExp(`<${tag.tagName}(?=[\\s/>])`, "g");
  const closeRe = new RegExp(`</${tag.tagName}\\s*>`, "g");
  openRe.lastIndex = tag.endIdx;
  closeRe.lastIndex = tag.endIdx;

  let depth = 1;
  let pos = tag.endIdx;
  while (depth > 0 && pos < src.length) {
    openRe.lastIndex = pos;
    closeRe.lastIndex = pos;
    const nextOpen = openRe.exec(src);
    const nextClose = closeRe.exec(src);
    if (!nextClose) return src.length;
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth++;
      pos = nextOpen.index + tag.tagName.length + 1;
    } else {
      depth--;
      pos = nextClose.index + nextClose[0].length;
      if (depth === 0) return nextClose.index;
    }
  }
  return src.length;
}

function extractInlineStyleValue(attrsRaw) {
  // HTML / Vue / Svelte static style="..."
  const htmlMatch = attrsRaw.match(/\bstyle\s*=\s*(["'])([\s\S]*?)\1/);
  if (htmlMatch) return { kind: "css", value: htmlMatch[2] };

  // JSX style={{ ... }}
  const jsxIdx = attrsRaw.search(/\bstyle\s*=\s*\{\{/);
  if (jsxIdx === -1) return null;
  const openStart = attrsRaw.indexOf("{{", jsxIdx);
  let depth = 0;
  let quote = null;
  for (let i = openStart; i < attrsRaw.length; i++) {
    const ch = attrsRaw[i];
    if (quote) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return { kind: "jsx", value: attrsRaw.slice(openStart + 2, i) };
      }
    }
  }
  return null;
}

function countNonVarInlineProps(styleObj) {
  if (!styleObj) return 0;
  if (styleObj.kind === "css") {
    return styleObj.value
      .split(";")
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("--")).length;
  }
  // Split top-level JSX object properties cleanly across nested parens/braces/quotes.
  const body = styleObj.value;
  let props = [];
  let current = "";
  let depth = 0;
  let quote = null;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      current += ch;
      if (ch === "\\") {
        current += body[++i] ?? "";
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    else if (ch === "," && depth === 0) {
      if (current.trim()) props.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) props.push(current.trim());
  // Ignore CSS custom properties and pure object spread.
  return props.filter((p) => !/^['"]?--/.test(p) && !p.startsWith("...")).length;
}

function isCssSelectorFocusVisibleException(beforeText) {
  const lastBrace = beforeText.lastIndexOf("}");
  const headerSlice = beforeText.slice(lastBrace + 1);
  const openBrace = headerSlice.indexOf("{");
  if (openBrace === -1) return false;
  const selector = headerSlice.slice(0, openBrace);
  return selector.includes(":focus-visible") || selector.includes(":not(:focus-visible)");
}

function findCssRuleBody(src, index) {
  const start = src.lastIndexOf("{", index);
  const end = src.indexOf("}", index);
  if (start === -1 || end === -1) return "";
  return src.slice(start + 1, end);
}

function auditFile(fullPath, relPath, thresholds, rulesById) {
  const ext = extname(fullPath).toLowerCase();
  const raw = readFileSync(fullPath, "utf8");
  const clean = stripCommentsPreservingLines(raw, ext);
  const lineStarts = buildLineStarts(clean);
  const findings = [];

  const push = (ruleId, line, detail, snippet = "") => {
    const meta = rulesById.get(ruleId);
    findings.push({
      file: relPath,
      line,
      ruleId,
      severity: meta?.severity ?? "warn",
      category: meta?.category ?? "ui-craft",
      message: detail,
      snippet: snippet.trim().slice(0, 110),
    });
  };

  // --- CSS & <style> rules (applies to .css plus <style> blocks in .vue/.svelte/.html) ---
  const hasFocusVisibleReplacement = /:focus-visible[\s\S]{0,400}?(?:outline(?!\s*:\s*(?:none|0)\b)|box-shadow|border-color)/i.test(clean);

  if (ext === ".css" || ext === ".vue" || ext === ".svelte" || ext === ".html") {
    let m;
    const cssOutlineRe = /\boutline\s*:\s*(?:none|0)\b(?:\s*!important)?/gi;
    while ((m = cssOutlineRe.exec(clean)) !== null) {
      const ruleBody = findCssRuleBody(clean, m.index);
      const before = clean.slice(0, m.index);
      if (isCssSelectorFocusVisibleException(before)) continue;
      const hasInlineReplacement = /\bbox-shadow\s*:|\bborder-color\s*:/i.test(ruleBody);
      if (!hasInlineReplacement && !hasFocusVisibleReplacement) {
        push(
          "outline-none-no-replacement",
          offsetToLine(lineStarts, m.index),
          "`outline: none/0` without a visible `:focus-visible` ring or shadow replacement",
          m[0]
        );
      }
    }

    const cssTransAllRe = /\btransition(?:-property)?\s*:\s*all\b/gi;
    while ((m = cssTransAllRe.exec(clean)) !== null) {
      push(
        "transition-all",
        offsetToLine(lineStarts, m.index),
        "`transition: all` animates unintended properties; list explicit properties (`transform, opacity`)",
        m[0]
      );
    }

    const css100vhRe = /(?:min-|max-)?height\s*:\s*100vh\b/gi;
    while ((m = css100vhRe.exec(clean)) !== null) {
      const ruleBody = findCssRuleBody(clean, m.index);
      if (!/\b100(?:svh|dvh)\b/i.test(ruleBody)) {
        push(
          "viewport-100vh",
          offsetToLine(lineStarts, m.index),
          "`100vh` overflows behind mobile browser chrome; use `100svh` (hero) or `100dvh` (app shell)",
          m[0]
        );
      }
    }

    const cssScaleZeroRe = /\btransform\s*:\s*[^;{}]*\bscale(?:3d)?\(\s*0(?:\.0+)?\s*(?:,|\))/gi;
    while ((m = cssScaleZeroRe.exec(clean)) !== null) {
      push(
        "ai-slop-pattern",
        offsetToLine(lineStarts, m.index),
        "Animating from `scale(0)` looks abrupt; start from `scale(0.95)` paired with `opacity: 0`",
        m[0]
      );
    }

    const cssEaseInRe = /\b(?:transition|animation)(?:-timing-function)?\s*:[^;{}]*\bease-in\b(?!-out)/gi;
    while ((m = cssEaseInRe.exec(clean)) !== null) {
      push(
        "ai-slop-pattern",
        offsetToLine(lineStarts, m.index),
        "`ease-in` delays initial UI feedback and feels sluggish; use `ease-out` or a custom cubic-bezier",
        m[0]
      );
    }
  }

  // --- Markup / JSX checks ---
  if (ext !== ".css") {
    const tagNames = new Set(["div", "span", "img", "a", "button", "meta", "table", "td", "th", "input", "textarea"]);
    const tags = extractOpenTags(clean, lineStarts, tagNames);

    // Track className / class attribute utility issues
    let m;
    const twOutlineRe = /\boutline-none\b|\boutline-0\b/g;
    // Check per-tag for utility outline-none, transition-all, 100vh, ease-in, inline styles
    for (const tag of tags) {
      const attrs = tag.attrsRaw;

      // 1. outline-none without focus-visible replacement on element
      if (/\b(?:outline-none|outline-0)\b/.test(attrs)) {
        const hasReplacement =
          /\bfocus-visible:(?:ring|outline|border|shadow)|focus:(?:ring|outline)|\[&:focus-visible\]:/.test(attrs);
        if (!hasReplacement) {
          push(
            "outline-none-no-replacement",
            tag.line,
            "`outline-none` without `focus-visible:ring-*` or equivalent focus indicator on `<" + tag.tagName + ">`",
            tag.fullTag
          );
        }
      }

      // 2. Clickable <div> or <span>
      if (tag.tagName === "div" || tag.tagName === "span") {
        const hasClick = /(?:^|\s)@click(?:\.[a-z]+)*\s*=|\b(?:onClick|onclick|on:click|v-on:click)\s*=/.test(attrs);
        if (hasClick) {
          const hasRoleAndKey =
            /\brole\s*=/.test(attrs) &&
            /(?:^|\s)@key(?:down|up|press)(?:\.[a-z]+)*\s*=|\b(?:onKeyDown|onKeyUp|onKeyPress|on:keydown|on:keyup)\s*=/.test(
              attrs
            );
          push(
            "clickable-non-semantic",
            tag.line,
            hasRoleAndKey
              ? `Clickable \`<${tag.tagName}>\` uses ARIA role; prefer native \`<button>\` or \`<a>\``
              : `Clickable \`<${tag.tagName}>\` lacks semantic \`<button>\`/\`<a>\` and keyboard activation`,
            tag.fullTag
          );
        }
      }

      // 3. <img> missing alt or dimensions
      if (tag.tagName === "img") {
        const hasSpread = /\{\s*\.\.\.|v-bind=/.test(attrs);
        if (!hasSpread && !/\balt\s*=/.test(attrs)) {
          push(
            "img-missing-alt",
            tag.line,
            "`<img>` missing `alt` attribute (use descriptive text or `alt=\"\"` if decorative)",
            tag.fullTag
          );
        }
        const hasWidth = /\bwidth\s*=/.test(attrs);
        const hasHeight = /\bheight\s*=/.test(attrs);
        if (!hasSpread && (!hasWidth || !hasHeight)) {
          push(
            "img-missing-dimensions",
            tag.line,
            "`<img>` missing explicit `width` and `height` attributes to prevent CLS",
            tag.fullTag
          );
        }
      }

      // 4. target="_blank" without rel="noopener" / "noreferrer"
      if (tag.tagName === "a" && /\btarget\s*=\s*(?:\{\s*)?["']_blank["']/.test(attrs)) {
        const relMatch = attrs.match(/\brel\s*=\s*(?:\{\s*)?["']([^"']*)["']/);
        const relVal = relMatch ? relMatch[1].toLowerCase() : "";
        if (!relVal.includes("noopener") && !relVal.includes("noreferrer")) {
          push(
            "target-blank-unsafe",
            tag.line,
            "`<a target=\"_blank\">` missing `rel=\"noopener noreferrer\"`",
            tag.fullTag
          );
        }
      }

      // 5. <meta name="viewport"> disabling zoom
      if (tag.tagName === "meta" && /\bname\s*=\s*["']viewport["']/i.test(attrs)) {
        if (/user-scalable\s*=\s*(?:no|0)\b/i.test(attrs) || /maximum-scale\s*=\s*1(?:\.0+)?(?:\D|$)/i.test(attrs)) {
          push(
            "zoom-disabled",
            tag.line,
            "Viewport meta disables pinch-zoom (`user-scalable=no` / `maximum-scale=1`); size touch inputs >= 16px instead",
            tag.fullTag
          );
        }
      }

      // 6. Paste blocking inline attribute
      if (/\b(?:onPaste|onpaste|on:paste)\s*=/.test(attrs) && /preventDefault\s*\(|return\s+false/.test(attrs)) {
        push(
          "paste-blocked",
          tag.line,
          "Blocking paste (`onPaste` + `preventDefault`) breaks password managers and OTP entry",
          tag.fullTag
        );
      }
      if (/@paste(?:\.[a-z]+)*\.prevent\b/.test(attrs)) {
        push(
          "paste-blocked",
          tag.line,
          "Blocking paste (`@paste.prevent`) breaks password managers and OTP entry",
          tag.fullTag
        );
      }

      // 7. Icon-only <button> missing aria-label
      if (tag.tagName === "button" && !tag.selfClosing) {
        const hasSpread = /\{\s*\.\.\.|v-bind=/.test(attrs);
        const hasAriaLabel = /\baria-label(?:ledby)?\s*=/.test(attrs);
        if (!hasSpread && !hasAriaLabel) {
          const closeIdx = findMatchingCloseOffset(clean, tag);
          const inner = clean.slice(tag.endIdx, closeIdx);
          const hasIconChild = /<svg\b|<[A-Z]\w*Icon\b|lucide|<i\b/i.test(inner);
          const withoutTags = inner.replace(/<[^>]+>/g, " ").trim();
          // Consider dynamic JSX expressions like {label} or {children} as potential text
          const hasVisibleTextOrExpr = /\S/.test(withoutTags);
          if (hasIconChild && !hasVisibleTextOrExpr) {
            push(
              "icon-button-missing-label",
              tag.line,
              "Icon-only `<button>` missing `aria-label` or `aria-labelledby`",
              tag.fullTag
            );
          }
        }
      }

      // 8. Inline style clutter
      const inlineStyle = extractInlineStyleValue(attrs);
      const declCount = countNonVarInlineProps(inlineStyle);
      if (declCount > thresholds.inlineStyleDeclsPerTagMax) {
        push(
          "inline-style-clutter",
          tag.line,
          `Inline \`style\` has ${declCount} declarations (target <= ${thresholds.inlineStyleDeclsPerTagMax}); move static styles to CSS tokens/classes`,
          tag.fullTag
        );
      }
    }

    // Utility-class checks across JSX/HTML class attributes (transition-all, h-screen, scale-0, ease-in, standalone outline-none)
    const classAttrRe = /\bclass(?:Name)?\s*=\s*(?:["']([^"']*)["']|\{\s*`([^`]*)`\s*\})/g;
    while ((m = classAttrRe.exec(clean)) !== null) {
      const cls = m[1] ?? m[2] ?? "";
      const line = offsetToLine(lineStarts, m.index);

      if (/\btransition-all\b/.test(cls)) {
        push(
          "transition-all",
          line,
          "`transition-all` animates unintended layout/paint properties; transition explicit properties instead",
          m[0]
        );
      }
      if (/\b(?:min-h-screen|h-screen|h-\[100vh\]|min-h-\[100vh\])\b/.test(cls) && !/\b(?:svh|dvh)\b/.test(cls)) {
        push(
          "viewport-100vh",
          line,
          "`h-screen`/`min-h-screen` maps to `100vh`; prefer `min-h-[100svh]` for heroes or `h-[100dvh]` for app shells",
          m[0]
        );
      }
      if (/\bscale-0\b/.test(cls)) {
        push(
          "ai-slop-pattern",
          line,
          "`scale-0` makes elements pop in from nothing; start at `scale-95 opacity-0`",
          m[0]
        );
      }
      if (/\bease-in\b(?!-out)/.test(cls) && !cls.includes("ease-in-out")) {
        push(
          "ai-slop-pattern",
          line,
          "Tailwind `ease-in` delays initial response; switch to `ease-out`",
          m[0]
        );
      }
    }

    // Check `outline-none` inside dynamic class expressions like clsx(..., "outline-none") that didn't match static class="..."
    // Only flag lines where `outline-none` appears inside a string literal and wasn't already caught on a tag above.
    const caughtOutlineLines = new Set(findings.filter((f) => f.ruleId === "outline-none-no-replacement").map((f) => f.line));
    while ((m = twOutlineRe.exec(clean)) !== null) {
      const line = offsetToLine(lineStarts, m.index);
      if (caughtOutlineLines.has(line)) continue;
      const lineText = clean.slice(lineStarts[line - 1], lineStarts[line] ?? clean.length);
      if (/["'`][^"'`\n]*\boutline-(?:none|0)\b/.test(lineText) && !/focus-visible:|focus:ring|focus:outline/.test(lineText)) {
        push(
          "outline-none-no-replacement",
          line,
          "`outline-none` in dynamic class list without visible `focus-visible` replacement on the same line",
          lineText
        );
      }
    }

    // Also catch non-inline paste prevention patterns (`onPaste={handler}` where handler calls `preventDefault()`, or `addEventListener('paste', ... preventDefault)`)
    const pasteCallRe = /addEventListener\s*\(\s*["']paste["'][\s\S]{0,180}?preventDefault\s*\(/g;
    while ((m = pasteCallRe.exec(clean)) !== null) {
      push("paste-blocked", offsetToLine(lineStarts, m.index), "Paste event listener calls `preventDefault()`", m[0]);
    }
    const namedPasteAttrRe = /\bonPaste\s*=\s*\{\s*([A-Za-z_$][\w$]*)\s*\}/g;
    while ((m = namedPasteAttrRe.exec(clean)) !== null) {
      const fnName = m[1];
      const fnBodyRe = new RegExp(`(?:function\\s+${fnName}|const\\s+${fnName}\\s*=)[\\s\\S]{0,240}?preventDefault\\s*\\(`);
      if (fnBodyRe.test(clean)) {
        push(
          "paste-blocked",
          offsetToLine(lineStarts, m.index),
          `\`onPaste={${fnName}}\` prevents paste via \`preventDefault()\``,
          m[0]
        );
      }
    }

    // 9. Generic ASCII '...' in UI copy (excluding JS spread `...props` and file paths)
    const uiEllipsisSeenLines = new Set();
    const uiAttrEllipsisRe = /\b(?:placeholder|aria-label|title|label|alt|loadingText)\s*=\s*(?:\{\s*)?(["'])([^"'\n]*?\.\.\.[^"'\n]*)\1/g;
    while ((m = uiAttrEllipsisRe.exec(clean)) !== null) {
      const line = offsetToLine(lineStarts, m.index);
      if (!uiEllipsisSeenLines.has(line)) {
        uiEllipsisSeenLines.add(line);
        push(
          "ascii-ellipsis-ui-copy",
          line,
          "Use typographic ellipsis `…` (`U+2026`) instead of three dots `...` in UI attribute copy",
          m[0]
        );
      }
    }
    const uiTextEllipsisRe = /(?:>[ \t]*|(["'`]))([A-Za-z][^"'`\n<>]{1,60}?[A-Za-z0-9])\.\.\.(?=\s*(?:<|\1))/g;
    while ((m = uiTextEllipsisRe.exec(clean)) !== null) {
      const line = offsetToLine(lineStarts, m.index);
      const val = m[2];
      // Skip relative paths like "./foo..." or module specifiers
      if (val.startsWith("./") || val.startsWith("../") || val.includes("://")) continue;
      if (!uiEllipsisSeenLines.has(line)) {
        uiEllipsisSeenLines.add(line);
        push(
          "ascii-ellipsis-ui-copy",
          line,
          "Use typographic ellipsis `…` (`U+2026`) instead of `...` in UI copy",
          m[0]
        );
      }
    }

    // 10. Missing tabular-nums on numeric table cells or counters/timers/prices
    const fileHasTabularNums = /\btabular-nums\b|font-variant-numeric\s*:\s*tabular-nums/.test(clean);
    if (!fileHasTabularNums) {
      // Check numeric <td> cells (deduplicate to once per <table> / file)
      const numericTd = tags.find((t) => {
        if (t.tagName !== "td" || t.selfClosing) return false;
        const closeIdx = findMatchingCloseOffset(clean, t);
        const inner = clean.slice(t.endIdx, closeIdx);
        return /\$|€|£|%|\.toFixed\b|Intl\.NumberFormat|\{\s*(?:price|amount|total|count|duration|latency|score|balance|qty|quantity)\b|\b\d+(?:\.\d+)?%\b/.test(
          inner
        );
      });
      if (numericTd) {
        push(
          "missing-tabular-nums",
          numericTd.line,
          "Numeric table cell lacks `tabular-nums` (`font-variant-numeric: tabular-nums`) to prevent column misalignment",
          clean.slice(numericTd.startIdx, Math.min(clean.length, numericTd.endIdx + 60))
        );
      } else {
        // Check counter/timer/price markup elements
        const counterTagRe =
          /<(?:span|div|p|dd|strong|output)\b[^>\n]*\b(?:counter|timer|countdown|price|metric|clock|stats?)\b[^>\n]*>/i;
        const cm = counterTagRe.exec(clean);
        if (cm) {
          push(
            "missing-tabular-nums",
            offsetToLine(lineStarts, cm.index),
            "Counter/timer/price element lacks `tabular-nums` to prevent horizontal digit jitter",
            cm[0]
          );
        }
      }
    }

    // 11. AI slop tell: slate-950 + purple/indigo glow combo in same file
    if (
      /\bslate-950\b/.test(clean) &&
      /(?:from|via|to|bg)-(?:purple|indigo|violet)-[456]00|purple-500\/|indigo-500\//.test(clean) &&
      /\bblur-(?:2xl|3xl)\b|bg-gradient-to-/.test(clean)
    ) {
      const mSlop = /\bslate-950\b/.exec(clean);
      if (mSlop) {
        push(
          "ai-slop-pattern",
          offsetToLine(lineStarts, mSlop.index),
          "Generic dark-slate (`slate-950`) + blurred purple/indigo gradient cliché detected; prefer calibrated neutral surfaces + 1 purposeful accent",
          mSlop[0]
        );
      }
    }
  }

  return { file: relPath, ext, lines: lineStarts.length, findings };
}

export function auditWebUi(targetPath, extraExcludes = []) {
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
    if (SUPPORTED_EXTS.has(ext)) {
      files.push({ full: absTarget, rel: relative(process.cwd(), absTarget) || absTarget });
    }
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
    throw new Error(`No UI source (.tsx, .jsx, .html, .vue, .svelte, .css) files found under ${absTarget}; nothing was audited. Check the path and --exclude.`);
  }

  const perFile = files.map((f) => auditFile(f.full, f.rel, thresholds, rulesById));
  const allFindings = perFile.flatMap((r) => r.findings);

  const bySeverity = { error: 0, warn: 0, info: 0 };
  const byRule = {};
  for (const f of allFindings) {
    bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
    byRule[f.ruleId] = (byRule[f.ruleId] ?? 0) + 1;
  }

  return {
    targetPath: absTarget,
    summary: {
      filesScanned: files.length,
      filesWithFindings: perFile.filter((r) => r.findings.length > 0).length,
      totalFindings: allFindings.length,
      bySeverity,
      byRule,
    },
    findings: allFindings,
  };
}

function printHumanReport(report) {
  const s = report.summary;
  console.log(`Web UI Taste & Interface Audit: ${report.targetPath}`);
  console.log(
    `Scanned ${s.filesScanned} file(s) | ` +
      `Findings: ${s.totalFindings} (${s.bySeverity.error} error, ${s.bySeverity.warn} warn, ${s.bySeverity.info} info)`
  );

  if (report.findings.length === 0) {
    console.log("\n✓ pass — no interface craft or accessibility violations detected.");
    return;
  }

  let currentFile = null;
  for (const f of report.findings) {
    if (f.file !== currentFile) {
      currentFile = f.file;
      console.log(`\n## ${currentFile}`);
    }
    const sevTag = f.severity === "error" ? "ERR " : f.severity === "warn" ? "WARN" : "INFO";
    console.log(`  [${sevTag}] ${f.file}:${f.line} - (${f.ruleId}) ${f.message}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }
  try {
    const report = auditWebUi(args.targetPath, args.excludes);
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReport(report);
    }
    if (args.strict && report.summary.bySeverity.error > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`audit-web-ui error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
