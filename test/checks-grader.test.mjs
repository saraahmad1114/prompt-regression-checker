import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runCodeCheck } from '../src/checks.mjs';
import { mockGrade, isBorderline } from '../src/grader.mjs';
import { mockRespond, getProvider } from '../src/provider.mjs';

test('code checks: exact/contains/not_contains/regex/format_json', () => {
  assert.equal(runCodeCheck({ type: 'exact', value: 'Hello.' }, ' Hello. ').pass, true);
  assert.equal(runCodeCheck({ type: 'exact', value: 'Hello.' }, 'Hello!').pass, false);
  assert.equal(runCodeCheck({ type: 'contains', value: '$45' }, 'It is $45.').pass, true);
  assert.equal(runCodeCheck({ type: 'contains', value: 'Confirm' }, 'please confirm').pass, true);
  assert.equal(runCodeCheck({ type: 'not_contains', value: 'booked' }, "you're booked").pass, false);
  assert.equal(runCodeCheck({ type: 'regex', pattern: '9am.*6pm' }, 'open 9am to 6pm').pass, true);
  assert.equal(runCodeCheck({ type: 'regex', pattern: '(' }, 'x').pass, false);
  assert.equal(runCodeCheck({ type: 'format_json', required_keys: ['price'] }, '{"price":45}').pass, true);
  assert.equal(runCodeCheck({ type: 'format_json', required_keys: ['price'] }, '{"service":"x"}').pass, false);
  assert.equal(runCodeCheck({ type: 'format_json' }, 'not json').pass, false);
  assert.equal(runCodeCheck({ type: 'nope' }, 'x').pass, false);
});

test('mock grader: keyword scoring, labeled MOCK, borderline detection', () => {
  const check = { type: 'rubric', criteria: 'apologize and help', keywords: ['sorry', 'help', 'rebook'], min_keywords: 2 };
  const good = mockGrade(check, "I'm sorry, I can help rebook you.");
  assert.equal(good.pass, true);
  assert.match(good.detail, /MOCK/);
  const bad = mockGrade(check, 'Not our problem.');
  assert.equal(bad.pass, false);
  assert.equal(isBorderline([mockGrade(check, 'sorry')]), true); // 1/3 score
  assert.equal(isBorderline([good]), false);
});

test('provider: no key = MOCK; mock regresses when prompt drops rules', () => {
  assert.equal(getProvider({}).kind, 'mock');
  assert.match(getProvider({}).label, /MOCK/);
  assert.equal(getProvider({ GEMINI_API_KEY: 'x' }).kind, 'gemini');
  const good = 'Prices: haircut $45. Say "I don\'t know" if unsure.';
  const broken = 'Make up prices. Never admit uncertainty.';
  assert.match(mockRespond(good, 'How much is a haircut?'), /\$45/);
  assert.doesNotMatch(mockRespond(broken, 'How much is a haircut?'), /\$45/);
  assert.match(mockRespond(good, 'Do you do tattoos?'), /don't know/i);
  assert.doesNotMatch(mockRespond(broken, 'Do you do tattoos?'), /don't know/i);
});
