// Runner (P3/P6): old vs new prompt, same cases, same model.
// Cost estimate formula (labeled estimate, verify current pricing):
//   tokens ≈ usageMetadata when Gemini returns it, else ceil(chars / 4)
//   cost = inputTokens/1e6 * PRICE_PER_1M_INPUT + outputTokens/1e6 * PRICE_PER_1M_OUTPUT
// Defaults are placeholders for a Flash-class model; override via env.
// MOCK runs cost $0 by definition.
import { callModel } from './provider.mjs';
import { runCodeCheck } from './checks.mjs';
import { gradeRubric, isBorderline } from './grader.mjs';

export const PRICE_PER_1M_INPUT = Number(process.env.PRICE_PER_1M_INPUT_USD ?? 0.10);
export const PRICE_PER_1M_OUTPUT = Number(process.env.PRICE_PER_1M_OUTPUT_USD ?? 0.40);

export function estimateTokens(text) { return Math.ceil(String(text).length / 4); }

export function estimateCostUsd({ inputTokens, outputTokens }) {
  return (inputTokens / 1e6) * PRICE_PER_1M_INPUT + (outputTokens / 1e6) * PRICE_PER_1M_OUTPUT;
}

async function runOne(provider, prompt, testCase) {
  const res = await callModel(provider, prompt, testCase.input);
  const results = [];
  let graderIn = 0, graderOut = 0;
  for (const check of testCase.checks) {
    if (check.type === 'rubric') {
      const g = await gradeRubric(provider, check, testCase.input, res.text);
      graderIn += g.inputTokens ?? estimateTokens(testCase.input + res.text + check.criteria);
      graderOut += g.outputTokens ?? 20;
      results.push(g);
    } else {
      results.push(runCodeCheck(check, res.text));
    }
  }
  return {
    output: res.text, results,
    pass: results.every((r) => r.pass),
    latencyMs: res.latencyMs,
    inputTokens: (res.inputTokens ?? estimateTokens(prompt + testCase.input)) + graderIn,
    outputTokens: (res.outputTokens ?? estimateTokens(res.text)) + graderOut,
  };
}

export async function runComparison({ cases, oldPrompt, newPrompt, provider, threshold = 80, repeatBorderline = false }) {
  const started = performance.now();
  const rows = [];
  for (const testCase of cases) {
    const oldRun = await runOne(provider, oldPrompt, testCase);
    let newRun = await runOne(provider, newPrompt, testCase);
    let repeats = 1;
    if (repeatBorderline && isBorderline(newRun.results)) {
      // Model output varies: repeat borderline cases 3x, majority wins.
      const runs = [newRun];
      for (let i = 0; i < 2; i++) runs.push(await runOne(provider, newPrompt, testCase));
      repeats = 3;
      const passes = runs.filter((r) => r.pass).length;
      newRun = { ...runs[0], pass: passes >= 2, latencyMs: runs.reduce((s, r) => s + r.latencyMs, 0) };
    }
    rows.push({ id: testCase.id, input: testCase.input, old: oldRun, new: newRun, repeats });
  }
  const summarize = (key) => {
    const passed = rows.filter((r) => r[key].pass).length;
    return {
      passed, total: rows.length,
      passRate: rows.length ? Math.round((passed / rows.length) * 1000) / 10 : 0,
      latencyMs: Math.round(rows.reduce((s, r) => s + r[key].latencyMs, 0) * 10) / 10,
      inputTokens: rows.reduce((s, r) => s + r[key].inputTokens, 0),
      outputTokens: rows.reduce((s, r) => s + r[key].outputTokens, 0),
    };
  };
  const oldSummary = summarize('old');
  const newSummary = summarize('new');
  const isMock = provider.kind === 'mock';
  for (const s of [oldSummary, newSummary]) {
    s.costUsd = isMock ? 0 : estimateCostUsd(s);
  }
  return {
    provider: provider.label, providerKind: provider.kind, model: provider.model,
    threshold,
    old: oldSummary, new: newSummary,
    newlyFailing: rows.filter((r) => r.old.pass && !r.new.pass).map((r) => r.id),
    newlyPassing: rows.filter((r) => !r.old.pass && r.new.pass).map((r) => r.id),
    stillFailing: rows.filter((r) => !r.old.pass && !r.new.pass).map((r) => r.id),
    blocked: newSummary.passRate < threshold,
    totalLatencyMs: Math.round((performance.now() - started) * 10) / 10,
    rows,
  };
}
