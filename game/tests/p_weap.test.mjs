// M13a: p_weap.test.mjs — weapons/pickups tests (brief/17-M13-SMALL.md).
// Created in M13a; later M13 tasks append their tests here.
//
// M13a: P_SetPsprite(player, ps_weapon, S_PISTOLUP) sets
// player.psprites[0].state to the S_PISTOLUP state object and psp.tics to its
// tics. Also checks new_player_t() carries the psprites[NUMPSPRITES] field.
// No WAD/level setup needed: P_SetPsprite only touches states[] (static
// gen/info.js data) and the player's psprites.
//
// M13e: A_Lower / A_Raise / A_GunFlash are registered in ACTIONS and move
// psprites[ps_weapon].sy between WEAPONTOP and WEAPONBOTTOM. NOTE: registering
// A_Raise/A_Lower (the upstate/downstate actions) changes what the earlier
// M13a/M13c tests observe — P_SetPsprite now runs those actions immediately,
// so those two tests got a precondition / expectation update (logged in
// PROGRESS.md under M13e).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  new_player_t,
  ACTIONS,
  PST_DEAD,
  PST_LIVE,
  MF_NOSECTOR,
  MF_NOBLOCKMAP,
} from '../src/p_mobj.js';
import {
  P_SetPsprite,
  ps_weapon,
  ps_flash,
  NUMPSPRITES,
  P_CheckAmmo,
  wp_pistol,
  wp_fist,
  wp_nochange,
  P_SetupPsprites,
  P_MovePsprites,
  WEAPONBOTTOM,
  WEAPONTOP,
  LOWERSPEED,
  RAISESPEED,
} from '../src/p_pspr.js';
import {
  states,
  S_PISTOLUP,
  S_PISTOL1,
  S_PISTOL2,
  S_PISTOLDOWN,
  S_PLAY_ATK2,
} from '../src/gen/info.js';
import { weaponinfo, am_clip, am_shell } from '../src/d_items.js';
import {
  A_WeaponReady,
  A_ReFire,
  A_CheckReload,
  A_Lower,
  A_Raise,
  A_GunFlash,
  A_FirePistol,
  wp_shotgun,
} from '../src/p_pspr.js';

test('P_SetPsprite(player, ps_weapon, S_PISTOLUP) sets the psprite state and tics', () => {
  const player = new_player_t();

  // new_player_t carries psprites[NUMPSPRITES] pspdef_t slots, all null state.
  assert.equal(player.psprites.length, NUMPSPRITES);
  assert.equal(player.psprites[0].state, null);
  assert.equal(player.psprites[1].state, null);

  // M13e: S_PISTOLUP's action A_Raise is now registered, so P_SetPsprite runs
  // it immediately. Start at WEAPONBOTTOM so A_Raise returns early (sy still
  // above WEAPONTOP) and the state stays S_PISTOLUP — the basic
  // set-state-and-tics behavior this test is about.
  player.psprites[ps_weapon].sy = WEAPONBOTTOM;

  P_SetPsprite(player, ps_weapon, S_PISTOLUP);

  const st = states[S_PISTOLUP];
  assert.equal(player.psprites[0].state, st, 'ps_weapon state is the S_PISTOLUP state object');
  assert.equal(player.psprites[0].tics, st.tics, 'ps_weapon tics copied from the state');

  // ps_flash slot untouched.
  assert.equal(player.psprites[ps_flash].state, null);
});

// M13b: with readyweapon=wp_pistol and ammo[am_clip]=0, P_CheckAmmo returns
// false (and selects a fallback weapon + the pistol downstate overlay); with
// one clip it returns true. No WAD/level setup needed: P_CheckAmmo only
// touches weaponinfo/ammo/weaponowned/psprites.
test('M13b: P_CheckAmmo returns false with no clips, true with one', () => {
  const player = new_player_t();
  player.readyweapon = wp_pistol;
  player.pendingweapon = wp_nochange;
  player.ammo[am_clip] = 0;
  // weaponowned is all false and all ammo is 0 -> falls through to wp_fist.

  assert.equal(P_CheckAmmo(player), false, 'no clips -> pistol cannot fire');
  assert.equal(
    player.pendingweapon,
    wp_fist,
    'out-of-ammo fallback is the fist'
  );
  assert.equal(
    player.psprites[ps_weapon].state,
    states[weaponinfo[wp_pistol].downstate],
    'overlay set to the pistol downstate'
  );

  player.ammo[am_clip] = 1;
  assert.equal(P_CheckAmmo(player), true, 'one clip -> pistol can fire');
});

// M13c: P_SetupPsprites(player) with readyweapon=wp_pistol clears both
// psprite slots, sets pendingweapon = readyweapon and (via P_BringUpWeapon)
// shows the pistol upstate at the bottom of the screen. P_MovePsprites drops
// the tic count, advances to nextstate at 0, and copies the weapon psprite's
// sx/sy onto the flash psprite. No WAD/level setup needed.
test('M13c: P_SetupPsprites brings up the pistol; P_MovePsprites ticks and copies sx/sy', () => {
  const player = new_player_t();
  player.readyweapon = wp_pistol;
  player.psprites[ps_flash].state = states[S_PISTOLUP]; // stale, must be cleared

  P_SetupPsprites(player);

  assert.equal(player.psprites[ps_flash].state, null, 'stale flash psprite cleared');
  assert.equal(
    player.psprites[ps_weapon].state,
    states[weaponinfo[wp_pistol].upstate],
    'ps_weapon shows the pistol upstate'
  );
  assert.equal(player.pendingweapon, wp_nochange, 'P_BringUpWeapon consumed pendingweapon');
  // P_BringUpWeapon set sy = WEAPONBOTTOM, then P_SetPsprite immediately ran
  // the upstate's A_Raise action (registered in M13e), which subtracted
  // RAISESPEED once — same as C.
  assert.equal(
    player.psprites[ps_weapon].sy,
    WEAPONBOTTOM - RAISESPEED,
    'brought up from the bottom, A_Raise ran once'
  );

  // P_MovePsprites: sx/sy are copied onto the flash psprite. Drive an
  // action-less state (S_PISTOL1) so the copy is observable without chained
  // action side effects (A_WeaponReady / A_Raise / A_Lower reposition sx/sy).
  player.psprites[ps_weapon].state = states[S_PISTOL1];
  player.psprites[ps_weapon].tics = 5;
  player.psprites[ps_weapon].sx = 123;
  player.psprites[ps_weapon].sy = 456;
  P_MovePsprites(player);
  assert.equal(player.psprites[ps_flash].sx, 123);
  assert.equal(player.psprites[ps_flash].sy, 456);
  assert.equal(player.psprites[ps_weapon].tics, 4, 'tic count dropped');

  // P_MovePsprites: a -1 tic count never changes; force tics to 1 so the
  // next call advances to the state's nextstate.
  // M13n: A_FirePistol is now registered in ACTIONS, so advancing
  // S_PISTOL1 -> S_PISTOL2 would run the full pistol fire action (which
  // needs a real player mobj and a loaded level). Drive the advance check
  // from S_PISTOL2 -> its nextstate instead: with ammo present the landing
  // state's A_ReFire returns through P_CheckAmmo(true) without touching
  // player.mo, so the psprite state ends as states[S_PISTOL2.nextstate].
  player.ammo[am_clip] = 1;
  player.psprites[ps_weapon].state = states[S_PISTOL2];
  player.psprites[ps_weapon].tics = 1;
  P_MovePsprites(player);
  assert.equal(
    player.psprites[ps_weapon].state,
    states[states[S_PISTOL2].nextstate],
    'tics reaching 0 advances to nextstate'
  );
});

// M13d: A_WeaponReady / A_ReFire / A_CheckReload are registered in ACTIONS
// (acp2 psprite actions). A_CheckReload with ammo[am_clip]=0 and
// readyweapon=wp_pistol runs P_CheckAmmo, which switches the player to a
// weapon that still has ammo (the owned shotgun with shells) and shows the
// pistol downstate overlay. No WAD/level setup needed.
test('M13d: A_* actions registered; A_CheckReload leaves the player on a weapon with ammo', () => {
  assert.equal(typeof ACTIONS.A_WeaponReady, 'function');
  assert.equal(ACTIONS.A_WeaponReady, A_WeaponReady);
  assert.equal(typeof ACTIONS.A_ReFire, 'function');
  assert.equal(ACTIONS.A_ReFire, A_ReFire);
  assert.equal(typeof ACTIONS.A_CheckReload, 'function');
  assert.equal(ACTIONS.A_CheckReload, A_CheckReload);

  const player = new_player_t();
  player.readyweapon = wp_pistol;
  player.pendingweapon = wp_nochange;
  player.ammo[am_clip] = 0;
  // Own a shotgun with shells so the out-of-ammo fallback has a target.
  player.weaponowned[wp_shotgun] = true;
  player.ammo[am_shell] = 5;

  A_CheckReload(player, player.psprites[ps_weapon]);

  assert.equal(
    player.pendingweapon,
    wp_shotgun,
    'switches to the shotgun, which still has shells'
  );
  assert.ok(
    player.ammo[weaponinfo[player.pendingweapon].ammo] > 0,
    'the selected weapon still has ammo'
  );
  assert.equal(
    player.psprites[ps_weapon].state,
    states[weaponinfo[wp_pistol].downstate],
    'overlay shows the pistol going down'
  );
});

// M13e: A_Lower / A_Raise / A_GunFlash are registered in ACTIONS (acp2).
// A_Lower moves sy toward WEAPONBOTTOM; when the weapon is fully down, the
// pending weapon is swapped in and brought up. A_Raise moves sy toward
// WEAPONTOP; when fully up, the weapon switches to its readystate.
// A_GunFlash sets the player mobj to S_PLAY_ATK2 and shows the flash psprite.
// No WAD/level setup needed.
test('M13e: A_Lower/A_Raise/A_GunFlash registered and move the weapon psprite', () => {
  assert.equal(typeof ACTIONS.A_Lower, 'function');
  assert.equal(ACTIONS.A_Lower, A_Lower);
  assert.equal(typeof ACTIONS.A_Raise, 'function');
  assert.equal(ACTIONS.A_Raise, A_Raise);
  assert.equal(typeof ACTIONS.A_GunFlash, 'function');
  assert.equal(ACTIONS.A_GunFlash, A_GunFlash);

  const player = new_player_t();
  player.readyweapon = wp_pistol;
  player.pendingweapon = wp_nochange;
  player.health = 100;
  player.mo = { state: null }; // A_WeaponReady (chained by A_Raise) reads mo.state
  const psp = player.psprites[ps_weapon];

  // A_Lower from WEAPONTOP: sy moves down (toward WEAPONBOTTOM) by LOWERSPEED,
  // still above the bottom -> no state change.
  psp.state = states[S_PISTOLDOWN];
  psp.tics = 1;
  psp.sy = WEAPONTOP;
  A_Lower(player, psp);
  assert.equal(psp.sy, WEAPONTOP + LOWERSPEED, 'sy moves toward WEAPONBOTTOM');
  assert.equal(psp.state, states[S_PISTOLDOWN], 'still lowering, state unchanged');

  // A_Lower finishing the drop: readyweapon takes pendingweapon and the new
  // weapon is brought up (upstate shown; its A_Raise ran once).
  player.pendingweapon = wp_shotgun;
  psp.sy = WEAPONBOTTOM - LOWERSPEED; // next call lands exactly on WEAPONBOTTOM
  A_Lower(player, psp);
  assert.equal(player.readyweapon, wp_shotgun, 'pending weapon swapped in');
  assert.equal(
    psp.state,
    states[weaponinfo[wp_shotgun].upstate],
    'new weapon upstate shown'
  );
  assert.equal(psp.sy, WEAPONBOTTOM - RAISESPEED, 'brought up, A_Raise ran once');

  // A_Lower on a dead player: sy clamps at WEAPONBOTTOM, no weapon change.
  const aliveWeapon = player.readyweapon;
  player.playerstate = PST_DEAD;
  psp.sy = WEAPONBOTTOM - LOWERSPEED;
  A_Lower(player, psp);
  assert.equal(psp.sy, WEAPONBOTTOM, 'dead player: weapon stays down');
  assert.equal(player.readyweapon, aliveWeapon, 'dead player: no weapon swap');
  player.playerstate = PST_LIVE;

  // A_Raise mid-screen: sy decreases by RAISESPEED, still above WEAPONTOP ->
  // no state change.
  psp.sy = WEAPONTOP + 2 * RAISESPEED;
  A_Raise(player, psp);
  assert.equal(psp.sy, WEAPONTOP + RAISESPEED, 'sy moves toward WEAPONTOP');
  assert.equal(
    psp.state,
    states[weaponinfo[wp_shotgun].upstate],
    'still raising, state unchanged'
  );

  // A_Raise finishing the raise: sy reaches WEAPONTOP -> switch to readystate.
  psp.sy = WEAPONTOP + RAISESPEED;
  A_Raise(player, psp);
  assert.equal(psp.sy, WEAPONTOP, 'fully raised');
  assert.equal(
    psp.state,
    states[weaponinfo[wp_shotgun].readystate],
    'switched to the readystate'
  );

  // A_GunFlash: player mobj goes to S_PLAY_ATK2, flash psprite shows the
  // ready weapon's flashstate.
  A_GunFlash(player, player.psprites[ps_flash]);
  assert.equal(player.mo.state, states[S_PLAY_ATK2], 'player mobj attack frame');
  assert.equal(
    player.psprites[ps_flash].state,
    states[weaponinfo[wp_shotgun].flashstate],
    'flash psprite shown'
  );
});

// --- M13f imports (P_AimLineAttack + the MAP01 bootstrap it needs) ---
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel } from '../src/p_setup.js';
import { FRACUNIT } from '../src/m_fixed.js';
import { P_SpawnMobj, P_RemoveMobj, ONFLOORZ, MF_SHOOTABLE } from '../src/p_mobj.js';
import { P_CheckPosition, P_AimLineAttack, P_LineAttack, P_RadiusAttack } from '../src/p_map.js';
import { MT_PLAYER, MT_POSSESSED } from '../src/gen/info.js';
import { R_PointToAngle2 } from '../src/r_main.js';
import { S } from '../src/doomstat.js';

// M13f: P_AimLineAttack raycasts with P_PathTraverse (PT_ADDLINES|
// PT_ADDTHINGS); PTR_AimTraverse sets S.linetarget when a shootable thing is
// in the line of fire. Needs MAP01 (blockmap + linedefs). Spawn a player mobj
// at the player 1 start, find an open point where a MT_POSSESSED fits, spawn
// it there and aim at it: S.linetarget becomes that mobj and the return value
// is the non-zero aimslope. Aiming away from it leaves S.linetarget null and
// returns 0.
test('M13f: P_AimLineAttack sets S.linetarget to the aimed-at mobj', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // MAP01 player 1 start (map01-facts.json "player1Start"): x = y = -192.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');

  // Find open points 32-192 units from the spawn (the player mobj fits); the
  // nearest ones are most likely in the spawn room.
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 192 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue; // too close for a sane slope
      if (P_CheckPosition(shooter, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point near the spawn');

  // The zombieman is wider than the player (radius 20 vs 16): spawn it at the
  // candidate and keep the first point where it fits.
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
  assert.ok(target.flags & MF_SHOOTABLE, 'the zombieman is shootable');

  // Aim straight at it: PTR_AimTraverse must set S.linetarget to it and
  // P_AimLineAttack must return the (non-zero) aimslope.
  const angle = R_PointToAngle2(shooter.x, shooter.y, target.x, target.y);
  const slope = P_AimLineAttack(shooter, angle, 256 * FRACUNIT);
  assert.equal(S.linetarget, target, 'S.linetarget is the aimed-at zombieman');
  assert.notEqual(slope, 0, 'returns the non-zero aimslope');

  // Aim 180 degrees away: nothing is hit, S.linetarget stays null, return 0.
  const away = (angle + 0x80000000) >>> 0;
  const slope2 = P_AimLineAttack(shooter, away, 256 * FRACUNIT);
  assert.equal(S.linetarget, null, 'nothing in the line of fire -> null');
  assert.equal(slope2, 0, 'returns 0 when nothing is aimed at');

  P_RemoveMobj(target);
  P_RemoveMobj(shooter);
});

// --- M13g imports (P_SpawnPuff / P_SpawnBlood / P_ExplodeMissile) ---
import {
  P_SpawnPuff,
  P_SpawnBlood,
  P_ExplodeMissile,
  MF_MISSILE,
  MF_SHADOW,
} from '../src/p_mobj.js';
import {
  MT_PUFF,
  MT_BLOOD,
  MT_ROCKET,
  S_BLOOD3,
  mobjinfo,
} from '../src/gen/info.js';
import { thinkerlist } from '../src/p_tick.js';

// M13g: P_SpawnPuff spawns a MT_PUFF mobj (momz = FRACUNIT, tics jittered by
// P_Random()&3 and clamped to >= 1); P_SpawnBlood spawns a MT_BLOOD mobj and
// picks the light-damage frame (damage < 9 -> S_BLOOD3); P_ExplodeMissile
// zeroes the momentum, switches to the deathstate, jitters/clamps tics and
// clears MF_MISSILE. Needs MAP01 (P_SpawnMobj links into the blockmap), same
// bootstrap as the M13f test. The spawned mobjs are found by diffing the
// thinker list, since the C functions return void.
test('M13g: P_SpawnPuff/P_SpawnBlood spawn puff and blood; P_ExplodeMissile explodes', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // Snapshot of the thinker list nodes, to find the mobj a void-returning
  // spawn function just added. The list is circular with a sentinel head
  // (p_tick.js P_InitThinkers), so the walk stops at the head, not at null.
  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const newNode = (before) => {
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
      if (!before.has(th)) return th;
    }
    return null;
  };

  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;
  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');
  const spawned = [shooter];

  // P_SpawnPuff: a new MT_PUFF thinker appears with momz = FRACUNIT and
  // tics in [1, spawnstate tics] (jittered by P_Random()&3, clamped).
  let before = nodes();
  P_SpawnPuff(shooter.x, shooter.y, shooter.z);
  let puff = newNode(before);
  assert.ok(puff, 'P_SpawnPuff added a thinker');
  spawned.push(puff);
  assert.equal(puff.type, MT_PUFF, 'the new mobj is a MT_PUFF');
  assert.equal(puff.momz, FRACUNIT, 'puff drifts upward');
  assert.ok(
    puff.tics >= 1 && puff.tics <= states[puff.info.spawnstate].tics,
    'tics jittered and clamped to >= 1'
  );

  // P_SpawnBlood with damage < 9: a MT_BLOOD in the S_BLOOD3 frame,
  // momz = FRACUNIT*2.
  before = nodes();
  P_SpawnBlood(shooter.x, shooter.y, shooter.z, 5);
  let blood = newNode(before);
  assert.ok(blood, 'P_SpawnBlood added a thinker');
  spawned.push(blood);
  assert.equal(blood.type, MT_BLOOD, 'the new mobj is a MT_BLOOD');
  assert.equal(blood.momz, FRACUNIT * 2, 'blood sprays upward');
  assert.equal(blood.state, states[S_BLOOD3], 'damage < 9 -> S_BLOOD3');
  assert.ok(blood.tics >= 1, 'blood tics clamped to >= 1');

  // P_ExplodeMissile: a rocket loses its momentum, switches to its
  // deathstate, clears MF_MISSILE and keeps tics >= 1.
  const rocket = P_SpawnMobj(shooter.x, shooter.y, shooter.z, MT_ROCKET);
  spawned.push(rocket);
  assert.ok(rocket.flags & MF_MISSILE, 'rocket starts as a missile');
  rocket.momx = 123 << 16;
  rocket.momy = -456 << 16;
  rocket.momz = 789 << 16;
  P_ExplodeMissile(rocket);
  assert.equal(rocket.momx, 0, 'momx zeroed');
  assert.equal(rocket.momy, 0, 'momy zeroed');
  assert.equal(rocket.momz, 0, 'momz zeroed');
  assert.equal(
    rocket.state,
    states[mobjinfo[MT_ROCKET].deathstate],
    'switched to the rocket deathstate'
  );
  assert.equal(rocket.flags & MF_MISSILE, 0, 'MF_MISSILE cleared');
  assert.ok(rocket.tics >= 1, 'tics clamped to >= 1');

  for (const mo of spawned) P_RemoveMobj(mo);
});

// --- M13h imports (P_CheckMissileSpawn / P_SpawnMissile / P_SpawnPlayerMissile) ---
import {
  P_CheckMissileSpawn,
  P_SpawnMissile,
  P_SpawnPlayerMissile,
} from '../src/p_mobj.js';
import { FixedMul } from '../src/m_fixed.js';
import { finecosine, finesine } from '../src/gen/tables.js';
import { ANGLETOFINESHIFT } from '../src/tables.js';

// M13h: P_SpawnMissile(source, dest, MT_ROCKET) returns a new MT_ROCKET with
// MF_MISSILE, target = source and momentum along the source -> dest angle;
// P_SpawnPlayerMissile aims via P_AimLineAttack and spawns another MT_ROCKET
// (void return, found by diffing the thinker list); P_CheckMissileSpawn
// jitters/clamps tics, moves the mobj by momentum/2 and explodes it when
// P_TryMove fails. Needs MAP01 (P_TryMove / blockmap), same bootstrap as
// M13f/M13g. The rocket's first step (mom>>1, <= 10 units towards the
// target) is verified open with the wider player mobj at the exact step
// point, so the missiles do not explode on a wall corner mid-test.
test('M13h: P_SpawnMissile/P_SpawnPlayerMissile spawn MT_ROCKET missiles; P_CheckMissileSpawn nudges', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // Thinker-list diff helpers (circular list with sentinel head, as M13g).
  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const newNode = (before) => {
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
      if (!before.has(th)) return th;
    }
    return null;
  };

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;
  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');
  const spawned = [shooter];

  // Find an open point 32-192 units away where a zombieman fits, and verify
  // the rocket's first step towards it is open for the wider player mobj.
  const STEP = 8 * FRACUNIT;
  const RADIUS = 192 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  const openPts = [];
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue;
      if (P_CheckPosition(shooter, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point near the spawn');

  let target = null;
  let aimAngle = 0;
  for (const pt of openPts) {
    const th = P_SpawnMobj(pt.x, pt.y, ONFLOORZ, MT_POSSESSED);
    if (!P_CheckPosition(th, th.x, th.y)) {
      P_RemoveMobj(th);
      continue;
    }
    const an = R_PointToAngle2(shooter.x, shooter.y, th.x, th.y);
    const stepx = FixedMul(mobjinfo[MT_ROCKET].speed, finecosine[an >>> ANGLETOFINESHIFT]) >> 1;
    const stepy = FixedMul(mobjinfo[MT_ROCKET].speed, finesine[an >>> ANGLETOFINESHIFT]) >> 1;
    if (P_CheckPosition(shooter, shooter.x + stepx, shooter.y + stepy)) {
      target = th;
      aimAngle = an;
      break;
    }
    P_RemoveMobj(th);
  }
  assert.ok(target, 'found an open target with a clear first rocket step');

  // P_SpawnMissile: returns the new mobj; MT_ROCKET, MF_MISSILE (no instant
  // explosion), target = source, angle = source -> dest, momentum set.
  const rocket = P_SpawnMissile(shooter, target, MT_ROCKET);
  spawned.push(rocket);
  assert.equal(rocket.type, MT_ROCKET, 'P_SpawnMissile spawned a MT_ROCKET');
  assert.ok(rocket.flags & MF_MISSILE, 'the rocket is a missile (did not explode)');
  assert.equal(rocket.target, shooter, 'target is the source');
  assert.equal(rocket.angle, aimAngle, 'angle points at the dest');
  assert.ok(rocket.momx !== 0 || rocket.momy !== 0, 'momentum is set along the aim angle');

  // P_SpawnPlayerMissile: aims via P_AimLineAttack (the zombieman is in the
  // line of fire) and spawns another MT_ROCKET with target = source.
  shooter.angle = aimAngle;
  const before = nodes();
  P_SpawnPlayerMissile(shooter, MT_ROCKET);
  const rocket2 = newNode(before);
  assert.ok(rocket2, 'P_SpawnPlayerMissile added a thinker');
  spawned.push(rocket2);
  assert.equal(rocket2.type, MT_ROCKET, 'P_SpawnPlayerMissile spawned a MT_ROCKET');
  assert.equal(rocket2.target, shooter, 'target is the source');
  assert.ok(rocket2.flags & MF_MISSILE, 'the player missile is a missile (did not explode)');

  // P_CheckMissileSpawn: tics jittered by P_Random()&3 (clamped >= 1),
  // position moved by momentum/2, no explosion in the open. Real missiles
  // always carry target = source (P_SpawnMissile sets it before the nudge),
  // and PIT_CheckThing lets a missile pass its own originator.
  const nudged = P_SpawnMobj(shooter.x, shooter.y, shooter.z, MT_ROCKET);
  spawned.push(nudged);
  nudged.target = shooter;
  nudged.momx = 2 * FRACUNIT;
  nudged.momy = 0;
  nudged.momz = 0;
  nudged.tics = 30;
  const x0 = nudged.x;
  P_CheckMissileSpawn(nudged);
  assert.equal(nudged.x, x0 + FRACUNIT, 'moved forward by momx>>1');
  assert.ok(nudged.tics >= 27 && nudged.tics <= 30, 'tics jittered and clamped to >= 1');
  assert.ok(nudged.flags & MF_MISSILE, 'open spot -> no explosion');

  S.linetarget = null; // test hygiene: P_AimLineAttack left it set
  for (const mo of spawned) P_RemoveMobj(mo);
});

// --- M13i imports (P_GiveAmmo / P_GiveWeapon / P_GiveBody / P_GiveArmor /
// P_GiveCard / P_GivePower) ---
import {
  P_GiveAmmo,
  P_GiveWeapon,
  P_GiveBody,
  P_GiveArmor,
  P_GiveCard,
  P_GivePower,
  clipammo,
  BONUSADD,
  pw_invulnerability,
  pw_strength,
  pw_invisibility,
  pw_allmap,
  INVULNTICS,
  INVISTICS,
} from '../src/p_inter.js';
import { am_misl, am_cell } from '../src/d_items.js';
import { wp_chaingun } from '../src/p_pspr.js';
import { sk_hard, sk_nightmare } from '../src/tables.js';

// M13i (T13c): on skill 3 (S.gameskill = sk_hard), P_GiveAmmo(player,
// am_clip, 1) adds clipammo[am_clip] = 10 to player.ammo[am_clip] — no
// trainer/nightmare doubling on sk_hard. (The brief writes "MT_CLIP"; the
// second argument of P_GiveAmmo is an ammotype_t, so am_clip is meant.)
// Also covers: the num=0 half-clip path, the maxammo cap and full-ammo
// refusal, the zero -> non-zero weapon auto-switch, the trainer/nightmare
// doubling, the reordered clipammo table (misl 1 / cell 20 per d_items.js
// am_* values), P_GiveWeapon (weaponowned / pendingweapon / 2 clips),
// P_GiveBody (MAXHEALTH clamp), P_GiveArmor (worse armor refused),
// P_GiveCard (cards[] + bonuscount) and P_GivePower (timed powers,
// MF_SHADOW, pw_allmap once-only). No WAD/level setup needed.
test('M13i: give functions — skill-3 clip adds 10; weapon/body/armor/card/power', () => {
  const savedSkill = S.gameskill;
  try {
    // --- T13c: skill 3, one clip load of bullets = +10 ---
    S.gameskill = sk_hard;
    const player = new_player_t();
    player.mo = { health: 0, flags: 0 }; // P_GiveBody / P_GivePower touch mo
    player.maxammo[am_clip] = 200;
    player.maxammo[am_shell] = 50;
    player.maxammo[am_misl] = 50;
    player.maxammo[am_cell] = 300;
    player.ammo[am_clip] = 0;
    player.readyweapon = wp_pistol;

    assert.equal(P_GiveAmmo(player, am_clip, 1), true, 'clip pickup succeeds');
    assert.equal(player.ammo[am_clip], 10, 'skill 3: one clip load adds 10');

    // num = 0 -> half a clip load: clipammo[am_clip]/2 = 5.
    assert.equal(P_GiveAmmo(player, am_clip, 0), true);
    assert.equal(player.ammo[am_clip], 15, 'num=0 adds half a clip (5)');

    // Cap at maxammo.
    player.ammo[am_clip] = 195;
    assert.equal(P_GiveAmmo(player, am_clip, 1), true);
    assert.equal(player.ammo[am_clip], 200, 'capped at maxammo');

    // Full -> refusal.
    assert.equal(P_GiveAmmo(player, am_clip, 1), false, 'full ammo: no pickup');

    // Zero -> non-zero auto-switch: fist + owned chaingun -> chaingun.
    const p2 = new_player_t();
    p2.mo = { health: 0, flags: 0 };
    p2.maxammo[am_clip] = 200;
    p2.readyweapon = wp_fist;
    p2.weaponowned[wp_chaingun] = true;
    assert.equal(P_GiveAmmo(p2, am_clip, 1), true);
    assert.equal(p2.pendingweapon, wp_chaingun, 'fist + chaingun owned -> chaingun');

    // Trainer/nightmare doubling: sk_nightmare doubles the clip load.
    S.gameskill = sk_nightmare;
    const p3 = new_player_t();
    p3.maxammo[am_clip] = 200;
    assert.equal(P_GiveAmmo(p3, am_clip, 1), true);
    assert.equal(p3.ammo[am_clip], 20, 'nightmare: clip load doubled to 20');

    // Reordered clipammo table (d_items.js am_* order): misl 1, cell 20.
    S.gameskill = sk_hard;
    assert.equal(clipammo[am_clip], 10);
    assert.equal(clipammo[am_shell], 4);
    assert.equal(clipammo[am_misl], 1, 'clipammo[am_misl] = 1 (reordered)');
    assert.equal(clipammo[am_cell], 20, 'clipammo[am_cell] = 20 (reordered)');
    const p4 = new_player_t();
    p4.maxammo[am_misl] = 50;
    p4.maxammo[am_cell] = 300;
    assert.equal(P_GiveAmmo(p4, am_misl, 1), true);
    assert.equal(p4.ammo[am_misl], 1, 'one rocket per clip load');
    assert.equal(P_GiveAmmo(p4, am_cell, 1), true);
    assert.equal(p4.ammo[am_cell], 20, '20 cells per clip load');

    // --- P_GiveWeapon: found shotgun -> owned + pending + 2 shell clips ---
    const p5 = new_player_t();
    p5.mo = { health: 0, flags: 0 };
    p5.maxammo[am_shell] = 50;
    p5.ammo[am_shell] = 0;
    p5.readyweapon = wp_pistol;
    assert.equal(P_GiveWeapon(p5, wp_shotgun, false), true, 'found weapon: true');
    assert.equal(p5.weaponowned[wp_shotgun], true, 'shotgun owned');
    assert.equal(p5.pendingweapon, wp_shotgun, 'pendingweapon = shotgun');
    assert.equal(p5.ammo[am_shell], 8, 'found weapon gives 2 clips (8 shells)');
    // Dropped weapon gives 1 clip (4 shells) and no weapon grant.
    const p6 = new_player_t();
    p6.mo = { health: 0, flags: 0 };
    p6.maxammo[am_shell] = 50;
    assert.equal(P_GiveWeapon(p6, wp_shotgun, true), true);
    assert.equal(p6.ammo[am_shell], 4, 'dropped weapon gives 1 clip (4 shells)');
    // Fist has no ammo: gaveweapon alone decides the return.
    const p7 = new_player_t();
    p7.mo = { health: 0, flags: 0 };
    assert.equal(P_GiveWeapon(p7, wp_fist, false), true, 'fist: weapon grant only');
    assert.equal(p7.weaponowned[wp_fist], true);

    // --- P_GiveBody: clamps at MAXHEALTH, mirrors to mo ---
    const p8 = new_player_t();
    p8.mo = { health: 50, flags: 0 };
    p8.health = 50;
    assert.equal(P_GiveBody(p8, 100), true);
    assert.equal(p8.health, 100, 'health clamped at MAXHEALTH');
    assert.equal(p8.mo.health, 100, 'mo.health mirrored');
    assert.equal(P_GiveBody(p8, 10), false, 'full health: no pickup');

    // --- P_GiveArmor: worse armor refused ---
    const p9 = new_player_t();
    p9.mo = { health: 0, flags: 0 };
    assert.equal(P_GiveArmor(p9, 1), true, 'green armor picked up');
    assert.equal(p9.armortype, 1);
    assert.equal(p9.armorpoints, 100);
    assert.equal(P_GiveArmor(p9, 1), false, 'same armor: refused');
    assert.equal(P_GiveArmor(p9, 2), true, 'blue armor upgrades');
    assert.equal(p9.armorpoints, 200);

    // --- P_GiveCard: cards[] + bonuscount, once only ---
    const p10 = new_player_t();
    p10.mo = { health: 0, flags: 0 };
    P_GiveCard(p10, 0);
    assert.equal(p10.cards[0], 1, 'blue card held');
    assert.equal(p10.bonuscount, BONUSADD, 'bonuscount set');
    P_GiveCard(p10, 0); // second time: early return, no crash
    assert.equal(p10.cards[0], 1);

    // --- P_GivePower: timed powers, MF_SHADOW, pw_allmap once-only ---
    const p11 = new_player_t();
    p11.mo = { health: 50, flags: 0 };
    p11.health = 50;
    assert.equal(P_GivePower(p11, pw_invulnerability), true);
    assert.equal(p11.powers[pw_invulnerability], INVULNTICS, 'invulnerability timer');
    assert.equal(P_GivePower(p11, pw_invisibility), true);
    assert.equal(p11.powers[pw_invisibility], INVISTICS, 'invisibility timer');
    assert.ok(p11.mo.flags & MF_SHADOW, 'invisibility sets MF_SHADOW');
    assert.equal(P_GivePower(p11, pw_strength), true);
    assert.equal(p11.health, 100, 'strength gives +100 body (clamped)');
    assert.equal(p11.powers[pw_strength], 1);
    assert.equal(P_GivePower(p11, pw_allmap), true, 'allmap first time');
    assert.equal(p11.powers[pw_allmap], 1);
    assert.equal(P_GivePower(p11, pw_allmap), false, 'allmap second time refused');
  } finally {
    S.gameskill = savedSkill; // test hygiene: restore the shared global
  }
});

// --- M13j imports (P_KillMobj) ---
import { P_KillMobj, P_DamageMobj } from '../src/p_inter.js';
import { MF_CORPSE, MF_DROPPED, MF_DROPOFF, MF_COUNTKILL } from '../src/p_mobj.js';
import { MT_CLIP } from '../src/gen/info.js';
import { players } from '../src/g_game.js';

// M13j: P_KillMobj(null, zombieman) marks the target a corpse (MF_CORPSE,
// MF_DROPOFF; MF_SHOOTABLE cleared), counts the kill against players[0]
// (source is null, single player, the zombieman is MF_COUNTKILL), switches it
// to its death state and drops a MT_CLIP with MF_DROPPED at its feet. Needs
// MAP01 (P_SpawnMobj links into the blockmap), same bootstrap as M13f/g/h;
// the dropped clip is found by diffing the thinker list, since P_KillMobj
// returns void.
test('M13j: P_KillMobj(null, zombieman) sets MF_CORPSE and drops a MT_CLIP', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // The single-player killcount branch increments players[0].killcount; make
  // sure the player_t exists (the test harness does not create it).
  if (!players[0]) players[0] = new_player_t();
  const killcount0 = players[0].killcount;

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;
  const zombieman = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(zombieman, 'spawned a zombieman at player 1 start');
  assert.ok(zombieman.flags & MF_COUNTKILL, 'the zombieman counts as a kill');

  // Thinker-list diff helpers (circular list with sentinel head, as M13g/h).
  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const newNode = (before) => {
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
      if (!before.has(th)) return th;
    }
    return null;
  };

  const before = nodes();
  P_KillMobj(null, zombieman);

  // Corpse flags set; shootable cleared; switched to the death state.
  assert.ok(zombieman.flags & MF_CORPSE, 'target is now a corpse');
  assert.ok(zombieman.flags & MF_DROPOFF, 'corpse can be dropped off');
  assert.equal(zombieman.flags & MF_SHOOTABLE, 0, 'no longer shootable');
  assert.equal(
    zombieman.state,
    states[zombieman.info.deathstate],
    'switched to the death state'
  );

  // Single-player monster death counted against players[0].
  assert.equal(players[0].killcount, killcount0 + 1, 'monster death counted');

  // A MT_CLIP dropped at the target's feet, flagged MF_DROPPED.
  const clip = newNode(before);
  assert.ok(clip, 'P_KillMobj dropped a pickup');
  assert.equal(clip.type, MT_CLIP, 'the zombieman drops a clip');
  assert.ok(clip.flags & MF_DROPPED, 'the dropped clip is MF_DROPPED');

  P_RemoveMobj(clip);
  P_RemoveMobj(zombieman);
});

// --- M13k (P_DamageMobj): MF_SHOOTABLE already imported above (M13f block) ---

// M13k: P_DamageMobj(target, inflictor, source, 1000) on a mobj with health
// < 1000 (a zombieman, 20 hp) drives health to <= 0 and calls P_KillMobj, so
// the target ends up a corpse (MF_CORPSE, MF_SHOOTABLE cleared) in its gib
// (xdeath) state, since 1000 damage overshoots -spawnhealth.
// Same MAP01 bootstrap as M13j (P_KillMobj -> P_SpawnMobj links into the
// blockmap and the dropped clip needs a level).
test('M13k: P_DamageMobj(zombieman, null, null, 1000) kills it via P_KillMobj (MF_CORPSE)', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  if (!players[0]) players[0] = new_player_t();

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;
  const zombieman = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  assert.ok(zombieman, 'spawned a zombieman at player 1 start');
  assert.ok(zombieman.flags & MF_SHOOTABLE, 'the zombieman is shootable');
  assert.ok(zombieman.health < 1000, 'the zombieman has less than 1000 health');

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const newNode = (before) => {
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
      if (!before.has(th)) return th;
    }
    return null;
  };

  const before = nodes();
  P_DamageMobj(zombieman, null, null, 1000);

  // 1000 damage on a 20 hp zombieman: health driven to <= 0, P_KillMobj ran.
  assert.ok(zombieman.health <= 0, 'health driven to zero or below');
  assert.ok(zombieman.flags & MF_CORPSE, 'target is now a corpse (P_KillMobj ran)');
  assert.equal(zombieman.flags & MF_SHOOTABLE, 0, 'no longer shootable');
  // 1000 damage leaves health -980 < -spawnhealth (-20), so P_KillMobj takes
  // the gib branch and switches to the zombieman's xdeathstate (POSS frame
  // 12), not the normal deathstate — faithful to p_inter.c 735-739.
  assert.equal(
    zombieman.state,
    states[zombieman.info.xdeathstate],
    'switched to the gib (xdeath) state'
  );

  // P_KillMobj dropped the zombieman's clip (found by thinker-list diff).
  const clip = newNode(before);
  assert.ok(clip, 'P_DamageMobj -> P_KillMobj dropped a pickup');
  assert.equal(clip.type, MT_CLIP, 'the dropped pickup is a clip');

  P_RemoveMobj(clip);
  P_RemoveMobj(zombieman);
});

// --- M13l (P_LineAttack) ---

// M13l: P_LineAttack(shooter, angle, distance, slope, damage) raycasts and
// PTR_ShootTraverse damages the first shootable thing in the line. Same MAP01
// bootstrap / open-point scan as M13f: spawn a player mobj at the player 1
// start, spawn a MT_POSSESSED at the nearest open point where it fits, aim at
// it with P_AimLineAttack to get the real hitscan slope, then fire P_LineAttack
// with 10 damage (the zombieman has 20 hp): health drops by exactly 10 and the
// target survives. P_SpawnBlood also runs (a MT_BLOOD mobj appears in the
// thinker list).
test('M13l: P_LineAttack at a nearby zombieman reduces its health', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');

  // Same open-point scan as the M13f test.
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 192 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue;
      if (P_CheckPosition(shooter, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point near the spawn');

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
  assert.ok(target.flags & MF_SHOOTABLE, 'the zombieman is shootable');

  // Aim at it to get the hitscan slope (the real game does this in
  // P_BulletSlope), then fire the line attack with 10 damage.
  const angle = R_PointToAngle2(shooter.x, shooter.y, target.x, target.y);
  const slope = P_AimLineAttack(shooter, angle, 256 * FRACUNIT);
  assert.notEqual(slope, 0, 'the zombieman is aimable');

  const health0 = target.health;
  assert.equal(health0, 20, 'the zombieman starts with 20 hp');

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };

  const before = nodes();
  P_LineAttack(shooter, angle, 256 * FRACUNIT, slope, 10);

  // PTR_ShootTraverse hit the thing: P_DamageMobj ran, health dropped by 10.
  assert.equal(target.health, health0 - 10, 'health reduced by the line-attack damage');
  assert.equal(target.flags & MF_CORPSE, 0, 'the 10 hp zombieman survives');

  // P_SpawnBlood ran for the non-MF_NOBLOOD target: a new mobj (the blood
  // spot) appeared in the thinker list.
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  assert.ok(fresh.length > 0, 'P_SpawnBlood spawned a blood spot');

  // Hygiene: remove everything this test spawned.
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(target);
  P_RemoveMobj(shooter);
  S.linetarget = null;
});

// --- M13n (T13a: A_FirePistol) ---

// M13n / T13a: A_FirePistol (p_pspr.c 646-662) is the pistol fire action.
// With readyweapon=wp_pistol and ammo[am_clip]=50 it spends one clip and runs
// the hitscan: P_BulletSlope aims at whatever the player mobj faces (sets
// S.linetarget via P_AimLineAttack), then P_GunShot fires P_LineAttack along
// mo->angle over MISSILERANGE. Same MAP01 bootstrap / open-point scan as
// M13f/M13l: spawn a player mobj at the player 1 start, point it at a
// MT_POSSESSED, wrap it in a player_t and call A_FirePistol. The zombieman
// takes P_GunShot's random 5/10/15 damage (< 20 hp, so it survives), proving
// the line attack happened. Note: the pistol flashstate S_PISTOLFLASH's
// A_Light1 action is not registered until M13o, so P_SetPsprite logs the usual
// "unknown state action" warning and skips it — harmless here.
test('M13n/T13a: A_FirePistol fires the pistol and spends one clip', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');

  // Same open-point scan as M13f/M13l: find a spot where a zombieman fits.
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 192 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue;
      if (P_CheckPosition(shooter, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point near the spawn');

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

  const health0 = target.health;
  assert.equal(health0, 20, 'the zombieman starts with 20 hp');

  // Point the player mobj straight at the zombieman so P_BulletSlope's
  // P_AimLineAttack finds it on the first try.
  shooter.angle = R_PointToAngle2(shooter.x, shooter.y, target.x, target.y);

  const player = new_player_t();
  player.mo = shooter;
  player.readyweapon = wp_pistol;
  player.pendingweapon = wp_nochange;
  player.health = 100;
  player.ammo[am_clip] = 50;

  const before = new Set();
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) before.add(th);

  A_FirePistol(player, player.psprites[ps_flash]);

  // The clip was spent.
  assert.equal(player.ammo[am_clip], 49, 'ammo[am_clip] dropped by 1');

  // The hitscan ran: P_GunShot's P_LineAttack hit the zombieman for
  // 5*(P_Random()%3+1) = 5/10/15 damage (< 20 hp, so it survives).
  assert.ok(target.health < health0, 'the line attack damaged the zombieman');
  assert.ok(target.health > 0, 'the 5-15 damage did not kill the 20 hp zombieman');

  // Hygiene: remove everything this test spawned (blood spot / puff from the
  // hitscan, the zombieman, the player mobj) and reset S.linetarget.
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(target);
  P_RemoveMobj(shooter);
  S.linetarget = null;
});

// --- M13m (P_RadiusAttack) ---

// M13m: P_RadiusAttack(spot, source, damage) iterates the blockmap blocks
// around spot and damages every shootable thing whose Chebyshev distance
// (minus its radius) is below `damage` and that has line of sight to spot
// (PIT_RadiusAttack -> P_CheckSight -> P_DamageMobj). Same MAP01 bootstrap /
// open-point scan as M13f/M13l: spawn a player mobj at the player 1 start as
// the bomb origin, spawn a MT_POSSESSED at the nearest open point inside the
// 128-unit radius, then P_RadiusAttack(origin, null, 128). The zombieman has
// 20 hp and takes 128-dist >= 96 damage, so it dies (MF_CORPSE). Note:
// P_CheckSight is still the M13m stub (returns true) until M14 ports
// p_sight.c; the damage path itself is the real p_inter.js P_DamageMobj.
test('M13m: P_RadiusAttack damages a zombieman within the radius', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // MAP01 player 1 start: the bomb origin.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const origin = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(origin, 'spawned a player mobj at player 1 start');

  // Same open-point scan as M13f/M13l, but keep only points inside the
  // 128-unit radius so the target is definitely in range.
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 128 * FRACUNIT;
  const MIN_D2 = (32 * FRACUNIT) * (32 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue;
      if (P_CheckPosition(origin, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point within 128 units');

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
  assert.ok(target.flags & MF_SHOOTABLE, 'the zombieman is shootable');

  const health0 = target.health;
  assert.equal(health0, 20, 'the zombieman starts with 20 hp');

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };

  const before = nodes();
  P_RadiusAttack(origin, null, 128);

  // PIT_RadiusAttack hit the thing: P_DamageMobj ran. 128 - dist >= 96 >
  // 20 hp, so the zombieman is dead (P_KillMobj set MF_CORPSE).
  assert.ok(target.health < health0, 'the zombieman took radius damage');
  assert.ok(target.flags & MF_CORPSE, 'the 20 hp zombieman died from the blast');

  // Hygiene: remove everything this test spawned (blood spot, dropped clip,
  // target, origin) — same fresh-node diff as M13l, so leftover thinkers from
  // earlier tests are left alone.
  const fresh = [];
  for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
    if (!before.has(th)) fresh.push(th);
  }
  for (const th of fresh) P_RemoveMobj(th);
  P_RemoveMobj(target);
  P_RemoveMobj(origin);
});

// --- M13o (melee, missile, BFG and light actions) ---

// MT_ROCKET is already imported by the M13g block above.
import {
  MT_BFG,
  MT_PLASMA,
  MT_EXTRABFG,
} from '../src/gen/info.js';
import { wp_missile, wp_bfg, wp_plasma } from '../src/p_pspr.js';

// M13o: A_Punch, A_Saw, A_FireMissile, A_FireBFG, A_FirePlasma, A_Light0/1/2,
// A_BFGSpray and A_BFGsound are registered in ACTIONS (p_pspr.c 467-589,
// 761-823). Functional checks on the MAP01 bootstrap: A_FireMissile spends
// one rocket (am_misl) and spawns a MT_ROCKET; A_FireBFG spends BFGCELLS and spawns a
// MT_BFG; A_FirePlasma spends one cell, sets the flash psprite to
// flashstate+(P_Random()&1) and spawns a MT_PLASMA; A_Light1/A_Light0 set
// player.extralight; A_Punch's MELEERANGE hitscan damages a zombieman;
// A_BFGSpray (the only acp1 action here) spawns MT_EXTRABFG explosions and
// damages the aimed-at target.
test('M13o: melee/missile/BFG/light actions registered and functional', () => {
  // Registration: all ten M13o actions exist in the shared ACTIONS map.
  assert.equal(typeof ACTIONS.A_Punch, 'function');
  assert.equal(typeof ACTIONS.A_Saw, 'function');
  assert.equal(typeof ACTIONS.A_FireMissile, 'function');
  assert.equal(typeof ACTIONS.A_FireBFG, 'function');
  assert.equal(typeof ACTIONS.A_FirePlasma, 'function');
  assert.equal(typeof ACTIONS.A_Light0, 'function');
  assert.equal(typeof ACTIONS.A_Light1, 'function');
  assert.equal(typeof ACTIONS.A_Light2, 'function');
  assert.equal(typeof ACTIONS.A_BFGSpray, 'function');
  assert.equal(typeof ACTIONS.A_BFGsound, 'function');

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  W_InitFile(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  // MAP01 player 1 start.
  const SPAWN_X = (-192 << 16) | 0;
  const SPAWN_Y = (-192 << 16) | 0;

  const nodes = () => {
    const s = new Set();
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) s.add(th);
    return s;
  };
  const diff = (before) => {
    const out = [];
    for (let th = thinkerlist.head.next; th !== thinkerlist.head; th = th.next) {
      if (!before.has(th)) out.push(th);
    }
    return out;
  };
  // Everything spawned from here on belongs to this test.
  const startNodes = nodes();

  const shooter = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_PLAYER);
  assert.ok(shooter, 'spawned a player mobj at player 1 start');

  // Same open-point scan as M13f/M13l/M13n, but within MELEERANGE (64 units)
  // so A_Punch can reach the zombieman.
  const openPts = [];
  const STEP = 8 * FRACUNIT;
  const RADIUS = 64 * FRACUNIT;
  const MIN_D2 = (24 * FRACUNIT) * (24 * FRACUNIT);
  for (let dx = -RADIUS; dx <= RADIUS; dx += STEP) {
    for (let dy = -RADIUS; dy <= RADIUS; dy += STEP) {
      const px = SPAWN_X + dx;
      const py = SPAWN_Y + dy;
      if (px === SPAWN_X && py === SPAWN_Y) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 < MIN_D2) continue;
      if (P_CheckPosition(shooter, px, py)) openPts.push({ x: px, y: py, d2 });
    }
  }
  openPts.sort((a, b) => a.d2 - b.d2);
  assert.ok(openPts.length > 0, 'scan found an open point within MELEERANGE');

  const player = new_player_t();
  player.mo = shooter;
  player.pendingweapon = wp_nochange;
  player.health = 100;

  // A_FireMissile: spend one rocket (weaponinfo[wp_missile].ammo is am_misl,
  // not am_cell), spawn a MT_ROCKET.
  player.readyweapon = wp_missile;
  player.ammo[am_misl] = 10;
  let before = nodes();
  ACTIONS.A_FireMissile(player, player.psprites[ps_weapon]);
  assert.equal(player.ammo[am_misl], 9, 'A_FireMissile spent one rocket');
  let fresh = diff(before);
  assert.ok(
    fresh.some((th) => th.type === MT_ROCKET),
    'A_FireMissile spawned a MT_ROCKET'
  );
  for (const th of fresh) P_RemoveMobj(th);

  // A_FireBFG: spend BFGCELLS (40), spawn a MT_BFG.
  player.readyweapon = wp_bfg;
  player.ammo[am_cell] = 100;
  before = nodes();
  ACTIONS.A_FireBFG(player, player.psprites[ps_weapon]);
  assert.equal(player.ammo[am_cell], 60, 'A_FireBFG spent 40 cells');
  fresh = diff(before);
  assert.ok(
    fresh.some((th) => th.type === MT_BFG),
    'A_FireBFG spawned a MT_BFG'
  );
  for (const th of fresh) P_RemoveMobj(th);

  // A_FirePlasma: spend one cell, set the flash psprite to
  // flashstate+(P_Random()&1), spawn a MT_PLASMA.
  player.readyweapon = wp_plasma;
  player.ammo[am_cell] = 50;
  before = nodes();
  ACTIONS.A_FirePlasma(player, player.psprites[ps_weapon]);
  assert.equal(player.ammo[am_cell], 49, 'A_FirePlasma spent one cell');
  const fs = weaponinfo[wp_plasma].flashstate;
  assert.ok(
    player.psprites[ps_flash].state === states[fs] ||
      player.psprites[ps_flash].state === states[fs + 1],
    'A_FirePlasma set the flash psprite to flashstate or flashstate+1'
  );
  fresh = diff(before);
  assert.ok(
    fresh.some((th) => th.type === MT_PLASMA),
    'A_FirePlasma spawned a MT_PLASMA'
  );
  for (const th of fresh) P_RemoveMobj(th);

  // A_Light1 / A_Light0: extralight on the player_t.
  ACTIONS.A_Light1(player, player.psprites[ps_weapon]);
  assert.equal(player.extralight, 1, 'A_Light1 set extralight to 1');
  ACTIONS.A_Light0(player, player.psprites[ps_weapon]);
  assert.equal(player.extralight, 0, 'A_Light0 cleared extralight');

  // A_Punch: MELEERANGE hitscan for (P_Random()%10+1)<<1 = 2-20 damage
  // against the 20 hp zombieman — health always drops.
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
  shooter.angle = R_PointToAngle2(shooter.x, shooter.y, target.x, target.y);
  const health0 = target.health;
  assert.equal(health0, 20, 'the zombieman starts with 20 hp');
  ACTIONS.A_Punch(player, player.psprites[ps_weapon]);
  assert.ok(target.health < health0, 'A_Punch damaged the zombieman');
  // Remove the (possibly dead) punch target so it cannot block the
  // A_BFGSpray ray below.
  P_RemoveMobj(target);

  // A_BFGSpray (acp1): the BFG missile's spawn state action. Spawn a
  // MT_BFG mobj aimed at a fresh zombieman with target = the player mobj,
  // run the spray: it spawns MT_EXTRABFG explosions on the aimed-at things
  // and deals 15*(P_Random()&7+1) = 15-120 damage (>= 15, so the 20 hp
  // zombieman always takes damage).
  let target2 = null;
  for (const pt of openPts) {
    const th = P_SpawnMobj(pt.x, pt.y, ONFLOORZ, MT_POSSESSED);
    if (P_CheckPosition(th, th.x, th.y)) {
      target2 = th;
      break;
    }
    P_RemoveMobj(th);
  }
  assert.ok(target2, 'found an open point for the BFG target');
  const bfg = P_SpawnMobj(shooter.x, shooter.y, ONFLOORZ, MT_BFG);
  bfg.target = shooter;
  bfg.angle = R_PointToAngle2(shooter.x, shooter.y, target2.x, target2.y);
  before = nodes();
  ACTIONS.A_BFGSpray(bfg);
  fresh = diff(before);
  assert.ok(
    fresh.some((th) => th.type === MT_EXTRABFG),
    'A_BFGSpray spawned a MT_EXTRABFG explosion'
  );
  assert.ok(target2.health < 20, 'A_BFGSpray damaged the zombieman');

  // Hygiene: remove everything this test spawned (missiles, blood spots,
  // puffs, MT_EXTRABFG explosions, dropped clips, targets, the BFG mobj,
  // the player mobj) and reset S.linetarget.
  for (const th of diff(startNodes)) P_RemoveMobj(th);
  S.linetarget = null;
});

// --- M13p (P_TouchSpecialThing, first half: p_inter.c 333-500) ---
import { P_TouchSpecialThing } from '../src/p_inter.js';
import { SPR_STIM, SPR_ARM1 } from '../src/gen/info.js';

// M13p: P_TouchSpecialThing (p_inter.c 339-...) first half.
//
// NOTE on the brief's suggested test: the M13p brief says "P_TouchSpecialThing
// on a MT_CLIP mobj adds ammo to the player (the clip case is in this first
// half)". That is not true — SPR_CLIP is at p_inter.c line 533, inside M13q's
// range (501-661), NOT M13p's range (333-500). The first half (333-500)
// covers armor, bonus items, soul/mega armor, the six cards, stimpack,
// medikit, invulnerability and berserk. This test therefore exercises cases
// that ARE in the first half: SPR_STIM (heal) and SPR_ARM1 (armor), plus the
// dead-toucher and out-of-reach guards. M13q must add the SPR_CLIP/ammo test.
test('M13p: P_TouchSpecialThing first half — stim/armor pickups and guards', () => {
  const player = new_player_t();
  player.health = 50;
  // The toucher is the player mobj. P_GiveBody mirrors health onto mo.health;
  // the delta-z and dead-toucher guards read mo.z / mo.height / mo.health;
  // `player = toucher->player` reads mo.player.
  player.mo = { health: 50, z: 0, height: 56 * FRACUNIT, player: null };
  player.mo.player = player;

  // M13q-fix: the special mobj literals carry MF_NOSECTOR|MF_NOBLOCKMAP so
  // the M13q tail (P_RemoveMobj -> P_UnsetThingPosition) can unlink a picked-up
  // item without a real subsector/blockmap placement (the literals have no
  // subsector; P_RemoveMobj skips the respawn queue because MF_SPECIAL is off).
  // SPR_STIM: P_GiveBody(player, 10) -> 50 + 10 = 60, message set.
  P_TouchSpecialThing({ z: 0, sprite: SPR_STIM, flags: MF_NOSECTOR | MF_NOBLOCKMAP }, player.mo);
  assert.equal(player.health, 60, 'SPR_STIM healed 10');
  assert.equal(player.message, 'Picked up a stimpack.', 'stimpack message');
  assert.equal(player.mo.health, 60, 'mo.health mirrored');

  // SPR_ARM1: P_GiveArmor(player, 1) -> armorpoints 100, armortype 1.
  P_TouchSpecialThing(
    { z: 0, sprite: SPR_ARM1, flags: MF_NOSECTOR | MF_NOBLOCKMAP },
    player.mo
  );
  assert.equal(player.armorpoints, 100, 'SPR_ARM1 gave 100 armor points');
  assert.equal(player.armortype, 1, 'armortype set to green armor');
  assert.equal(player.message, 'Picked up the armor.', 'armor message');

  // Dead toucher (a sliding player corpse): no pickup happens.
  player.mo.health = 0;
  const healthBefore = player.health;
  P_TouchSpecialThing({ z: 0, sprite: SPR_STIM, flags: MF_NOSECTOR | MF_NOBLOCKMAP }, player.mo);
  assert.equal(player.health, healthBefore, 'dead toucher picks up nothing');
  player.mo.health = 50; // restore for the next guard

  // Out of reach: special far above the toucher (delta > toucher.height).
  P_TouchSpecialThing(
    { z: 100 * FRACUNIT, sprite: SPR_STIM, flags: MF_NOSECTOR | MF_NOBLOCKMAP },
    player.mo
  );
  assert.equal(player.health, healthBefore, 'out-of-reach stimpack ignored');
});

// --- M13q (P_TouchSpecialThing second half: p_inter.c 501-661) ---
import { SPR_CLIP } from '../src/gen/info.js';

// M13q: the second half of P_TouchSpecialThing. The M13p note above requires
// an SPR_CLIP/ammo test here; the M13q-fix brief also asks for the MT_ARMOR
// armorpoints check. Special literals carry MF_NOSECTOR|MF_NOBLOCKMAP so the
// M13q tail (P_RemoveMobj -> P_UnsetThingPosition) can unlink a picked-up item
// without real subsector/blockmap placement; MF_DROPPED (0x20000) and
// MF_COUNTITEM (0x800000) are NOT set, so the clip takes the full-clip path
// and itemcount stays 0.
test('M13q: P_TouchSpecialThing second half — armor and clip pickups', () => {
  const savedSkill = S.gameskill;
  try {
    S.gameskill = sk_hard; // skill 3: one clip load = 10 bullets
    const player = new_player_t();
    player.health = 50;
    player.maxammo[am_clip] = 200;
    player.mo = { health: 50, z: 0, height: 56 * FRACUNIT, player: null };
    player.mo.player = player;

    // MT_ARMOR (SPR_ARM1): P_GiveArmor(player, 1) -> 100 armor points, type 1.
    P_TouchSpecialThing(
      { z: 0, sprite: SPR_ARM1, flags: MF_NOSECTOR | MF_NOBLOCKMAP },
      player.mo
    );
    assert.equal(player.armorpoints, 100, 'SPR_ARM1 gave 100 armor points');
    assert.equal(player.armortype, 1, 'armortype set to green armor');

    // SPR_CLIP: P_GiveAmmo(player, am_clip, 1) -> +10 bullets on skill 3.
    const before = player.ammo[am_clip];
    P_TouchSpecialThing(
      { z: 0, sprite: SPR_CLIP, flags: MF_NOSECTOR | MF_NOBLOCKMAP },
      player.mo
    );
    assert.equal(player.ammo[am_clip], before + 10, 'SPR_CLIP added 10 bullets');
    assert.equal(player.message, 'Picked up a clip.', 'clip message');
    assert.equal(player.itemcount, 0, 'MF_COUNTITEM not set: itemcount unchanged');
  } finally {
    S.gameskill = savedSkill; // test hygiene: restore the shared global
  }
});