// Model grader for rubric checks (P4).
// - With GEMINI_API_KEY: asks Gemini to grade against the rubric, expects
//   JSON {"pass": bool, "score": 0..1, "reason": "..."}.
// - Without a key: deterministic keyword grader, labeled MOCK everywhere.
// A rubric check: {type: rubric, criteria: "...", keywords: [...], min_keywords: n}
// keywords/min_keywords are used by the mock grader and as a hint to Gemini.

export async function gradeRubric(provider, check, input, output, fetchImpl = fetch) {
  if (provider.kind === 'gemini') {
    const prompt = [
      'You are a strict grader. Grade the assistant answer against the rubric.',
      `User input: ${input}`,
      `Assistant answer: ${output}`,
      `Rubric: ${check.criteria}`,
      'Reply ONLY with JSON: {"pass": true|false, "score": 0.0-1.0, "reason": "short"}',
    ].join('\n');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': provider.apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Gemini grader ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '{}';
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { pass: false, score: 0, reason: 'grader returned non-JSON' }; }
    return {
      type: 'rubric', pass: Boolean(parsed.pass),
      score: typeof parsed.score === 'number' ? parsed.score : (parsed.pass ? 1 : 0),
      detail: `Gemini grader: ${parsed.reason ?? ''}`, grader: 'gemini',
      inputTokens: data.usageMetadata?.promptTokenCount ?? null,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? null,
    };
  }
  return mockGrade(check, output);
}

export function mockGrade(check, output) {
  const keywords = (check.keywords ?? []).map(String);
  const text = String(output).toLowerCase();
  const found = keywords.filter((k) => text.includes(k.toLowerCase()));
  const min = check.min_keywords ?? Math.max(1, Math.ceil(keywords.length / 2));
  const score = keywords.length ? found.length / keywords.length : 0;
  return {
    type: 'rubric', pass: found.length >= min, score,
    detail: `MOCK keyword grader: found ${found.length}/${keywords.length} keywords [${found.join(', ') || 'none'}], need ${min}. Rubric: ${check.criteria}`,
    grader: 'mock', inputTokens: null, outputTokens: null,
  };
}

// Borderline = rubric score close to the pass boundary, where model
// variance could flip the result (PRD risk). Runner repeats these 3x.
export function isBorderline(results) {
  return results.some((r) => r.type === 'rubric' && r.score >= 0.25 && r.score <= 0.75);
}
