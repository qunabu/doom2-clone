#!/usr/bin/env node
// tools/c-func.mjs — C function lookup for the doom port.
//
// Usage:
//   node tools/c-func.mjs <Name> [file.c]   Print the whole definition of C function Name.
//                                            If file.c is omitted, search all .c files.
//                                            Each output line is prefixed "file.c:LINE:".
//   node tools/c-func.mjs --list [file.c]   Print one line per function: "Name START-END".
//                                            If file.c is omitted, list every .c file.
//
// A C function definition in references/DOOM/linuxdoom-1.10 starts at column 0 with the
// return type. The name then appears in one of these shapes, and the body opens with "{"
// at column 0 and closes with "}" at column 0:
//   A) "<type> Name (args)"        — type and name on the same line, e.g.
//                                    "void T_VerticalDoor (vldoor_t* door)"
//   B) "Name (args)"               — name at column 0, return type on the line above
//   C) "Name"  then  "(args" ...   — name alone on its line, the "(" opening the argument
//                                    list on the next line, e.g.
//                                      int
//                                      EV_DoDoor
//                                      ( line_t* line,
//                                        vldoor_e type )
//                                      {

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';

const REF_DIR = 'references/DOOM/linuxdoom-1.10';

// A bare file name (no path separator) is looked up in the C reference directory.
function resolveFile(arg) {
  if (!arg) return null;
  if (!arg.includes('/')) {
    const p = join(REF_DIR, arg);
    if (existsSync(p)) return p;
  }
  return arg;
}

function allCFiles() {
  return readdirSync(REF_DIR)
    .filter((f) => f.endsWith('.c'))
    .sort()
    .map((f) => join(REF_DIR, f));
}

// A line that is only a return type (possibly multi-word, with pointers), e.g.
// "void", "static boolean", "const char *", "int".
const RET_TYPE_RE = /^[A-Za-z_][A-Za-z0-9_\s*]*\s*$/;
// The first identifier immediately followed by "(" on a line.
const NAME_CALL_RE = /([A-Za-z_][A-Za-z0-9_]*)\s*\(/;
// A line that is nothing but one identifier.
const SOLO_NAME_RE = /^([A-Za-z_][A-Za-z0-9_]*)\s*$/;
// C keywords that can be followed by "(" but are never a function name.
const KEYWORDS = new Set([
  'if', 'while', 'for', 'switch', 'return', 'sizeof', 'do', 'else',
  'case', 'break', 'continue', 'goto', 'typedef', 'struct', 'union', 'enum',
]);

// Find definitions of `name` (or of every function when name is null) in `lines`.
// Returns [{name, start, end}] with 0-based, inclusive line indices.
function findDefinitions(lines, name) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s/.test(line)) continue; // indented: inside a body, not a top-level definition
    if (line.startsWith('#')) continue; // preprocessor
    if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) continue;

    let cand;
    let start;

    const mA = NAME_CALL_RE.exec(line);
    if (mA && !KEYWORDS.has(mA[1])) {
      cand = mA[1];
      if (mA.index > 0) {
        // Shape A: "<return type> Name (" — the text before the name must be a type.
        if (!RET_TYPE_RE.test(line.slice(0, mA.index))) continue;
        start = i;
      } else {
        // Shape B: "Name (" at column 0 — the previous line must be a return type.
        if (i === 0) continue;
        if (!RET_TYPE_RE.test(lines[i - 1]) || lines[i - 1].trim().length === 0) continue;
        start = i - 1;
      }
    } else {
      // Shape C: the name alone on its line, "(" opens the argument list on the next line.
      const mSolo = SOLO_NAME_RE.exec(line);
      if (!mSolo || KEYWORDS.has(mSolo[1])) continue;
      cand = mSolo[1];
      if (i + 1 >= lines.length || !lines[i + 1].startsWith('(')) continue;
      if (i === 0) continue;
      if (!RET_TYPE_RE.test(lines[i - 1]) || lines[i - 1].trim().length === 0) continue;
      start = i - 1;
    }

    if (name != null && cand !== name) continue;
    if (/;\s*$/.test(line)) continue; // a declaration ends with ";" instead of a body

    // The body must open with "{" at column 0 within a few lines (argument lists may
    // wrap over several lines; a line ending in ";" means this is not a definition).
    let open = -1;
    for (let j = i + 1; j < Math.min(i + 20, lines.length); j++) {
      const l = lines[j];
      if (l.startsWith('{')) { open = j; break; }
      if (/^[};#]/.test(l)) break;
      if (/;\s*$/.test(l)) break;
    }
    if (open === -1) continue;

    // The body closes with the first "}" at column 0.
    let close = -1;
    for (let j = open + 1; j < lines.length; j++) {
      if (lines[j].startsWith('}')) { close = j; break; }
    }
    if (close === -1) continue;

    out.push({ name: cand, start, end: close });
  }
  return out;
}

function readLines(path) {
  return readFileSync(path, 'utf8').split(/\r?\n/);
}

function printDefinition(path, def) {
  const lines = readLines(path);
  const tag = basename(path);
  for (let k = def.start; k <= def.end; k++) {
    process.stdout.write(`${tag}:${k + 1}:${lines[k]}\n`);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    process.stdout.write('usage: c-func.mjs <Name> [file.c] | c-func.mjs --list [file.c]\n');
    process.exit(args.length === 0 ? 1 : 0);
  }

  if (args[0] === '--list') {
    const file = resolveFile(args[1]);
    const files = file ? [file] : allCFiles();
    for (const f of files) {
      if (!existsSync(f)) {
        process.stdout.write(`not found: ${f}\n`);
        process.exit(1);
      }
      const defs = findDefinitions(readLines(f), null);
      const tag = file ? '' : `${basename(f)}:`;
      for (const d of defs) {
        process.stdout.write(`${tag}${d.name} ${d.start + 1}-${d.end + 1}\n`);
      }
    }
    process.exit(0);
  }

  // Search mode: node tools/c-func.mjs <Name> [file.c]
  const name = args[0];
  const file = resolveFile(args[1]);
  const files = file ? [file] : allCFiles();
  let found = 0;
  for (const f of files) {
    if (!existsSync(f)) {
      process.stdout.write(`not found: ${f}\n`);
      process.exit(1);
    }
    for (const def of findDefinitions(readLines(f), name)) {
      printDefinition(f, def);
      found++;
    }
  }
  if (found === 0) {
    process.stdout.write(`not found: ${name}\n`);
    process.exit(1);
  }
  process.exit(0);
}

main();