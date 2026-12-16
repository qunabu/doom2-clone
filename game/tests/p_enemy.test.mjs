// M14a: p_enemy.test.mjs — monster tests (brief/18-M14-SMALL.md).
// Created in M14a; later M14 tasks append their tests here.
//
// M14a: p_sight.js (the real P_CheckSight, port of p_sight.c) is wired into
// the runtime: p_map.js deletes its M10f stub, imports P_CheckSight directly
// from p_sight.js and re-exports it, so PIT_RadiusAttack now uses the real
// line-of-sight check. The test below proves the wiring (the p_map.js export
// IS the p_sight.js export) and exercises both outcomes: a true case (two
// nearby open points, sightcounts[1]++) and a false case (a sector pair set
// in the REJECT matrix, sightcounts[0]++).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel, rejectmatrix, numsectors, mapthings } from '../src/p_setup.js';
import { FRACUNIT, FixedMul } from '../src/m_fixed.js';
import { P_CheckPosition, P_CheckSight, P_TeleportMove } from '../src/p_map.js';
import { P_AproxDistance } from '../src/p_maputl.js';
import { P_CheckSight as P_CheckSightReal, sightcounts } from '../src/p_sight.js';
import { P_SpawnMobj, P_RemoveMobj, P_SpawnMapThing, P_SpawnMissile, MF_COUNTKILL, MF_JUSTHIT, MF_SOLID, MF_JUSTATTACKED, MF_AMBUSH, MF_CORPSE, MF_SKULLFLY, new_player_t, ONFLOORZ, ACTIONS } from '../src/p_mobj.js';
import { thinkerlist } from '../src/p_tick.js';
import { R_PointInSubsector, R_PointToAngle2 } from '../src/r_main.js';
import { MT_PLAYER, MT_POSSESSED, MT_KEEN, MT_TROOP, MT_TROOPSHOT, MT_TRACER, MT_SMOKE, MT_PUFF, MT_VILE, MT_PAIN, MT_SKULL, S_VILE_HEAL1, mobjinfo, states } from '../src/gen/info.js';
// M14b: skill flags + totalkills/totalitems counting.
import { S } from '../src/doomstat.js';
import { netgame, players, playeringame } from '../src/g_game.js';
import { sk_baby, sk_nightmare, ANG90, ANGLETOFINESHIFT } from '../src/tables.js';
// M14c: dir tables + sound propagation. M14d: melee/missile range checks.
import { P_NoiseAlert, P_CheckMeleeRange, P_CheckMissileRange, P_Move, P_TryWalk, P_NewChaseDir, P_LookForPlayers, A_KeenDie, A_Look, A_Chase, A_FaceTarget, DI_NODIR, xspeed, yspeed } from '../src/p_enemy.js';
// M14i: basic hitscan/missile attacks.
import { A_PosAttack, A_SPosAttack, A_CPosAttack, A_CPosRefire, A_SpidRefire, A_BspiAttack } from '../src/p_enemy.js';
// M14j: melee/missile monster attacks.
import { A_TroopAttack, A_SargAttack, A_HeadAttack, A_CyberAttack, A_BruisAttack } from '../src/p_enemy.js';

import { A_SkelMissile, A_Tracer, A_SkelWhoosh, A_SkelFist } from '../src/p_enemy.js';
// M14l: archvile chase/raise.
import { A_VileChase } from '../src/p_enemy.js';
// M14m: mancubus fatshots + lost soul skulls.
import { A_FatRaise, A_FatAttack1, A_FatAttack2, A_FatAttack3, A_SkullAttack, A_PainAttack, A_PainDie } from '../src/p_enemy.js';
import { finecosine, finesine } from '../src/gen/tables.js';
// M14n: scream / pain / fall / explode.
import { A_Scream, A_XScream, A_Pain, A_Fall, A_Explode } from '../src/p_enemy.js';
import { MT_BARREL } from '../src/gen/info.js';
// M14o: A_BossDeath.
import { A_BossDeath } from '../src/p_enemy.js';
import { MT_FATSO } from '../src/gen/info.js';
// M14i: p_map.js's P_DamageMobj is an S-forwarder that no-ops until
// p_inter.js registers S.P_DamageMobj at module load. A_PosAttack's
// P_LineAttack damage path needs it (same pattern as p_weap.test.mjs).
// M14l: the named P_DamageMobj import also gives the test the real function
// to kill the corpse directly (the module load side effect still registers
// S.P_DamageMobj for p_map.js's forwarder).
import { P_DamageMobj } from '../src/p_inter.js';
// M14p: hoof/metal/baby + double-barrel shotgun psprite actions.
import { A_Hoof, A_Metal, A_BabyMetal, A_OpenShotgun2, A_LoadShotgun2, A_CloseShotgun2 } from '../src/p_enemy.js';
import { MT_BRUISER } from '../src/gen/info.js';
import { wp_pistol, wp_nochange } from '../src/p_pspr.js';
import { am_clip } from '../src/d_items.js';
import { A_BrainAwake, A_BrainPain, A_BrainScream, A_BrainExplode, A_BrainDie, A_BrainSpit, A_SpawnSound, A_SpawnFly, A_PlayerScream } from '../src/p_enemy.js';
import { MT_BOSSBRAIN, MT_BOSSTARGET, MT_SPAWNSHOT } from '../src/gen/info.js';

test('M14a: P_CheckSight real LOS + REJECT', () => {
  // Wiring proof: the p_map.js export IS the p_sight.js export.
  assert.equal(P_CheckSight, P_CheckSightReal,
    'p_map.js re-exports the real p_sight.js P_CheckSight (no stub left)');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const facts = JSON.parse(
    readFileSync(path.join(root, 'game/tests/map01-facts.json'), 'utf8'));

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // --- true case: origin at the player start, target at the nearest open
  // point 32-64 units away (same open-point scan as M13m). ---
  const origin = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(origin, 'spawned an origin mobj at the player 1 start');

  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 64 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2 || d2 > RADIUS * RADIUS) continue;
      if (P_CheckPosition(origin, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point 32-64 units away');

  let target = null;
  for (const pt of openPts) {
    const th = P_SpawnMobj(pt.x, pt.y, ONFLOORZ, MT_POSSESSED);
    if (P_CheckPosition(th, th.x, th.y)) {
      target = th;
      break;
    }
    P_RemoveMobj(th);
  }
  assert.ok(target, 'found an open point where a zombieman fits');

  const sc1 = sightcounts[1];
  assert.equal(P_CheckSight(origin, target), true,
    'LOS is true between two nearby open points');
  assert.equal(sightcounts[1], sc1 + 1, 'sightcounts[1] incremented');

  // --- false case: the first sector pair set in the REJECT matrix. Scan the
  // map bounds for an open point in each sector (probe = origin), spawn
  // mobjs there and P_CheckSight must be false (sightcounts[0]++). ---
  const bounds = facts.bounds;
  let found = false;
  for (let s1 = 0; s1 < numsectors && !found; s1++) {
    for (let s2 = s1 + 1; s2 < numsectors && !found; s2++) {
      const pnum = s1 * numsectors + s2;
      if (!(rejectmatrix[pnum >> 3] & (1 << (pnum & 7)))) continue;

      // grid-scan the map bounds for an open point in each of the two sectors
      let p1 = null;
      let p2 = null;
      scan:
      for (let x = bounds.minX * FRACUNIT; x <= bounds.maxX * FRACUNIT; x += 16 * FRACUNIT) {
        for (let y = bounds.minY * FRACUNIT; y <= bounds.maxY * FRACUNIT; y += 16 * FRACUNIT) {
          const ss = R_PointInSubsector(x, y);
          if (!ss) continue;
          if (!p1 && ss.sector.index === s1 && P_CheckPosition(origin, x, y)) p1 = { x, y };
          if (!p2 && ss.sector.index === s2 && P_CheckPosition(origin, x, y)) p2 = { x, y };
          if (p1 && p2) break scan;
        }
      }
      if (!p1 || !p2) continue; // no valid point in one of the sectors, next pair

      const m1 = P_SpawnMobj(p1.x, p1.y, ONFLOORZ, MT_POSSESSED);
      const m2 = P_SpawnMobj(p2.x, p2.y, ONFLOORZ, MT_POSSESSED);
      if (P_CheckPosition(m1, m1.x, m1.y) && P_CheckPosition(m2, m2.x, m2.y)) {
        const sc0 = sightcounts[0];
        assert.equal(P_CheckSight(m1, m2), false,
          `REJECT pair (sector ${s1}, sector ${s2}) has no LOS`);
        assert.equal(sightcounts[0], sc0 + 1, 'sightcounts[0] incremented');
        found = true;
      }
      P_RemoveMobj(m1);
      P_RemoveMobj(m2);
    }
  }
  assert.ok(found, 'found a rejected sector pair with valid probe points');

  // Hygiene: remove everything this test spawned (fresh-node diff, same as
  // M13m), so leftover thinkers from earlier tests are left alone.
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(target);
  P_RemoveMobj(origin);
});

// M14b/T14a: P_SpawnMapThing skill flags + totalkills/totalitems counting.
// On sk_hard (3) the gameskill bit is 4, so exactly the map things with
// option bit 4 (skills 4-5) spawn; every spawned MF_COUNTKILL mobj must be
// counted into S.totalkills.
test('M14b/T14a: skill 3 spawns exactly the skill-4-5 monsters', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Save and force sk_hard (3): bit = 1 << (3-1) = 4, so only map things
  // with option bit 4 (skills 4-5) spawn.
  const savedSkill = S.gameskill;
  S.gameskill = 3;

  // Expected count, mirroring the ported P_SpawnMapThing filter order
  // (p_mobj.c 708-797): deathmatch starts (type 11) and player starts
  // (type <= 4) are handled BEFORE the skill filter; then skip the
  // multiplayer-only bit 16 (netgame is false here), keep only things with
  // the gameskill bit, and count MF_COUNTKILL among the mobjinfo entries
  // that exist (the port skips unknown doomednums instead of I_Error).
  let expected = 0;
  for (const mt of mapthings) {
    if (mt.type === 11) continue;
    if (mt.type <= 4) continue;
    if (!netgame && (mt.options & 16)) continue;
    let bit;
    if (S.gameskill === sk_baby) bit = 1;
    else if (S.gameskill === sk_nightmare) bit = 4;
    else bit = 1 << (S.gameskill - 1);
    if (!(mt.options & bit)) continue;
    let info = null;
    for (const mi of mobjinfo) {
      if (mi.doomednum === mt.type) { info = mi; break; }
    }
    if (!info) continue;
    if (info.flags & MF_COUNTKILL) expected++;
  }
  assert.ok(expected > 0, 'MAP01 has skill-4-5 monsters to spawn');

  // Reset the counters the way G_DoLoadLevel does (M14b), then run the
  // spawn loop.
  S.totalkills = 0;
  S.totalitems = 0;
  for (const mt of mapthings) P_SpawnMapThing(mt);

  // Count the spawned monsters in the thinker list (mobj objects are their
  // own thinker nodes; guard against non-mobj thinkers). P_RemoveMobj is
  // LAZY (marks function = -1; P_RunThinkers unlinks on the next tic), so
  // the list can still hold marked nodes left by the M14a test above — count
  // only the fresh nodes this test spawned (same fresh-node diff as cleanup).
  let spawned = 0;
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th) && th.flags !== undefined && (th.flags & MF_COUNTKILL)) spawned++;
  }
  assert.equal(spawned, expected, 'spawned MF_COUNTKILL mobjs match the filter');
  assert.equal(S.totalkills, expected, 'S.totalkills counted every monster');

  // Restore and clean up (fresh-node diff, same as M14a).
  S.gameskill = savedSkill;
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

// M14c: P_NoiseAlert floods the emmiter's sector with soundtarget.
// Two mobjs at the player 1 start; after P_NoiseAlert(target, emmiter) the
// emmiter's sector must carry soundtarget === target and soundtraversed === 1
// (soundblocks = 0, so soundtraversed = 0+1).
test('M14c: P_NoiseAlert floods the sector with soundtarget', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Spawn a target and an emmiter at the player 1 start (both must fit; the
  // start is open, so P_CheckPosition succeeds for the first one).
  const target = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(target, 'spawned the target mobj at the player 1 start');
  const emmiter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(emmiter, 'spawned the emmiter mobj at the player 1 start');

  const sector = emmiter.subsector.sector;
  // Reset the sector's flood state so the assertion is about this call only.
  sector.soundtarget = null;
  sector.soundtraversed = 0;

  P_NoiseAlert(target, emmiter);

  assert.equal(sector.soundtarget, target,
    'the emmiter sector carries the noise target');
  assert.equal(sector.soundtraversed, 1,
    'soundtraversed = soundblocks+1 = 1 for the emmiter sector');

  // Clean up (fresh-node diff, same as M14a/M14b).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(target);
  P_RemoveMobj(emmiter);
});

// M14d: P_CheckMeleeRange / P_CheckMissileRange.
// A MT_POSSESSED 24-40 units from a player mobj with clear LOS must report
// melee range true (threshold = MELEERANGE - 20*FRACUNIT + player radius =
// 60 units, so 24-40 units is safely inside). P_CheckMissileRange is random,
// so we only assert it returns a boolean without throwing for a far target,
// and that MF_JUSTHIT forces a true return and clears the flag.
test('M14d: P_CheckMeleeRange / P_CheckMissileRange', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Player mobj at the player 1 start (the melee target).
  const playerMobj = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(playerMobj, 'spawned a player mobj at the player 1 start');

  // --- Part A: melee range true. Find an open point 24-40 units from the
  // start (probe = playerMobj, same scan as M14a) with clear LOS. ---
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const MIN_D2 = (24 * FRACUNIT) * (24 * FRACUNIT);
  const MAX_D2 = (40 * FRACUNIT) * (40 * FRACUNIT);
  for (let dx = -40 * FRACUNIT; dx <= 40 * FRACUNIT; dx += STEP) {
    for (let dy = -40 * FRACUNIT; dy <= 40 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2 || d2 > MAX_D2) continue;
      if (P_CheckPosition(playerMobj, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point 24-40 units away');

  let poss = null;
  for (const pt of openPts) {
    const th = P_SpawnMobj(pt.x, pt.y, ONFLOORZ, MT_POSSESSED);
    if (P_CheckPosition(th, th.x, th.y)) {
      poss = th;
      break;
    }
    P_RemoveMobj(th);
  }
  assert.ok(poss, 'found an open point where a zombieman fits');

  poss.target = playerMobj;
  assert.equal(P_CheckMeleeRange(poss), true,
    'melee range is true for a nearby target with clear LOS');

  // --- Part B: missile range with a far target returns a boolean without
  // throwing (it is random). Find an open point >= 256 units from the start. ---
  let farMobj = null;
  scanFar:
  for (let dx = -512 * FRACUNIT; dx <= 512 * FRACUNIT; dx += 64 * FRACUNIT) {
    for (let dy = -512 * FRACUNIT; dy <= 512 * FRACUNIT; dy += 64 * FRACUNIT) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      const d2 = dx * dx + dy * dy;
      if (d2 < (256 * FRACUNIT) * (256 * FRACUNIT)) continue;
      if (!P_CheckPosition(playerMobj, px, py)) continue;
      const th = P_SpawnMobj(px, py, ONFLOORZ, MT_POSSESSED);
      if (P_CheckPosition(th, th.x, th.y)) {
        farMobj = th;
        break scanFar;
      }
      P_RemoveMobj(th);
    }
  }
  assert.ok(farMobj, 'found a distant open point for the far-target case');

  poss.target = farMobj;
  const missileResult = P_CheckMissileRange(poss); // must not throw
  assert.equal(typeof missileResult, 'boolean',
    'P_CheckMissileRange returns a boolean for a far target');

  // --- Part C: MF_JUSTHIT forces a true return and clears the flag. The
  // close target (LOS verified by Part A) is restored. ---
  poss.target = playerMobj;
  poss.flags |= MF_JUSTHIT;
  assert.equal(P_CheckMissileRange(poss), true,
    'MF_JUSTHIT makes P_CheckMissileRange return true');
  assert.equal(poss.flags & MF_JUSTHIT, 0,
    'MF_JUSTHIT is cleared after the fight-back return');

  // Clean up (fresh-node diff, same as M14a/M14b/M14c).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(poss);
  P_RemoveMobj(playerMobj);
  P_RemoveMobj(farMobj);
});

// M14e: P_Move / P_TryWalk move an actor in an open direction.
// Spawn a MT_POSSESSED at the player 1 start, scan for an open point 32-64
// units away, map it to a direction index by the xspeed/yspeed sign convention
// (DI_EAST=0 is +x, DI_NORTH=2 is +y, ...), require that BOTH the first P_Move
// step and the second step P_TryWalk will take land on open floor, then run
// both functions.
test('M14e: P_Move / P_TryWalk move an actor in an open direction', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(poss, 'spawned a zombieman at the player 1 start');

  // Scan for an open point 32-64 units from the start. Map each candidate to
  // the nearest of the 8 direction indices (sign convention of xspeed/yspeed)
  // and require both P_Move steps (P_Move + P_TryWalk) to be open, so both
  // calls must succeed.
  const STEP = 8 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  const MAX_D2 = (64 * FRACUNIT) * (64 * FRACUNIT);
  const speed = poss.info.speed;
  let chosenDir = -1;
  scan:
  for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      if (dx === 0 && dy === 0) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2 || d2 > MAX_D2) continue;
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(poss, px, py)) continue;
      // direction index by the xspeed/yspeed sign convention
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      let dir;
      if (sx > 0 && sy > 0) dir = 1;        // DI_NORTHEAST
      else if (sx === 0 && sy > 0) dir = 2; // DI_NORTH
      else if (sx < 0 && sy > 0) dir = 3;   // DI_NORTHWEST
      else if (sx < 0 && sy === 0) dir = 4; // DI_WEST
      else if (sx < 0 && sy < 0) dir = 5;   // DI_SOUTHWEST
      else if (sx === 0 && sy < 0) dir = 6; // DI_SOUTH
      else if (sx > 0 && sy < 0) dir = 7;   // DI_SOUTHEAST
      else dir = 0;                          // DI_EAST
      const x1 = (poss.x + FixedMul(speed, xspeed[dir])) | 0;
      const y1 = (poss.y + FixedMul(speed, yspeed[dir])) | 0;
      if (!P_CheckPosition(poss, x1, y1)) continue;
      const x2 = (x1 + FixedMul(speed, xspeed[dir])) | 0;
      const y2 = (y1 + FixedMul(speed, yspeed[dir])) | 0;
      if (!P_CheckPosition(poss, x2, y2)) continue;
      chosenDir = dir;
      break scan;
    }
  }
  assert.ok(chosenDir >= 0,
    'scan found an open point 32-64 units away with two walkable steps');

  poss.movedir = chosenDir;
  const x0 = poss.x;
  const y0 = poss.y;
  assert.equal(P_Move(poss), true, 'P_Move succeeds in an open direction');
  assert.ok(poss.x !== x0 || poss.y !== y0,
    'P_Move changed the actor position (non-float actor)');

  // P_TryWalk moves once more and sets movecount = P_Random() & 15.
  poss.movecount = -1; // sentinel: must be overwritten
  assert.equal(P_TryWalk(poss), true,
    'P_TryWalk succeeds when the next step is open');
  assert.ok(poss.movecount >= 0 && poss.movecount <= 15,
    'P_TryWalk set movecount to P_Random()&15');

  // Clean up (fresh-node diff, same as M14a-M14d).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

// M14f: P_NewChaseDir picks a direction toward the target.
// Spawn a MT_POSSESSED at the player 1 start, scan for an open point ~64 units
// away whose first walkable step is open, spawn the target there, point the
// poss at it with movedir = DI_NODIR, and run P_NewChaseDir. Because the sweep
// fallback tries all eight directions (turnaround is DI_NODIR so none is
// skipped), any single open step guarantees movedir ends up non-NODIR.
test('M14f: P_NewChaseDir picks a direction toward the target', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(poss, 'spawned a zombieman at the player 1 start');

  // Scan for an open point ~64 units away whose first step (direction index by
  // the xspeed/yspeed sign convention) is also open. One open step is enough:
  // P_NewChaseDir's sweep tries every direction, so it will find this one.
  const STEP = 8 * FRACUNIT;
  const MIN_D2 = (48 * FRACUNIT) * (48 * FRACUNIT);
  const MAX_D2 = (80 * FRACUNIT) * (80 * FRACUNIT);
  const speed = poss.info.speed;
  let target = null;
  scan:
  for (let dx = -80 * FRACUNIT; dx <= 80 * FRACUNIT; dx += STEP) {
    for (let dy = -80 * FRACUNIT; dy <= 80 * FRACUNIT; dy += STEP) {
      if (dx === 0 && dy === 0) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2 || d2 > MAX_D2) continue;
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(poss, px, py)) continue;
      // direction index by the xspeed/yspeed sign convention
      const sx = Math.sign(dx);
      const sy = Math.sign(dy);
      let dir;
      if (sx > 0 && sy > 0) dir = 1;        // DI_NORTHEAST
      else if (sx === 0 && sy > 0) dir = 2; // DI_NORTH
      else if (sx < 0 && sy > 0) dir = 3;   // DI_NORTHWEST
      else if (sx < 0 && sy === 0) dir = 4; // DI_WEST
      else if (sx < 0 && sy < 0) dir = 5;   // DI_SOUTHWEST
      else if (sx === 0 && sy < 0) dir = 6; // DI_SOUTH
      else if (sx > 0 && sy < 0) dir = 7;   // DI_SOUTHEAST
      else dir = 0;                          // DI_EAST
      const x1 = (poss.x + FixedMul(speed, xspeed[dir])) | 0;
      const y1 = (poss.y + FixedMul(speed, yspeed[dir])) | 0;
      if (!P_CheckPosition(poss, x1, y1)) continue;
      target = P_SpawnMobj(px, py, ONFLOORZ, MT_POSSESSED);
      break scan;
    }
  }
  assert.ok(target,
    'scan found an open point ~64 units away with a walkable first step');

  poss.target = target;
  poss.movedir = DI_NODIR;

  // Must not throw (a missing target would throw; this one is set).
  P_NewChaseDir(poss);

  assert.notEqual(poss.movedir, DI_NODIR,
    'P_NewChaseDir found a walkable direction toward the target');

  // Clean up (fresh-node diff, same as M14a-M14e).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14g: P_LookForPlayers targets a live player; A_KeenDie runs', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Set up players[0] with a live mo (M14g spec): new_player_t + a spawned
  // mobj. health must be > 0 or P_LookForPlayers skips the slot as dead.
  const savedPlayer0 = players[0];
  const savedPlayeringame0 = playeringame[0];
  players[0] = new_player_t();
  players[0].health = 100;
  const playerMobj = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  players[0].mo = playerMobj;
  playeringame[0] = true;

  // P_LookForPlayers(poss, true): allaround skips the 180-degree check, so
  // the only playeringame slot (0) is found. Both mobjs sit at the player 1
  // start; the degenerate (dx=dy=0) sight trace crosses no lines -> true.
  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  poss.lastlook = 0;
  assert.equal(P_LookForPlayers(poss, true), true,
    'P_LookForPlayers found the live player');
  assert.equal(poss.target, players[0].mo,
    'P_LookForPlayers set target to players[0].mo');

  // A_KeenDie: spawn a keen at an open point near the start and run it.
  // MAP01 has no tag-666 door, so EV_DoDoor returns without effect.
  const STEP = 8 * FRACUNIT;
  let keenPos = null;
  scan:
  for (let dx = 0; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(poss, px, py)) continue;
      keenPos = { x: px, y: py };
      break scan;
    }
  }
  assert.ok(keenPos, 'scan found an open point for the keen');

  const keen = P_SpawnMobj(keenPos.x, keenPos.y, ONFLOORZ, MT_KEEN);
  assert.ok(keen, 'spawned a keen');
  keen.flags |= MF_SOLID; // make the A_Fall effect observable either way
  A_KeenDie(keen); // must not throw
  assert.equal(keen.flags & MF_SOLID, 0, 'A_Fall cleared MF_SOLID');

  // Restore playeringame[0]/players[0], then clean up (fresh-node diff).
  playeringame[0] = savedPlayeringame0;
  players[0] = savedPlayer0;
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14h: A_Look acquires the player, A_Chase runs, A_FaceTarget aims', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Set up players[0] with a live mo (as M14g).
  const savedPlayer0 = players[0];
  const savedPlayeringame0 = playeringame[0];
  players[0] = new_player_t();
  players[0].health = 100;
  const playerMobj = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  players[0].mo = playerMobj;
  playeringame[0] = true;

  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);

  // A_Look: no soundtarget, so P_LookForPlayers(false) finds players[0].mo.
  // The seestate action (A_Chase) runs immediately inside P_SetMobjState.
  // Pre-setting MF_JUSTATTACKED makes A_Chase return deterministically after
  // P_NewChaseDir without chaining into melee/missile states, so poss.state
  // stays exactly at the seestate (the brief's assertion).
  poss.flags |= MF_JUSTATTACKED;
  A_Look(poss);
  assert.equal(poss.target, players[0].mo, 'A_Look acquired the player');
  assert.equal(poss.state, states[mobjinfo[MT_POSSESSED].seestate],
    'A_Look set the seestate (A_Chase ran and returned via the JUSTATTACKED path)');

  // A_FaceTarget: aim at a target at a different position. Spawn a dummy
  // target at an open point near the start (MT_POSSESSED has no MF_SHADOW,
  // so no random jitter is added to the angle).
  const STEP = 8 * FRACUNIT;
  let dummyPos = null;
  scan:
  for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      if (!P_CheckPosition(poss, px, py)) continue;
      dummyPos = { x: px, y: py };
      break scan;
    }
  }
  assert.ok(dummyPos, 'scan found an open point for the dummy target');

  const dummy = P_SpawnMobj(dummyPos.x, dummyPos.y, ONFLOORZ, MT_POSSESSED);
  poss.target = dummy;
  poss.flags |= MF_AMBUSH; // observable: A_FaceTarget clears it
  poss.angle = ANG90; // preset a wrong value
  A_FaceTarget(poss);
  const expect = R_PointToAngle2(poss.x, poss.y, dummy.x, dummy.y) >>> 0;
  assert.equal(poss.angle, expect, 'A_FaceTarget aimed at the target');
  assert.equal(poss.flags & MF_AMBUSH, 0, 'A_FaceTarget cleared MF_AMBUSH');

  // A_Chase: full path now (JUSTATTACKED was cleared during the A_Look run).
  // Must not throw.
  A_Chase(poss);

  // Restore playeringame[0]/players[0], then clean up (fresh-node diff).
  playeringame[0] = savedPlayeringame0;
  players[0] = savedPlayer0;
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14i/T14b: a zombieman sees, chases and shoots the player', () => {
  // All six M14i actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_PosAttack, 'function', 'A_PosAttack registered');
  assert.equal(typeof ACTIONS.A_SPosAttack, 'function', 'A_SPosAttack registered');
  assert.equal(typeof ACTIONS.A_CPosAttack, 'function', 'A_CPosAttack registered');
  assert.equal(typeof ACTIONS.A_CPosRefire, 'function', 'A_CPosRefire registered');
  assert.equal(typeof ACTIONS.A_SpidRefire, 'function', 'A_SpidRefire registered');
  assert.equal(typeof ACTIONS.A_BspiAttack, 'function', 'A_BspiAttack registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Set up players[0] with a live mo (health 100), as M14g/M14h.
  const savedPlayer0 = players[0];
  const savedPlayeringame0 = playeringame[0];
  players[0] = new_player_t();
  players[0].health = 100;
  const playerMobj = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  players[0].mo = playerMobj;
  playeringame[0] = true;

  // Spawn a MT_POSSESSED ~64 units away with clear LOS: scan a ring around
  // the spawn (32..96 units) for the closest open point with LOS to the
  // player. P_CheckPosition needs a mobj, so poss is spawned at the start
  // first and used as the probe; it is teleported to the winner at the end.
  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const STEP = 8 * FRACUNIT;
  let best = null;
  let bestDist = Infinity;
  for (let dx = -96 * FRACUNIT; dx <= 96 * FRACUNIT; dx += STEP) {
    for (let dy = -96 * FRACUNIT; dy <= 96 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 32 * FRACUNIT || dist > 96 * FRACUNIT) continue;
      if (!P_CheckPosition(poss, px, py)) continue;
      P_TeleportMove(poss, px, py);
      if (!P_CheckSight(poss, playerMobj)) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: px, y: py };
      }
    }
  }
  assert.ok(best, 'scan found an open point ~64 units from the spawn with clear LOS');
  P_TeleportMove(poss, best.x, best.y);

  poss.target = players[0].mo;
  const healthBefore = players[0].mo.health;
  // Damage is (P_Random()%5+1)*3 = 3-15. The pistol spread is
  // (P_Random()-P_Random())<<20 (up to ~22 degrees), so a single shot can
  // miss — retry a few times before asserting the health dropped.
  for (let attempt = 0; attempt < 3 && players[0].mo.health >= healthBefore; attempt++) {
    A_PosAttack(poss);
  }
  assert.ok(players[0].mo.health < healthBefore,
    `A_PosAttack hitscan damaged the player (${healthBefore} -> ${players[0].mo.health})`);

  // Restore playeringame[0]/players[0], then clean up (fresh-node diff).
  playeringame[0] = savedPlayeringame0;
  players[0] = savedPlayer0;
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14j: monster attacks registered; A_TroopAttack damages in melee', () => {
  // All five M14j actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_TroopAttack, 'function', 'A_TroopAttack registered');
  assert.equal(typeof ACTIONS.A_SargAttack, 'function', 'A_SargAttack registered');
  assert.equal(typeof ACTIONS.A_HeadAttack, 'function', 'A_HeadAttack registered');
  assert.equal(typeof ACTIONS.A_CyberAttack, 'function', 'A_CyberAttack registered');
  assert.equal(typeof ACTIONS.A_BruisAttack, 'function', 'A_BruisAttack registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Spawn a MT_TROOP at the start and a player mobj ~32 units away with
  // clear LOS. Melee range is MELEERANGE-20*FRACUNIT+target.radius
  // (44*FRACUNIT + 20*FRACUNIT for a player), so 24-56 units is in range.
  const troop = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_TROOP);
  const playerMobj = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);

  const STEP = 8 * FRACUNIT;
  let best = null;
  let bestDist = Infinity;
  for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 24 * FRACUNIT || dist > 56 * FRACUNIT) continue;
      if (!P_CheckPosition(playerMobj, px, py)) continue;
      P_TeleportMove(playerMobj, px, py);
      if (!P_CheckSight(troop, playerMobj)) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: px, y: py };
      }
    }
  }
  assert.ok(best, 'scan found an open point ~32 units from the spawn with clear LOS');
  P_TeleportMove(playerMobj, best.x, best.y);

  troop.target = playerMobj;
  const healthBefore = playerMobj.health;
  const nodesMid = nodes();
  A_TroopAttack(troop);

  // Either the melee landed (damage (P_Random()%8+1)*3 = 3-24) or, if the
  // melee check failed, a MT_TROOPSHOT missile was spawned.
  const healthDropped = playerMobj.health < healthBefore;
  let troopshotSpawned = false;
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!nodesMid.has(th) && th.type === MT_TROOPSHOT) troopshotSpawned = true;
  }
  assert.ok(healthDropped || troopshotSpawned,
    `A_TroopAttack either damaged the player (${healthBefore} -> ${playerMobj.health}) or spawned a MT_TROOPSHOT`);

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14k: A_Tracer steers a tracer missile; skeleton actions registered', () => {
  // All four M14k actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_SkelMissile, 'function', 'A_SkelMissile registered');
  assert.equal(typeof ACTIONS.A_Tracer, 'function', 'A_Tracer registered');
  assert.equal(typeof ACTIONS.A_SkelWhoosh, 'function', 'A_SkelWhoosh registered');
  assert.equal(typeof ACTIONS.A_SkelFist, 'function', 'A_SkelFist registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Spawn a source (the skeleton) and a live target ~64 units away so the
  // tracer has a real direction to steer toward (A_Tracer needs a living
  // tracer target: `if (!dest || dest->health <= 0) return;`).
  const source = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const target = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);

  const STEP = 8 * FRACUNIT;
  let best = null;
  let bestDist = Infinity;
  for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 32 * FRACUNIT || dist > 96 * FRACUNIT) continue;
      if (!P_CheckPosition(target, px, py)) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: px, y: py };
      }
    }
  }
  assert.ok(best, 'scan found an open point ~64 units from the spawn');
  P_TeleportMove(target, best.x, best.y);

  // Spawn the tracer aimed at the target and point its steering at the target.
  const tracer = P_SpawnMissile(source, target, MT_TRACER);
  assert.ok(tracer, 'P_SpawnMissile returned a tracer mobj');
  tracer.tracer = target;

  // A_Tracer only steers when (gametic & 3) == 0; set gametic = 4.
  const savedGametic = S.gametic;
  S.gametic = 4;
  const nodesMid = nodes();
  A_Tracer(tracer);
  S.gametic = savedGametic;

  // A_Tracer spawns a puff (MT_PUFF) and a smoke puff (MT_SMOKE) behind the
  // tracer, then recomputes momx/momy from the (steered) angle.
  let puffOrSmoke = false;
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!nodesMid.has(th) && (th.type === MT_SMOKE || th.type === MT_PUFF)) puffOrSmoke = true;
  }
  assert.ok(puffOrSmoke, 'A_Tracer spawned a MT_SMOKE or MT_PUFF behind the tracer');
  assert.ok(tracer.momx !== 0 || tracer.momy !== 0,
    `A_Tracer left the tracer with non-zero momentum (momx=${tracer.momx}, momy=${tracer.momy})`);

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14l: A_VileChase raises a corpse', () => {
  // All seven M14l actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_VileChase, 'function', 'A_VileChase registered');
  assert.equal(typeof ACTIONS.A_VileStart, 'function', 'A_VileStart registered');
  assert.equal(typeof ACTIONS.A_StartFire, 'function', 'A_StartFire registered');
  assert.equal(typeof ACTIONS.A_FireCrackle, 'function', 'A_FireCrackle registered');
  assert.equal(typeof ACTIONS.A_Fire, 'function', 'A_Fire registered');
  assert.equal(typeof ACTIONS.A_VileTarget, 'function', 'A_VileTarget registered');
  assert.equal(typeof ACTIONS.A_VileAttack, 'function', 'A_VileAttack registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // P_KillMobj counts a source-less monster kill on players[0]
  // (!netgame && MF_COUNTKILL); players[] is null-filled by default, so give
  // players[0] a minimal player_t for the killcount++ (restored below).
  const savedPlayers0 = players[0];
  players[0] = new_player_t();

  // Spawn the archvile at the player 1 start.
  const vile = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_VILE);
  assert.ok(vile, 'spawned an archvile at the player 1 start');

  // Spawn a zombieman east (DI_EAST = +x) at an open point. The vile and the
  // zombieman share radius/height (20/56 * FRACUNIT), so the vile is a valid
  // probe for the corpse's spot.
  //
  // Distance constraint: PIT_VileCheck's P_CheckPosition runs PIT_CheckThing,
  // which fails (collision) if the vile (MF_SOLID, radius 20) overlaps the
  // corpse (radius 20): blockdist = 40*FRACUNIT, so the corpse must be >= 40
  // units from the vile. At the same time the corpse must be within the raise
  // check range: maxdist = 40*FRACUNIT of the check point 15*FRACUNIT in front
  // of the vile (viletryx = vile.x + speed*xspeed[DI_EAST] = +15 units), i.e.
  // 40-55 units east. In the real game the vile can never walk into a corpse
  // (P_TryMove blocks it), so it always raises from >= 40 units; the test
  // mirrors that by picking an open point ~48 units east.
  const STEP = 4 * FRACUNIT;
  let best = null;
  let bestDist = Infinity;
  for (let dx = 40 * FRACUNIT; dx <= 54 * FRACUNIT; dx += STEP) {
    for (let dy = -16 * FRACUNIT; dy <= 16 * FRACUNIT; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(vile, px, py)) continue;
      const dist = Math.abs(dx - 48 * FRACUNIT) + Math.abs(dy);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: px, y: py };
      }
    }
  }
  assert.ok(best, 'scan found an open point ~48 units east of the start');
  const poss = P_SpawnMobj(best.x, best.y, ONFLOORZ, MT_POSSESSED);
  assert.ok(poss, 'spawned a zombieman ~32 units east');

  // Kill the zombieman (MF_CORPSE), then make it lie still (tics = -1).
  P_DamageMobj(poss, null, null, 1000);
  assert.ok(poss.flags & MF_CORPSE, 'zombieman is a corpse after P_DamageMobj');
  poss.tics = -1;

  // Face the archvile east (toward the corpse) and chase.
  vile.movedir = 0; // DI_EAST
  A_VileChase(vile);

  // The archvile entered the heal state and the zombieman was raised.
  assert.equal(vile.state, states[S_VILE_HEAL1], 'archvile entered S_VILE_HEAL1');
  assert.equal(poss.health, mobjinfo[MT_POSSESSED].spawnhealth,
    'zombieman health restored to spawnhealth');
  assert.equal(poss.flags, mobjinfo[MT_POSSESSED].flags,
    'zombieman flags restored (MF_CORPSE cleared)');

  // Restore players[0].
  players[0] = savedPlayers0;

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14m: A_PainAttack spawns a lost soul; fat attacks registered', () => {
  // All seven M14m actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_FatRaise, 'function', 'A_FatRaise registered');
  assert.equal(typeof ACTIONS.A_FatAttack1, 'function', 'A_FatAttack1 registered');
  assert.equal(typeof ACTIONS.A_FatAttack2, 'function', 'A_FatAttack2 registered');
  assert.equal(typeof ACTIONS.A_FatAttack3, 'function', 'A_FatAttack3 registered');
  assert.equal(typeof ACTIONS.A_SkullAttack, 'function', 'A_SkullAttack registered');
  assert.equal(typeof ACTIONS.A_PainAttack, 'function', 'A_PainAttack registered');
  assert.equal(typeof ACTIONS.A_PainDie, 'function', 'A_PainDie registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // P_KillMobj counts a source-less monster kill on players[0]
  // (!netgame && MF_COUNTKILL); the skull's immediate-kill fallback (P_TryMove
  // failure) would hit it, so give players[0] a minimal player_t (restored below).
  const savedPlayers0 = players[0];
  players[0] = new_player_t();

  // Spawn the pain elemental at the player 1 start.
  const pain = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PAIN);
  assert.ok(pain, 'spawned a pain elemental at the player 1 start');

  // A_PainShootSkull spawns the lost soul `prestep` units in front of the pain,
  // toward the target:
  //   prestep = 4*FRACUNIT + 3*(pain.radius + skull.radius)/2
  // With this port's radii (pain 31, skull 16) that is 74.5 units. The target
  // is a solid player mobj (radius 16); PIT_CheckThing blocks the skull when it
  // is within blockdist = skull.radius+player.radius = 32 units of the target,
  // and P_TryMove then insta-kills it (P_KillMobj clears MF_SKULLFLY). So the
  // target must sit well BEYOND the spawn point. Scan for a target point where
  // the target and the skull spawn point are both open and the target is at
  // least 48 units past the spawn point. The pain (radius 31) is a conservative
  // probe for both (smaller things fit wherever it fits). The start opens into
  // a large hall to the east/north, so a forward shot is always available.
  const prestep =
    (4 * FRACUNIT + ((3 * (pain.info.radius + mobjinfo[MT_SKULL].radius)) / 2 | 0)) | 0;
  const MIN_SEP = 48 * FRACUNIT;
  const STEP = 8 * FRACUNIT;
  let best = null;
  let bestDist = Infinity;
  for (let dx = -160 * FRACUNIT; dx <= 160 * FRACUNIT; dx += STEP) {
    for (let dy = -160 * FRACUNIT; dy <= 160 * FRACUNIT; dy += STEP) {
      if (dx === 0 && dy === 0) continue;
      // target must be beyond the skull spawn point, with a clear margin
      const distToTarget = P_AproxDistance(dx, dy);
      if (distToTarget < prestep + MIN_SEP) continue;
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      // target point must be open
      if (!P_CheckPosition(pain, px, py)) continue;
      // skull spawn point: prestep from the pain toward the target, must be open
      const ang = R_PointToAngle2(SPAWN_X, SPAWN_Y, px, py);
      const an = ang >>> ANGLETOFINESHIFT;
      const sx = (SPAWN_X + FixedMul(prestep, finecosine[an])) | 0;
      const sy = (SPAWN_Y + FixedMul(prestep, finesine[an])) | 0;
      if (!P_CheckPosition(pain, sx, sy)) continue;
      // prefer the closest valid target (smallest distToTarget)
      if (distToTarget < bestDist) {
        bestDist = distToTarget;
        best = { x: px, y: py };
      }
    }
  }
  assert.ok(best, 'scan found a target point clear of the skull spawn point');

  // Spawn the target (a player mobj) at the open point.
  const targetMobj = P_SpawnMobj(best.x, best.y, ONFLOORZ, MT_PLAYER);
  assert.ok(targetMobj, 'spawned a player mobj target');

  pain.target = targetMobj;
  A_PainAttack(pain);

  // A lost soul must have appeared and be flying (MF_SKULLFLY set by
  // A_SkullAttack).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  const skull = fresh.find((th) => th.type === MT_SKULL);
  assert.ok(skull, 'A_PainAttack spawned a lost soul (MT_SKULL)');
  assert.ok(skull.flags & MF_SKULLFLY, 'the lost soul has MF_SKULLFLY (A_SkullAttack ran)');

  // Restore players[0].
  players[0] = savedPlayers0;

  // Clean up (fresh-node diff).
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14n: A_Fall clears MF_SOLID; A_Explode radius-damages', () => {
  // All five M14n actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_Scream, 'function', 'A_Scream registered');
  assert.equal(typeof ACTIONS.A_XScream, 'function', 'A_XScream registered');
  assert.equal(typeof ACTIONS.A_Pain, 'function', 'A_Pain registered');
  assert.equal(typeof ACTIONS.A_Fall, 'function', 'A_Fall registered');
  assert.equal(typeof ACTIONS.A_Explode, 'function', 'A_Explode registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // P_KillMobj counts a source-less monster kill on players[0]
  // (!netgame && MF_COUNTKILL); the explosion kill would hit it, so give
  // players[0] a minimal player_t (restored below).
  const savedPlayers0 = players[0];
  players[0] = new_player_t();

  // --- A_Fall clears MF_SOLID ---
  const poss = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(poss, 'spawned a zombieman at the player 1 start');
  poss.flags |= MF_SOLID;
  A_Fall(poss);
  assert.equal(poss.flags & MF_SOLID, 0, 'A_Fall cleared MF_SOLID');

  // The sound-only actions must not throw on a live mobj (the deathsound
  // switch still consumes P_Random, keeping the sequence deterministic).
  A_Scream(poss);
  A_XScream(poss);
  A_Pain(poss);

  // --- A_Explode radius-damages ---
  // Spawn a barrel at the start and find an open point ~24-48 units away for
  // a second zombieman (well within P_RadiusAttack's 128-unit radius, with
  // clear LOS across the open start room).
  const barrel = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_BARREL);
  assert.ok(barrel, 'spawned a barrel at the player 1 start');

  const STEP = 8 * FRACUNIT;
  let victim = null;
  outer: for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      if (dx === 0 && dy === 0) continue;
      const dist = P_AproxDistance(dx, dy);
      if (dist < 24 * FRACUNIT || dist > 48 * FRACUNIT) continue;
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(poss, px, py)) continue;
      victim = P_SpawnMobj(px, py, ONFLOORZ, MT_POSSESSED);
      break outer;
    }
  }
  assert.ok(victim, 'scan found an open point ~32 units from the barrel');

  A_Explode(barrel);

  // PIT_RadiusAttack: dist = (max(dx,dy) - radius) >> FRACBITS (~12 units for
  // a 32-unit-away poss), 12 < 128 so the poss takes 128-12 = 116 damage —
  // more than its 20 health, so it should be dead.
  const health0 = mobjinfo[MT_POSSESSED].spawnhealth;
  assert.ok(
    victim.health < health0 || (victim.flags & MF_CORPSE),
    `A_Explode damaged the zombieman (health ${victim.health} < ${health0} or dead)`
  );

  // Restore players[0].
  players[0] = savedPlayers0;

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14o: A_BossDeath returns early off the boss map', () => {
  // The action must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_BossDeath, 'function', 'A_BossDeath registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // MAP01 is not the boss map (gamemap 7). A_BossDeath must return early
  // without calling G_ExitLevel (which sets S.gameaction = ga_completed).
  const savedGamemap = S.gamemap;
  const savedGamestate = S.gamestate;
  const savedGameaction = S.gameaction;
  S.gamemap = 1;

  const fatso = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_FATSO);
  assert.ok(fatso, 'spawned a fatso at the player 1 start');

  // Must not throw; returns early because gamemap != 7.
  A_BossDeath(fatso);

  // No victory: G_ExitLevel was not called.
  assert.equal(S.gameaction, savedGameaction, 'S.gameaction unchanged (no G_ExitLevel)');
  assert.equal(S.gamestate, savedGamestate, 'S.gamestate unchanged');

  S.gamemap = savedGamemap;

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

test('M14p: hoof/metal/baby call A_Chase; shotgun2 actions registered', () => {
  // All six actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_Hoof, 'function', 'A_Hoof registered');
  assert.equal(typeof ACTIONS.A_Metal, 'function', 'A_Metal registered');
  assert.equal(typeof ACTIONS.A_BabyMetal, 'function', 'A_BabyMetal registered');
  assert.equal(typeof ACTIONS.A_OpenShotgun2, 'function', 'A_OpenShotgun2 registered');
  assert.equal(typeof ACTIONS.A_LoadShotgun2, 'function', 'A_LoadShotgun2 registered');
  assert.equal(typeof ACTIONS.A_CloseShotgun2, 'function', 'A_CloseShotgun2 registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // The brief's "playeringame all false" setup would hang P_LookForPlayers:
  // the C original (p_enemy.c 516-521, ported bug-for-bug in M14g) only
  // reaches its `c++ == 2` exit when some playeringame slot is active — with
  // every slot false the `continue` skips the exit check and lastlook cycles
  // forever (unreachable in the real game, where slot 0 is always active).
  // Instead: one active slot with a dead player (health 0) — P_LookForPlayers
  // still returns false, so A_Chase falls through to P_SetMobjState(spawnstate).
  // The spawnstate's action (A_Look) also finds no player and returns early,
  // so no recursion.
  const savedPlayer0 = players[0];
  const savedPlayeringame0 = playeringame[0];
  players[0] = new_player_t();
  players[0].health = 0; // dead -> skipped as dead, but the slot stays active
  playeringame[0] = true;

  const bruiser = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_BRUISER);
  assert.ok(bruiser, 'spawned a bruiser at the player 1 start');
  const spawnState = states[mobjinfo[MT_BRUISER].spawnstate];

  // A_Hoof -> A_Chase; no players -> the bruiser stays in its spawn state.
  A_Hoof(bruiser);
  assert.equal(bruiser.state, spawnState,
    'A_Hoof left the bruiser in its spawn state (A_Chase -> spawnstate)');

  // A_Metal / A_BabyMetal take the same path; must not throw.
  A_Metal(bruiser);
  A_BabyMetal(bruiser);
  assert.equal(bruiser.state, spawnState,
    'A_Metal/A_BabyMetal left the bruiser in its spawn state');

  // A_OpenShotgun2 / A_LoadShotgun2 / A_CloseShotgun2 with a minimal player
  // mock: A_CloseShotgun2 reaches A_ReFire, which (no attack button, enough
  // ammo) resets refire and returns via P_CheckAmmo without throwing.
  const mockPlayer = {
    mo: null,
    cmd: { buttons: 0 },
    pendingweapon: wp_nochange,
    health: 100,
    refire: 0,
    readyweapon: wp_pistol,
    ammo: { [am_clip]: 50 },
    weaponowned: [],
  };
  A_OpenShotgun2(mockPlayer, {});
  A_LoadShotgun2(mockPlayer, {});
  A_CloseShotgun2(mockPlayer, {}); // must not throw
  assert.equal(mockPlayer.refire, 0, 'A_ReFire reset refire (no attack button)');

  // Restore players[0]/playeringame[0].
  players[0] = savedPlayer0;
  playeringame[0] = savedPlayeringame0;

  // Clean up (fresh-node diff).
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
});

// M14q: A_BrainAwake collects MT_BOSSTARGET spots; A_BrainSpit fires a cube.
// Spawn a brain (MT_BOSSBRAIN) and a MT_BOSSTARGET at the player 1 start, move
// the target to an open point off the brain's y-axis (so the cube missile's
// momy is non-zero — A_BrainSpit divides the reactiontime by momy), run
// A_BrainAwake then A_BrainSpit, and find the MT_SPAWNSHOT in the fresh-node
// diff with target === the bosstarget.
test('M14q: A_BrainAwake collects targets; A_BrainSpit spawns a cube', () => {
  // All nine actions must be registered in ACTIONS.
  assert.equal(typeof ACTIONS.A_BrainAwake, 'function', 'A_BrainAwake registered');
  assert.equal(typeof ACTIONS.A_BrainPain, 'function', 'A_BrainPain registered');
  assert.equal(typeof ACTIONS.A_BrainScream, 'function', 'A_BrainScream registered');
  assert.equal(typeof ACTIONS.A_BrainExplode, 'function', 'A_BrainExplode registered');
  assert.equal(typeof ACTIONS.A_BrainDie, 'function', 'A_BrainDie registered');
  assert.equal(typeof ACTIONS.A_BrainSpit, 'function', 'A_BrainSpit registered');
  assert.equal(typeof ACTIONS.A_SpawnSound, 'function', 'A_SpawnSound registered');
  assert.equal(typeof ACTIONS.A_SpawnFly, 'function', 'A_SpawnFly registered');
  assert.equal(typeof ACTIONS.A_PlayerScream, 'function', 'A_PlayerScream registered');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const before = nodes();

  // Spawn the brain (MT_BOSSBRAIN if it has a usable mobjinfo, else any mobj)
  // and a MT_BOSSTARGET, both at the player 1 start.
  let brain = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_BOSSBRAIN);
  if (!brain) brain = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(brain, 'spawned a brain-like mobj at the player 1 start');

  const bosstarget = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_BOSSTARGET);
  assert.ok(bosstarget, 'spawned a boss target');

  // Move the boss target to an open point with dy != 0 so the cube missile's
  // momy is non-zero.
  const STEP = 8 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  const MAX_D2 = (64 * FRACUNIT) * (64 * FRACUNIT);
  let targX = 0;
  let targY = 0;
  let found = false;
  scan:
  for (let dx = -64 * FRACUNIT; dx <= 64 * FRACUNIT; dx += STEP) {
    for (let dy = -64 * FRACUNIT; dy <= 64 * FRACUNIT; dy += STEP) {
      if (dx === 0 && dy === 0) continue;
      if (dy === 0) continue; // keep py off the brain's y -> momy != 0
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2 || d2 > MAX_D2) continue;
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (!P_CheckPosition(bosstarget, px, py)) continue;
      targX = px;
      targY = py;
      found = true;
      break scan;
    }
  }
  assert.ok(found, 'scan found an open point off the brain y-axis for the boss target');
  P_TeleportMove(bosstarget, targX, targY);

  // A_BrainAwake scans the thinker list and collects the bosstarget; no throw.
  A_BrainAwake(brain);

  // A_BrainSpit fires a MT_SPAWNSHOT cube at the collected target.
  A_BrainSpit(brain);

  // Fresh-node diff: the cube must appear and target the bosstarget.
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  const cube = fresh.find((th) => th.type === MT_SPAWNSHOT);
  assert.ok(cube, 'A_BrainSpit spawned a MT_SPAWNSHOT cube');
  assert.equal(cube.target, bosstarget, 'the cube targets the boss target');

  // Clean up (fresh-node diff).
  for (const th of fresh) P_RemoveMobj(th);
});