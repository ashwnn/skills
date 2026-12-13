#!/usr/bin/env node
/**
 * Zero-dependency HyperFrames composition & determinism auditor.
 * Supports auditing either a single HyperFrames project or a directory of projects.
 * Runs under Bun or Node (>=18) using built-in modules only.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import process from "node:process";

const DEFAULT_EXCLUDES = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "generated",
  "renders",
  ".hyperframes",
  "capture",
  "boards",
  "mockups",
  "background-studies",
  "__fixtures__",
  "__test_utils__",
]);

const BUNDLED_FONTS = new Set([
  "inter",
  "montserrat",
  "outfit",
  "nunito",
  "oswald",
  "league gothic",
  "archivo black",
  "space mono",
  "ibm plex mono",
  "jetbrains mono",
  "eb garamond",
  "playfair display",
  "source code pro",
  "noto sans jp",
  "roboto",
  "open sans",
  "lato",
  "poppins",
  "helvetica",
  "helvetica neue",
  "arial",
  "times",
  "times new roman",
  "georgia",
  "courier",
  "courier new",
  "menlo",
  "monaco",
  "sf mono",
  "sans-serif",
  "serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "-apple-system",
  "blinkmacsystemfont",
  "inherit",
  "initial",
  "unset",
  "revert",
]);

function usage() {
  console.log(`Usage:
  bun <skill-dir>/scripts/audit-hyperframes.mjs [target-dir] [options]
  node <skill-dir>/scripts/audit-hyperframes.mjs [target-dir] [options]

Options:
  --json              Emit machine-readable JSON report
  --strict            Exit non-zero if any error or warning is found
  --fail-on-error     Exit non-zero only if errors are found
  --exclude d1,d2     Comma-separated extra directory names to skip
  --help, -h          Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    target: ".",
    json: false,
    strict: false,
    failOnError: false,
    help: false,
    excludes: new Set(DEFAULT_EXCLUDES),
  };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok === "--help" || tok === "-h") opts.help = true;
    else if (tok === "--json") opts.json = true;
    else if (tok === "--strict") opts.strict = true;
    else if (tok === "--fail-on-error") opts.failOnError = true;
    else if (tok === "--exclude") {
      const raw = argv[++i] ?? "";
      for (const item of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
        opts.excludes.add(item);
      }
    } else if (tok.startsWith("--exclude=")) {
      for (const item of tok.slice("--exclude=".length).split(",").map((s) => s.trim()).filter(Boolean)) {
        opts.excludes.add(item);
      }
    } else if (!tok.startsWith("-")) {
      opts.target = tok;
    } else {
      throw new Error(`Unknown option: ${tok}`);
    }
  }
  return opts;
}

function isExcludedHtmlFile(relPath) {
  const n = relPath.replace(/\\/g, "/");
  return (
    /(?:^|\/)(?:contact-sheet|preview|storyboard|STORYBOARD[^/]*)\.html$/i.test(n) ||
    /-contact-sheet\.html$/i.test(n)
  );
}

function isVendoredLib(filePath, content) {
  const name = basename(filePath).toLowerCase();
  if (/^(?:gsap|three|lottie|bodymovin|anime)(?:[-.].*)?\.js$/i.test(name)) return true;
  if (/\/\*!\s*\*\s*GSAP\s+\d|THREE\.REVISION|lottie-web/i.test(content.slice(0, 600))) return true;
  return false;
}

function discoverProjectRoots(targetDir, excludes) {
  const abs = resolve(targetDir);
  if (!existsSync(abs) || !statSync(abs).isDirectory()) {
    throw new Error(`Target directory does not exist: ${abs}`);
  }
  if (existsSync(join(abs, "index.html"))) {
    return [abs];
  }
  const roots = [];
  function walk(dir, depth) {
    if (depth > 4) return;
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isDirectory() || excludes.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (existsSync(join(full, "index.html"))) {
        roots.push(full);
      } else {
        walk(full, depth + 1);
      }
    }
  }
  walk(abs, 0);
  return roots;
}

function collectProjectHtmlFiles(projRoot, excludes) {
  const files = [];
  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (excludes.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.toLowerCase().endsWith(".html")) {
        const rel = relative(projRoot, full).replace(/\\/g, "/");
        if (!isExcludedHtmlFile(rel)) files.push({ full, rel });
      }
    }
  }
  walk(projRoot);
  return files;
}

function readAttr(tagRaw, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i");
  const m = re.exec(tagRaw);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
}

function hasAttr(tagRaw, name) {
  return new RegExp(`(?:^|\\s)${name}(?:\\s|=|>|$)`, "i").test(tagRaw);
}

function extractTags(html) {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length));
  const tags = [];
  const re = /<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g;
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    tags.push({ name: m[1].toLowerCase(), raw: m[0], attrs: m[2], index: m.index });
  }
  return tags;
}

function extractBlocks(html, tagName) {
  const blocks = [];
  const re = new RegExp(`<${tagName}\\b([^>]*)>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  let m;
  while ((m = re.exec(html)) !== null) {
    blocks.push({ attrs: m[1], content: m[2], index: m.index });
  }
  return blocks;
}

function stripJsComments(js) {
  return js
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

function stripStringLiterals(js) {
  return js
    .replace(/"(?:\\.|[^"\\])*"/g, (m) => `"${" ".repeat(Math.max(0, m.length - 2))}"`)
    .replace(/'(?:\\.|[^'\\])*'/g, (m) => `'${" ".repeat(Math.max(0, m.length - 2))}'`)
    .replace(/`(?:\\.|[^`\\])*`/g, (m) => `\`${" ".repeat(Math.max(0, m.length - 2))}\``);
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function countNonBlankLines(text) {
  return text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
}

function aspectLabel(w, h) {
  if (!w || !h) return "unknown";
  const r = w / h;
  if (Math.abs(r - 16 / 9) < 0.02) return "16:9";
  if (Math.abs(r - 9 / 16) < 0.02) return "9:16";
  if (Math.abs(r - 1) < 0.02) return "1:1";
  if (Math.abs(r - 4 / 5) < 0.02) return "4:5";
  return `${w}x${h}`;
}

function percentile(arr, p) {
  if (arr.length === 0) return null;
  const s = [...arr].sort((a, b) => a - b);
  const idx = (p / 100) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

function auditProject(projRoot, baseTarget, excludes) {
  const projectName = relative(baseTarget, projRoot).replace(/\\/g, "/") || basename(projRoot);
  const htmlEntries = collectProjectHtmlFiles(projRoot, excludes);
  const findings = [];
  const addFinding = (severity, code, file, message, line = undefined) => {
    findings.push({ project: projectName, severity, code, file, ...(line ? { line } : {}), message });
  };

  let width = null;
  let height = null;
  let duration = null;
  let fps = 30;
  let totalSloc = 0;
  let mountedScenes = 0;
  const sceneDurations = [];
  const gsapCounts = { fromTo: 0, to: 0, from: 0, set: 0 };
  const localScriptsSeen = new Set();
  const localStylesSeen = new Set();

  for (const { full, rel } of htmlEntries) {
    const raw = readFileSync(full, "utf8");
    const lines = raw.split(/\r?\n/).length;
    totalSloc += countNonBlankLines(raw);
    const isRoot = rel === "index.html";
    const isSubComp = !isRoot && (rel.startsWith("compositions/") || raw.trimStart().toLowerCase().startsWith("<template"));
    const trimmedLower = raw.trimStart().toLowerCase();

    if (isRoot && trimmedLower.startsWith("<template")) {
      addFinding("error", "standalone_composition_wrapped_in_template", rel, "Root index.html must be a full HTML document, not wrapped in <template>.");
    }
    if (isSubComp && !trimmedLower.startsWith("<template") && rel.startsWith("compositions/")) {
      addFinding("info", "subcomposition_not_template_wrapped", rel, "Sub-composition is a standalone HTML doc rather than canonical <template> fragment (mounts via <body>, but <template> is preferred).");
    }

    const structuralLines = raw.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "").split(/\r?\n/).length;
    if (structuralLines > 300) {
      addFinding("warn", "composition_file_too_large", rel, `File has ${structuralLines} structural lines (target <= 300 lines; split scenes into compositions/).`);
    }

    const tags = extractTags(raw);
    const styles = extractBlocks(raw, "style");
    const scripts = extractBlocks(raw, "script");

    const compIds = new Set();
    const mediaIds = new Set();
    const clipSelectors = new Set();
    const layoutSubtreeRanges = [];
    let fileTimedNonMediaCount = 0;

    // Track <canvas layoutsubtree> spans to avoid false positives on html-in-canvas
    for (const t of tags) {
      if (t.name === "canvas" && /\blayoutsubtree\b/i.test(t.raw)) {
        const closeIdx = raw.indexOf("</canvas>", t.index);
        if (closeIdx > t.index) layoutSubtreeRanges.push([t.index, closeIdx]);
      }
    }

    const rootCompTag = tags.find((t) => readAttr(t.raw, "data-composition-id") !== null && readAttr(t.raw, "data-composition-src") === null);

    if (isRoot) {
      if (!rootCompTag) {
        addFinding("error", "root_missing_composition_id", rel, "Root composition is missing an element with data-composition-id.");
      } else {
        const wRaw = readAttr(rootCompTag.raw, "data-width");
        const hRaw = readAttr(rootCompTag.raw, "data-height");
        const dRaw = readAttr(rootCompTag.raw, "data-duration");
        const fpsRaw = readAttr(rootCompTag.raw, "data-fps");
        const wParsed = wRaw ? Number(wRaw) : NaN;
        const hParsed = hRaw ? Number(hRaw) : NaN;
        const dParsed = dRaw ? Number(dRaw) : NaN;
        width = Number.isFinite(wParsed) && wParsed > 0 ? wParsed : null;
        height = Number.isFinite(hParsed) && hParsed > 0 ? hParsed : null;
        duration = Number.isFinite(dParsed) && dParsed > 0 ? dParsed : null;
        if (fpsRaw && Number.isFinite(Number(fpsRaw))) fps = Number(fpsRaw);

        if (!width || !height) {
          addFinding("error", "root_missing_dimensions", rel, "Root composition is missing numeric data-width or data-height.");
        }
        if (dRaw === null) {
          addFinding("warn", "root_missing_duration", rel, "Root composition omits explicit data-duration; declare data-duration in seconds so cutoffs are explicit.");
        } else if (duration === null && !/^__[A-Z0-9_]+__$/.test(dRaw.trim())) {
          addFinding("error", "invalid_data_duration", rel, `Root data-duration="${dRaw}" is not a valid positive number of seconds.`);
        }
      }
    }

    for (const t of tags) {
      const id = readAttr(t.raw, "id");
      const cls = (readAttr(t.raw, "class") || "").split(/\s+/).filter(Boolean);
      const compId = readAttr(t.raw, "data-composition-id");
      const compSrc = readAttr(t.raw, "data-composition-src");

      if (compId) compIds.add(compId);
      if (isRoot && compSrc) {
        mountedScenes++;
        const sDur = Number(readAttr(t.raw, "data-duration"));
        if (Number.isFinite(sDur) && sDur > 0) sceneDurations.push(sDur);
        if (!compId) {
          addFinding("error", "host_missing_composition_id", rel, `Composition host for "${compSrc}" is missing data-composition-id.`);
        }
      }

      if (cls.includes("clip")) {
        if (id) clipSelectors.add(`#${id}`);
        for (const c of cls) if (c !== "clip") clipSelectors.add(`.${c}`);
      }

      // Media checks
      if (t.name === "video") {
        if (id) mediaIds.add(id);
        if (readAttr(t.raw, "data-start") !== null) {
          const isMuted = hasAttr(t.raw, "muted");
          const hasAudio = readAttr(t.raw, "data-has-audio") === "true";
          if (!isMuted && !hasAudio) {
            addFinding("error", "video_missing_muted", rel, `Timed <video${id ? ` id="${id}"` : ""}> must declare muted or data-has-audio="true".`);
          }
        }
        if (hasAttr(t.raw, "crossorigin")) {
          addFinding("error", "media_crossorigin_breaks_preview", rel, `<video${id ? ` id="${id}"` : ""}> uses crossorigin, which breaks Studio preview.`);
        }
      } else if (t.name === "audio") {
        if (id) mediaIds.add(id);
        else {
          addFinding("error", "media_missing_id", rel, "<audio> element is missing an id attribute and will be omitted from the final audio mix.");
        }
        if (hasAttr(t.raw, "crossorigin")) {
          addFinding("error", "media_crossorigin_breaks_preview", rel, `<audio${id ? ` id="${id}"` : ""}> uses crossorigin, which breaks Studio preview.`);
        }
      }

      // Deprecated attributes
      if (hasAttr(t.raw, "data-end") && !hasAttr(t.raw, "data-duration")) {
        addFinding("error", "deprecated_data_end", rel, `<${t.name}${id ? ` id="${id}"` : ""}> uses deprecated data-end without data-duration.`);
      }
      if (hasAttr(t.raw, "data-layer")) {
        addFinding("error", "deprecated_data_layer", rel, `<${t.name}${id ? ` id="${id}"` : ""}> uses deprecated data-layer; use data-track-index.`);
      }

      // Timed element track density & clip class
      const isCaptionCue =
        cls.some((c) => /^(?:cap|caption|subtitle)(?:$|[-_])|^cg-/i.test(c)) ||
        Boolean(id && /^(?:cap|caption|subtitle)(?:$|[-_])|^cg-/i.test(id));
      if (readAttr(t.raw, "data-start") !== null && !compId && !compSrc) {
        if (!["audio", "video", "img", "script", "style", "template"].includes(t.name) && !isCaptionCue) {
          fileTimedNonMediaCount++;
          if (!cls.includes("clip")) {
            addFinding("warn", "timed_element_missing_clip_class", rel, `<${t.name}${id ? ` id="${id}"` : ""}> has data-start without class="clip".`);
          }
        }
      }

      // Asset path traversal & large inline base64 media
      for (const attrName of ["src", "href"]) {
        const val = readAttr(t.raw, attrName);
        if (!val) continue;
        if (/^data:(?:video|audio)\//i.test(val) || (/^data:image\//i.test(val) && val.length > 8192)) {
          addFinding("error", "base64_media_prohibited", rel, `<${t.name}> embeds large base64 data URI; reference a file in assets/ instead.`);
        }
        if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i.test(val)) {
          const cleanPath = val.split(/[?#]/)[0];
          const resolved = resolve(dirname(full), cleanPath);
          if (!resolved.startsWith(projRoot)) {
            addFinding("error", "invalid_parent_traversal_in_asset_path", rel, `Asset path "${val}" traverses above the project root.`);
          }
        }
      }

      // Google Fonts display=block check
      if (t.name === "link") {
        const href = readAttr(t.raw, "href") || "";
        if (/fonts\.googleapis\.com/i.test(href) && !/display=block/i.test(href)) {
          addFinding("warn", "google_fonts_missing_display_block", rel, "Google Fonts link omits display=block; Chromium may capture fallback font on early frames.");
        }
        if (/stylesheet/i.test(readAttr(t.raw, "rel") || "") && !/^(?:https?:|data:|\/)/i.test(href)) {
          const resolvedCss = resolve(dirname(full), href.split(/[?#]/)[0]);
          if (existsSync(resolvedCss) && resolvedCss.startsWith(projRoot)) {
            localStylesSeen.add({ full: resolvedCss, rel: relative(projRoot, resolvedCss).replace(/\\/g, "/") });
          }
        }
      }

      // Local script discovery
      if (t.name === "script") {
        const src = readAttr(t.raw, "src");
        if (src && !/^(?:https?:|data:|\/)/i.test(src)) {
          const resolvedJs = resolve(dirname(full), src.split(/[?#]/)[0]);
          if (existsSync(resolvedJs) && resolvedJs.startsWith(projRoot)) {
            localScriptsSeen.add({ full: resolvedJs, rel: relative(projRoot, resolvedJs).replace(/\\/g, "/") });
          }
        }
      }
    }

    if (fileTimedNonMediaCount > 3 && !/caption/i.test(rel)) {
      addFinding("warn", "timeline_track_too_dense", rel, `File contains ${fileTimedNonMediaCount} non-media timed elements (recommended <= 3 per composition file).`);
    }

    // CSS checks
    let heavyOverlayCount = 0;
    const allCssTexts = [];
    for (const st of styles) {
      allCssTexts.push(stripCssComments(st.content));
    }
    for (const t of tags) {
      const inline = readAttr(t.raw, "style");
      if (inline) allCssTexts.push(inline);
    }

    for (const css of allCssTexts) {
      for (const m of css.matchAll(/(?<![\w-])transition(?:-(?:duration|property))?\s*:\s*([^;}\n]+)/gi)) {
        const val = m[1].trim().toLowerCase();
        if (val !== "none" && !/^0m?s(?:\s+0m?s)*$/.test(val) && !/\ball\s+0m?s\b/.test(val)) {
          addFinding("warn", "css_transition_used", rel, `CSS declaration "transition: ${m[1].trim()}" runs on the browser clock and cannot seek deterministically.`);
        }
      }
      if (/(?:filter\s*:[^;}]*\bblur\s*\()|(?:clip-path\s*:(?!\s*(?:none|inherit|initial|unset)\b)\s*[^;}]+)|(?:radial-gradient\s*\()/i.test(css)) {
        const matches = css.match(/(?:filter\s*:[^;}]*\bblur\s*\()|(?:clip-path\s*:(?!\s*(?:none|inherit|initial|unset)\b)\s*[^;}]+)|(?:radial-gradient\s*\()/gi);
        heavyOverlayCount += matches ? matches.length : 0;
      }
      if (/fonts\.googleapis\.com/i.test(css) && !/display=block/i.test(css)) {
        addFinding("warn", "google_fonts_missing_display_block", rel, "Google Fonts @import omits display=block.");
      }
    }
    if (heavyOverlayCount >= 25) {
      addFinding("warn", "composition_heavy_overlay_count_high", rel, `Found ${heavyOverlayCount} blur()/clip-path/radial-gradient layers (>= 25 risks black capture stalls).`);
    }

    // Root dimension consistency check (html, body CSS vs data-width/data-height)
    if (isRoot && width && height) {
      const joinedCss = styles.map((s) => stripCssComments(s.content)).join("\n");
      const bodyMatch = /(?:html\s*,\s*body|body)\s*\{[^}]*width\s*:\s*(\d+)px[^}]*height\s*:\s*(\d+)px/i.exec(joinedCss);
      if (bodyMatch && (Number(bodyMatch[1]) !== width || Number(bodyMatch[2]) !== height)) {
        addFinding("warn", "root_dimensions_mismatch", rel, `Root declares ${width}x${height} but html/body CSS declares ${bodyMatch[1]}x${bodyMatch[2]}px.`);
      }
    }

    // Script scanning
    const fileScriptSources = [];
    for (const sc of scripts) {
      const type = (readAttr(`<script ${sc.attrs}>`, "type") || "").toLowerCase();
      if (["application/json", "application/hyperframes-slideshow+json", "importmap"].includes(type) || type.includes("glsl") || type.includes("shader")) {
        continue;
      }
      if (readAttr(`<script ${sc.attrs}>`, "src") !== null) continue;
      if (!isVendoredLib(rel, sc.content)) {
        fileScriptSources.push(sc.content);
      }
    }

    const joinedScript = fileScriptSources.join("\n");
    const cleanScript = stripJsComments(joinedScript);
    const execScript = stripStringLiterals(cleanScript);

    // Timeline registration check on root
    const hasTimelineReg = /window\.__timelines\b/.test(cleanScript);
    const hasNoTimeline = rootCompTag && hasAttr(rootCompTag.raw, "data-no-timeline");
    const hasHfSeek = /\bhf-seek\b/.test(cleanScript);
    const hasExternalNonLibScripts = [...localScriptsSeen].length > 0;
    if (isRoot && rootCompTag && !hasTimelineReg && !hasNoTimeline && !hasHfSeek && !hasExternalNonLibScripts) {
      addFinding("error", "missing_timeline_registry", rel, "Root composition does not register window.__timelines[...] and lacks data-no-timeline.");
    }

    // Timeline key mismatch check
    for (const m of cleanScript.matchAll(/window\.__timelines\s*\[\s*(["'])([^"']+)\1\s*\]\s*=/g)) {
      const key = m[2];
      if (compIds.size > 0 && !compIds.has(key)) {
        addFinding("error", "timeline_id_mismatch", rel, `Timeline registered as "${key}" does not match any data-composition-id in ${rel}.`);
      }
    }

    auditScriptText(cleanScript, execScript, rel, { isSubComp, mediaIds, clipSelectors, hasLayoutSubtree: layoutSubtreeRanges.length > 0, gsapCounts, addFinding });
  }

  // Scan referenced local non-vendored JS files
  for (const { full, rel } of localScriptsSeen) {
    const code = readFileSync(full, "utf8");
    if (isVendoredLib(full, code)) continue;
    totalSloc += countNonBlankLines(code);
    const clean = stripJsComments(code);
    const exec = stripStringLiterals(clean);
    auditScriptText(clean, exec, rel, { isSubComp: false, mediaIds: new Set(), clipSelectors: new Set(), hasLayoutSubtree: false, gsapCounts, addFinding });
  }

  for (const { full, rel } of localStylesSeen) {
    const css = readFileSync(full, "utf8");
    totalSloc += countNonBlankLines(css);
    for (const m of stripCssComments(css).matchAll(/(?<![\w-])transition(?:-(?:duration|property))?\s*:\s*([^;}\n]+)/gi)) {
      const val = m[1].trim().toLowerCase();
      if (val !== "none" && !/^0m?s(?:\s+0m?s)*$/.test(val)) {
        addFinding("warn", "css_transition_used", rel, `CSS declaration "transition: ${m[1].trim()}" runs on the browser clock.`);
      }
    }
  }

  return {
    name: projectName,
    path: projRoot,
    resolution: width && height ? `${width}x${height}` : "unknown",
    aspect: aspectLabel(width, height),
    fps,
    durationSec: duration,
    sloc: totalSloc,
    htmlFiles: htmlEntries.length,
    mountedSubComps: mountedScenes,
    sceneDurationsSec: sceneDurations,
    gsapCalls: gsapCounts,
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warn").length,
    infos: findings.filter((f) => f.severity === "info").length,
    findings,
  };
}

function auditScriptText(clean, exec, rel, ctx) {
  const { isSubComp, mediaIds, clipSelectors, hasLayoutSubtree, gsapCounts, addFinding } = ctx;

  // Non-deterministic clocks & RNG
  const nonDetChecks = [
    { re: /\brequestAnimationFrame\s*\(/g, code: "requestanimationframe_in_composition", label: "requestAnimationFrame()" },
    { re: /\bDate\.now\s*\(/g, code: "non_deterministic_code", label: "Date.now()" },
    { re: /\bnew\s+Date\s*\(\s*\)/g, code: "non_deterministic_code", label: "new Date()" },
    { re: /\bperformance\.now\s*\(/g, code: "non_deterministic_code", label: "performance.now()" },
    { re: /\bMath\.random\s*\(/g, code: "non_deterministic_code", label: "Math.random()" },
    { re: /\bgsap\.utils\.random\s*\(/g, code: "non_deterministic_code", label: "gsap.utils.random()" },
    { re: /\bcrypto\.(?:getRandomValues|randomUUID)\s*\(/g, code: "non_deterministic_code", label: "crypto random API" },
  ];
  for (const { re, code, label } of nonDetChecks) {
    let m;
    while ((m = re.exec(exec)) !== null) {
      const line = clean.slice(0, m.index).split("\n").length;
      addFinding("error", code, rel, `Non-deterministic ${label} diverges across parallel frame-capture workers.`, line);
    }
  }

  // GSAP string "random(...)"
  for (const m of clean.matchAll(/["'`](?:[+-]=)?random\(\s*[-\d[]/g)) {
    const line = clean.slice(0, m.index).split("\n").length;
    addFinding("error", "non_deterministic_code", rel, 'GSAP "random(...)" tween string re-rolls per worker.', line);
  }

  // Timers
  for (const m of exec.matchAll(/\b(setInterval|setTimeout)\s*\(/g)) {
    const fn = m[1];
    const line = clean.slice(0, m.index).split("\n").length;
    const around = clean.slice(Math.max(0, m.index - 80), m.index + 80);
    if (fn === "setInterval") {
      addFinding("error", "timer_clock_hazard", rel, "setInterval() runs on wall-clock time instead of timeline time.", line);
    } else if (!/lottie|undefined|ready|init/i.test(around)) {
      addFinding("warn", "timer_clock_hazard", rel, "setTimeout() found; verify it is not driving animation timing.", line);
    }
  }

  // GSAP method counting & checks
  for (const m of clean.matchAll(/\b(?:tl|timeline|mainTl|masterTL|rootTimeline|T|gsap)\.(fromTo|to|from|set)\s*\(/g)) {
    const method = m[1];
    if (Object.hasOwn(gsapCounts, method)) gsapCounts[method]++;
    if (method === "from" && isSubComp) {
      const line = clean.slice(0, m.index).split("\n").length;
      addFinding("warn", "gsap_from_in_subcomposition", rel, "gsap/tl.from() inside a sub-composition can drift on host re-seek; prefer fromTo().", line);
    }
  }

  // repeat: -1
  for (const m of clean.matchAll(/\brepeat\s*:\s*-1(?!\d)/g)) {
    const line = clean.slice(0, m.index).split("\n").length;
    addFinding("error", "gsap_infinite_repeat", rel, "GSAP repeat: -1 (infinite) conflicts with bounded composition rendering; use finite Math.max(0, Math.floor(dur / cycle) - 1).", line);
  }

  // Async timeline registration hazard
  const regIdx = clean.search(/window\s*\.\s*__timelines\s*(?:\[[^\]]+\]|\.\s*[A-Za-z_$][\w$]*)\s*=/);
  const fontsReadyIdx = clean.search(/document\s*\.\s*fonts\s*\.\s*(?:ready\b|load\s*\()/);
  if (regIdx >= 0 && fontsReadyIdx >= 0 && regIdx < fontsReadyIdx) {
    const tail = clean.slice(fontsReadyIdx);
    if (/\.(?:to|from|fromTo)\s*\(/.test(tail)) {
      addFinding("error", "gsap_timeline_registered_before_async_build", rel, "window.__timelines is assigned before document.fonts.ready finishes building tweens.");
    }
  }

  // Layout property animation
  if (!hasLayoutSubtree) {
    for (const m of clean.matchAll(/\.(?:to|from|fromTo)\s*\([^,]+,\s*\{([^{}]*)\}/g)) {
      const propMatch = /\b(left|top|right|bottom|marginLeft|marginTop|letterSpacing|wordSpacing|fontSize)\s*:/.exec(m[1]);
      if (propMatch) {
        const line = clean.slice(0, m.index).split("\n").length;
        addFinding("warn", "gsap_non_transform_motion", rel, `Tween animates layout/reflow property "${propMatch[1]}"; prefer transforms (x/y/scale) to prevent pixel-snapping stutter.`, line);
      }
    }
  }

  // Clip element visibility/display/autoAlpha tweening
  for (const m of clean.matchAll(/\.(?:to|from|fromTo|set)\s*\(\s*["']([^"']+)["']\s*,\s*\{([^{}]*)\}/g)) {
    if (clipSelectors.has(m[1]) && /\b(?:visibility|display|autoAlpha)\s*:/.test(m[2])) {
      const line = clean.slice(0, m.index).split("\n").length;
      addFinding("error", "gsap_animates_clip_element", rel, `GSAP tweens visibility/display/autoAlpha on .clip element "${m[1]}"; animate a child instead.`, line);
    }
  }

  // Imperative <video>/<audio> control
  const mediaVars = new Set();
  for (const m of clean.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:document\.getElementById|document\.querySelector|q|scope\.querySelector)\(\s*["']([^"']+)["']/g)) {
    const sel = m[2];
    if (mediaIds.has(sel.replace(/^#/, "")) || /^(?:video|audio)\b/i.test(sel)) mediaVars.add(m[1]);
  }
  for (const v of mediaVars) {
    const re = new RegExp(`\\b${v}\\s*\\.(?:play|pause)\\s*\\(|\\b${v}\\.currentTime\\s*=`, "g");
    for (const m of exec.matchAll(re)) {
      const line = clean.slice(0, m.index).split("\n").length;
      addFinding("error", "imperative_media_control", rel, `Imperative media control on "${v}"; use declarative data-start/data-duration/data-media-start instead.`, line);
    }
  }

  // Unguarded tl.play()
  for (const m of clean.matchAll(/\b(tl|timeline|mainTl|masterTL|rootTimeline|T)\s*\.play\s*\(/g)) {
    const ls = clean.lastIndexOf("\n", m.index) + 1;
    const le = clean.indexOf("\n", m.index);
    const lineTxt = clean.slice(ls, le === -1 ? clean.length : le);
    const ctxTxt = clean.slice(Math.max(0, m.index - 120), m.index + 80);
    if (!/dev|autoplay|__hyperframes|location\.search|URLSearchParams/i.test(ctxTxt + lineTxt)) {
      const line = clean.slice(0, m.index).split("\n").length;
      addFinding("warn", "unguarded_timeline_play", rel, `Timeline ${m[1]}.play() runs unconditionally; HyperFrames timelines must stay paused: true.`, line);
    }
  }

  // Caption exit kill check
  if (/caption/i.test(rel) && /\.forEach\s*\(/.test(clean) && /\.to\s*\([^,]+,\s*\{[^}]*opacity\s*:\s*0/.test(clean)) {
    const hasKill = /\.set\s*\([^,]+,\s*\{[^}]*(?:visibility\s*:\s*["']hidden["']|opacity\s*:\s*0)/.test(clean);
    if (!hasKill) {
      addFinding("error", "caption_exit_missing_hard_kill", rel, 'Caption script fades opacity to 0 without a deterministic tl.set(..., { opacity: 0, visibility: "hidden" }, end) kill.');
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    process.exit(0);
  }
  const targetAbs = resolve(opts.target);
  const projectRoots = discoverProjectRoots(targetAbs, opts.excludes);
  if (projectRoots.length === 0) {
    throw new Error(`No HyperFrames projects (index.html) found under: ${targetAbs}`);
  }

  const projects = projectRoots.map((root) => auditProject(root, targetAbs, opts.excludes));
  const totalErrors = projects.reduce((a, p) => a + p.errors, 0);
  const totalWarnings = projects.reduce((a, p) => a + p.warnings, 0);
  const totalInfos = projects.reduce((a, p) => a + p.infos, 0);
  const totalSloc = projects.reduce((a, p) => a + p.sloc, 0);
  const durations = projects.map((p) => p.durationSec).filter((d) => typeof d === "number" && Number.isFinite(d));
  const allSceneDurs = projects.flatMap((p) => p.sceneDurationsSec);

  const report = {
    skill: "hyperframes-video",
    target: targetAbs,
    summary: {
      projectsAudited: projects.length,
      totalHtmlFiles: projects.reduce((a, p) => a + p.htmlFiles, 0),
      totalSloc,
      durationSecMedian: percentile(durations, 50),
      durationSecP90: percentile(durations, 90),
      sceneDurationSecMedian: percentile(allSceneDurs, 50),
      errors: totalErrors,
      warnings: totalWarnings,
      infos: totalInfos,
    },
    projects,
  };

  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`[hyperframes-video] Audited ${projects.length} project(s) under ${targetAbs} (${totalSloc} SLOC)`);
    console.log(`Summary: ${totalErrors} error(s), ${totalWarnings} warning(s), ${totalInfos} info(s)`);
    if (durations.length > 0) {
      console.log(`Durations: median ${report.summary.durationSecMedian?.toFixed(2)}s, p90 ${report.summary.durationSecP90?.toFixed(2)}s`);
    }
    console.log("");
    for (const p of projects) {
      const durStr = typeof p.durationSec === "number" && Number.isFinite(p.durationSec) ? `${p.durationSec}s` : "derived";
      console.log(`- ${p.name} [${p.resolution} ${p.aspect}, ${durStr}, ${p.mountedSubComps} sub-comps, ${p.sloc} SLOC] -> ${p.errors} err / ${p.warnings} warn`);
      for (const f of p.findings) {
        if (f.severity === "info") continue;
        const loc = f.line ? `${f.file}:${f.line}` : f.file;
        console.log(`    [${f.severity.toUpperCase()}] ${f.code} (${loc}): ${f.message}`);
      }
    }
  }

  if (opts.strict && (totalErrors > 0 || totalWarnings > 0)) process.exit(1);
  if (opts.failOnError && totalErrors > 0) process.exit(1);
}

try {
  main();
} catch (err) {
  console.error(`error: ${err.message}`);
  process.exit(1);
}
