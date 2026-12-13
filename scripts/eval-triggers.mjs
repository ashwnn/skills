#!/usr/bin/env node
// Measures whether skill descriptions trigger on the right prompts.
// For each prompt in skills/<name>/evals/triggers.json, a model is shown only the
// skill catalog (name + description, which is all a client loads at startup) and
// asked which skills it would load. Runs under Bun or Node.js 18+.
//
// Requires an OpenAI-compatible chat completions endpoint:
//   EVAL_API_KEY   (required unless --dry-run)
//   EVAL_MODEL     (required unless --dry-run)
//   EVAL_BASE_URL  (default https://api.openai.com/v1)
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { discoverSkillDirs, parseSkillFile } from "./lib/skill-loader.mjs";

export function loadTriggerCases(repoRoot = process.cwd(), only = null) {
  const catalog = [];
  const cases = [];
  for (const { dirName, dirPath } of discoverSkillDirs(repoRoot)) {
    const { frontmatter } = parseSkillFile(readFileSync(join(dirPath, "SKILL.md"), "utf8"), `skills/${dirName}/SKILL.md`);
    catalog.push({ name: dirName, description: frontmatter.description });
    const evalPath = join(dirPath, "evals", "triggers.json");
    if (!existsSync(evalPath) || (only && !only.includes(dirName))) continue;
    const data = JSON.parse(readFileSync(evalPath, "utf8"));
    for (const prompt of data.should_trigger ?? []) cases.push({ skill: dirName, prompt, expected: true });
    for (const prompt of data.should_not_trigger ?? []) cases.push({ skill: dirName, prompt, expected: false });
  }
  return { catalog, cases };
}

export function buildMessages(catalog, prompt) {
  const list = catalog.map((s) => `- ${s.name}: ${s.description}`).join("\n");
  return [
    {
      role: "system",
      content:
        "You are a coding agent deciding which skills to load before starting a task. " +
        "You only know each skill's name and description.\n\nAvailable skills:\n" +
        list +
        '\n\nReply with only a JSON array of the names of the skills you would load for the user\'s request, e.g. ["skill-a"]. ' +
        "Reply [] if none apply. Load a skill only if its description clearly covers the request.",
    },
    { role: "user", content: prompt },
  ];
}

export function parseSelection(text, validNames) {
  const match = /\[[\s\S]*?\]/.exec(text ?? "");
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "string" && validNames.has(n)) : [];
  } catch {
    return [];
  }
}

async function askModel({ baseUrl, apiKey, model, messages, fetchImpl }) {
  const res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature: 0 }),
  });
  if (!res.ok) {
    throw new Error(`model request failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
  const json = await res.json();
  return json?.choices?.[0]?.message?.content ?? "";
}

export async function runTriggerEvals({
  repoRoot = process.cwd(),
  only = null,
  baseUrl = "https://api.openai.com/v1",
  apiKey,
  model,
  concurrency = 4,
  fetchImpl = fetch,
} = {}) {
  const { catalog, cases } = loadTriggerCases(repoRoot, only);
  const validNames = new Set(catalog.map((s) => s.name));
  const results = new Array(cases.length);
  let next = 0;
  async function worker() {
    while (next < cases.length) {
      const i = next++;
      const c = cases[i];
      const reply = await askModel({ baseUrl, apiKey, model, messages: buildMessages(catalog, c.prompt), fetchImpl });
      const selected = parseSelection(reply, validNames);
      results[i] = { ...c, selected, pass: selected.includes(c.skill) === c.expected };
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, cases.length)) }, worker));

  const perSkill = {};
  for (const r of results) {
    const s = (perSkill[r.skill] ??= { triggerPass: 0, triggerTotal: 0, rejectPass: 0, rejectTotal: 0 });
    if (r.expected) {
      s.triggerTotal++;
      if (r.pass) s.triggerPass++;
    } else {
      s.rejectTotal++;
      if (r.pass) s.rejectPass++;
    }
  }
  const failures = results.filter((r) => !r.pass);
  return { total: results.length, passed: results.length - failures.length, perSkill, failures, results };
}

function parseArgs(argv) {
  const opts = { only: null, dryRun: false, json: false, help: false, minPassRate: 0 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--skill") opts.only = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--min-pass-rate") opts.minPassRate = Number(argv[++i]);
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

const HELP = `Usage: eval-triggers [options]

  --skill a,b            Only run evals for these skills (the full catalog is still shown to the model)
  --dry-run              List the cases without calling a model
  --json                 Print full results as JSON
  --min-pass-rate <0-1>  Exit 1 if the overall pass rate is below this (default 0: report only)

Environment: EVAL_API_KEY, EVAL_MODEL, EVAL_BASE_URL (OpenAI-compatible, default https://api.openai.com/v1)`;

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(HELP);
      process.exit(0);
    }
    if (opts.dryRun) {
      const { cases } = loadTriggerCases(process.cwd(), opts.only);
      for (const c of cases) console.log(`${c.expected ? "trigger" : "reject "}  ${c.skill}  ${c.prompt}`);
      console.log(`\n${cases.length} case(s)`);
      process.exit(0);
    }
    const apiKey = process.env.EVAL_API_KEY;
    const model = process.env.EVAL_MODEL;
    if (!apiKey || !model) {
      console.error("EVAL_API_KEY and EVAL_MODEL must be set (or pass --dry-run).\n\n" + HELP);
      process.exit(2);
    }
    const report = await runTriggerEvals({
      only: opts.only,
      apiKey,
      model,
      baseUrl: process.env.EVAL_BASE_URL || "https://api.openai.com/v1",
    });
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      for (const [name, s] of Object.entries(report.perSkill)) {
        console.log(`${name.padEnd(28)} triggers ${s.triggerPass}/${s.triggerTotal}   rejects ${s.rejectPass}/${s.rejectTotal}`);
      }
      for (const f of report.failures) {
        console.log(`\nFAIL ${f.skill} (${f.expected ? "should trigger" : "should not trigger"}): ${f.prompt}\n     selected: ${JSON.stringify(f.selected)}`);
      }
      console.log(`\n${report.passed}/${report.total} passed (model: ${model})`);
    }
    process.exit(report.total > 0 && report.passed / report.total < opts.minPassRate ? 1 : 0);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
