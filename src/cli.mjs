#!/usr/bin/env node
// CLI (Phase 1): node src/cli.mjs run --cases cases.yaml --old old.txt --new new.txt
// Exit code 1 when the new prompt's pass rate is below --threshold (default 80), else 0.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseYaml, normalizeCases } from './yaml.mjs';
import { getProvider } from './provider.mjs';
import { runComparison } from './runner.mjs';
import { buildComment } from './comment.mjs';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      if (key === 'repeat-borderline') args[key] = true;
      else args[key] = argv[++i];
    } else args._.push(argv[i]);
  }
  return args;
}

const HELP = `Prompt regression checker

Usage:
  node src/cli.mjs run --cases <cases.yaml> --old <old-prompt.txt> --new <new-prompt.txt> [options]

Options:
  --threshold <0-100>    Minimum new-prompt pass rate (default 80). Below = exit 1.
  --comment <file.md>    Write the markdown PR comment to this file.
  --json <file.json>     Write the full JSON report to this file.
  --history <runs.json>  Append this run to a history file (created if missing).
  --pr <number>          PR number recorded in history.
  --repeat-borderline    Repeat borderline rubric cases 3x, majority wins.

Model: Gemini REST if GEMINI_API_KEY is set (server/CI only), otherwise a
deterministic MOCK simulator, labeled MOCK in all output.`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args._[0] !== 'run') { console.log(HELP); process.exit(args._.length ? 2 : 0); }
  for (const req of ['cases', 'old', 'new']) {
    if (!args[req]) { console.error(`Missing --${req}\n\n${HELP}`); process.exit(2); }
  }
  const cases = normalizeCases(parseYaml(readFileSync(args.cases, 'utf8')));
  const oldPrompt = readFileSync(args.old, 'utf8');
  const newPrompt = readFileSync(args.new, 'utf8');
  const threshold = args.threshold !== undefined ? Number(args.threshold) : 80;
  if (!(threshold >= 0 && threshold <= 100)) { console.error('--threshold must be 0-100'); process.exit(2); }

  const provider = getProvider();
  const report = await runComparison({
    cases, oldPrompt, newPrompt, provider, threshold,
    repeatBorderline: Boolean(args['repeat-borderline']),
  });

  console.log(`Provider: ${report.provider}`);
  console.log(`Old prompt: ${report.old.passed}/${report.old.total} (${report.old.passRate}%)  latency ${report.old.latencyMs}ms  est. cost $${report.old.costUsd.toFixed(6)}`);
  console.log(`New prompt: ${report.new.passed}/${report.new.total} (${report.new.passRate}%)  latency ${report.new.latencyMs}ms  est. cost $${report.new.costUsd.toFixed(6)}`);
  console.log(`Newly failing: ${report.newlyFailing.join(', ') || 'none'}`);
  console.log(`Newly passing: ${report.newlyPassing.join(', ') || 'none'}`);
  console.log(report.blocked
    ? `BLOCKED: ${report.new.passRate}% < ${threshold}% threshold`
    : `OK: ${report.new.passRate}% >= ${threshold}% threshold`);

  if (args.comment) writeFileSync(args.comment, buildComment(report));
  if (args.json) writeFileSync(args.json, JSON.stringify(report, null, 2));
  if (args.history) {
    const history = existsSync(args.history) ? JSON.parse(readFileSync(args.history, 'utf8')) : { runs: [] };
    history.runs.push({
      id: `run-${history.runs.length + 1}`,
      timestamp: new Date().toISOString(),
      pr: args.pr ? Number(args.pr) : null,
      provider: report.provider, providerKind: report.providerKind,
      threshold, blocked: report.blocked,
      old: { passed: report.old.passed, total: report.old.total, passRate: report.old.passRate, latencyMs: report.old.latencyMs, costUsd: report.old.costUsd },
      new: { passed: report.new.passed, total: report.new.total, passRate: report.new.passRate, latencyMs: report.new.latencyMs, costUsd: report.new.costUsd },
      newlyFailing: report.newlyFailing, newlyPassing: report.newlyPassing,
      cases: report.rows.map((r) => ({ id: r.id, oldPass: r.old.pass, newPass: r.new.pass, newOutput: r.new.output })),
    });
    mkdirSync(dirname(args.history), { recursive: true });
    writeFileSync(args.history, JSON.stringify(history, null, 2) + '\n');
  }
  process.exit(report.blocked ? 1 : 0);
}

main().catch((e) => { console.error(`Error: ${e.message}`); process.exit(2); });
