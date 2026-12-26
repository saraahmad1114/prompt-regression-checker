// Minimal YAML subset parser (zero dependencies).
// Supports: nested maps by indentation, lists ("- item", "- key: value"),
// inline lists [a, b], quoted/plain scalars, numbers, booleans, null,
// comments, and literal block scalars (key: |).
// NOT supported: anchors, tags, flow maps {a: b}, multi-line plain scalars.
// Throws with a line number on anything it cannot parse — never guesses.

function stripComment(line) {
  let inS = false, inD = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    else if (c === '#' && !inS && !inD && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).replace(/\s+$/, '');
    }
  }
  return line.replace(/\s+$/, '');
}

export function parseScalar(raw, lineNo = 0) {
  const s = raw.trim();
  if (s === '' || s === '~' || s === 'null') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return splitInline(inner).map((p) => parseScalar(p, lineNo));
  }
  if (s.startsWith('{')) {
    throw new Error(`YAML line ${lineNo}: flow maps {..} are not supported by this subset parser`);
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try { return JSON.parse(s); } catch { throw new Error(`YAML line ${lineNo}: bad double-quoted string`); }
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function splitInline(inner) {
  const parts = []; let cur = '', inS = false, inD = false;
  for (const c of inner) {
    if (c === "'" && !inD) inS = !inS;
    else if (c === '"' && !inS) inD = !inD;
    if (c === ',' && !inS && !inD) { parts.push(cur); cur = ''; }
    else cur += c;
  }
  if (cur.trim() !== '') parts.push(cur);
  return parts;
}

export function parseYaml(text) {
  const rawLines = text.split(/\r?\n/);
  const lines = [];
  for (let i = 0; i < rawLines.length; i++) {
    const noComment = stripComment(rawLines[i]);
    if (noComment.trim() === '') continue;
    const indent = noComment.length - noComment.trimStart().length;
    if (noComment.includes('\t')) throw new Error(`YAML line ${i + 1}: tabs are not supported, use spaces`);
    lines.push({ indent, content: noComment.trim(), lineNo: i + 1, raw: rawLines[i] });
  }
  if (!lines.length) return null;
  let pos = 0;

  function parseBlock(indent) {
    if (pos >= lines.length) return null;
    if (lines[pos].content.startsWith('- ') || lines[pos].content === '-') return parseList(indent);
    return parseMap(indent);
  }

  function parseList(indent) {
    const out = [];
    while (pos < lines.length && lines[pos].indent === indent &&
           (lines[pos].content.startsWith('- ') || lines[pos].content === '-')) {
      const { content, lineNo } = lines[pos];
      const rest = content === '-' ? '' : content.slice(2);
      if (rest === '') {
        pos++;
        out.push(pos < lines.length && lines[pos].indent > indent ? parseBlock(lines[pos].indent) : null);
      } else if (/^[^:\[\]{},]+:(\s|$)/.test(rest) && !rest.startsWith('"') && !rest.startsWith("'")) {
        // "- key: value" starts a map whose keys align at indent + 2
        lines[pos] = { indent: indent + 2, content: rest, lineNo, raw: rest };
        out.push(parseMap(indent + 2));
      } else {
        out.push(parseScalar(rest, lineNo));
        pos++;
      }
    }
    return out;
  }

  function parseMap(indent) {
    const out = {};
    while (pos < lines.length && lines[pos].indent === indent &&
           !lines[pos].content.startsWith('- ')) {
      const { content, lineNo } = lines[pos];
      const m = content.match(/^([^:]+):(?:\s+(.*))?$/);
      if (!m) throw new Error(`YAML line ${lineNo}: expected "key: value", got "${content}"`);
      const key = parseScalar(m[1].trim(), lineNo);
      const value = m[2];
      pos++;
      if (value === '|' || value === '|-') {
        // Literal block: following lines indented deeper than the key.
        const block = [];
        let blockIndent = null;
        while (pos < lines.length && lines[pos].indent > indent) {
          if (blockIndent === null) blockIndent = lines[pos].indent;
          block.push(' '.repeat(Math.max(0, lines[pos].indent - blockIndent)) + lines[pos].content);
          pos++;
        }
        out[key] = block.join('\n') + (value === '|' && block.length ? '\n' : '');
      } else if (value !== undefined && value !== '') {
        out[key] = parseScalar(value, lineNo);
      } else if (pos < lines.length && lines[pos].indent > indent) {
        out[key] = parseBlock(lines[pos].indent);
      } else if (pos < lines.length && lines[pos].indent === indent &&
                 (lines[pos].content.startsWith('- ') || lines[pos].content === '-')) {
        out[key] = parseList(indent); // YAML allows list at same indent as key
      } else {
        out[key] = null;
      }
    }
    return out;
  }

  const result = parseBlock(lines[0].indent);
  if (pos < lines.length) {
    throw new Error(`YAML line ${lines[pos].lineNo}: unexpected indentation/content "${lines[pos].content}"`);
  }
  return result;
}

// Validate + normalize a parsed cases file into [{id, input, checks:[...]}]
export function normalizeCases(parsed) {
  const list = Array.isArray(parsed) ? parsed : parsed?.cases;
  if (!Array.isArray(list) || !list.length) {
    throw new Error('Cases file must contain a non-empty top-level "cases:" list');
  }
  const seen = new Set();
  return list.map((c, i) => {
    if (!c || typeof c !== 'object') throw new Error(`Case #${i + 1}: must be a map`);
    const id = String(c.id ?? `case-${i + 1}`);
    if (seen.has(id)) throw new Error(`Duplicate case id: ${id}`);
    seen.add(id);
    if (typeof c.input !== 'string' || !c.input.trim()) throw new Error(`Case ${id}: missing "input"`);
    if (!Array.isArray(c.checks) || !c.checks.length) throw new Error(`Case ${id}: needs at least one check`);
    for (const chk of c.checks) {
      if (!chk?.type) throw new Error(`Case ${id}: every check needs a "type"`);
    }
    return { id, input: c.input, checks: c.checks };
  });
}
