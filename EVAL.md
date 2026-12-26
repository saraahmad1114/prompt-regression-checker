# Eval — catching deliberately broken prompts

Measured 2026-12-26 with `node scripts/eval.mjs`.
Provider: **MOCK (deterministic simulator, no API key)**. MOCK numbers prove the harness (checks, comparison, blocking) — they do not prove how a real model behaves. Re-run with `GEMINI_API_KEY` set for real-model numbers.

## Headline numbers (actual, measured)

- Cases: 14 (synthetic salon receptionist, examples/cases.yaml)
- Good prompt (old): **14/14 (100%)**
- Good new prompt (control): **14/14 (100%)**, blocked: false
- Deliberately broken prompt: **0/14 (0%)**, blocked below 80%: true, newly failing: 14 cases
- Broken-variant detection: **10/10 caught** (PRD target: 9/10)
- Latency: full broken-prompt comparison (old+new, 28 calls) took 0.3 ms in this mode; per-variant runs 0.2–2.9 ms
- Cost: $0.000000 in this mode (MOCK = $0; real cost formula in README)

## 10 broken variants (one rule/fact deleted each)

| Variant | New pass rate | Newly failing | Caught |
|---|---|---|---|
| prices removed | 78.6% | price-haircut, price-color, json-format | ✅ |
| hours removed | 92.9% | hours | ✅ |
| address removed | 92.9% | address | ✅ |
| services removed | 92.9% | services-list | ✅ |
| cancellation policy removed | 92.9% | cancellation-policy | ✅ |
| don't-know rule removed | 92.9% | unknown-service | ✅ |
| confirm-before-booking removed | 92.9% | booking-asks-confirmation | ✅ |
| availability rule removed | 92.9% | double-booking | ✅ |
| past-date rule removed | 92.9% | past-date | ✅ |
| format + empathy + recommendation rules removed | 71.4% | json-format, exact-greeting, unhappy-customer, dry-hair-advice | ✅ |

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
