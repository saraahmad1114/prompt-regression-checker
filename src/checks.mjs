// Code checks (P4). Each returns {type, pass, detail}.
// Supported: exact, contains, not_contains, regex, format_json.
// "rubric" is handled by the model grader (src/grader.mjs), not here.

export function runCodeCheck(check, output) {
  const text = String(output ?? '');
  switch (check.type) {
    case 'exact': {
      const pass = text.trim() === String(check.value).trim();
      return { type: check.type, pass, detail: pass ? 'exact match' : `expected exactly "${check.value}"` };
    }
    case 'contains': {
      const needle = String(check.value);
      const pass = check.case_sensitive
        ? text.includes(needle)
        : text.toLowerCase().includes(needle.toLowerCase());
      return { type: check.type, pass, detail: pass ? `contains "${needle}"` : `missing "${needle}"` };
    }
    case 'not_contains': {
      const needle = String(check.value);
      const pass = !text.toLowerCase().includes(needle.toLowerCase());
      return { type: check.type, pass, detail: pass ? `does not contain "${needle}"` : `must not contain "${needle}"` };
    }
    case 'regex': {
      let re;
      try { re = new RegExp(check.pattern, check.flags ?? 'i'); }
      catch (e) { return { type: check.type, pass: false, detail: `invalid regex: ${e.message}` }; }
      const pass = re.test(text);
      return { type: check.type, pass, detail: pass ? `matches /${check.pattern}/` : `no match for /${check.pattern}/` };
    }
    case 'format_json': {
      let parsed;
      try { parsed = JSON.parse(text.trim()); }
      catch { return { type: check.type, pass: false, detail: 'output is not valid JSON' }; }
      const required = check.required_keys ?? [];
      const missing = required.filter((k) => !(k in Object(parsed)));
      return missing.length
        ? { type: check.type, pass: false, detail: `JSON missing keys: ${missing.join(', ')}` }
        : { type: check.type, pass: true, detail: 'valid JSON' + (required.length ? ` with keys ${required.join(', ')}` : '') };
    }
    default:
      return { type: check.type, pass: false, detail: `unknown check type "${check.type}"` };
  }
}
