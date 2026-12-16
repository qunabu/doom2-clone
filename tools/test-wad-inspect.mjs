// Self-test for wad-inspect.mjs on a synthetic 1-sector map (a 256x256 square room).
// Run: node tools/test-wad-inspect.mjs   -> prints "OK" or throws.
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { readWad, findMaps, mapReport } from './wad-inspect.mjs';

const name8 = (s) => { const b = Buffer.alloc(8); b.write(s, 'latin1'); return b; };
const rec = (fields) => { const b = Buffer.alloc(fields.length * 2); fields.forEach((v, i) => b.writeInt16LE(v, i * 2)); return b; };

const verts = [[0, 0], [0, 256], [256, 256], [256, 0]];
const VERTEXES = Buffer.concat(verts.map(([x, y]) => rec([x, y])));
// 4 one-sided walls, clockwise so the room is on the right side; line 0 has special 1, tag 0
const LINEDEFS = Buffer.concat([[0, 1], [1, 2], [2, 3], [3, 0]].map(([a, b], i) => rec([a, b, 1, i === 0 ? 1 : 0, 0, i, -1])));
const SIDEDEFS = Buffer.concat([0, 1, 2, 3].map(() => Buffer.concat([rec([0, 0]), name8('-'), name8('-'), name8('STARTAN3'), rec([0])])));
const SECTORS = Buffer.concat([rec([0, 128]), name8('FLOOR4_8'), name8('F_SKY1'), rec([160, 9, 0])]);
const THINGS = Buffer.concat([rec([128, 128, 90, 1, 7]), rec([64, 64, 0, 3004, 4]), rec([200, 200, 0, 2011, 7])]);
const SEGS = Buffer.concat([0, 1, 2, 3].map((i) => rec([i, (i + 1) % 4, 0, i, 0, 0])));
const SSECTORS = rec([4, 0]);
// one node whose both children point at subsector 0
const NODES = Buffer.concat([rec([0, 0, 0, 256, 256, 0, 0, 256, 256, 0, 0, 256]), (() => { const b = Buffer.alloc(4); b.writeUInt16LE(0x8000, 0); b.writeUInt16LE(0x8000, 2); return b; })()]);
const REJECT = Buffer.alloc(1);
const BLOCKMAP = rec([0, 0, 1, 1, 5, 0, 0, 1, 2, 3, -1]);

const lumps = [['MAP01', Buffer.alloc(0)], ['THINGS', THINGS], ['LINEDEFS', LINEDEFS], ['SIDEDEFS', SIDEDEFS], ['VERTEXES', VERTEXES], ['SEGS', SEGS],
  ['SSECTORS', SSECTORS], ['NODES', NODES], ['SECTORS', SECTORS], ['REJECT', REJECT], ['BLOCKMAP', BLOCKMAP], ['PLAYPAL', Buffer.alloc(768 * 14)]];
let ofs = 12; const dir = []; const datas = [];
for (const [n, d] of lumps) { dir.push([ofs, d.length, n]); datas.push(d); ofs += d.length; }
const header = Buffer.alloc(12); header.write('IWAD', 0, 'latin1'); header.writeInt32LE(lumps.length, 4); header.writeInt32LE(ofs, 8);
const dirBuf = Buffer.concat(dir.map(([o, s, n]) => { const b = Buffer.alloc(16); b.writeInt32LE(o, 0); b.writeInt32LE(s, 4); name8(n).copy(b, 8); return b; }));
const path = join(mkdtempSync(join(tmpdir(), 'wadtest-')), 'test.wad');
writeFileSync(path, Buffer.concat([header, ...datas, dirBuf]));

const wad = readWad(path);
assert.equal(wad.numlumps, 12);
assert.deepEqual(findMaps(wad), ['MAP01']);
const r = mapReport(wad, 'MAP01');
assert.equal(r.counts.things, 3);
assert.equal(r.counts.linedefs, 4);
assert.equal(r.counts.sectors, 1);
assert.deepEqual(r.bounds, { minX: 0, maxX: 256, minY: 0, maxY: 256 });
assert.deepEqual(r.player1Start, { x: 128, y: 128, angle: 90, sector: 0, floor: 0 });
assert.deepEqual(r.linedefSpecials, { 1: 1 });
assert.deepEqual(r.sectorSpecials, { 9: 1 });
assert.equal(r.usesSky, true);
assert.deepEqual(r.wallTextures, ['STARTAN3']);
assert.equal(r.thingsBySkill['skill 4-5 (flag 4)'], 3);
console.log('OK');
