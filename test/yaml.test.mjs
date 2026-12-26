import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYaml, normalizeCases } from '../src/yaml.mjs';

test('parses nested cases with checks, inline lists, quoted strings', () => {
  const parsed = parseYaml(`
cases:
  - id: a
    input: "How much?"
    checks:
      - type: contains
        value: "$45"
      - type: format_json
        required_keys: [service, price]
  - id: b
    input: 'It''s fine'
    checks:
      - type: rubric
        criteria: Be kind
        keywords: [sorry, help]
        min_keywords: 2
`);
  const cases = normalizeCases(parsed);
  assert.equal(cases.length, 2);
  assert.equal(cases[0].checks[1].required_keys.join(','), 'service,price');
  assert.equal(cases[1].input, "It's fine");
  assert.equal(cases[1].checks[0].min_keywords, 2);
});

test('parses scalars, booleans, block scalars, comments', () => {
  const parsed = parseYaml(`
# a comment
name: demo # trailing comment
count: 3
ratio: 0.5
enabled: true
nothing: null
note: |
  line one
  line two
`);
  assert.equal(parsed.name, 'demo');
  assert.equal(parsed.count, 3);
  assert.equal(parsed.ratio, 0.5);
  assert.equal(parsed.enabled, true);
  assert.equal(parsed.nothing, null);
  assert.match(parsed.note, /line one\nline two/);
});

test('rejects flow maps and duplicate case ids instead of guessing', () => {
  assert.throws(() => parseYaml('a: {b: 1}'), /flow maps/);
  assert.throws(() => normalizeCases({ cases: [
    { id: 'x', input: 'hi', checks: [{ type: 'contains', value: 'h' }] },
    { id: 'x', input: 'hi', checks: [{ type: 'contains', value: 'h' }] },
  ] }), /Duplicate/);
  assert.throws(() => normalizeCases({ cases: [] }), /non-empty/);
});
