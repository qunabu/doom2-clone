#!/usr/bin/env node
// wad-inspect.mjs: read-only inspector for Doom IWAD/PWAD files.
// Usage:
//   node tools/wad-inspect.mjs wad/DOOM2.WAD                 -> summary + list of maps
//   node tools/wad-inspect.mjs wad/DOOM2.WAD --lumps         -> every lump: index, name, size, offset
//   node tools/wad-inspect.mjs wad/DOOM2.WAD --map MAP01     -> full report for one map
//   node tools/wad-inspect.mjs wad/DOOM2.WAD --map MAP01 --json  -> same report as JSON (used by tests)
// No dependencies. Node >= 18.

import { readFileSync } from 'node:fs';

const MAP_LUMPS = ['THINGS', 'LINEDEFS', 'SIDEDEFS', 'VERTEXES', 'SEGS', 'SSECTORS', 'NODES', 'SECTORS', 'REJECT', 'BLOCKMAP'];
const REC_SIZE = { THINGS: 10, LINEDEFS: 14, SIDEDEFS: 30, VERTEXES: 4, SEGS: 12, SSECTORS: 4, NODES: 28, SECTORS: 26 };

// Short names for the most common thing types. Full table: info.c mobjinfo[].doomednum.
const THING_NAMES = {
  1: 'Player 1 start', 2: 'Player 2 start', 3: 'Player 3 start', 4: 'Player 4 start', 11: 'Deathmatch start', 14: 'Teleport destination',
  3004: 'Zombieman (POSS)', 9: 'Shotgun guy (SPOS)', 65: 'Heavy weapon dude (CPOS)', 3001: 'Imp (TROO)', 3002: 'Demon (SARG)',
  58: 'Spectre (SARG fuzz)', 3006: 'Lost soul (SKUL)', 3005: 'Cacodemon (HEAD)', 69: 'Hell knight (BOS2)', 3003: 'Baron of Hell (BOSS)',
  68: 'Arachnotron (BSPI)', 71: 'Pain elemental (PAIN)', 66: 'Revenant (SKEL)', 67: 'Mancubus (FATT)', 64: 'Arch-vile (VILE)',
  7: 'Spider mastermind (SPID)', 16: 'Cyberdemon (CYBR)', 84: 'Wolfenstein SS (SSWV)',
  2001: 'Shotgun (SHOT)', 82: 'Super shotgun (SGN2)', 2002: 'Chaingun (MGUN)', 2003: 'Rocket launcher (LAUN)', 2004: 'Plasma gun (PLAS)',
  2005: 'Chainsaw (CSAW)', 2006: 'BFG9000 (BFUG)',
  2007: 'Clip (CLIP)', 2048: 'Box of bullets (AMMO)', 2008: 'Shells (SHEL)', 2049: 'Box of shells (SBOX)', 2010: 'Rocket (ROCK)',
  2046: 'Box of rockets (BROK)', 2047: 'Cell (CELL)', 17: 'Cell pack (CELP)', 8: 'Backpack (BPAK)',
  2011: 'Stimpack (STIM)', 2012: 'Medikit (MEDI)', 2014: 'Health bonus (BON1)', 2015: 'Armor bonus (BON2)', 2018: 'Green armor (ARM1)',
  2019: 'Blue armor (ARM2)', 2013: 'Soulsphere (SOUL)', 83: 'Megasphere (MEGA)', 2022: 'Invulnerability (PINV)', 2023: 'Berserk (PSTR)',
  2024: 'Partial invisibility (PINS)', 2025: 'Radiation suit (SUIT)', 2026: 'Computer map (PMAP)', 2045: 'Light amp goggles (PVIS)',
  5: 'Blue keycard (BKEY)', 6: 'Yellow keycard (YKEY)', 13: 'Red keycard (RKEY)', 40: 'Blue skull key (BSKU)', 39: 'Yellow skull key (YSKU)', 38: 'Red skull key (RSKU)',
  2035: 'Barrel (BAR1)', 2028: 'Floor lamp (COLU)', 48: 'Tall techno column (ELEC)', 85: 'Tall techno lamp (TLMP)', 86: 'Short techno lamp (TLP2)',
};

function readName(buf, off) {
  let s = '';
  for (let i = 0; i < 8; i++) { const c = buf[off + i]; if (c === 0) break; s += String.fromCharCode(c); }
  return s.toUpperCase();
}

export function readWad(path) {
  const buf = readFileSync(path);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const ident = String.fromCharCode(buf[0], buf[1], buf[2], buf[3]);
  if (ident !== 'IWAD' && ident !== 'PWAD') throw new Error(`Not a WAD file (ident=${JSON.stringify(ident)})`);
  const numlumps = dv.getInt32(4, true);
  const infotableofs = dv.getInt32(8, true);
  const lumps = [];
  for (let i = 0; i < numlumps; i++) {
    const o = infotableofs + i * 16;
    lumps.push({ index: i, filepos: dv.getInt32(o, true), size: dv.getInt32(o + 4, true), name: readName(buf, o + 8) });
  }
  return { buf, dv, ident, numlumps, infotableofs, lumps };
}

export function findMaps(wad) {
  const maps = [];
  for (let i = 0; i < wad.lumps.length; i++) {
    if (wad.lumps[i + 1] && wad.lumps[i + 1].name === 'THINGS') maps.push(wad.lumps[i].name);
  }
  return maps;
}

export function mapReport(wad, mapName) {
  const start = wad.lumps.findIndex((l) => l.name === mapName.toUpperCase());
  if (start < 0) throw new Error(`Map ${mapName} not found`);
  const { dv, buf } = wad;
  const L = {};
  MAP_LUMPS.forEach((n, k) => {
    const lump = wad.lumps[start + 1 + k];
    if (!lump || lump.name !== n) throw new Error(`Map ${mapName}: expected lump ${n} at index ${start + 1 + k}, found ${lump && lump.name}`);
    L[n] = lump;
  });
  const count = (n) => L[n].size / REC_SIZE[n];
  const s16 = (o) => dv.getInt16(o, true);
  const u16 = (o) => dv.getUint16(o, true);

  const things = [];
  for (let i = 0; i < count('THINGS'); i++) {
    const o = L.THINGS.filepos + i * 10;
    things.push({ x: s16(o), y: s16(o + 2), angle: s16(o + 4), type: s16(o + 6), flags: s16(o + 8) });
  }
  const linedefs = [];
  for (let i = 0; i < count('LINEDEFS'); i++) {
    const o = L.LINEDEFS.filepos + i * 14;
    linedefs.push({ v1: u16(o), v2: u16(o + 2), flags: s16(o + 4), special: s16(o + 6), tag: s16(o + 8), front: u16(o + 10), back: u16(o + 12) });
  }
  const sidedefs = [];
  for (let i = 0; i < count('SIDEDEFS'); i++) {
    const o = L.SIDEDEFS.filepos + i * 30;
    sidedefs.push({ xoff: s16(o), yoff: s16(o + 2), top: readName(buf, o + 4), bottom: readName(buf, o + 12), mid: readName(buf, o + 20), sector: s16(o + 28) });
  }
  const vertexes = [];
  for (let i = 0; i < count('VERTEXES'); i++) {
    const o = L.VERTEXES.filepos + i * 4;
    vertexes.push({ x: s16(o), y: s16(o + 2) });
  }
  const sectors = [];
  for (let i = 0; i < count('SECTORS'); i++) {
    const o = L.SECTORS.filepos + i * 26;
    sectors.push({ floor: s16(o), ceil: s16(o + 2), floorpic: readName(buf, o + 4), ceilpic: readName(buf, o + 12), light: s16(o + 20), special: s16(o + 22), tag: s16(o + 24) });
  }

  const hist = (arr, key) => {
    const h = {};
    for (const a of arr) h[a[key]] = (h[a[key]] || 0) + 1;
    return Object.fromEntries(Object.entries(h).sort((a, b) => Number(a[0]) - Number(b[0])));
  };
  const xs = vertexes.map((v) => v.x), ys = vertexes.map((v) => v.y);
  const wallTex = new Set(), flats = new Set();
  for (const s of sidedefs) for (const t of [s.top, s.bottom, s.mid]) if (t !== '-' && t !== '') wallTex.add(t);
  for (const s of sectors) { flats.add(s.floorpic); flats.add(s.ceilpic); }

  const p1 = things.find((t) => t.type === 1) || null;
  let p1Sector = null;
  if (p1) p1Sector = pointInSector(p1.x, p1.y, wad, L, sectors);

  return {
    map: mapName.toUpperCase(),
    counts: {
      things: things.length, linedefs: linedefs.length, sidedefs: sidedefs.length, vertexes: vertexes.length,
      segs: count('SEGS'), ssectors: count('SSECTORS'), nodes: count('NODES'), sectors: sectors.length,
      rejectBytes: L.REJECT.size, blockmapBytes: L.BLOCKMAP.size,
    },
    bounds: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) },
    player1Start: p1 ? { x: p1.x, y: p1.y, angle: p1.angle, sector: p1Sector, floor: p1Sector == null ? null : sectors[p1Sector].floor } : null,
    thingTypes: Object.entries(hist(things, 'type')).map(([type, n]) => {
      const of = things.filter((t) => t.type === Number(type) && !(t.flags & 16));
      return { type: Number(type), count: n, skill12: of.filter((t) => t.flags & 1).length, skill3: of.filter((t) => t.flags & 2).length, skill45: of.filter((t) => t.flags & 4).length, name: THING_NAMES[type] || 'see info.c' };
    }),
    thingsBySkill: {
      'skill 1-2 (flag 1)': things.filter((t) => t.flags & 1 && !(t.flags & 16)).length,
      'skill 3 (flag 2)': things.filter((t) => t.flags & 2 && !(t.flags & 16)).length,
      'skill 4-5 (flag 4)': things.filter((t) => t.flags & 4 && !(t.flags & 16)).length,
      'multiplayer only (flag 16)': things.filter((t) => t.flags & 16).length,
    },
    linedefSpecials: hist(linedefs.filter((l) => l.special !== 0), 'special'),
    sectorSpecials: hist(sectors.filter((s) => s.special !== 0), 'special'),
    sectorTags: [...new Set(sectors.filter((s) => s.tag !== 0).map((s) => s.tag))].sort((a, b) => a - b),
    lightLevels: hist(sectors, 'light'),
    wallTextures: [...wallTex].sort(),
    flats: [...flats].sort(),
    usesSky: flats.has('F_SKY1'),
  };
}

// Walk the BSP (NODES) to the subsector containing (x,y), return its sector index.
function pointInSector(x, y, wad, L, sectors) {
  const { dv } = wad;
  const s16 = (o) => dv.getInt16(o, true);
  const u16 = (o) => dv.getUint16(o, true);
  const numnodes = L.NODES.size / 28;
  if (numnodes === 0) return null;
  let node = numnodes - 1;
  while (!(node & 0x8000)) {
    const o = L.NODES.filepos + node * 28;
    const nx = s16(o), ny = s16(o + 2), ndx = s16(o + 4), ndy = s16(o + 6);
    const side = (x - nx) * ndy - (y - ny) * ndx > 0 ? 0 : 1; // 0 = front (right), 1 = back
    node = u16(o + 24 + side * 2);
  }
  const ss = node & 0x7fff;
  const firstseg = s16(L.SSECTORS.filepos + ss * 4 + 2);
  const so = L.SEGS.filepos + firstseg * 12;
  const linedef = s16(so + 6), side = s16(so + 8);
  const lo = L.LINEDEFS.filepos + linedef * 14;
  const sidenum = u16(lo + 10 + side * 2);
  return s16(L.SIDEDEFS.filepos + sidenum * 30 + 28);
}

// ---- CLI ----
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const path = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--map');
  if (!path) { console.error('Usage: node tools/wad-inspect.mjs <file.wad> [--lumps] [--map MAP01] [--json]'); process.exit(2); }
  const wad = readWad(path);
  const mapArg = args.includes('--map') ? args[args.indexOf('--map') + 1] : null;
  const json = args.includes('--json');
  if (args.includes('--lumps')) {
    for (const l of wad.lumps) console.log(`${String(l.index).padStart(5)}  ${l.name.padEnd(8)}  size=${String(l.size).padStart(8)}  ofs=${l.filepos}`);
  } else if (mapArg) {
    const r = mapReport(wad, mapArg);
    if (json) { console.log(JSON.stringify(r, null, 2)); }
    else {
      console.log(`== ${r.map} ==`);
      console.log('counts:', r.counts);
      console.log('bounds:', r.bounds);
      console.log('player 1 start:', r.player1Start);
      console.log('things by skill flag:', r.thingsBySkill);
      console.log('thing types:'); for (const t of r.thingTypes) console.log(`  ${String(t.type).padStart(5)} x${String(t.count).padStart(3)}  (skill1-2: ${t.skill12}, skill3: ${t.skill3}, skill4-5: ${t.skill45})  ${t.name}`);
      console.log('linedef specials {special: count}:', r.linedefSpecials);
      console.log('sector specials {special: count}:', r.sectorSpecials);
      console.log('sector tags:', r.sectorTags.join(', ') || '(none)');
      console.log('light levels {level: sectors}:', r.lightLevels);
      console.log(`wall textures (${r.wallTextures.length}):`, r.wallTextures.join(' '));
      console.log(`flats (${r.flats.length}):`, r.flats.join(' '));
      console.log('uses sky (F_SKY1):', r.usesSky);
    }
  } else {
    const maps = findMaps(wad);
    const has = (n) => wad.lumps.some((l) => l.name === n);
    const out = {
      ident: wad.ident, numlumps: wad.numlumps, maps,
      gamemode: has('MAP01') ? 'commercial (Doom 2 rules)' : has('E1M1') ? 'shareware/registered (Doom 1 rules)' : 'unknown',
      required: Object.fromEntries(['PLAYPAL', 'COLORMAP', 'PNAMES', 'TEXTURE1', 'TEXTURE2', 'F_START', 'F_END', 'S_START', 'S_END', 'STBAR', 'TITLEPIC', 'SKY1', 'D_RUNNIN', 'DSPISTOL'].map((n) => [n, has(n)])),
    };
    console.log(json ? JSON.stringify(out, null, 2) : out);
  }
}
