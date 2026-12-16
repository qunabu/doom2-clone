// TEMPORARY (M10k): scans MAP01 geometry for the T10 browser checks and
// prints teleport coordinates. Deleted after M10k.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import {
  P_SetupLevel, lines, sectors, mapthings, ML_TWOSIDED,
} from '../src/p_setup.js';
import { FRACUNIT } from '../src/m_fixed.js';
import { P_SpawnMobj, ONFLOORZ } from '../src/p_mobj.js';
import { P_CheckPosition } from '../src/p_map.js';
import { R_PointInSubsector } from '../src/r_main.js';
import { MT_PLAYER } from '../src/gen/info.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));
const buf = readFileSync(wadPath);
W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
R_InitData();
P_SetupLevel(0, 1, 1, 3);

const FU = FRACUNIT;
const START = { x: -192, y: -192 };

const probe = P_SpawnMobj(START.x * FU, START.y * FU, ONFLOORZ, MT_PLAYER);

// map-unit helpers
const mx = (v) => v / FU;
const fx = (v) => Math.round(v * FU);

function closestOnSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + t * dx, y: ay + t * dy };
}

function sectorOf(x, y) {
  const ss = R_PointInSubsector(fx(x), fx(y));
  return ss ? ss.sector : null;
}

function checkPos(x, y) {
  return P_CheckPosition(probe, fx(x), fx(y));
}

function degToward(fromX, fromY, toX, toY) {
  let d = (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
  if (d < 0) d += 360;
  return d;
}

// ---------- T10b: free distance from start facing angle 0 (+x) ----------
{
  // ray from START in +x: nearest line crossing
  let bestD = Infinity;
  for (const l of lines) {
    const ax = mx(l.v1.x);
    const ay = mx(l.v1.y);
    const bx = mx(l.v2.x);
    const by = mx(l.v2.y);
    // ray (START.x + t, START.y), t >= 0, vs segment A->B
    const sdy = by - ay;
    if (sdy === 0) continue; // parallel to the horizontal ray
    const u = (START.y - ay) / sdy;
    if (u < 0 || u > 1) continue;
    const t = ax + u * (bx - ax) - START.x;
    if (t > 0 && t < bestD) bestD = t;
  }
  console.log('T10b: free distance from start facing +x =', bestD.toFixed(1), 'units');
}

// ---------- T10c: nearest one-sided wall to the player start ----------
// Require a long line (>= 96 units) and an interior projection so the player
// cannot slide around the end of the wall.
{
  let best = null;
  for (const l of lines) {
    if (l.flags & ML_TWOSIDED) continue;
    const ax = mx(l.v1.x);
    const ay = mx(l.v1.y);
    const bx = mx(l.v2.x);
    const by = mx(l.v2.y);
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 96) continue;
    const len2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = ((START.x - ax) * (bx - ax) + (START.y - ay) * (by - ay)) / len2;
    if (t < 0.2 || t > 0.8) continue; // interior projection only
    const c = { x: ax + t * (bx - ax), y: ay + t * (by - ay) };
    const d = Math.hypot(c.x - START.x, c.y - START.y);
    if (!best || d < best.d) best = { l, c, d, len };
  }
  if (!best) {
    console.log('T10c: NO CANDIDATE');
  } else {
    const { l, c, d, len } = best;
    const nx = (START.x - c.x) / d;
    const ny = (START.y - c.y) / d;
    for (const dist of [64, 56, 72, 48]) {
      const tx = c.x + nx * dist;
      const ty = c.y + ny * dist;
      const sec = sectorOf(tx, ty);
      if (sec === l.frontsector && checkPos(tx, ty)) {
        console.log('T10c:', JSON.stringify({
          lineIdx: lines.indexOf(l),
          lineLen: +len.toFixed(1),
          wall: { x: +c.x.toFixed(1), y: +c.y.toFixed(1) },
          tp: { x: +tx.toFixed(1), y: +ty.toFixed(1) },
          angleDeg: +degToward(tx, ty, c.x, c.y).toFixed(1),
          dist: +dist.toFixed(1),
          sector: sec.index,
        }));
        break;
      }
    }
  }
}

// ---------- T10d: two-sided line with a 1..24 unit floor step up ----------
{
  const cands = [];
  for (const l of lines) {
    if (!(l.flags & ML_TWOSIDED)) continue;
    const f = l.frontsector;
    const b = l.backsector;
    const step = mx(b.floorheight - f.floorheight);
    if (step < 1 || step > 24) continue;
    const len = Math.hypot(mx(l.v2.x) - mx(l.v1.x), mx(l.v2.y) - mx(l.v1.y));
    if (len < 48) continue; // need a wide enough step
    const mid = {
      x: (mx(l.v1.x) + mx(l.v2.x)) / 2,
      y: (mx(l.v1.y) + mx(l.v2.y)) / 2,
    };
    // anchor: a mapthing inside the front (lower) sector
    let anchor = null;
    for (const mt of mapthings) {
      if (sectorOf(mt.x, mt.y) === f) {
        anchor = { x: mt.x, y: mt.y };
        break;
      }
    }
    if (!anchor) continue;
    const d = Math.hypot(anchor.x - mid.x, anchor.y - mid.y);
    if (d < 1) continue;
    // teleport 32 units from the line toward the anchor (inside front sector)
    const tx = mid.x + ((anchor.x - mid.x) / d) * 32;
    const ty = mid.y + ((anchor.y - mid.y) / d) * 32;
    if (sectorOf(tx, ty) !== f || !checkPos(tx, ty)) continue;
    cands.push({
      lineIdx: lines.indexOf(l),
      len: +len.toFixed(1),
      step,
      frontFloor: mx(f.floorheight),
      backFloor: mx(b.floorheight),
      tp: { x: +tx.toFixed(1), y: +ty.toFixed(1) },
      angleDeg: +degToward(tx, ty, mid.x, mid.y).toFixed(1),
    });
  }
  // prefer the candidate with the most open front sector (longest line)
  cands.sort((a, b) => b.len - a.len);
  console.log('T10d candidates:', cands.length);
  for (const c of cands.slice(0, 5)) console.log('T10d:', JSON.stringify(c));
}

// ---------- T10e: largest sector (by convex-hull area of its lines) ----------
{
  function hullArea(pts) {
    if (pts.length < 3) return 0;
    pts = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of pts) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    let a = 0;
    for (let i = 0; i < hull.length; i++) {
      const j = (i + 1) % hull.length;
      a += hull[i].x * hull[j].y - hull[j].x * hull[i].y;
    }
    return Math.abs(a) / 2;
  }

  const scored = [];
  for (const s of sectors) {
    const pts = [];
    for (const l of s.lines) {
      pts.push({ x: mx(l.v1.x), y: mx(l.v1.y) });
      pts.push({ x: mx(l.v2.x), y: mx(l.v2.y) });
    }
    scored.push({ s, area: hullArea(pts), pts });
  }
  scored.sort((a, b) => b.area - a.area);

  for (const { s, area, pts } of scored.slice(0, 6)) {
    // grid-search the sector bounding box for a valid standing spot
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
    let tp = null;
    outer: for (let x = minX + 32; x < maxX - 32; x += 32) {
      for (let y = minY + 32; y < maxY - 32; y += 32) {
        if (sectorOf(x, y) === s && checkPos(x, y)) {
          tp = { x: +x.toFixed(1), y: +y.toFixed(1) };
          break outer;
        }
      }
    }
    if (!tp) {
      console.log('T10e: sector', s.index, 'area', area.toFixed(0), 'NO STANDING SPOT');
      continue;
    }
    // find a walk direction with ~260 units of room inside the sector
    let dir = null;
    for (let a = 0; a < 360 && !dir; a += 15) {
      const rad = (a * Math.PI) / 180;
      let ok = true;
      for (const d of [60, 130, 200, 260]) {
        const x = tp.x + Math.cos(rad) * d;
        const y = tp.y + Math.sin(rad) * d;
        if (sectorOf(x, y) !== s || !checkPos(x, y)) {
          ok = false;
          break;
        }
      }
      if (ok) dir = a;
    }
    console.log('T10e:', JSON.stringify({
      sector: s.index,
      area: +area.toFixed(0),
      floor: mx(s.floorheight),
      ceiling: mx(s.ceilingheight),
      tp,
      angleDeg: dir,
    }));
    break;
  }
}

console.log('SCAN DONE');