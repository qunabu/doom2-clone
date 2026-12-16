// Shared helpers for the C-source extraction scripts in tools/.
// Build-time only; not part of the game (game/src never imports this).

// Removes // and /* */ comments, keeping string/char literals verbatim.
export function stripComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") {
      out += c;
      i++;
      while (i < n) {
        if (src[i] === '\\') {
          out += src[i] + (src[i + 1] ?? '');
          i += 2;
          continue;
        }
        out += src[i];
        if (src[i] === c) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

// Scans a brace-delimited C array. openIdx must be the index of the array's '{'.
// Returns { entries, body }: entries are the raw texts of the top-level { ... }
// elements (braces included); body is the text between the array's braces.
// Arrays of scalars (no element braces) simply yield entries: [].
export function scanArray(src, openIdx) {
  const entries = [];
  let depth = 0;
  let entryStart = -1;
  let i = openIdx;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"' || c === "'") {
      i++;
      while (i < n && src[i] !== c) {
        if (src[i] === '\\') i++;
        i++;
      }
      i++;
      continue;
    }
    if (c === '{') {
      depth++;
      if (depth === 2) entryStart = i;
    } else if (c === '}') {
      if (depth === 2) entries.push(src.slice(entryStart, i + 1));
      depth--;
      if (depth === 0) break;
    }
    i++;
  }
  if (depth !== 0) throw new Error('scanArray: unbalanced braces');
  return { entries, body: src.slice(openIdx + 1, i) };
}

// Splits on commas that are not inside { } or ( ).
export function splitTopLevel(s) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '{' || ch === '(') depth++;
    else if (ch === '}' || ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

// Parses `typedef enum { A, B, ... } name;` with implicit numbering (A = 0, ...).
// The returned names include the trailing sentinel (e.g. NUMSTATES).
export function parseImplicitEnum(src, typeName) {
  // The body must not contain braces, so the match cannot span two enums.
  const re = new RegExp(`typedef\\s+enum\\s*\\{([^{}]*)\\}\\s*${typeName}\\s*;`);
  const m = re.exec(src);
  if (!m) throw new Error(`enum ${typeName} not found`);
  const names = stripComments(m[1])
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s);
  const map = {};
  names.forEach((name, i) => {
    map[name] = i;
  });
  return { names, map };
}

// Parses `typedef enum { A = 1, B = 0x400, ... } name;` with explicit values.
export function parseExplicitEnum(src, typeName) {
  const re = new RegExp(`typedef\\s+enum\\s*\\{([^{}]*)\\}\\s*${typeName}\\s*;`);
  const m = re.exec(src);
  if (!m) throw new Error(`enum ${typeName} not found`);
  const body = stripComments(m[1]);
  const map = {};
  for (const mm of body.matchAll(/(\w+)\s*=\s*(0x[0-9a-fA-F]+|\d+)/g)) {
    map[mm[1]] = parseInt(mm[2], 0);
  }
  return map;
}

// Finds `type name[SIZE] = {` and returns the index of the '{'.
export function findArrayOpen(src, declRe) {
  const m = declRe.exec(src);
  if (!m) throw new Error(`array declaration not found: ${declRe}`);
  return m.index + m[0].length - 1;
}