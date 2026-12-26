// Markdown PR comment (P5). Starts with a hidden marker so the GitHub
// Action can find and update its previous comment instead of spamming.
export const COMMENT_MARKER = '<!-- prompt-regression-checker -->';

const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function buildComment(report) {
  const verdict = report.blocked
    ? `❌ **Blocked:** new prompt pass rate ${report.new.passRate}% is below the ${report.threshold}% threshold.`
    : `✅ **Passed:** new prompt pass rate ${report.new.passRate}% meets the ${report.threshold}% threshold.`;
  const mockNote = report.providerKind === 'mock'
    ? '\n> ⚠️ **MOCK mode** — no `GEMINI_API_KEY`, so a deterministic simulator answered. Numbers prove the harness, not a real model.\n'
    : '';
  const list = (ids) => (ids.length ? ids.map((i) => `\`${i}\``).join(', ') : 'none');

  const failingDetail = report.rows
    .filter((r) => report.newlyFailing.includes(r.id))
    .map((r) => {
      const failed = r.new.results.filter((x) => !x.pass).map((x) => `${x.type}: ${x.detail}`).join('; ');
      return `- \`${r.id}\` — input: "${esc(r.input)}"\n  - new output: "${esc(r.new.output)}"\n  - failed checks: ${esc(failed)}`;
    }).join('\n');

  const table = report.rows.map((r) =>
    `| \`${r.id}\` | ${r.old.pass ? '✅' : '❌'} | ${r.new.pass ? '✅' : '❌'} | ${Math.round(r.new.latencyMs)} ms |`
  ).join('\n');

  return `${COMMENT_MARKER}
## Prompt regression check

${verdict}
${mockNote}
| | Old prompt | New prompt |
|---|---|---|
| Pass rate | ${report.old.passed}/${report.old.total} (${report.old.passRate}%) | ${report.new.passed}/${report.new.total} (${report.new.passRate}%) |
| Latency (sum) | ${report.old.latencyMs} ms | ${report.new.latencyMs} ms |
| Est. cost | $${report.old.costUsd.toFixed(6)} | $${report.new.costUsd.toFixed(6)} |

- **Model:** ${report.provider} (same model + cases for both prompts)
- **Newly failing:** ${list(report.newlyFailing)}
- **Newly passing:** ${list(report.newlyPassing)}
- **Still failing:** ${list(report.stillFailing)}
- **Total run latency:** ${report.totalLatencyMs} ms

${failingDetail ? `### Newly failing cases\n${failingDetail}\n` : ''}
<details><summary>All cases</summary>

| Case | Old | New | New latency |
|---|---|---|---|
${table}

</details>

_Cost is an estimate: tokens from API usage metadata when available, else chars/4; priced at env-configurable per-1M-token rates (see README). Verify current model pricing. MOCK runs cost $0._
`;
}
