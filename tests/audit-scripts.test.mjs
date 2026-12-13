import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { validateSkills } from "../scripts/validate-skills.mjs";

const REPO_ROOT = resolve(process.cwd());

const BUTTON = 'export function Button(){ return <button className="px-2 transition-all">Hi</button>; }\n';
const HTML =
  '<!doctype html><html><head><title>d</title></head><body><section class="slide"><h1>Hi</h1></section></body></html>\n';

// One minimal valid project per bundled audit script.
const AUDITS = [
  { script: "frontend-design-taste/scripts/audit-web-ui.mjs", files: { "Button.tsx": BUTTON } },
  { script: "frontend-motion-craft/scripts/audit-motion.mjs", files: { "Button.tsx": BUTTON } },
  { script: "frontend-ui-components/scripts/audit-ui-components.mjs", files: { "Button.tsx": BUTTON } },
  { script: "html-presentations/scripts/audit-deck.mjs", files: { "deck.html": HTML } },
  { script: "hyperframes-video/scripts/audit-hyperframes.mjs", files: { "index.html": HTML } },
  {
    script: "idiomatic-dotnet/scripts/audit-dotnet.mjs",
    files: { "Foo.cs": "namespace A;\npublic class Foo { public int Add(int a, int b) => a + b; }\n" },
  },
  {
    script: "idiomatic-go/scripts/audit-go.mjs",
    files: {
      "go.mod": "module example.com/a\n\ngo 1.22\n",
      "a.go": "package a\n\n// Add adds.\nfunc Add(a, b int) int { return a + b }\n",
    },
  },
  {
    script: "idiomatic-php/scripts/audit-php.mjs",
    files: {
      "Foo.php":
        "<?php\ndeclare(strict_types=1);\nnamespace A;\nfinal class Foo { public function add(int $a, int $b): int { return $a + $b; } }\n",
    },
  },
  {
    script: "idiomatic-rust/scripts/audit-rust.mjs",
    files: {
      "Cargo.toml": '[package]\nname="a"\nversion="0.1.0"\nedition="2021"\n',
      "src/lib.rs": "/// Adds.\npub fn add(a: i32, b: i32) -> i32 { a + b }\n",
    },
  },
  {
    script: "idiomatic-typescript/scripts/audit-typescript.mjs",
    files: { "add.ts": "export function add(a: number, b: number): number { return a + b; }\n" },
  },
];

function run(script, args) {
  return spawnSync(process.execPath, [join(REPO_ROOT, "skills", script), ...args], { encoding: "utf8" });
}

describe("bundled audit scripts", () => {
  let tmp;
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), "skills-audit-test-"));
    mkdirSync(join(tmp, "empty"));
    AUDITS.forEach(({ files }, i) => {
      for (const [rel, content] of Object.entries(files)) {
        const full = join(tmp, `fx${i}`, rel);
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, content);
      }
    });
  });
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  AUDITS.forEach(({ script }, i) => {
    const name = script.split("/").at(-1);

    it(`${name} audits a minimal project and emits JSON`, () => {
      const res = run(script, [join(tmp, `fx${i}`), "--json"]);
      expect(res.stderr).toBe("");
      expect(res.status).toBe(0);
      expect(typeof JSON.parse(res.stdout)).toBe("object");
    });

    it(`${name} refuses to report on a directory with nothing to audit`, () => {
      for (const target of [join(tmp, "empty"), join(tmp, "does-not-exist")]) {
        const res = run(script, [target]);
        expect(res.status).not.toBe(0);
        expect(res.stdout).not.toMatch(/pass/i);
        expect(res.stderr).toMatch(/error: /);
        expect(res.stderr).not.toMatch(/^\s+at .*\(?.*:\d+:\d+\)?$/m);
      }
    });
  });

  it("covers every audit script in the repository", () => {
    const { stdout } = spawnSync("git", ["ls-files", "skills/*/scripts/audit-*"], { cwd: REPO_ROOT, encoding: "utf8" });
    const tracked = stdout.split("\n").filter(Boolean).map((p) => p.replace(/^skills\//, ""));
    for (const p of tracked) expect(AUDITS.map((a) => a.script)).toContain(p);
  });
});

describe("scaffold-skill.mjs", () => {
  it("scaffolds a skill that passes this repository's validator", () => {
    const root = mkdtempSync(join(tmpdir(), "skills-scaffold-test-"));
    try {
      cpSync(join(REPO_ROOT, "skills.config.json"), join(root, "skills.config.json"));
      const res = run("codebase-distillation/scripts/scaffold-skill.mjs", [
        "--name", "idiomatic-zig", "--kind", "language", "--out", join(root, "skills"),
      ]);
      expect(res.stderr).toBe("");
      expect(res.status).toBe(0);
      expect(validateSkills(root).errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
