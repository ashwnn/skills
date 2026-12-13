#!/usr/bin/env node
// Syncs skills from skills/ into one or more local or cloud AI client skill directories.
// Runs under either Bun (`bun run sync`) or Node.js (`node scripts/sync-skills.mjs`).
//
// Defaults to symlinks (junctions on Windows, no admin privileges required) and
// excludes `metadata.required_zdr: "true"` skills unless `--zdr` is passed.
//
// Cloud / ephemeral agent setup:
//   1. Install deps with `bun install` (or `npm install` if Bun is unavailable).
//   2. Sync with `bun run sync --all` (or `node scripts/sync-skills.mjs --all`),
//      or target a specific client / workspace path via `--target <name|path>`.
//   3. Pass `--copy` if your sandbox or client does not follow symlinks.
//   4. If your runtime does not auto-load newly synced skills mid-session, read
//      `skills/*/SKILL.md` directly. Never pass `--zdr` unless ZDR-cleared.
//   See AGENTS.md for full cloud agent instructions.
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverSkillDirs, loadConfig, parseSkillFile, skillMeta } from "./lib/skill-loader.mjs";

const MANIFEST_FILE = ".skills-sync-manifest.json";

export function expandHome(targetPath) {
  if (targetPath === "~") return homedir();
  if (targetPath.startsWith("~/") || targetPath.startsWith("~\\")) {
    return join(homedir(), targetPath.slice(2));
  }
  return resolve(targetPath);
}

function readManifest(targetDir) {
  const manifestPath = join(targetDir, MANIFEST_FILE);
  if (!existsSync(manifestPath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
    return Array.isArray(parsed.managed) ? parsed.managed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeManifest(targetDir, managed) {
  const manifestPath = join(targetDir, MANIFEST_FILE);
  writeFileSync(
    manifestPath,
    JSON.stringify({ managed: [...managed].sort(), updated_at: new Date().toISOString() }, null, 2) + "\n"
  );
}

function pathExistsOrIsSymlink(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

export function syncSkills({
  repoRoot = process.cwd(),
  targets = ["agents"],
  mode = "symlink",
  includeZdr = false,
  prune = false,
  dryRun = false,
} = {}) {
  if (mode !== "symlink" && mode !== "copy") {
    throw new Error(`Unsupported mode "${mode}". Use "symlink" or "copy".`);
  }

  const config = loadConfig(repoRoot);
  const configuredTargets = config.targets ?? {};
  const resolvedTargets = targets.map((t) => ({
    label: t,
    dir: expandHome(configuredTargets[t] ?? t),
  }));

  const skills = discoverSkillDirs(repoRoot).map(({ dirName, dirPath }) => {
    const raw = readFileSync(join(dirPath, "SKILL.md"), "utf8");
    const { frontmatter } = parseSkillFile(raw, `skills/${dirName}/SKILL.md`);
    return {
      name: dirName,
      dirPath,
      requiredZdr: skillMeta(frontmatter).requiredZdr,
    };
  });

  const eligible = skills.filter((s) => includeZdr || !s.requiredZdr);
  const skippedZdr = skills.filter((s) => !includeZdr && s.requiredZdr).map((s) => s.name);
  const eligibleNames = new Set(eligible.map((s) => s.name));

  const results = [];

  for (const { label, dir } of resolvedTargets) {
    const synced = [];
    const pruned = [];
    const skippedExisting = [];

    if (!dryRun) {
      mkdirSync(dir, { recursive: true });
    }

    const previouslyManaged = new Set(readManifest(dir));
    const nextManaged = new Set(previouslyManaged);

    for (const skill of eligible) {
      const dest = join(dir, skill.name);
      const exists = pathExistsOrIsSymlink(dest);
      const isManaged = previouslyManaged.has(skill.name) || (exists && lstatSync(dest).isSymbolicLink());

      if (exists && !isManaged) {
        skippedExisting.push(skill.name);
        continue;
      }

      if (!dryRun) {
        if (exists) {
          rmSync(dest, { recursive: true, force: true });
        }
        if (mode === "symlink") {
          const linkType = process.platform === "win32" ? "junction" : "dir";
          symlinkSync(skill.dirPath, dest, linkType);
        } else {
          cpSync(skill.dirPath, dest, { recursive: true });
        }
      }

      synced.push(skill.name);
      nextManaged.add(skill.name);
    }

    if (prune) {
      for (const name of previouslyManaged) {
        if (!eligibleNames.has(name)) {
          const dest = join(dir, name);
          if (pathExistsOrIsSymlink(dest)) {
            if (!dryRun) {
              rmSync(dest, { recursive: true, force: true });
            }
            pruned.push(name);
          }
          nextManaged.delete(name);
        }
      }
    }

    if (!dryRun) {
      writeManifest(dir, nextManaged);
    }

    results.push({ label, dir, synced, pruned, skippedZdr, skippedExisting });
  }

  return results;
}

function parseArgs(argv) {
  const targets = [];
  let mode = "symlink";
  let includeZdr = false;
  let prune = false;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--target" || arg === "-t") {
      const next = argv[++i];
      if (!next) throw new Error("--target requires a value (e.g. agents, claude, codex, opencode, or a path)");
      targets.push(...next.split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg === "--all") {
      targets.push("agents", "claude", "codex", "opencode");
    } else if (arg === "--mode") {
      mode = argv[++i] ?? "";
    } else if (arg === "--copy") {
      mode = "copy";
    } else if (arg === "--zdr") {
      includeZdr = true;
    } else if (arg === "--prune") {
      prune = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: bun run sync [options]
   or: node scripts/sync-skills.mjs [options]

Options:
  -t, --target <name|path>  Target client (agents, claude, codex, opencode) or custom path.
                            Repeatable or comma-separated. Defaults to "agents" (~/.agents/skills).
  --all                     Sync to all configured client targets.
  --copy                    Copy skill directories instead of symlinking (useful in sandboxes
                            where symlinks are not followed).
  --zdr                     Include skills marked metadata.required_zdr: "true" (excluded by default;
                            only pass in ZDR-cleared environments).
  --prune                   Remove previously synced skills that are no longer eligible.
  --dry-run                 Show what would change without modifying disk.

Cloud agents:
  Run with --all (or --target <workspace>/.claude/skills) after \`bun install\` / \`npm install\`.
  If skills are not reloaded mid-session, read skills/*/SKILL.md directly. See AGENTS.md.
`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    targets: targets.length > 0 ? Array.from(new Set(targets)) : ["agents"],
    mode,
    includeZdr,
    prune,
    dryRun,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const results = syncSkills({ repoRoot: process.cwd(), ...opts });
    const prefix = opts.dryRun ? "[dry-run] " : "";
    for (const r of results) {
      console.log(`${prefix}${r.label} (${r.dir}): synced ${r.synced.length} skill(s)${r.pruned.length ? `, pruned ${r.pruned.length}` : ""}`);
      if (r.skippedZdr.length > 0) {
        console.log(`  skipped ZDR-only (pass --zdr to include): ${r.skippedZdr.join(", ")}`);
      }
      if (r.skippedExisting.length > 0) {
        console.warn(`  skipped unmanaged existing directories: ${r.skippedExisting.join(", ")}`);
      }
    }
  } catch (err) {
    console.error(`sync failed: ${err.message}`);
    process.exit(1);
  }
}
