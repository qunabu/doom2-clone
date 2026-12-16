// Extracts spritenames, SPR_*/S_*/MT_* constants, states[] and mobjinfo[] from
// info.c / info.h (sfxenum_t from sounds.h and MF_* from p_mobj.h are parsed
// too, to resolve symbolic values) into game/src/gen/info.js.
// Usage: node tools/extract-info.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  stripComments,
  scanArray,
  splitTopLevel,
  parseImplicitEnum,
  parseExplicitEnum,
  findArrayOpen,
} from './c-parse.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const ref = (f) => readFileSync(join(root, 'references/DOOM/linuxdoom-1.10', f), 'utf8');

const infoC = ref('info.c');
const infoH = ref('info.h');
const soundsH = ref('sounds.h');
const pMobjH = ref('p_mobj.h');

const sprites = parseImplicitEnum(infoH, 'spritenum_t');
const statesEnum = parseImplicitEnum(infoH, 'statenum_t');
const mobjtypes = parseImplicitEnum(infoH, 'mobjtype_t');
const sfxEnum = parseImplicitEnum(soundsH, 'sfxenum_t');
const mfEnum = parseExplicitEnum(pMobjH, 'mobjflag_t');

const FRACUNIT = 65536;
const symbols = {
  ...sprites.map,
  ...statesEnum.map,
  ...mobjtypes.map,
  ...sfxEnum.map,
  ...mfEnum,
  FRACUNIT,
  FRACBITS: 16,
};

function resolveAtom(atom) {
  if (/^-?\d+$/.test(atom)) return parseInt(atom, 10);
  if (/^0x[0-9a-fA-F]+$/.test(atom)) return parseInt(atom, 16);
  if (Object.prototype.hasOwnProperty.call(symbols, atom)) return symbols[atom];
  throw new Error(`unknown symbol in expression: ${atom}`);
}

// Resolves C constant expressions like `20*FRACUNIT` or `MF_SOLID|MF_SHOOTABLE`.
function evalExpr(expr) {
  let total = 0;
  for (const term of expr.split('|')) {
    const t = term.trim();
    if (!t) continue;
    let v = 1;
    for (const factor of t.split('*')) {
      v *= resolveAtom(factor.trim());
    }
    total |= v;
  }
  return total;
}

// --- sprnames[] -------------------------------------------------------------
const sprnamesOpen = findArrayOpen(infoC, /char\s*\*\s*sprnames\s*\[\s*NUMSPRITES\s*\]\s*=\s*\{/);
const sprnames = [
  ...scanArray(infoC, sprnamesOpen).body.matchAll(/"([^"]*)"/g),
].map((m) => m[1]);
if (sprnames.length !== sprites.map.NUMSPRITES) {
  throw new Error(`sprnames: ${sprnames.length} entries, NUMSPRITES ${sprites.map.NUMSPRITES}`);
}

// --- states[] ---------------------------------------------------------------
const statesOpen = findArrayOpen(infoC, /state_t\s+states\s*\[\s*NUMSTATES\s*\]\s*=\s*\{/);
const { entries: stateEntries, body: statesBody } = scanArray(infoC, statesOpen);

// The trailing `// S_NAME` comments must match the statenum_t enum order.
const stateComments = [...statesBody.matchAll(/\/\/\s*(S_\w+)/g)].map((m) => m[1]);
if (stateComments.length !== stateEntries.length) {
  throw new Error(
    `states: ${stateEntries.length} entries but ${stateComments.length} // S_ comments`,
  );
}
stateComments.forEach((name, i) => {
  if (name !== statesEnum.names[i]) {
    throw new Error(`states[${i}]: comment says ${name}, enum says ${statesEnum.names[i]}`);
  }
});

const states = stateEntries.map((entry, i) => {
  const fields = splitTopLevel(stripComments(entry).slice(1, -1));
  if (fields.length !== 7) {
    throw new Error(`states[${i}]: ${fields.length} fields, expected 7`);
  }
  const [sprite, frame, tics, action, nextstate, misc1, misc2] = fields;
  const actionName = action.replace(/^\{/, '').replace(/\}$/, '');
  return {
    sprite: resolveAtom(sprite),
    frame: parseInt(frame, 10),
    tics: parseInt(tics, 10),
    action: actionName === 'NULL' ? null : actionName,
    nextstate: resolveAtom(nextstate),
    misc1: parseInt(misc1, 10),
    misc2: parseInt(misc2, 10),
  };
});

// --- mobjinfo[] -------------------------------------------------------------
const mobjinfoOpen = findArrayOpen(
  infoC,
  /mobjinfo_t\s+mobjinfo\s*\[\s*NUMMOBJTYPES\s*\]\s*=\s*\{/,
);
const { entries: mobjEntries } = scanArray(infoC, mobjinfoOpen);

const MOBJINFO_FIELDS = [
  'doomednum',
  'spawnstate',
  'spawnhealth',
  'seestate',
  'seesound',
  'reactiontime',
  'attacksound',
  'painstate',
  'painchance',
  'painsound',
  'meleestate',
  'missilestate',
  'deathstate',
  'xdeathstate',
  'deathsound',
  'speed',
  'radius',
  'height',
  'mass',
  'damage',
  'activesound',
  'flags',
  'raisestate',
];

const mobjinfo = mobjEntries.map((entry, i) => {
  // Each entry starts with `{  // MT_NAME` and has one `// fieldname` per value.
  const comments = [...entry.matchAll(/\/\/\s*(\w+)/g)].map((m) => m[1]);
  if (comments.length !== MOBJINFO_FIELDS.length + 1) {
    throw new Error(
      `mobjinfo[${i}]: ${comments.length} comments, expected ${MOBJINFO_FIELDS.length + 1}`,
    );
  }
  if (comments[0] !== mobjtypes.names[i]) {
    throw new Error(`mobjinfo[${i}]: comment says ${comments[0]}, enum says ${mobjtypes.names[i]}`);
  }
  const fields = comments.slice(1);
  if (fields.some((n, j) => n !== MOBJINFO_FIELDS[j])) {
    throw new Error(`mobjinfo[${i}]: field order mismatch: ${fields.join(',')}`);
  }
  const values = splitTopLevel(stripComments(entry).slice(1, -1));
  if (values.length !== MOBJINFO_FIELDS.length) {
    throw new Error(`mobjinfo[${i}]: ${values.length} values, expected ${MOBJINFO_FIELDS.length}`);
  }
  const obj = {};
  MOBJINFO_FIELDS.forEach((f, j) => {
    obj[f] = evalExpr(values[j]);
  });
  return obj;
});

// --- output -----------------------------------------------------------------
if (states.length !== statesEnum.map.NUMSTATES) {
  throw new Error(`states: ${states.length} != NUMSTATES ${statesEnum.map.NUMSTATES}`);
}
if (mobjinfo.length !== mobjtypes.map.NUMMOBJTYPES) {
  throw new Error(`mobjinfo: ${mobjinfo.length} != NUMMOBJTYPES ${mobjtypes.map.NUMMOBJTYPES}`);
}

const fmtConstants = (names, map) =>
  names.map((n) => `export const ${n} = ${map[n]};`).join('\n');

const fmtStates = states
  .map(
    (s) =>
      `  { sprite: ${s.sprite}, frame: ${s.frame}, tics: ${s.tics}, action: ${
        s.action === null ? 'null' : `'${s.action}'`
      }, nextstate: ${s.nextstate}, misc1: ${s.misc1}, misc2: ${s.misc2} },`,
  )
  .join('\n');

const fmtMobjinfo = mobjinfo
  .map((m) => `  { ${MOBJINFO_FIELDS.map((f) => `${f}: ${m[f]}`).join(', ')} },`)
  .join('\n');

// The enum constants blocks already include the sentinels NUMSPRITES /
// NUMSTATES / NUMMOBJTYPES (they are members of the C enums).
const out = `// generated by tools/extract-info.mjs - do not edit
// sources: references/DOOM/linuxdoom-1.10/info.c, info.h, sounds.h, p_mobj.h

${fmtConstants(sprites.names, sprites.map)}

export const spritenames = [
${sprnames.map((n) => `  '${n}',`).join('\n')}
];

${fmtConstants(statesEnum.names, statesEnum.map)}

export const states = [
${fmtStates}
];

${fmtConstants(mobjtypes.names, mobjtypes.map)}

export const mobjinfo = [
${fmtMobjinfo}
];
`;

const outDir = join(root, 'game/src/gen');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'info.js'), out);
console.log(`states: ${states.length}, mobjinfo: ${mobjinfo.length}`);