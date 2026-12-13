#!/usr/bin/env node
/**
 * Zero-dependency React/Tailwind UI Component & Design-System Auditor.
 * Calibrated against empirical baselines from untitleduico/react and shadcn-ui/ui.
 * Works with both `bun` and `node`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_TARGETS = {
  fileLinesMedianMax: 140,
  fileLinesP90Max: 320,
  monolithicFileMaxLines: 400,
  monolithicFilesMaxPct: 5.0,
  hardcodedHexFilesMaxPct: 2.0,
  hardcodedColorFnFilesMaxPct: 2.0,
  rawPaletteColorFilesMaxPct: 5.0,
  rawClickableDivSpanMax: 0,
  interactiveFocusVisibleMinPct: 75.0,
  iconButtonAccessibleNameMinPct: 90.0,
  namedExportShareMinPct: 95.0,
  classMergeUtilityMinPct: 75.0,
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
  ".storybook",
  ".vscode",
  ".claude",
  ".codex",
  ".agents",
  "__tests__",
  "__mocks__",
  "__fixtures__",
]);

const BRAND_ASSET_NAME_RE =
  /(?:^|\/)(?:app-store-buttons(?:-outline)?|social-logos?|social-button|payment-icons?|integration-icons?|illustrations?|background-patterns?|logo)\.tsx$|\/(?:payment-icons|social-icons|integration-icons|shared-assets)\//i;

const INTERACTIVE_TAG_RE =
  /<(?:button|a|input|select|textarea|AriaButton|AriaLink|AriaInput|AriaTextArea|AriaCheckbox|AriaRadio|AriaSwitch|AriaTab|AriaSlider|AriaToggleButton|AriaDisclosure|AriaMenuItem|AriaListBoxItem|ButtonPrimitive|LinkPrimitive|CheckboxPrimitive|SwitchPrimitive|SelectPrimitive\.Trigger|DialogPrimitive\.Close|SheetPrimitive\.Close|TabsPrimitive\.Trigger|AccordionPrimitive\.Trigger)\b/;

const FOCUS_VISIBLE_RE =
  /\bfocus-visible:|isFocusVisible|focus:outline-|focus:ring-|focus-within:|focus-input-within|isFocusWithin|has-\[\[data-slot=[^\]]+\]:focus-visible\]/;

const OUTLINE_SUPPRESSION_RE = /\boutline-(?:none|hidden)\b/;

const SEMANTIC_CLASS_STYLESHEET_RE = /["'`][^"'`]*\bcn-[a-z-]+/;

function loadTargets() {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const metricsPath = join(here, "..", "references", "metrics.json");
    if (existsSync(metricsPath)) {
      const parsed = JSON.parse(readFileSync(metricsPath, "utf8"));
      if (parsed?.targets) {
        return { ...DEFAULT_TARGETS, ...parsed.targets };
      }
    }
  } catch {
    // Fall back to embedded defaults when script is copied standalone.
  }
  return DEFAULT_TARGETS;
}

function parseArgs(argv) {
  const args = {
    targetDir: process.cwd(),
    json: false,
    strict: false,
    help: false,
    excludes: [],
    includeBrandAssets: false,
  };
  let positionalSet = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--json") args.json = true;
    else if (a === "--strict") args.strict = true;
    else if (a === "--include-brand-assets") args.includeBrandAssets = true;
    else if (a === "--exclude" && i + 1 < argv.length) {
      args.excludes.push(...argv[++i].split(",").map((s) => s.trim()).filter(Boolean));
    } else if (a.startsWith("--exclude=")) {
      args.excludes.push(...a.slice("--exclude=".length).split(",").map((s) => s.trim()).filter(Boolean));
    } else if (!a.startsWith("-") && !positionalSet) {
      args.targetDir = resolve(a);
      positionalSet = true;
    } else if (a.startsWith("-")) {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return args;
}

function printHelp() {
  console.log(`Usage: audit-ui-components.mjs [path/to/components] [options]

Audits React/TSX component files and CSS token stylesheets against empirical
benchmarks from untitleduico/react and shadcn-ui/ui.

Options:
  --json                  Emit structured JSON output
  --strict                Exit with code 1 if any [WARN] check fails
  --exclude <dir1,dir2>   Comma-separated relative paths or directory names to skip
  --include-brand-assets  Include SVG logo/payment/social asset files in color/size checks
  -h, --help              Show this help message`);
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * (p / 100);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return Number((sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)).toFixed(1));
}

function stripJsComments(code) {
  let out = "";
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    const next = code[i + 1];
    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += "\n";
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }
    if (!inSingle && !inDouble && !inTemplate) {
      if (ch === "/" && next === "/") {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        continue;
      }
    }
    if (ch === "\\" && (inSingle || inDouble || inTemplate)) {
      out += ch + (next ?? "");
      i++;
      continue;
    }
    if (ch === "'" && !inDouble && !inTemplate) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && !inTemplate) inDouble = !inDouble;
    else if (ch === "`" && !inSingle && !inDouble) inTemplate = !inTemplate;
    out += ch;
  }
  return out;
}

function isPureSvgAsset(raw, relPosix) {
  if (BRAND_ASSET_NAME_RE.test(relPosix)) return true;
  const svgTags = (raw.match(/<(?:svg|path|circle|rect|polygon|polyline|line|ellipse|defs|linearGradient|radialGradient|stop|g)\b/g) || []).length;
  const htmlTags = (raw.match(/<(?:div|span|button|a|input|select|textarea|label|table|thead|tbody|tr|th|td|form|dialog|header|footer|main|section|nav|ul|li|p|h[1-6])\b/g) || []).length;
  return svgTags >= 8 && htmlTags <= 2;
}

function getLineNumber(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") line++;
  }
  return line;
}

/**
 * Extracts JSX opening tags `<TagName ...>` safely handling nested `{ ... }` JS expressions
 * and quoted strings inside attributes.
 */
function findJsxOpeningTags(code, tagNamesPattern) {
  const tags = [];
  const re = new RegExp(`<(${tagNamesPattern})(?=[\\s/>])`, "g");
  let m;
  while ((m = re.exec(code)) !== null) {
    const start = m.index;
    const tagName = m[1];
    // Skip TypeScript generic arguments like `Foo<div` or `Array<span`
    const prevChar = start > 0 ? code[start - 1] : " ";
    if (/[A-Za-z0-9_$]/.test(prevChar)) continue;

    let i = start + m[0].length;
    let braceDepth = 0;
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;
    let selfClosing = false;

    while (i < code.length) {
      const ch = code[i];
      const next = code[i + 1];
      if ((inSingle || inDouble || inBacktick) && ch === "\\") {
        i += 2;
        continue;
      }
      if (!inDouble && !inBacktick && ch === "'") inSingle = !inSingle;
      else if (!inSingle && !inBacktick && ch === '"') inDouble = !inDouble;
      else if (!inSingle && !inDouble && ch === "`") inBacktick = !inBacktick;
      else if (!inSingle && !inDouble && !inBacktick) {
        if (ch === "{") braceDepth++;
        else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
        else if (braceDepth === 0) {
          if (ch === "/" && next === ">") {
            selfClosing = true;
            i += 2;
            break;
          }
          if (ch === ">") {
            i += 1;
            break;
          }
        }
      }
      i++;
    }

    const attrs = code.slice(start + m[0].length, selfClosing ? i - 2 : i - 1);
    tags.push({
      tagName,
      start,
      end: i,
      attrs,
      selfClosing,
      line: getLineNumber(code, start),
    });
  }
  return tags;
}

function extractJsxSubtree(code, openTag) {
  if (openTag.selfClosing) return "";
  const closeRe = new RegExp(`</?${openTag.tagName.replace(".", "\\.")}(?=[\\s>/])`, "g");
  closeRe.lastIndex = openTag.end;
  let depth = 1;
  let m;
  while ((m = closeRe.exec(code)) !== null) {
    if (m[0].startsWith("</")) {
      depth--;
      if (depth === 0) {
        return code.slice(openTag.end, m.index);
      }
    } else {
      // Check if self-closing
      const subTags = findJsxOpeningTags(code.slice(m.index, Math.min(code.length, m.index + 600)), openTag.tagName.replace(".", "\\."));
      if (subTags[0] && !subTags[0].selfClosing) depth++;
    }
  }
  return code.slice(openTag.end, Math.min(code.length, openTag.end + 400));
}

function findColorViolations(cleanCode, relPosix) {
  const hexMatches = [];
  const fnMatches = [];
  const rawPaletteMatches = [];

  const lines = cleanCode.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    // Ignore HTML entities (`&#8230;`) and CSS attribute selectors (`[stroke='#ccc']`)
    const sanitized = lines[idx]
      .replace(/&#\d+;/g, "")
      .replace(/\[[^\]]*=\s*['"]#[0-9a-fA-F]+['"]\]/g, "");

    for (const m of sanitized.matchAll(/(?<![&\w])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g)) {
      hexMatches.push(`${relPosix}:${lineNum} (${m[0]})`);
    }

    for (const m of sanitized.matchAll(/\b(?:rgba?|hsla?|oklch|oklab)\s*\(([^)]+)\)/g)) {
      const inner = m[1];
      // Allow relative color syntax derived from CSS variables (`from var(--primary)` / `from_var(--primary)`)
      if (/\bfrom[\s_]+var\(--/.test(inner)) continue;
      fnMatches.push(`${relPosix}:${lineNum} (${m[0].slice(0, 32)})`);
    }

    for (const m of sanitized.matchAll(
      /\b(?:bg|text|border|ring|outline)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g
    )) {
      rawPaletteMatches.push(`${relPosix}:${lineNum} (${m[0]})`);
    }
  }

  return { hexMatches, fnMatches, rawPaletteMatches };
}

function extractBalancedAttrValue(attrs, attrName) {
  const idx = attrs.search(new RegExp(`\\b${attrName}\\s*=\\s*\\{`));
  if (idx === -1) return null;
  const openBrace = attrs.indexOf("{", idx);
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  for (let i = openBrace; i < attrs.length; i++) {
    const ch = attrs[i];
    if ((inSingle || inDouble || inBacktick) && ch === "\\") {
      i++;
      continue;
    }
    if (!inDouble && !inBacktick && ch === "'") inSingle = !inSingle;
    else if (!inSingle && !inBacktick && ch === '"') inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === "`") inBacktick = !inBacktick;
    else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) return attrs.slice(openBrace + 1, i);
      }
    }
  }
  return attrs.slice(openBrace + 1);
}

function findRawClickableContainers(cleanCode, relPosix) {
  const issues = [];
  const tags = findJsxOpeningTags(cleanCode, "div|span");
  for (const t of tags) {
    const handlerBody = extractBalancedAttrValue(t.attrs, "onClick");
    if (handlerBody === null) continue;

    // Exempt passive click-bubble stoppers inside labels (e.g., Checkbox hint text)
    if (/^\s*\(?[a-zA-Z_$]*\)?\s*=>\s*[a-zA-Z_$]+\.stopPropagation\(\)\s*;?\s*$/.test(handlerBody)) {
      continue;
    }

    const hasRole = /\brole\s*=/.test(t.attrs);
    const hasInteractiveRole = /\brole\s*=\s*["'](?:button|link|menuitem|tab|option|checkbox|switch|radio)["']/.test(t.attrs);
    const hasKeyHandler = /\bonKey(?:Down|Up|Press)\s*=/.test(t.attrs);
    const hasTabIndex = /\btabIndex\s*=/.test(t.attrs);

    // Exempt mouse-only focus-forwarding wrappers (`role="group"` forwarding `.focus()` to an input)
    if (/\brole\s*=\s*["']group["']/.test(t.attrs) && /\.focus\s*\(\s*\)/.test(handlerBody)) {
      continue;
    }

    if (!hasInteractiveRole || !hasKeyHandler || !hasTabIndex) {
      const missing = [];
      if (!hasRole) missing.push("role");
      else if (!hasInteractiveRole) missing.push("interactive role");
      if (!hasKeyHandler) missing.push("onKeyDown");
      if (!hasTabIndex) missing.push("tabIndex");
      issues.push(`${relPosix}:${t.line} <${t.tagName} onClick> missing ${missing.join(", ")}`);
    }
  }
  return issues;
}

function findUnlabeledIconButtons(cleanCode, relPosix) {
  const iconButtonTags = findJsxOpeningTags(
    cleanCode,
    "button|AriaButton|ButtonPrimitive|Button|CloseButton|DialogPrimitive\\.Close|SheetPrimitive\\.Close|AlertDialogPrimitive\\.Close"
  );
  let totalIconButtons = 0;
  const unlabeled = [];

  for (const t of iconButtonTags) {
    const attrs = t.attrs;
    // Skip `<Button ... />` embedded inside a Base UI `render={<Button ... />}` prop where the parent primitive provides ARIA labeling
    const beforeCtx = cleanCode.slice(Math.max(0, t.start - 40), t.start);
    if (/\brender\s*=\s*\{\s*$/.test(beforeCtx)) continue;

    const hasAccessibleProp =
      /\baria-label(?:ledby)?\s*=/.test(attrs) ||
      /\btitle\s*=/.test(attrs) ||
      /\btooltip\s*=/.test(attrs) ||
      /\bslot\s*=\s*["'](?:previous|next|close|decrement|increment|trigger)["']/.test(attrs) ||
      (/\bCloseButton\b/.test(t.tagName) && /\blabel\s*=/.test(attrs)) ||
      t.tagName === "CloseButton";

    // For reusable primitive wrappers spreading `...props`, the caller supplies label/children
    const spreadsProps = /\.\.\.(?:props|rest|otherProps|buttonProps)\b/.test(attrs);
    const hasIconOnlyHint = /\bsize\s*=\s*["']icon(?:-[a-z]+)?["']/.test(attrs) || /\bdata-icon-only\b/.test(attrs) || /\bicon(?:Leading|Trailing)?\s*=/.test(attrs);

    if (t.selfClosing) {
      if (hasIconOnlyHint && !spreadsProps && !hasAccessibleProp) {
        totalIconButtons++;
        unlabeled.push(`${relPosix}:${t.line} <${t.tagName} />`);
      } else if (hasIconOnlyHint && hasAccessibleProp) {
        totalIconButtons++;
      }
      continue;
    }

    const inner = extractJsxSubtree(cleanCode, t);
    const hasSrOnly = /\bsr-only\b|\bVisuallyHidden\b/.test(inner);
    const innerStripped = inner
      .replace(/<svg[\s\S]*?<\/svg>/g, "")
      .replace(/<[A-Z][A-Za-z0-9_.]*(?:Icon|Logo)\b[^>]*\/>/g, "")
      .replace(/<[A-Z][A-Za-z0-9_.]*(?:Icon|Logo)\b[^>]*>[\s\S]*?<\/[A-Z][A-Za-z0-9_.]*(?:Icon|Logo)>/g, "")
      .replace(/<span[^>]*className=["'][^"']*\bsr-only\b[^"']*["'][^>]*>[\s\S]*?<\/span>/g, "")
      .trim();

    const hasIconInBody = /<svg\b|<[A-Z][A-Za-z0-9_.]*(?:Icon|Logo)\b/.test(inner) || /\bicon(?:Leading|Trailing)?\s*=/.test(attrs);
    const hasVisibleTextOrChildren =
      innerStripped.length > 0 && !/^<>$|^<\/>$/.test(innerStripped);

    const looksIconOnly = (hasIconInBody && !hasVisibleTextOrChildren) || (hasIconOnlyHint && !hasVisibleTextOrChildren);
    if (!looksIconOnly) continue;

    if (spreadsProps && !hasAccessibleProp && !hasSrOnly && /\bbuttonVariants\b/.test(cleanCode)) {
      // Reusable Button component definition itself delegates label to caller.
      continue;
    }

    totalIconButtons++;
    if (!hasAccessibleProp && !hasSrOnly && !spreadsProps) {
      unlabeled.push(`${relPosix}:${t.line} <${t.tagName}>`);
    }
  }

  return { totalIconButtons, unlabeled };
}

function analyzeCssTokens(cssFiles, targetDir) {
  let cssVars = new Set();
  let hasDarkModeBlock = false;
  let hasFocusRingStyles = false;

  for (const full of cssFiles) {
    const raw = readFileSync(full, "utf8");
    for (const m of raw.matchAll(/--([a-zA-Z0-9_-]+)\s*:/g)) {
      cssVars.add(m[1]);
    }
    if (/(?:\.dark\b|\.dark-mode\b|\[data-theme=["']dark["']\]|prefers-color-scheme:\s*dark)/.test(raw)) {
      hasDarkModeBlock = true;
    }
    if (/focus-visible/.test(raw)) {
      hasFocusRingStyles = true;
    }
  }

  // Also check sibling styles/ or app/globals.css if scanning a `components/` subdirectory directly
  if (cssFiles.length === 0) {
    const parentCandidates = [
      join(targetDir, "..", "styles"),
      join(targetDir, "..", "app"),
      join(targetDir, "..", "..", "styles"),
      join(targetDir, "..", "..", "app"),
    ];
    for (const cand of parentCandidates) {
      if (!existsSync(cand)) continue;
      for (const ent of readdirSync(cand, { withFileTypes: true })) {
        if (ent.isFile() && ent.name.endsWith(".css")) {
          const raw = readFileSync(join(cand, ent.name), "utf8");
          for (const m of raw.matchAll(/--([a-zA-Z0-9_-]+)\s*:/g)) cssVars.add(m[1]);
          if (/(?:\.dark\b|\.dark-mode\b|\[data-theme=["']dark["']\]|prefers-color-scheme:\s*dark)/.test(raw)) hasDarkModeBlock = true;
          if (/focus-visible/.test(raw)) hasFocusRingStyles = true;
        }
      }
    }
  }

  return {
    scannedCssFiles: cssFiles.length,
    uniqueCssVars: cssVars.size,
    hasDarkModeBlock,
    hasFocusRingStyles,
  };
}

function analyzeTsxFile(fullPath, relPosix, cssInfo) {
  const raw = readFileSync(fullPath, "utf8");
  const lines = raw.split(/\r?\n/);
  const totalLines = lines.length;
  const sloc = lines.filter((l) => l.trim().length > 0).length;
  const clean = stripJsComments(raw);
  const pureSvgAsset = isPureSvgAsset(raw, relPosix);

  const colors = findColorViolations(clean, relPosix);
  const rawClickables = findRawClickableContainers(clean, relPosix);
  const iconButtons = findUnlabeledIconButtons(clean, relPosix);

  const isInteractiveDirect = INTERACTIVE_TAG_RE.test(clean);
  const usesExternalCnClasses = SEMANTIC_CLASS_STYLESHEET_RE.test(clean);
  const hasFocusVisible =
    FOCUS_VISIBLE_RE.test(clean) || (usesExternalCnClasses && cssInfo.hasFocusRingStyles);
  const stripsOutlineWithoutRing =
    isInteractiveDirect &&
    OUTLINE_SUPPRESSION_RE.test(clean) &&
    !hasFocusVisible &&
    !/\b(?:ring-2|focus:ring|focus:text-)\b/.test(clean);

  const namedExports =
    (clean.match(/\bexport\s+(?:async\s+)?function\s+/g) || []).length +
    (clean.match(/\bexport\s+(?:const|let|class|enum)\s+/g) || []).length +
    (clean.match(/\bexport\s*\{/g) || []).length;
  const defaultExports = (clean.match(/\bexport\s+default\b/g) || []).length;

  const usesClassMerge = /\b(?:cn|cx)\s*\(/.test(clean);
  const usesForwardRef = /\bforwardRef\b/.test(clean);
  const usesHeadless =
    /from\s+["'](?:react-aria(?:-components)?|@react-aria\/|radix-ui|@radix-ui\/|@base-ui(?:-components)?\/react|cmdk|vaul|embla-carousel-react|recharts|input-otp|react-day-picker|react-resizable-panels|sonner|@tanstack\/react-table|react-hook-form)/.test(
      raw
    );
  const usesDataSlot = /\bdata-slot\s*=/.test(clean);
  const hasAriaAttrs = /\baria-[a-z-]+\b/.test(clean);

  return {
    relPosix,
    totalLines,
    sloc,
    pureSvgAsset,
    colors,
    rawClickables,
    iconButtons,
    isInteractiveDirect,
    hasFocusVisible,
    stripsOutlineWithoutRing,
    namedExports,
    defaultExports,
    usesClassMerge,
    usesForwardRef,
    usesHeadless,
    usesDataSlot,
    hasAriaAttrs,
  };
}

export function auditComponents(targetDir, targets, options = {}) {
  if (!existsSync(targetDir)) {
    throw new Error(`Target directory does not exist: ${targetDir}`);
  }
  const extraExcludes = options.excludes || [];
  const excludeSet = new Set([...IGNORED_DIRS, ...extraExcludes]);

  const tsxFiles = [];
  const cssFiles = [];
  let skippedDemoOrTestCount = 0;

  function walk(dir, rel = "") {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (excludeSet.has(ent.name)) continue;
      const full = join(dir, ent.name);
      const r = rel ? `${rel}/${ent.name}` : ent.name;
      if (extraExcludes.some((ex) => r === ex || r.startsWith(`${ex}/`))) continue;
      if (ent.isDirectory()) {
        walk(full, r);
      } else if (ent.isFile()) {
        if (ent.name.endsWith(".css")) {
          cssFiles.push(full);
        } else if (/\.(tsx|jsx)$/.test(ent.name)) {
          if (/\.(?:demo|story|stories|test|spec)\.[jt]sx?$/.test(ent.name)) {
            skippedDemoOrTestCount++;
          } else {
            tsxFiles.push({ full, rel: r });
          }
        }
      }
    }
  }
  walk(targetDir);
  if (tsxFiles.length === 0) {
    throw new Error(`No component (.tsx, .jsx) files found under ${targetDir}; nothing was audited. Check the path and --exclude.`);
  }

  const cssInfo = analyzeCssTokens(cssFiles, targetDir);
  const allResults = tsxFiles.map((f) => analyzeTsxFile(f.full, f.rel, cssInfo));
  const brandAssetFiles = allResults.filter((r) => r.pureSvgAsset);
  const componentFiles = options.includeBrandAssets
    ? allResults
    : allResults.filter((r) => !r.pureSvgAsset);

  const lineCounts = componentFiles.map((r) => r.totalLines).sort((a, b) => a - b);
  const totalLinesSum = lineCounts.reduce((a, b) => a + b, 0);
  const totalSlocSum = componentFiles.reduce((s, r) => s + r.sloc, 0);
  const medianLines = percentile(lineCounts, 50);
  const p90Lines = percentile(lineCounts, 90);
  const p95Lines = percentile(lineCounts, 95);
  const le200Pct =
    componentFiles.length === 0
      ? 100
      : Number(((lineCounts.filter((x) => x <= 200).length / componentFiles.length) * 100).toFixed(1));

  const monolithicFiles = componentFiles
    .filter((r) => r.totalLines > targets.monolithicFileMaxLines)
    .sort((a, b) => b.totalLines - a.totalLines);
  const monolithicPct =
    componentFiles.length === 0
      ? 0
      : Number(((monolithicFiles.length / componentFiles.length) * 100).toFixed(1));

  const pct = (n, d) => (d === 0 ? 100 : Number(((n / d) * 100).toFixed(1)));
  const zeroOrPct = (n, d) => (d === 0 ? 0 : Number(((n / d) * 100).toFixed(1)));

  const hexFiles = componentFiles.filter((r) => r.colors.hexMatches.length > 0);
  const fnColorFiles = componentFiles.filter((r) => r.colors.fnMatches.length > 0);
  const rawPaletteFiles = componentFiles.filter((r) => r.colors.rawPaletteMatches.length > 0);

  const hexFilesPct = zeroOrPct(hexFiles.length, componentFiles.length);
  const fnColorFilesPct = zeroOrPct(fnColorFiles.length, componentFiles.length);
  const rawPaletteFilesPct = zeroOrPct(rawPaletteFiles.length, componentFiles.length);

  const rawClickableFindings = componentFiles.flatMap((r) => r.rawClickables);
  const interactiveDirectFiles = componentFiles.filter((r) => r.isInteractiveDirect);
  const interactiveFocusPct = pct(
    interactiveDirectFiles.filter((r) => r.hasFocusVisible).length,
    interactiveDirectFiles.length
  );
  const outlineStripIssues = componentFiles
    .filter((r) => r.stripsOutlineWithoutRing)
    .map((r) => r.relPosix);

  const totalIconButtons = componentFiles.reduce((s, r) => s + r.iconButtons.totalIconButtons, 0);
  const unlabeledIconButtons = componentFiles.flatMap((r) => r.iconButtons.unlabeled);
  const iconButtonNamedPct = pct(totalIconButtons - unlabeledIconButtons.length, totalIconButtons);

  const namedExports = componentFiles.reduce((s, r) => s + r.namedExports, 0);
  const defaultExports = componentFiles.reduce((s, r) => s + r.defaultExports, 0);
  const namedExportSharePct = pct(namedExports, namedExports + defaultExports);

  const classMergePct = pct(
    componentFiles.filter((r) => r.usesClassMerge).length,
    componentFiles.length
  );
  const headlessPct = zeroOrPct(
    componentFiles.filter((r) => r.usesHeadless).length,
    componentFiles.length
  );
  const forwardRefCount = componentFiles.reduce((s, r) => s + (r.usesForwardRef ? 1 : 0), 0);

  const checks = [
    {
      name: "File lines (median)",
      actual: `${medianLines}L`,
      target: `<= ${targets.fileLinesMedianMax}L`,
      status: medianLines <= targets.fileLinesMedianMax ? "PASS" : "WARN",
    },
    {
      name: "File lines (p90)",
      actual: `${p90Lines}L`,
      target: `<= ${targets.fileLinesP90Max}L`,
      status: p90Lines <= targets.fileLinesP90Max ? "PASS" : "WARN",
    },
    {
      name: `Oversized files (>${targets.monolithicFileMaxLines}L)`,
      actual: `${monolithicFiles.length} (${monolithicPct}%)`,
      target: `<= ${targets.monolithicFilesMaxPct}%`,
      status: monolithicPct <= targets.monolithicFilesMaxPct ? "PASS" : "WARN",
    },
    {
      name: "Hardcoded #hex colors",
      actual: `${hexFiles.length} files (${hexFilesPct}%)`,
      target: `<= ${targets.hardcodedHexFilesMaxPct}%`,
      status: hexFilesPct <= targets.hardcodedHexFilesMaxPct ? "PASS" : "WARN",
    },
    {
      name: "Hardcoded rgb/hsl/oklch",
      actual: `${fnColorFiles.length} files (${fnColorFilesPct}%)`,
      target: `<= ${targets.hardcodedColorFnFilesMaxPct}%`,
      status: fnColorFilesPct <= targets.hardcodedColorFnFilesMaxPct ? "PASS" : "WARN",
    },
    {
      name: "Raw Tailwind palette hues",
      actual: `${rawPaletteFiles.length} files (${rawPaletteFilesPct}%)`,
      target: `<= ${targets.rawPaletteColorFilesMaxPct}%`,
      status: rawPaletteFilesPct <= targets.rawPaletteColorFilesMaxPct ? "PASS" : "WARN",
    },
    {
      name: "Clickable div/span w/o a11y",
      actual: `${rawClickableFindings.length}`,
      target: `== ${targets.rawClickableDivSpanMax}`,
      status: rawClickableFindings.length <= targets.rawClickableDivSpanMax ? "PASS" : "WARN",
    },
    {
      name: "Interactive focus-visible",
      actual:
        interactiveDirectFiles.length === 0
          ? "N/A (0 direct)"
          : `${interactiveFocusPct}% (${interactiveDirectFiles.filter((r) => r.hasFocusVisible).length}/${interactiveDirectFiles.length})`,
      target: `>= ${targets.interactiveFocusVisibleMinPct}%`,
      status:
        interactiveDirectFiles.length === 0 || interactiveFocusPct >= targets.interactiveFocusVisibleMinPct
          ? "PASS"
          : "WARN",
    },
    {
      name: "Icon-only buttons named",
      actual:
        totalIconButtons === 0
          ? "N/A (0 detected)"
          : `${iconButtonNamedPct}% (${totalIconButtons - unlabeledIconButtons.length}/${totalIconButtons})`,
      target: `>= ${targets.iconButtonAccessibleNameMinPct}%`,
      status:
        totalIconButtons === 0 || iconButtonNamedPct >= targets.iconButtonAccessibleNameMinPct
          ? "PASS"
          : "WARN",
    },
    {
      name: "Named export share",
      actual: `${namedExportSharePct}%`,
      target: `>= ${targets.namedExportShareMinPct}%`,
      status: namedExportSharePct >= targets.namedExportShareMinPct ? "PASS" : "WARN",
    },
    {
      name: "cn/cx class merge usage",
      actual: `${classMergePct}%`,
      target: `>= ${targets.classMergeUtilityMinPct}%`,
      status: classMergePct >= targets.classMergeUtilityMinPct ? "PASS" : "INFO",
    },
    {
      name: "CSS token variables",
      actual:
        cssInfo.uniqueCssVars > 0
          ? `${cssInfo.uniqueCssVars} vars (dark=${cssInfo.hasDarkModeBlock})`
          : "none nearby",
      target: ">= 20 semantic vars + dark",
      status: cssInfo.uniqueCssVars >= 20 && cssInfo.hasDarkModeBlock ? "PASS" : "INFO",
    },
  ];

  return {
    targetDir,
    files: {
      componentFiles: componentFiles.length,
      pureSvgAssetFilesExcluded: brandAssetFiles.length,
      skippedDemoOrTestFiles: skippedDemoOrTestCount,
      totalLinesSum,
      totalSlocSum,
    },
    sizing: {
      medianLines,
      p90Lines,
      p95Lines,
      le200Pct,
      monolithicTop5: monolithicFiles.slice(0, 5).map((r) => ({ path: r.relPosix, lines: r.totalLines })),
    },
    tokensAndStyling: {
      cssInfo,
      hexFilesCount: hexFiles.length,
      fnColorFilesCount: fnColorFiles.length,
      rawPaletteFilesCount: rawPaletteFiles.length,
      classMergePct,
      headlessPct,
    },
    accessibility: {
      interactiveDirectCount: interactiveDirectFiles.length,
      interactiveFocusPct,
      outlineStripIssues,
      rawClickableCount: rawClickableFindings.length,
      totalIconButtons,
      unlabeledIconButtonsCount: unlabeledIconButtons.length,
      iconButtonNamedPct,
    },
    composition: {
      namedExports,
      defaultExports,
      namedExportSharePct,
      forwardRefCount,
      dataSlotFilesPct: zeroOrPct(componentFiles.filter((r) => r.usesDataSlot).length, componentFiles.length),
      ariaAttrFilesPct: zeroOrPct(componentFiles.filter((r) => r.hasAriaAttrs).length, componentFiles.length),
    },
    checks,
    samples: {
      hexViolations: hexFiles.flatMap((r) => r.colors.hexMatches).slice(0, 8),
      fnColorViolations: fnColorFiles.flatMap((r) => r.colors.fnMatches).slice(0, 8),
      rawPaletteViolations: rawPaletteFiles.flatMap((r) => r.colors.rawPaletteMatches).slice(0, 8),
      rawClickableFindings: rawClickableFindings.slice(0, 8),
      unlabeledIconButtons: unlabeledIconButtons.slice(0, 8),
      outlineStripIssues: outlineStripIssues.slice(0, 8),
    },
  };
}

function printHumanReport(r) {
  console.log(`Frontend UI Component Audit: ${r.targetDir}`);
  console.log(
    `Files: ${r.files.componentFiles} component TSX/JSX (${r.files.pureSvgAssetFilesExcluded} SVG icon assets excluded, ` +
      `${r.files.skippedDemoOrTestFiles} demo/story/test skipped) | Lines: ${r.files.totalLinesSum.toLocaleString()} ` +
      `(SLOC: ${r.files.totalSlocSum.toLocaleString()})`
  );
  console.log(
    `Sizing: median=${r.sizing.medianLines}L, p90=${r.sizing.p90Lines}L, p95=${r.sizing.p95Lines}L, <=200L=${r.sizing.le200Pct}%`
  );
  console.log("");
  console.log("Benchmark Checks (vs. Untitled UI React & shadcn/ui corpus):");
  for (const c of r.checks) {
    console.log(`  [${c.status.padEnd(4)}] ${c.name.padEnd(28)} ${String(c.actual).padEnd(24)} (target: ${c.target})`);
  }
  console.log("");
  console.log(
    `Architecture & Composition: headless=${r.tokensAndStyling.headlessPct}%, data-slot=${r.composition.dataSlotFilesPct}%, ` +
      `aria-*=${r.composition.ariaAttrFilesPct}%, forwardRef=${r.composition.forwardRefCount}`
  );

  if (r.sizing.monolithicTop5.length > 0) {
    console.log("\nOversized Component Files (>400L):");
    for (const f of r.sizing.monolithicTop5) console.log(`  - ${String(f.lines).padStart(4)}L  ${f.path}`);
  }
  if (r.samples.hexViolations.length > 0) {
    console.log("\nHardcoded #hex color samples:");
    for (const s of r.samples.hexViolations) console.log(`  - ${s}`);
  }
  if (r.samples.fnColorViolations.length > 0) {
    console.log("\nHardcoded rgb/hsl/oklch color samples:");
    for (const s of r.samples.fnColorViolations) console.log(`  - ${s}`);
  }
  if (r.samples.rawPaletteViolations.length > 0) {
    console.log("\nRaw Tailwind palette color samples:");
    for (const s of r.samples.rawPaletteViolations) console.log(`  - ${s}`);
  }
  if (r.samples.rawClickableFindings.length > 0) {
    console.log("\nClickable <div>/<span> missing interactive semantics:");
    for (const s of r.samples.rawClickableFindings) console.log(`  - ${s}`);
  }
  if (r.samples.unlabeledIconButtons.length > 0) {
    console.log("\nIcon-only buttons missing aria-label / sr-only:");
    for (const s of r.samples.unlabeledIconButtons) console.log(`  - ${s}`);
  }
  if (r.samples.outlineStripIssues.length > 0) {
    console.log("\nFiles suppressing outline without focus-visible ring:");
    for (const s of r.samples.outlineStripIssues) console.log(`  - ${s}`);
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      printHelp();
      process.exit(0);
    }
    const targets = loadTargets();
    const report = auditComponents(args.targetDir, targets, {
      excludes: args.excludes,
      includeBrandAssets: args.includeBrandAssets,
    });
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      printHumanReport(report);
    }
    if (args.strict && report.checks.some((c) => c.status === "WARN")) {
      process.exit(1);
    }
  } catch (err) {
    console.error(`audit-ui-components error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
