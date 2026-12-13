import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import yaml from "js-yaml";

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

export function normalizeEOL(text) {
  return text.replace(/\r\n/g, "\n");
}

export function loadConfig(repoRoot) {
  const raw = readFileSync(join(repoRoot, "skills.config.json"), "utf8");
  return JSON.parse(raw);
}

/** Split a SKILL.md file into { frontmatter, body }. Throws on malformed frontmatter. */
export function parseSkillFile(raw, sourcePath) {
  const match = FRONTMATTER_RE.exec(normalizeEOL(raw));
  if (!match) {
    throw new Error(`${sourcePath}: missing YAML frontmatter block ("---" fences)`);
  }
  const [, fmText, body] = match;
  let frontmatter;
  try {
    frontmatter = yaml.load(fmText);
  } catch (err) {
    throw new Error(`${sourcePath}: invalid YAML frontmatter: ${err.message}`);
  }
  if (!frontmatter || typeof frontmatter !== "object" || Array.isArray(frontmatter)) {
    throw new Error(`${sourcePath}: frontmatter must be a YAML mapping`);
  }
  return { frontmatter, body: body.replace(/^\n+/, "") };
}

/** Discover skill directories under skills/. Each must contain SKILL.md. */
export function discoverSkillDirs(repoRoot) {
  const skillsRoot = join(repoRoot, "skills");
  let entries;
  try {
    entries = readdirSync(skillsRoot, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()
    .map((dirName) => ({
      dirName,
      dirPath: join(skillsRoot, dirName),
    }));
}

/** List every regular file under a skill directory, relative to that directory, posix-separated. */
export function listSkillFiles(dirPath) {
  const results = [];
  function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isSymbolicLink()) {
        throw new Error(`${full}: symlinks are not allowed inside a skill directory`);
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        results.push(relative(dirPath, full).split(sep).join("/"));
      }
    }
  }
  walk(dirPath);
  return results.sort();
}

export function fileSize(path) {
  return statSync(path).size;
}

/** Read repo-specific fields from the spec's `metadata` map (string values). */
export function skillMeta(frontmatter) {
  const meta = frontmatter?.metadata && typeof frontmatter.metadata === "object" ? frontmatter.metadata : {};
  const tags = typeof meta.tags === "string" ? meta.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];
  return {
    version: typeof meta.version === "string" ? meta.version : undefined,
    tags,
    requiredZdr: meta.required_zdr === true || meta.required_zdr === "true",
  };
}
