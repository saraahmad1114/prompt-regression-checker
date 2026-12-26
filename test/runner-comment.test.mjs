import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseYaml, normalizeCases } from '../src/yaml.mjs';
import { getProvider } from '../src/provider.mjs';
import { runComparison, estimateCostUsd, estimateTokens } from '../src/runner.mjs';
import { buildComment, COMMENT_MARKER } from '../src/comment.mjs';

const cases = normalizeCases(parseYaml(readFileSync(new URL('../examples/cases.yaml', import.meta.url), 'utf8')));
const oldPrompt = readFileSync(new URL('../examples/prompt-old.txt', import.meta.url), 'utf8');
const broken = readFileSync(new URL('../examples/prompt-new-broken.txt', import.meta.url), 'utf8');
const goodNew = readFileSync(new URL('../examples/prompt-new-good.txt', import.meta.url), 'utf8');
const provider = getProvider({}); // MOCK, deterministic

test('broken prompt is caught and blocked below threshold', async () => {
  const r = await runComparison({ cases, oldPrompt, newPrompt: broken, provider, threshold: 80 });
  assert.equal(r.old.passRate, 100);
  assert.ok(r.new.passRate < 80, `broken pass rate ${r.new.passRate}`);
  assert.equal(r.blocked, true);
  assert.ok(r.newlyFailing.length >= 10, `newly failing: ${r.newlyFailing}`);
  assert.equal(r.new.costUsd, 0); // MOCK
});

test('good prompt passes threshold; threshold is configurable', async () => {
  const r = await runComparison({ cases, oldPrompt, newPrompt: goodNew, provider, threshold: 80 });
  assert.equal(r.new.passRate, 100);
  assert.equal(r.blocked, false);
  const strict = await runComparison({ cases, oldPrompt, newPrompt: broken, provider, threshold: 0 });
  assert.equal(strict.blocked, false);
});

test('repeat-borderline runs without changing deterministic outcome', async () => {
  const r = await runComparison({ cases, oldPrompt, newPrompt: goodNew, provider, threshold: 80, repeatBorderline: true });
  assert.equal(r.new.passRate, 100);
});

test('cost estimate formula', () => {
  assert.equal(estimateTokens('12345678'), 2);
  assert.ok(estimateCostUsd({ inputTokens: 1e6, outputTokens: 0 }) > 0);
});

test('PR comment: marker, newly failing, cost, latency, MOCK label', async () => {
  const r = await runComparison({ cases, oldPrompt, newPrompt: broken, provider, threshold: 80 });
  const md = buildComment(r);
  assert.ok(md.startsWith(COMMENT_MARKER));
  assert.match(md, /Blocked/);
  assert.match(md, /Newly failing/);
  assert.match(md, /price-haircut/);
  assert.match(md, /MOCK/);
  assert.match(md, /Est\. cost/);
  assert.match(md, /latency/i);
});
