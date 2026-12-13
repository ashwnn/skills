#!/usr/bin/env node
// Validates every skill under skills/ against skills.config.json.
// Runs under either Bun (`bun run validate`) or Node.js (`node scripts/validate-skills.mjs`).
// Exits non-zero (and prints every error found) on any violation. See AGENTS.md for authoring rules.
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadConfig,
  parseSkillFile,
  discoverSkillDirs,
  listSkillFiles,
  fileSize,
  skillMeta,
} from "./lib/skill-loader.mjs";

/** Parse a script without running it. Returns an error summary, or null if it parses. */
function syntaxError(path) {
  if (typeof Bun !== "undefined") {
    try {
      new Bun.Transpiler({ loader: "js" }).transformSync(readFileSync(path, "utf8"));
      return null;
    } catch (e) {
      return String(e?.message ?? e).split("\n")[0];
    }
  }
  const check = spawnSync(process.execPath, ["--check", path], { encoding: "utf8" });
  if (check.status === 0) return null;
  return (check.stderr || "").trim().split("\n").slice(0, 4).join(" ");
}

function validateTriggerEvals(dirPath, dirName, config, err) {
  const rel = `skills/${dirName}/evals/triggers.json`;
  const path = join(dirPath, "evals", "triggers.json");
  if (!existsSync(path)) {
    err(`${rel}: missing trigger evals (should_trigger / should_not_trigger prompt lists)`);
    return;
  }
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    err(`${rel}: invalid JSON: ${e.message}`);
    return;
  }
  const seen = new Set();
  for (const key of ["should_trigger", "should_not_trigger"]) {
    const list = data?.[key];
    if (!Array.isArray(list) || list.some((p) => typeof p !== "string" || p.trim() === "")) {
      err(`${rel}: "${key}" must be an array of non-empty strings`);
      continue;
    }
    if (list.length < config.min_trigger_evals) {
      err(`${rel}: "${key}" needs at least ${config.min_trigger_evals} prompts, has ${list.length}`);
    }
    for (const prompt of list) {
      if (seen.has(prompt)) err(`${rel}: duplicate prompt ${JSON.stringify(prompt)}`);
      seen.add(prompt);
    }
  }
}

export function validateSkills(repoRoot = process.cwd()) {
  const config = loadConfig(repoRoot);
  const errors = [];
  const warnings = [];
  const seenNames = new Map();

  const err = (msg) => errors.push(msg);
  const namePattern = new RegExp(config.name_pattern);
  const semverPattern = new RegExp(config.semver_pattern);

  const skillDirs = discoverSkillDirs(repoRoot);
  if (skillDirs.length === 0) {
    warnings.push("no skills found under skills/");
  }

  for (const { dirName, dirPath } of skillDirs) {
    const skillMdPath = join(dirPath, "SKILL.md");
    const relSkillMdPath = `skills/${dirName}/SKILL.md`;

    if (!existsSync(skillMdPath)) {
      err(`${relSkillMdPath}: missing SKILL.md`);
      continue;
    }

    let frontmatter, body;
    try {
      const raw = readFileSync(skillMdPath, "utf8");
      ({ frontmatter, body } = parseSkillFile(raw, relSkillMdPath));
    } catch (e) {
      err(e.message);
      continue;
    }

    for (const field of config.required_frontmatter_fields) {
      if (typeof frontmatter[field] !== "string" || frontmatter[field].trim() === "") {
        err(`${relSkillMdPath}: missing required string field "${field}"`);
      }
    }

    for (const key of Object.keys(frontmatter)) {
      if (!config.allowed_frontmatter_fields.includes(key)) {
        err(`${relSkillMdPath}: unknown frontmatter field "${key}"`);
      }
    }

    if (typeof frontmatter.name === "string") {
      if (!namePattern.test(frontmatter.name)) {
        err(`${relSkillMdPath}: name must match ${config.name_pattern}, got ${JSON.stringify(frontmatter.name)}`);
      } else if (frontmatter.name !== dirName) {
        err(`${relSkillMdPath}: frontmatter name "${frontmatter.name}" must match directory name "${dirName}"`);
      }

      if (seenNames.has(frontmatter.name)) {
        err(`${relSkillMdPath}: duplicate name "${frontmatter.name}" (also used by skills/${seenNames.get(frontmatter.name)})`);
      } else {
        seenNames.set(frontmatter.name, dirName);
      }
    }

    const meta = frontmatter.metadata;
    if (meta !== undefined && (typeof meta !== "object" || meta === null || Array.isArray(meta))) {
      err(`${relSkillMdPath}: "metadata" must be a mapping`);
    } else if (meta !== undefined) {
      for (const [key, value] of Object.entries(meta)) {
        if (typeof value !== "string") {
          err(`${relSkillMdPath}: metadata.${key} must be a string (quote it), got ${JSON.stringify(value)}`);
        }
      }
      if (typeof meta.version === "string" && !semverPattern.test(meta.version)) {
        err(`${relSkillMdPath}: metadata.version must match ${config.semver_pattern}, got ${JSON.stringify(meta.version)}`);
      }
      if (typeof meta.required_zdr === "string" && !["true", "false"].includes(meta.required_zdr)) {
        err(`${relSkillMdPath}: metadata.required_zdr must be "true" or "false"`);
      }
      const tagPattern = new RegExp(config.allowed_tags_pattern);
      for (const tag of skillMeta(frontmatter).tags) {
        if (!tagPattern.test(tag)) err(`${relSkillMdPath}: metadata.tags entry ${JSON.stringify(tag)} must be kebab-case`);
      }
    }

    for (const field of ["license", "compatibility", "allowed-tools"]) {
      if (frontmatter[field] !== undefined && typeof frontmatter[field] !== "string") {
        err(`${relSkillMdPath}: "${field}" must be a string`);
      }
    }

    if (typeof frontmatter.name === "string" && frontmatter.name.length > config.max_name_length) {
      err(`${relSkillMdPath}: name exceeds ${config.max_name_length} characters`);
    }

    if (typeof frontmatter.description === "string") {
      const description = frontmatter.description;
      if (description.length > config.max_description_length) {
        err(`${relSkillMdPath}: description is ${description.length} characters, exceeds ${config.max_description_length}`);
      }
      if (!new RegExp(config.description_trigger_pattern).test(description)) {
        err(`${relSkillMdPath}: description must say when to use the skill (e.g. "Use when ...")`);
      }
    }

    if (Buffer.byteLength(body, "utf8") > config.max_primary_body_bytes) {
      err(`${relSkillMdPath}: primary instruction body exceeds ${config.max_primary_body_bytes} bytes; move detail into references/`);
    }

    let onDiskFiles;
    try {
      onDiskFiles = listSkillFiles(dirPath).filter((f) => f !== "SKILL.md");
    } catch (e) {
      err(e.message);
      continue;
    }

    if (onDiskFiles.length > config.max_files_per_skill) {
      err(`skills/${dirName}: has ${onDiskFiles.length} supporting files, exceeds max_files_per_skill (${config.max_files_per_skill})`);
    }

    for (const rel of ["SKILL.md", ...onDiskFiles.filter((f) => f.endsWith(".md"))]) {
      const text = readFileSync(join(dirPath, rel), "utf8").replace(/```[\s\S]*?```/g, "");
      for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        if (/^([a-z][a-z0-9+.-]*:|#|\/|<)/i.test(target)) continue;
        const clean = target.split("#")[0].split("?")[0];
        if (!clean) continue;
        const resolved = resolve(dirname(join(dirPath, rel)), decodeURIComponent(clean));
        if (!resolved.startsWith(dirPath + sep) || !existsSync(resolved)) {
          err(`skills/${dirName}/${rel}: broken relative link "${target}"`);
        }
      }
    }

    for (const rel of onDiskFiles) {
      if (!rel.startsWith(config.script_dir_prefix) || ![".js", ".mjs"].includes(extname(rel))) continue;
      const problem = syntaxError(join(dirPath, rel));
      if (problem) err(`skills/${dirName}/${rel}: does not parse: ${problem}`);
    }

    validateTriggerEvals(dirPath, dirName, config, err);

    for (const rel of onDiskFiles) {
      const abs = join(dirPath, rel);
      const ext = extname(rel).toLowerCase();
      const isScript = rel.startsWith(config.script_dir_prefix);
      const allowedExts = isScript ? config.allowed_script_extensions : config.allowed_file_extensions;
      if (!ext || !allowedExts.includes(ext)) {
        err(
          `skills/${dirName}/${rel}: extension "${ext || "(none)"}" is not allowed ${
            isScript ? `under ${config.script_dir_prefix}` : "for a non-script file"
          }`
        );
      }
      if (fileSize(abs) > config.max_file_size_bytes) {
        err(`skills/${dirName}/${rel}: exceeds max_file_size_bytes (${config.max_file_size_bytes})`);
      }
    }
  }

  return { skillCount: skillDirs.length, errors, warnings };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { skillCount, errors, warnings } = validateSkills(process.cwd());
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (errors.length > 0) {
    console.error(`\nvalidation failed with ${errors.length} error(s):\n`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`validated ${skillCount} skill(s) with no errors`);
}
