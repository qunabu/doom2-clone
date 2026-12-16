// M10a: p_mobj.test.mjs
// Loads MAP01 like p_display.test.mjs, then verifies (brief/13-M10-SMALL.md,
// task M10a):
// - P_SpawnMobj at a fixed x/y/z returns a mobj with the right type/info;
// - P_SetMobjState(mo, spawnstate) sets mo.state;
// - P_RemoveMobj removes it from the sector thinglist and the thinkers.
// Extra: the S_NULL path of P_SetMobjState and the item-respawn-queue branch
// of P_RemoveMobj.
// M10b (brief/13-M10-SMALL.md, task M10b) adds the thinker tests at the end:
// P_AddThinker + P_RunThinkers calls the function once, and P_RemoveThinker
// during iteration is safe (lazy removal).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel, mapthings, sectors } from '../src/p_setup.js';
import {
  P_SpawnMobj,
  P_RemoveMobj,
  P_SetMobjState,
  new_mobj_t,
  ONFLOORZ,
  ONCEILINGZ,
  MF_SPECIAL,
  // M10e: movement + thinker
  P_XYMovement,
  P_ZMovement,
  P_MobjThinker,
  // M10f: player + mapthing spawn
  P_SpawnMapThing,
  P_SpawnPlayer,
  new_player_t,
  PST_LIVE,
  VIEWHEIGHT,
} from '../src/p_mobj.js';
// M10f: players[] (g_game.js).
import { players } from '../src/g_game.js';
// M10e: P_CheckPosition is used to probe an open destination near the spawn
// (same approach as p_map.test.mjs).
import { P_CheckPosition } from '../src/p_map.js';
import { FRACUNIT } from '../src/m_fixed.js';
// M10b: thinker list + per-tic dispatch (p_tick.js).
import {
  thinkerlist,
  P_AddThinker,
  P_RemoveThinker,
  P_RunThinkers,
} from '../src/p_tick.js';
import { mobjinfo, states, MT_POSSESSED, MT_PLAYER, S_NULL } from '../src/gen/info.js';
import { S } from '../src/doomstat.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

// MAP01 player 1 start (map01-facts.json): x = -192, y = -192 map units.
const SPAWN_X = (-192 << 16) | 0;
const SPAWN_Y = (-192 << 16) | 0;

function inThingList(sector, mo) {
  for (let m = sector.thinglist; m; m = m.snext) if (m === mo) return true;
  return false;
}

function inThinkers(mo) {
  for (let t = thinkerlist.head.next; t !== thinkerlist.head; t = t.next) {
    // M10b: removal is lazy (p_tick.c 80-91) — P_RemoveThinker only marks the
    // thinker (function = -1) and it stays linked until the next P_RunThinkers
    // unlinks it. A -1-marked thinker counts as removed here.
    if (t === mo) return t.function !== -1;
  }
  return false;
}

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
});

test('new_mobj_t() zero-initializes every mobj_t field', () => {
  const mo = new_mobj_t();
  assert.equal(mo.x, 0);
  assert.equal(mo.y, 0);
  assert.equal(mo.z, 0);
  assert.equal(mo.angle, 0);
  assert.equal(mo.tics, 0);
  assert.equal(mo.state, null);
  assert.equal(mo.info, null);
  assert.equal(mo.subsector, null);
  assert.deepEqual(mo.spawnpoint, { x: 0, y: 0, angle: 0, type: 0, options: 0 });
});

test('P_SpawnMobj at a fixed x/y/z returns a mobj with the right type/info', () => {
  const info = mobjinfo[MT_POSSESSED];
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);

  assert.equal(mo.type, MT_POSSESSED);
  assert.equal(mo.info, info);
  assert.equal(mo.x, SPAWN_X);
  assert.equal(mo.y, SPAWN_Y);
  assert.equal(mo.radius, info.radius);
  assert.equal(mo.height, info.height);
  assert.equal(mo.flags, info.flags);
  assert.equal(mo.health, info.spawnhealth);
  assert.equal(mo.reactiontime, info.reactiontime); // gameskill != sk_nightmare
  assert.ok(mo.lastlook >= 0 && mo.lastlook < 4);

  // state fields come from states[info.spawnstate] without calling actions
  const st = states[info.spawnstate];
  assert.equal(mo.state, st);
  assert.equal(mo.tics, st.tics);
  assert.equal(mo.sprite, st.sprite);
  assert.equal(mo.frame, st.frame);

  // ONFLOORZ -> z = floorz; subsector/thinglist/thinker links are set
  assert.ok(mo.subsector, 'subsector set');
  assert.equal(mo.z, mo.floorz);
  assert.equal(mo.ceilingz, mo.subsector.sector.ceilingheight);
  assert.ok(inThingList(mo.subsector.sector, mo), 'linked into sector thinglist');
  assert.ok(inThinkers(mo), 'linked into thinkers');

  P_RemoveMobj(mo);
});

test('P_SetMobjState(mo, spawnstate) sets mo.state', () => {
  const info = mobjinfo[MT_POSSESSED];
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);

  // move to a state whose action is a STRING ("A_Look") — must not crash
  P_SetMobjState(mo, info.seestate);
  assert.equal(mo.state, states[info.seestate]);

  // now set the spawnstate explicitly
  const ok = P_SetMobjState(mo, info.spawnstate);
  assert.equal(ok, true);
  assert.equal(mo.state, states[info.spawnstate]);
  assert.equal(mo.tics, states[info.spawnstate].tics);
  assert.equal(mo.sprite, states[info.spawnstate].sprite);
  assert.equal(mo.frame, states[info.spawnstate].frame);

  P_RemoveMobj(mo);
});

test('P_SetMobjState(mo, S_NULL) removes the mobj and returns false', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const sector = mo.subsector.sector;

  assert.equal(P_SetMobjState(mo, S_NULL), false);
  assert.equal(mo.state, null);
  assert.ok(!inThingList(sector, mo), 'gone from sector thinglist');
  assert.ok(!inThinkers(mo), 'gone from thinkers');
});

test('P_RemoveMobj removes the mobj from the sector thinglist and the thinkers', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const sector = mo.subsector.sector;

  assert.ok(inThingList(sector, mo));
  assert.ok(inThinkers(mo));

  P_RemoveMobj(mo);

  assert.ok(!inThingList(sector, mo), 'gone from sector thinglist');
  assert.ok(!inThinkers(mo), 'gone from thinkers');
  assert.equal(mo.snext, null);
  assert.equal(mo.sprev, null);
});

test('P_RemoveMobj enqueues special items in the respawn queue', () => {
  // clip: doomednum 2008, flags == MF_SPECIAL (gen/info.js)
  const clipType = mobjinfo.findIndex((m) => m.doomednum === 2008);
  assert.ok(clipType > 0, 'clip mobjinfo entry exists');
  assert.equal(mobjinfo[clipType].flags & MF_SPECIAL, MF_SPECIAL);

  const headBefore = S.iquehead;
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, clipType);
  mo.spawnpoint = { x: -192, y: -192, angle: 0, type: 2008, options: 0 };

  P_RemoveMobj(mo);

  assert.equal(S.iquehead, (headBefore + 1) & 127, 'iquehead advanced');
  assert.deepEqual(S.itemrespawnque[headBefore], mo.spawnpoint);
  assert.equal(S.itemrespawntime[headBefore], S.leveltime);
});

test('P_SpawnMobj with ONCEILINGZ hangs the mobj from the ceiling', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONCEILINGZ, MT_POSSESSED);
  assert.equal(mo.z, (mo.ceilingz - mo.height) | 0);
  P_RemoveMobj(mo);
});

// ---------------------------------------------------------------------------
// M10b: thinkers (p_tick.js). thinker_t is { prev, next, function }; the mobj
// object is its own thinker node, but P_AddThinker/P_RunThinkers work on any
// object with those fields, so these use plain thinker objects.
// ---------------------------------------------------------------------------

test('P_AddThinker then P_RunThinkers calls the thinker function once', () => {
  let calls = 0;
  let received = null;
  const t = {
    prev: null,
    next: null,
    function: (th) => {
      calls++;
      received = th;
    },
  };

  P_AddThinker(t);
  P_RunThinkers();

  assert.equal(calls, 1, 'function called exactly once');
  assert.equal(received, t, 'function received the thinker itself (C passes currentthinker)');
  // P_RunThinkers does not remove a live thinker; it stays linked.
  assert.ok(inThinkers(t), 'thinker still in list after running');

  // Lazy removal: P_RemoveThinker marks it, the next P_RunThinkers unlinks it
  // without calling it again.
  P_RemoveThinker(t);
  assert.equal(t.function, -1, 'P_RemoveThinker set function = -1 (the nop)');
  P_RunThinkers();
  assert.equal(calls, 1, 'not called again after removal');
  assert.ok(!inThinkers(t), 'unlinked by P_RunThinkers');
});

test('P_RemoveThinker during P_RunThinkers iteration is safe', () => {
  // (a) Removing a thinker that comes LATER in the list: it is unlinked
  //     without ever running.
  const ran = [];
  const b = { prev: null, next: null, function: () => ran.push('b') };
  const a = {
    prev: null,
    next: null,
    function: () => {
      ran.push('a');
      P_RemoveThinker(b);
    },
  };
  P_AddThinker(a);
  P_AddThinker(b); // C appends at the end: head -> a -> b -> head
  P_RunThinkers();
  assert.deepEqual(ran, ['a'], 'b was removed before its turn and never ran');
  assert.equal(b.function, -1, 'P_RemoveThinker set function = -1');
  assert.ok(!inThinkers(b), 'P_RunThinkers unlinked b');

  // (b) Removing the thinker that is CURRENTLY running: no crash; it stays
  //     linked but marked, and the next P_RunThinkers unlinks it.
  let cCalls = 0;
  const c = {
    prev: null,
    next: null,
    function: () => {
      cCalls++;
      P_RemoveThinker(c);
    },
  };
  P_RemoveThinker(a); // a is still linked from (a); mark it so it will not run
  P_AddThinker(c); // head -> a(-1) -> c -> head
  P_RunThinkers(); // unlinks a; runs c, which removes itself
  assert.equal(cCalls, 1, 'c ran exactly once');
  assert.equal(c.function, -1, 'c marked itself removed');
  P_RunThinkers(); // flush: c is -1, so it is unlinked without running
  assert.equal(cCalls, 1, 'c not called again after removal');
  assert.ok(!inThinkers(c), 'c unlinked');
});

// ---------------------------------------------------------------------------
// M10e: movement (p_mobj.c P_XYMovement / P_ZMovement / P_MobjThinker)
// ---------------------------------------------------------------------------

test('P_XYMovement + P_ZMovement move a mobj with momentum', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const x0 = mo.x;
  const y0 = mo.y;

  // Find an open destination within MAXMOVE/2 (15 map units) so that
  // P_XYMovement takes the direct (non-halving) branch and P_TryMove moves
  // the mobj exactly to the target (same probe approach as p_map.test.mjs).
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  let target = null;
  for (const [dx, dy] of DIRS) {
    const tx = x0 + dx * 10 * FRACUNIT;
    const ty = y0 + dy * 10 * FRACUNIT;
    if (P_CheckPosition(mo, tx, ty)) {
      target = { tx, ty };
      break;
    }
  }
  assert.ok(target, 'an open direction exists near the player 1 start');

  mo.momx = target.tx - x0;
  mo.momy = target.ty - y0;
  P_XYMovement(mo);
  P_ZMovement(mo);

  assert.equal(mo.x, target.tx, 'x moved to the open destination');
  assert.equal(mo.y, target.ty, 'y moved to the open destination');
  P_RemoveMobj(mo);
});

test('P_MobjThinker on a mobj in a looping state advances its state', () => {
  const mo = P_SpawnMobj(SPAWN_X, SPAWN_Y, ONFLOORZ, MT_POSSESSED);
  const startIdx = states.indexOf(mo.state);
  assert.ok(startIdx > 0, 'spawn state is in the states array');

  // Force one tic so the next P_MobjThinker cycles the state (the zombieman
  // stand/run states loop; nextstate is never S_NULL here).
  mo.tics = 1;
  P_MobjThinker(mo);

  assert.notEqual(mo.state, states[startIdx], 'state advanced');
  // Expected successor: nextstate, skipping zero-tic states exactly like
  // P_SetMobjState's do-while.
  let expected = states[startIdx].nextstate;
  while (expected !== S_NULL && states[expected].tics === 0) {
    expected = states[expected].nextstate;
  }
  assert.ok(expected !== S_NULL, 'the looping state chain does not hit S_NULL');
  assert.equal(mo.state, states[expected], 'state is the nextstate successor');

  // A second cycle advances again (the chain loops).
  const secondIdx = states.indexOf(mo.state);
  mo.tics = 1;
  P_MobjThinker(mo);
  assert.notEqual(mo.state, states[secondIdx], 'state advanced again');

  P_RemoveMobj(mo);
});

// ---------------------------------------------------------------------------
// M10f: player + mapthing spawn (p_mobj.c P_SpawnPlayer / P_SpawnMapThing)
// ---------------------------------------------------------------------------

// Collect every mobj currently linked into a sector thinglist.
function allMobjs() {
  const result = [];
  for (const sec of sectors) {
    for (let m = sec.thinglist; m; m = m.snext) result.push(m);
  }
  return result;
}

test('new_player_t() zero-initializes the player_t fields', () => {
  const p = new_player_t();
  assert.equal(p.mo, null);
  assert.equal(p.playerstate, PST_LIVE);
  assert.deepEqual(p.cmd, {
    forwardmove: 0,
    sidemove: 0,
    angleturn: 0,
    consistancy: 0,
    chatchar: 0,
    buttons: 0,
  });
  assert.equal(p.viewz, 0);
  assert.equal(p.viewheight, 0);
  // M11e: C NUMCARDS == 6 (blue/yellow/red card + blue/yellow/red skull).
  assert.deepEqual(p.cards, [false, false, false, false, false, false]);
});

test('P_SpawnPlayer creates a player mobj at the player 1 start', () => {
  const mt = mapthings.find((t) => t.type === 1);
  assert.ok(mt, 'MAP01 has a player 1 start (type 1)');

  P_SpawnPlayer(mt);

  const p = players[0];
  assert.ok(p, 'players[0] created');
  assert.ok(p.mo, 'player has a mobj');
  assert.equal(p.mo.type, MT_PLAYER, 'mobj type is MT_PLAYER');
  assert.equal(p.mo.player, p, 'mobj.player back-pointer set');
  assert.equal(p.playerstate, PST_LIVE, 'playerstate is PST_LIVE');
  assert.equal(p.viewheight, VIEWHEIGHT, 'viewheight set to VIEWHEIGHT');
  assert.equal(p.mo.x, (mt.x << 16) | 0, 'mobj x at the start');
  assert.equal(p.mo.y, (mt.y << 16) | 0, 'mobj y at the start');

  // Linked into the sector thinglist and the thinkers.
  assert.ok(p.mo.subsector, 'subsector set');
  assert.ok(inThingList(p.mo.subsector.sector, p.mo), 'linked into sector thinglist');
  assert.ok(inThinkers(p.mo), 'linked into thinkers');
});

test('P_SpawnMapThing spawns player + monster/item mobjs', () => {
  const before = allMobjs().length;

  // Spawn every mapthing (player starts go through P_SpawnPlayer, monsters
  // and items through the doomednum match).
  for (const mt of mapthings) {
    P_SpawnMapThing(mt);
  }

  const mobjs = allMobjs();
  assert.ok(mobjs.length > before, 'P_SpawnMapThing spawned mobjs');

  // A player mobj exists (the player 1 start).
  assert.ok(
    mobjs.some((m) => m.type === MT_PLAYER),
    'a player mobj was spawned',
  );
  // Monster/item mobjs exist (at least one non-player mobj).
  assert.ok(
    mobjs.some((m) => m.type !== MT_PLAYER),
    'monster/item mobjs exist',
  );
});