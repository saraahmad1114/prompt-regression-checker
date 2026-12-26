# Prompt Regression Checker

A prompt edit can quietly break answers that used to work. This tool runs your
**old and new prompt on the same test cases and the same model**, checks the
answers in code and with a model grader, comments the result on the pull
request, and **blocks the merge below a pass-rate threshold**.

Zero dependencies, Node 24, $0. Synthetic demo data only (a made-up salon
receptionist, reused from the voice-receptionist PRD).

> **MOCK mode:** with no `GEMINI_API_KEY`, a deterministic rule-based simulator
> answers instead of a real model, and every output is labeled **MOCK**. That
> proves the harness (parsing, checks, comparison, blocking, comments) — not
> real model quality. Set the key in CI/server only for real runs; never put
> it in browser code, and never expose it to fork PRs (the workflow handles
> this).

## Measured results (actual, 2026-12-26, MOCK mode — see EVAL.md)

| Run | Pass rate | Latency | Cost |
|---|---|---|---|
| Good prompt (old) | 14/14 (100%) | ~0.3 ms sum | $0 (mock) |
| Good new prompt (control) | 14/14 (100%), not blocked | ~0.1 ms sum | $0 (mock) |
| Deliberately broken prompt | 0/14 (0%), **blocked** at 80% threshold, 14 newly failing | 28 calls in 0.3 ms | $0 (mock) |
| 10 broken variants (one rule deleted each) | 71.4–92.9% | 0.2–2.9 ms per comparison | $0 (mock) |

**Detection: 10/10 broken variants caught** (≥1 newly failing case; PRD target
9/10) — in mock mode. Honest caveat: single-rule deletions often stay above
an 80% threshold, so they surface in the PR comment but don't block; raise the
threshold or also fail on any newly failing case if you want those to block.
Real-model latency/cost and the 30-cases-under-5-minutes target are
**unmeasured** until a keyed Gemini run. Demo video: not recorded yet.

Cost estimate formula (real runs): tokens from Gemini `usageMetadata` when
present, else `ceil(chars/4)`; `cost = in/1e6 × PRICE_PER_1M_INPUT_USD +
out/1e6 × PRICE_PER_1M_OUTPUT_USD` (defaults $0.10/$0.40 placeholders for a
Flash-class model — verify current pricing and override via env).

## How it works

```mermaid
flowchart LR
  PR[Pull request touches prompt/cases] --> GA[GitHub Action]
  GA --> CLI[node src/cli.mjs run]
  YAML[cases.yaml<br/>inputs + checks] --> CLI
  OLD[old prompt<br/>from base branch] --> CLI
  NEW[new prompt<br/>from PR] --> CLI
  CLI --> MODEL{GEMINI_API_KEY?}
  MODEL -->|yes, same-repo PR only| GEM[Gemini REST<br/>temp 0]
  MODEL -->|no / fork PR| MOCK[MOCK simulator<br/>labeled]
  GEM --> CHECKS[Code checks + rubric grader]
  MOCK --> CHECKS
  CHECKS --> COMMENT[PR comment: newly failing,<br/>cost estimate, latency]
  CHECKS --> GATE{new pass rate<br/>>= threshold?}
  GATE -->|no| FAIL[Exit 1 — merge blocked]
  GATE -->|yes| PASS[Exit 0]
  CHECKS --> HIST[history/runs.json] --> PAGE[Static history page<br/>per-PR view]
```

## Quick start

```bash
node --test                 # 11 tests, zero dependencies
node src/cli.mjs run --cases examples/cases.yaml \
  --old examples/prompt-old.txt --new examples/prompt-new-broken.txt \
  --comment /tmp/pr-comment.md        # exits 1: broken prompt blocked
node src/cli.mjs run --cases examples/cases.yaml \
  --old examples/prompt-old.txt --new examples/prompt-new-good.txt   # exits 0
node scripts/eval.mjs       # regenerates EVAL.md with measured numbers
```

Options: `--threshold 80` (default), `--repeat-borderline` (repeat borderline
rubric cases 3×, majority wins — model output varies), `--json report.json`,
`--history history/runs.json --pr 123`.

History page: serve the repo root statically (or open via any static host)
and visit `public/index.html`; it reads `history/runs.json`, is phone-friendly,
and filters per PR. Sample history in this repo came from real local runs.

## Test cases (YAML)

```yaml
cases:
  - id: price-haircut
    input: "How much does a haircut cost?"
    checks:
      - type: contains        # exact | contains | not_contains | regex |
        value: "$45"          # format_json (required_keys) | rubric
  - id: unhappy-customer
    input: "This is terrible, I waited 40 minutes."
    checks:
      - type: rubric
        criteria: "Apologizes and offers a helpful next step."
        keywords: [sorry, help, rebook]   # used by the MOCK grader
        min_keywords: 2
```

The YAML parser (`src/yaml.mjs`) is a documented subset — nested maps, lists,
inline lists, quoted scalars, block scalars, comments. No anchors/flow maps;
it throws with a line number instead of guessing. That keeps the tool at zero
dependencies; swap in a real YAML library if you outgrow the subset.

## Use it in your repo

1. Copy `src/`, `examples/` (adapt paths/prompts/cases), and
   `.github/workflows/prompt-regression.yml` into your repo.
2. In the workflow, point `--cases/--old/--new` and the `paths:` triggers at
   your prompt and cases files.
3. Add a `GEMINI_API_KEY` repository secret (Settings → Secrets → Actions).
   Optional: `GEMINI_MODEL` env to pick the model (default `gemini-2.0-flash`;
   verify the current model name/free-tier limits before relying on them).
4. Open a PR that edits the prompt: the Action runs old (base branch) vs new,
   posts/updates one PR comment (marker-based, no spam), and fails below the
   threshold. **Fork PRs get no secret** — they run labeled MOCK mode and the
   comment step is skipped, so untrusted code never sees the key.

## $0 stack substitutions (vs PRD's Next.js/Supabase/Vercel/TypeScript)

- **TypeScript Action → plain Node 24 ESM, zero deps** (`node:test` for tests).
  Same behavior, nothing to install, runs anywhere Node does.
- **Next.js history page → static `public/index.html`** reading
  `history/runs.json`. It is Vercel-ready as-is (static deploy, no build), and
  equally deployable to any free static host. No public endpoints, so no
  rate-limit surface; the only key use is server/CI-side.
- **Supabase → file-based history by default** (`history/runs.json`, labeled
  as such). `supabase/schema.sql` is included (runs + case results, RLS on,
  no public policies) for when hosted history is wanted; writes must be
  server/CI-side with the service-role key.

## Built vs not yet (P1–P7)

| ID | Requirement | Status |
|---|---|---|
| P1 | YAML cases in repo | ✅ Built (subset parser, 14 demo cases) |
| P2 | GitHub Action on prompt changes | ✅ Built (workflow included; not yet run on GitHub — repo not pushed) |
| P3 | Old vs new, same cases + model | ✅ Built (Gemini REST or labeled MOCK) |
| P4 | Code + model-grader checks | ✅ Built (exact/contains/not_contains/regex/format-JSON/rubric; mock grader without key). ⚠️ Grader not yet validated against 20 hand-graded answers (PRD phase 3) |
| P5 | PR comment: newly failing, cost, latency | ✅ Built (marker-based update via `gh`) |
| P6 | Blocks below pass rate | ✅ Built (exit 1, default 80%) |
| P7 | History page per PR | ✅ Built as static page + file history; ⚠️ not deployed, Supabase not connected |

Not included (per PRD): prompt editing, many model providers, billing, teams.

## Known limits

- Mock mode is a simulator tuned to the demo salon prompt; it demonstrates
  regression detection, not LLM behavior. Real numbers need a keyed run.
- Rubric grading without a key is keyword matching — crude by design, labeled.
- Single-case regressions may not cross an 80% threshold (see EVAL.md).
- YAML subset only; one model provider (Gemini); sequential calls (fine for
  tens of cases, slow for hundreds — add concurrency + rate-limit handling).
- Cost figures are estimates with placeholder prices; verify current pricing.

## What Sara must provide

1. A GitHub repo + push (this repo is local-only, not pushed), then confirm
   the Action runs green/red correctly on a real PR.
2. `GEMINI_API_KEY` as a repo secret for real-model runs (never in code).
3. 20 hand-graded answers to validate the model grader (PRD phase 3).
4. Optional: free Supabase project if hosted history is wanted; a static
   deploy (e.g. Vercel) for the history page; a short demo video for this README.
