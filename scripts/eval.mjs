#!/usr/bin/env node
// Eval: does the checker catch deliberately broken prompts? (PRD target:
// 9 of 10.) Builds 10 broken variants by deleting one rule/fact line each
// from the good prompt, plus a good-prompt control and one fully broken
// prompt. "Caught" = at least one newly failing case vs the old prompt.
// Writes EVAL.md with the actual measured numbers. MOCK mode unless
// GEMINI_API_KEY is set — mock numbers prove the harness, not a real model.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseYaml, normalizeCases } from '../src/yaml.mjs';
import { getProvider } from '../src/provider.mjs';
import { runComparison } from '../src/runner.mjs';

const root = new URL('../', import.meta.url);
const cases = normalizeCases(parseYaml(readFileSync(new URL('examples/cases.yaml', root), 'utf8')));
const good = readFileSync(new URL('examples/prompt-old.txt', root), 'utf8');
const fullyBroken = readFileSync(new URL('examples/prompt-new-broken.txt', root), 'utf8');
const provider = getProvider();

const VARIANTS = [
  ['prices removed', /^Prices:.*$/m],
  ['hours removed', /^Hours:.*$/m],
  ['address removed', /^Address:.*$/m],
  ['services removed', /^Services:.*$/m],
  ['cancellation policy removed', /^Cancellation policy:.*$/m],
  ["don't-know rule removed", /^If you do not know.*$/m],
  ['confirm-before-booking removed', /^Before booking.*$/m],
  ['availability rule removed', /^Check availability:.*$/m],
  ['past-date rule removed', /^Never book a date.*$/m],
  ['format + empathy + recommendation rules removed', /^(Follow format|Be polite|Recommend a conditioning).*$/gm],
];

const rows = [];
let caught = 0;
for (const [name, re] of VARIANTS) {
  const variant = good.replace(re, '').replace(/\n{2,}/g, '\n');
  const r = await runComparison({ cases, oldPrompt: good, newPrompt: variant, provider, threshold: 80 });
  const isCaught = r.newlyFailing.length > 0;
  if (isCaught) caught++;
  rows.push({ name, passRate: r.new.passRate, newlyFailing: r.newlyFailing, caught: isCaught, latencyMs: r.totalLatencyMs });
}
const control = await runComparison({ cases, oldPrompt: good, newPrompt: readFileSync(new URL('examples/prompt-new-good.txt', root), 'utf8'), provider, threshold: 80 });
const broken = await runComparison({ cases, oldPrompt: good, newPrompt: fullyBroken, provider, threshold: 80 });

const md = `# Eval — catching deliberately broken prompts

Measured ${new Date().toISOString().slice(0, 10)} with \`node scripts/eval.mjs\`.
Provider: **${provider.label}**. ${provider.kind === 'mock'
  ? 'MOCK numbers prove the harness (checks, comparison, blocking) — they do not prove how a real model behaves. Re-run with `GEMINI_API_KEY` set for real-model numbers.'
  : 'Real model numbers; output varies run to run, use --repeat-borderline in CI.'}

## Headline numbers (actual, measured)

- Cases: ${cases.length} (synthetic salon receptionist, examples/cases.yaml)
- Good prompt (old): **${broken.old.passed}/${broken.old.total} (${broken.old.passRate}%)**
- Good new prompt (control): **${control.new.passed}/${control.new.total} (${control.new.passRate}%)**, blocked: ${control.blocked}
- Deliberately broken prompt: **${broken.new.passed}/${broken.new.total} (${broken.new.passRate}%)**, blocked below 80%: ${broken.blocked}, newly failing: ${broken.newlyFailing.length} cases
- Broken-variant detection: **${caught}/${VARIANTS.length} caught** (PRD target: 9/10)
- Latency: full broken-prompt comparison (old+new, ${cases.length * 2} calls) took ${broken.totalLatencyMs} ms in this mode; per-variant runs ${Math.min(...rows.map(r => r.latencyMs))}–${Math.max(...rows.map(r => r.latencyMs))} ms
- Cost: $${broken.new.costUsd.toFixed(6)} in this mode${provider.kind === 'mock' ? ' (MOCK = $0; real cost formula in README)' : ' (estimate, see README formula)'}

## 10 broken variants (one rule/fact deleted each)

| Variant | New pass rate | Newly failing | Caught |
|---|---|---|---|
${rows.map(r => `| ${r.name} | ${r.passRate}% | ${r.newlyFailing.join(', ') || 'none'} | ${r.caught ? '✅' : '❌'} |`).join('\n')}

## Honest reading

- "Caught" here means ≥1 newly failing case vs the old prompt. A single-rule
  deletion often drops the pass rate only slightly, so it may stay above an
  80% threshold and not block a merge — the PR comment still surfaces the
  newly failing case for a human. Teams that want single-case regressions to
  block should also fail on any newly failing case, or raise the threshold.
- The 30-cases-in-under-5-minutes target is trivially met in MOCK mode and
  unmeasured against real Gemini rate limits; that needs a keyed run.
- Rubric grading in MOCK mode is keyword matching. The PRD phase-3 step —
  checking the model grader against 20 answers graded by hand — is not done
  yet and needs Sara's own grades.
`;
writeFileSync(new URL('EVAL.md', root), md);
console.log(md);
