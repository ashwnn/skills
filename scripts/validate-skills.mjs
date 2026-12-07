#!/usr/bin/env node
// Validates every skill under skills/ against skills.config.json.
// Runs under either Bun (`bun run validate`) or Node.js (`node scripts/validate-skills.mjs`).
// Exits non-zero (and prints every error found) on any violation. See AGENTS.md for authoring rules.
import { readFileSync, existsSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadConfig,
  parseSkillFile,
  discoverSkillDirs,
  listSkillFiles,
  fileSize,
} from "./lib/skill-loader.mjs";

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

    if (frontmatter.version !== undefined) {
      if (typeof frontmatter.version !== "string" || !semverPattern.test(frontmatter.version)) {
        err(`${relSkillMdPath}: version must match ${config.semver_pattern}, got ${JSON.stringify(frontmatter.version)}`);
      }
    }

    if (frontmatter.tags !== undefined) {
      if (!Array.isArray(frontmatter.tags) || frontmatter.tags.some((v) => typeof v !== "string")) {
        err(`${relSkillMdPath}: "tags" must be an array of strings`);
      }
    }

    if (frontmatter.required_zdr !== undefined && typeof frontmatter.required_zdr !== "boolean") {
      err(`${relSkillMdPath}: "required_zdr" must be a boolean`);
    }

    for (const field of ["license", "compatibility"]) {
      if (frontmatter[field] !== undefined && typeof frontmatter[field] !== "string") {
        err(`${relSkillMdPath}: "${field}" must be a string`);
      }
    }

    if (
      frontmatter.metadata !== undefined &&
      (typeof frontmatter.metadata !== "object" || frontmatter.metadata === null || Array.isArray(frontmatter.metadata))
    ) {
      err(`${relSkillMdPath}: "metadata" must be a mapping`);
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
