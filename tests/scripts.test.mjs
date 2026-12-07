import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { validateSkills } from "../scripts/validate-skills.mjs";
import { syncSkills } from "../scripts/sync-skills.mjs";

const REPO_ROOT = resolve(process.cwd());

function createTempRepo(skills) {
  const root = mkdtempSync(join(tmpdir(), "skills-repo-test-"));
  cpSync(join(REPO_ROOT, "skills.config.json"), join(root, "skills.config.json"));
  mkdirSync(join(root, "skills"), { recursive: true });
  for (const [dirName, files] of Object.entries(skills)) {
    const dir = join(root, "skills", dirName);
    mkdirSync(dir, { recursive: true });
    for (const [relPath, content] of Object.entries(files)) {
      const full = join(dir, relPath);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, content, "utf8");
    }
  }
  return root;
}

describe("validateSkills", () => {
  const temps = [];
  afterEach(() => {
    while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
  });

  it("validates the real repository skills with zero errors", () => {
    const result = validateSkills(REPO_ROOT);
    expect(result.errors).toEqual([]);
    expect(result.skillCount).toBeGreaterThanOrEqual(5);
  });

  it("rejects frontmatter name that does not match directory name", () => {
    const root = createTempRepo({
      "my-skill": {
        "SKILL.md": "---\nname: other-name\ndescription: Test skill.\n---\nBody.\n",
      },
    });
    temps.push(root);
    const result = validateSkills(root);
    expect(result.errors.some((e) => e.includes("must match directory name"))).toBe(true);
  });

  it("rejects missing required fields and unknown fields", () => {
    const root = createTempRepo({
      "bad-skill": {
        "SKILL.md": "---\nname: bad-skill\nextra_field: 123\n---\nBody.\n",
      },
    });
    temps.push(root);
    const result = validateSkills(root);
    expect(result.errors.some((e) => e.includes('missing required string field "description"'))).toBe(true);
    expect(result.errors.some((e) => e.includes('unknown frontmatter field "extra_field"'))).toBe(true);
  });

  it("rejects disallowed file extensions and allows scripts under scripts/", () => {
    const root = createTempRepo({
      "scripted-skill": {
        "SKILL.md": "---\nname: scripted-skill\ndescription: Has a script.\n---\nBody.\n",
        "scripts/check.py": "print('ok')\n",
        "references/bad.exe": "nope",
      },
    });
    temps.push(root);
    const result = validateSkills(root);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("references/bad.exe");
  });
});

describe("syncSkills", () => {
  let repoRoot;
  let targetDir;

  beforeEach(() => {
    repoRoot = createTempRepo({
      "public-skill": {
        "SKILL.md": "---\nname: public-skill\ndescription: Public skill.\n---\nPublic instructions.\n",
        "references/guide.md": "# Guide\n",
      },
      "zdr-skill": {
        "SKILL.md": "---\nname: zdr-skill\ndescription: ZDR only.\nrequired_zdr: true\n---\nSensitive workflow.\n",
      },
    });
    targetDir = mkdtempSync(join(tmpdir(), "skills-target-test-"));
  });

  afterEach(() => {
    rmSync(repoRoot, { recursive: true, force: true });
    rmSync(targetDir, { recursive: true, force: true });
  });

  it("symlinks non-ZDR skills and skips required_zdr skills by default", () => {
    const [res] = syncSkills({ repoRoot, targets: [targetDir] });
    expect(res.synced).toEqual(["public-skill"]);
    expect(res.skippedZdr).toEqual(["zdr-skill"]);

    const installed = join(targetDir, "public-skill");
    expect(lstatSync(installed).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(installed, "references", "guide.md"), "utf8")).toBe("# Guide\n");
    expect(existsSync(join(targetDir, "zdr-skill"))).toBe(false);
  });

  it("includes required_zdr skills when includeZdr is true and prunes them when revoked", () => {
    const [res1] = syncSkills({ repoRoot, targets: [targetDir], includeZdr: true });
    expect(res1.synced).toEqual(["public-skill", "zdr-skill"]);
    expect(existsSync(join(targetDir, "zdr-skill", "SKILL.md"))).toBe(true);

    const [res2] = syncSkills({ repoRoot, targets: [targetDir], includeZdr: false, prune: true });
    expect(res2.pruned).toEqual(["zdr-skill"]);
    expect(existsSync(join(targetDir, "zdr-skill"))).toBe(false);
  });

  it("supports copy mode and never overwrites or prunes unmanaged directories", () => {
    const unmanaged = join(targetDir, "user-custom-skill");
    mkdirSync(unmanaged, { recursive: true });
    writeFileSync(join(unmanaged, "SKILL.md"), "custom");

    const collision = join(targetDir, "public-skill");
    mkdirSync(collision, { recursive: true });
    writeFileSync(join(collision, "SKILL.md"), "do not clobber");

    const [res] = syncSkills({ repoRoot, targets: [targetDir], mode: "copy", includeZdr: true, prune: true });
    expect(res.skippedExisting).toEqual(["public-skill"]);
    expect(res.synced).toEqual(["zdr-skill"]);
    expect(lstatSync(join(targetDir, "zdr-skill")).isSymbolicLink()).toBe(false);
    expect(readFileSync(join(collision, "SKILL.md"), "utf8")).toBe("do not clobber");
    expect(existsSync(join(unmanaged, "SKILL.md"))).toBe(true);
  });
});
