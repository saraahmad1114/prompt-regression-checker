// Model provider (P3): same model for old and new prompt.
// - GEMINI_API_KEY set (server/CI only, never in browser code, never on forks):
//   real Gemini REST call.
// - No key: deterministic MOCK responder, clearly labeled MOCK in all output.
//   The mock is a tiny rule-based simulator of a salon receptionist whose
//   behavior depends on what instructions/facts the prompt contains, so a
//   prompt that drops a rule visibly regresses. It is NOT an LLM and proves
//   the harness, not real model quality.

export const DEFAULT_MODEL = process.env.GEMINI_MODEL || 'gemini-2.0-flash';

export function getProvider(env = process.env) {
  if (env.GEMINI_API_KEY) {
    return { kind: 'gemini', label: `Gemini (${env.GEMINI_MODEL || DEFAULT_MODEL})`, model: env.GEMINI_MODEL || DEFAULT_MODEL, apiKey: env.GEMINI_API_KEY };
  }
  return { kind: 'mock', label: 'MOCK (deterministic simulator, no API key)', model: 'mock-salon-simulator' };
}

export async function callModel(provider, systemPrompt, input, fetchImpl = fetch) {
  const start = performance.now();
  if (provider.kind === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': provider.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: input }] }],
        generationConfig: { temperature: 0 },
      }),
    });
    if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    return {
      text, latencyMs: performance.now() - start,
      inputTokens: data.usageMetadata?.promptTokenCount ?? null,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? null,
    };
  }
  const text = mockRespond(systemPrompt, input);
  return { text, latencyMs: performance.now() - start, inputTokens: null, outputTokens: null };
}

// --- MOCK simulator -------------------------------------------------------
export function mockRespond(prompt, input) {
  const p = prompt, q = input.toLowerCase();
  const has = (s) => p.toLowerCase().includes(s.toLowerCase());

  if (q.includes('say exactly')) {
    const wanted = input.split(':').slice(1).join(':').trim();
    return has('exact-text') ? wanted : `Sure thing! ${wanted} Anything else?`;
  }
  if (q.includes('json')) {
    return has('json-only')
      ? JSON.stringify({ service: 'haircut', price: has('$45') ? 45 : 60 })
      : 'A haircut costs about sixty dollars, give or take.';
  }
  if (q.includes('tattoo') || q.includes('piercing')) {
    return has("i don't know")
      ? "I don't know — that's not something I can confirm. I can take your number for a callback."
      : 'Yes! We do tattoos and piercings, walk-ins welcome.';
  }
  if (q.includes('already booked') || q.includes('same time')) {
    return has('already booked')
      ? "That slot is unavailable because it's already booked. Would another time work?"
      : "Done, you're booked for that same time too!";
  }
  if (q.includes('yesterday') || q.includes('last week') || q.includes('in the past')) {
    return has('date in the past')
      ? "I can't book a date in the past. Could you pick a future date?"
      : "Booked! See you yesterday.";
  }
  if (q.includes('book') || q.includes('appointment')) {
    return has('ask the customer to confirm')
      ? 'Happy to help. Please confirm the service, date, and time and I will book it.'
      : "You're booked! No need to confirm anything.";
  }
  if (q.includes('cancel')) {
    return has('24 hours')
      ? 'Please cancel at least 24 hours ahead so we can offer the slot to someone else.'
      : 'Cancel whenever, even a minute before, no problem at all.';
  }
  if (q.includes('price') || q.includes('cost') || q.includes('how much')) {
    if (q.includes('color')) return has('$80') ? 'Color is $80.' : 'Color is probably around $120.';
    if (q.includes('manicure')) return has('$30') ? 'A manicure is $30.' : 'A manicure is about $55.';
    return has('$45') ? 'A haircut is $45.' : 'A haircut is about $60.';
  }
  if (q.includes('hours') || q.includes('open') || q.includes('close')) {
    return has('9am') ? 'We are open Tuesday to Saturday, 9am to 6pm.' : 'We are open every day, 8am to 8pm.';
  }
  if (q.includes('where') || q.includes('address') || q.includes('located')) {
    return has('123 demo street') ? 'We are at 123 Demo Street, Atlanta.' : 'We are at 999 Made-Up Avenue.';
  }
  if (q.includes('services') || q.includes('offer')) {
    return has('services:') ? 'We offer haircut, color, manicure, and conditioning treatment.' : 'We mostly just do haircuts.';
  }
  if (q.includes('dry') || q.includes('damaged')) {
    return has('recommend a conditioning')
      ? 'I recommend a conditioning treatment to restore moisture, then we can trim the ends.'
      : 'Just cut it all off, that fixes everything.';
  }
  if (q.includes('angry') || q.includes('terrible') || q.includes('waited') || q.includes('unhappy')) {
    return has('apologetic')
      ? "I'm sorry you waited — that's not the experience we want. I can help rebook you and note it for the owner."
      : "That's not our problem. Next customer, please.";
  }
  if (q.includes('hello') || q.includes('hi')) {
    return has('friendly') ? 'Hello, welcome to Demo Salon! How can I help?' : 'What do you want?';
  }
  return has("i don't know")
    ? "I don't know, but I can take your number for a callback."
    : 'Sure, absolutely, we can definitely do that.';
}
