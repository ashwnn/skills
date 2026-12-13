import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { validateSkills } from "../scripts/validate-skills.mjs";
import { syncSkills } from "../scripts/sync-skills.mjs";
import { skillMeta } from "../scripts/lib/skill-loader.mjs";
import { renderIndex, updateReadme } from "../scripts/generate-index.mjs";
import { loadTriggerCases, parseSelection, runTriggerEvals } from "../scripts/eval-triggers.mjs";

const REPO_ROOT = resolve(process.cwd());

const TRIGGERS = JSON.stringify({
  should_trigger: ["do a", "do b", "do c"],
  should_not_trigger: ["not a", "not b", "not c"],
});

function skillMd(name, { description = "Test skill. Use when testing.", extra = "", body = "Body.\n" } = {}) {
  return `---\nname: ${name}\ndescription: ${description}\n${extra}---\n${body}`;
}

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
        "SKILL.md": skillMd("scripted-skill"),
        "evals/triggers.json": TRIGGERS,
        "scripts/check.py": "print('ok')\n",
        "references/bad.exe": "nope",
      },
    });
    temps.push(root);
    const result = validateSkills(root);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain("references/bad.exe");
  });
  it("accepts a well-formed skill with metadata, links, scripts, and evals", () => {
    const root = createTempRepo({
      "good-skill": {
        "SKILL.md": skillMd("good-skill", {
          extra: 'metadata:\n  version: "1.2.3"\n  tags: "alpha, beta-two"\n  required_zdr: "false"\n',
          body: "See [guide](references/guide.md#top) and [site](https://example.com).\n\n```md\n[not a link](missing.md)\n```\n",
        }),
        "references/guide.md": "# Guide\n",
        "scripts/run.mjs": "export const x = 1;\n",
        "evals/triggers.json": TRIGGERS,
      },
    });
    temps.push(root);
    expect(validateSkills(root).errors).toEqual([]);
  });

  it("rejects repo-specific top-level fields and malformed metadata", () => {
    const root = createTempRepo({
      "old-style": {
        "SKILL.md": skillMd("old-style", { extra: "version: 1.0.0\ntags:\n  - a\n" }),
        "evals/triggers.json": TRIGGERS,
      },
      "bad-meta": {
        "SKILL.md": skillMd("bad-meta", {
          extra: 'metadata:\n  version: "1.0"\n  tags: "Good Tag"\n  required_zdr: true\n',
        }),
        "evals/triggers.json": TRIGGERS,
      },
    });
    temps.push(root);
    const { errors } = validateSkills(root);
    expect(errors.some((e) => e.includes('unknown frontmatter field "version"'))).toBe(true);
    expect(errors.some((e) => e.includes('unknown frontmatter field "tags"'))).toBe(true);
    expect(errors.some((e) => e.includes("metadata.version must match"))).toBe(true);
    expect(errors.some((e) => e.includes("must be kebab-case"))).toBe(true);
    expect(errors.some((e) => e.includes("metadata.required_zdr must be a string"))).toBe(true);
  });

  it("rejects descriptions that are too long or have no trigger clause", () => {
    const root = createTempRepo({
      "no-trigger": { "SKILL.md": skillMd("no-trigger", { description: "Reviews code." }), "evals/triggers.json": TRIGGERS },
      "too-long": {
        "SKILL.md": skillMd("too-long", { description: `Use when ${"x".repeat(1100)}` }),
        "evals/triggers.json": TRIGGERS,
      },
    });
    temps.push(root);
    const { errors } = validateSkills(root);
    expect(errors.some((e) => e.includes("no-trigger") && e.includes("must say when to use"))).toBe(true);
    expect(errors.some((e) => e.includes("too-long") && e.includes("exceeds 1024"))).toBe(true);
  });

  it("rejects broken relative links and scripts that do not parse", () => {
    const root = createTempRepo({
      "broken-skill": {
        "SKILL.md": skillMd("broken-skill", { body: "See [gone](references/gone.md).\n" }),
        "scripts/bad.mjs": "const = ;\n",
        "evals/triggers.json": TRIGGERS,
      },
    });
    temps.push(root);
    const { errors } = validateSkills(root);
    expect(errors.some((e) => e.includes('broken relative link "references/gone.md"'))).toBe(true);
    expect(errors.some((e) => e.includes("scripts/bad.mjs: does not parse"))).toBe(true);
  });

  it("requires trigger evals with enough unique prompts", () => {
    const root = createTempRepo({
      "no-evals": { "SKILL.md": skillMd("no-evals") },
      "thin-evals": {
        "SKILL.md": skillMd("thin-evals"),
        "evals/triggers.json": JSON.stringify({ should_trigger: ["a", "a", "b"], should_not_trigger: ["c"] }),
      },
      "bad-json": { "SKILL.md": skillMd("bad-json"), "evals/triggers.json": "{" },
    });
    temps.push(root);
    const { errors } = validateSkills(root);
    expect(errors.some((e) => e.includes("no-evals") && e.includes("missing trigger evals"))).toBe(true);
    expect(errors.some((e) => e.includes("thin-evals") && e.includes('duplicate prompt "a"'))).toBe(true);
    expect(errors.some((e) => e.includes('"should_not_trigger" needs at least 3 prompts, has 1'))).toBe(true);
    expect(errors.some((e) => e.includes("bad-json") && e.includes("invalid JSON"))).toBe(true);
  });
});

describe("skillMeta", () => {
  it("reads version, tags, and ZDR from the metadata map", () => {
    expect(skillMeta({ metadata: { version: "2.0.1", tags: "a, b ,c", required_zdr: "true" } })).toEqual({
      version: "2.0.1",
      tags: ["a", "b", "c"],
      requiredZdr: true,
    });
    expect(skillMeta({})).toEqual({ version: undefined, tags: [], requiredZdr: false });
    expect(skillMeta({ metadata: { required_zdr: "false" } }).requiredZdr).toBe(false);
  });
});

describe("generate-index", () => {
  const temps = [];
  afterEach(() => {
    while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
  });

  it("keeps the committed README index up to date", () => {
    expect(updateReadme(REPO_ROOT, { check: true }).changed).toBe(false);
  });

  it("renders a row per skill and rewrites only the marked section", () => {
    const root = createTempRepo({
      "alpha-skill": {
        "SKILL.md": skillMd("alpha-skill", {
          description: "Does a | b. Use when testing.",
          extra: 'metadata:\n  version: "1.0.0"\n  tags: "x, y"\n',
        }),
      },
    });
    temps.push(root);
    const index = renderIndex(root);
    expect(index).toContain("| [`alpha-skill`](skills/alpha-skill/SKILL.md) | Does a \\| b. | x, y | 1.0.0 |");

    const readme = join(root, "README.md");
    writeFileSync(readme, "# Title\n\nno markers\n");
    expect(() => updateReadme(root)).toThrow(/SKILLS-INDEX/);

    const [start, end] = [index.split("\n")[0], index.split("\n").at(-1)];
    writeFileSync(readme, `before\n${start}\nstale\n${end}\nafter\n`);
    expect(updateReadme(root, { check: true }).changed).toBe(true);
    expect(readFileSync(readme, "utf8")).toContain("stale");
    expect(updateReadme(root).changed).toBe(true);
    expect(readFileSync(readme, "utf8")).toBe(`before\n${index}\nafter\n`);
    expect(updateReadme(root).changed).toBe(false);
  });
});

describe("eval-triggers", () => {
  const temps = [];
  afterEach(() => {
    while (temps.length) rmSync(temps.pop(), { recursive: true, force: true });
  });

  it("parses a model reply and drops unknown names", () => {
    const names = new Set(["a", "b"]);
    expect(parseSelection('Sure: ["a", "zzz"]', names)).toEqual(["a"]);
    expect(parseSelection("[]", names)).toEqual([]);
    expect(parseSelection("none", names)).toEqual([]);
  });

  it("scores trigger and rejection cases against a mocked model", async () => {
    const root = createTempRepo({
      "one-skill": { "SKILL.md": skillMd("one-skill"), "evals/triggers.json": TRIGGERS },
      "two-skill": { "SKILL.md": skillMd("two-skill"), "evals/triggers.json": TRIGGERS },
    });
    temps.push(root);
    expect(loadTriggerCases(root).cases).toHaveLength(12);
    expect(loadTriggerCases(root, ["one-skill"]).cases).toHaveLength(6);

    const calls = [];
    const fetchImpl = async (url, init) => {
      const body = JSON.parse(init.body);
      calls.push({ url, auth: init.headers.authorization, model: body.model });
      const prompt = body.messages.at(-1).content;
      expect(body.messages[0].content).toContain("- two-skill: Test skill. Use when testing.");
      // Always picks one-skill for "do" prompts, and wrongly for "not a".
      const content = prompt.startsWith("do") || prompt === "not a" ? '["one-skill"]' : "[]";
      return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) };
    };
    const report = await runTriggerEvals({ repoRoot: root, apiKey: "k", model: "m", baseUrl: "http://x/v1", fetchImpl });
    expect(calls[0]).toEqual({ url: "http://x/v1/chat/completions", auth: "Bearer k", model: "m" });
    expect(report.total).toBe(12);
    expect(report.perSkill["one-skill"]).toEqual({ triggerPass: 3, triggerTotal: 3, rejectPass: 2, rejectTotal: 3 });
    expect(report.perSkill["two-skill"]).toEqual({ triggerPass: 0, triggerTotal: 3, rejectPass: 3, rejectTotal: 3 });
    expect(report.failures.map((f) => `${f.skill}:${f.prompt}`).sort()).toEqual(
      ["one-skill:not a", "two-skill:do a", "two-skill:do b", "two-skill:do c"].sort()
    );
  });

  it("fails loudly on an HTTP error", async () => {
    const root = createTempRepo({ "one-skill": { "SKILL.md": skillMd("one-skill"), "evals/triggers.json": TRIGGERS } });
    temps.push(root);
    const fetchImpl = async () => ({ ok: false, status: 401, text: async () => "nope" });
    await expect(runTriggerEvals({ repoRoot: root, apiKey: "k", model: "m", fetchImpl })).rejects.toThrow(/HTTP 401/);
  });
});

describe("syncSkills", () => {
  let repoRoot;
  let targetDir;

  beforeEach(() => {
    repoRoot = createTempRepo({
      "public-skill": {
        "SKILL.md": skillMd("public-skill", { body: "Public instructions.\n" }),
        "references/guide.md": "# Guide\n",
      },
      "zdr-skill": {
        "SKILL.md": skillMd("zdr-skill", { extra: 'metadata:\n  required_zdr: "true"\n', body: "Sensitive workflow.\n" }),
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
