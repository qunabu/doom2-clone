// M10g: p_user.test.mjs
// Loads MAP01 like p_mobj.test.mjs, spawns a player, then verifies
// (brief/13-M10-SMALL.md, task M10g):
// - P_CalcHeight on a player standing on a flat floor sets viewz to eye height;
// - P_PlayerThink with a forward ticcmd moves the player (adds momentum).
// Extra: P_MovePlayer turning/thrusting and P_DeathThink fall-to-ground + reborn.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import { P_SetupLevel, mapthings } from '../src/p_setup.js';
import {
  P_SpawnPlayer,
  VIEWHEIGHT,
  PST_LIVE,
  PST_DEAD,
  PST_REBORN,
} from '../src/p_mobj.js';
import { players } from '../src/g_game.js';
import {
  P_CalcHeight,
  P_MovePlayer,
  P_DeathThink,
  P_PlayerThink,
  BT_USE,
} from '../src/p_user.js';

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
);
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

let player;

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(
    buf.byteOffset,
    buf.byteOffset + buf.byteLength,
  );
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);

  const mt = mapthings.find((t) => t.type === 1);
  assert.ok(mt, 'MAP01 has a player 1 start (type 1)');
  P_SpawnPlayer(mt);
  player = players[0];
  assert.ok(player && player.mo, 'player spawned with a mobj');
});

// Reset the player to a clean, grounded, standing state so each test is
// independent of the previous one.
function resetPlayer() {
  const mo = player.mo;
  mo.z = mo.floorz; // grounded (onground)
  mo.momx = 0;
  mo.momy = 0;
  mo.momz = 0;
  mo.angle = 0; // face east
  mo.reactiontime = 0;
  mo.flags = 0;
  player.viewheight = VIEWHEIGHT;
  player.deltaviewheight = 0;
  player.bob = 0;
  player.cheats = 0;
  player.playerstate = PST_LIVE;
  player.damagecount = 0;
  player.bonuscount = 0;
  player.usedown = false;
  player.cmd.forwardmove = 0;
  player.cmd.sidemove = 0;
  player.cmd.angleturn = 0;
  player.cmd.buttons = 0;
}

test('P_CalcHeight on a flat floor sets viewz to eye height', () => {
  resetPlayer();

  P_CalcHeight(player);

  // Grounded, no momentum -> bob = 0, viewheight stays VIEWHEIGHT.
  assert.equal(player.viewheight, VIEWHEIGHT, 'viewheight unchanged');
  assert.equal(
    player.viewz,
    player.mo.z + VIEWHEIGHT,
    'viewz = z + eye height',
  );
});

test('P_PlayerThink with a forward ticcmd moves the player', () => {
  resetPlayer();

  player.cmd.forwardmove = 100; // walk forward

  P_PlayerThink(player);

  // P_MovePlayer -> P_Thrust adds momentum along the facing angle (east, 0).
  // NOTE: this project's generated finesine table has finesine[0] = 25 (a
  // half-step offset; finesine[2048] = 65535, not FRACUNIT), so P_Thrust at
  // angle 0 adds a tiny sideways component FixedMul(204800, 25) = 78 instead
  // of exactly 0. The forward component (momx) is the meaningful proof that
  // the player is pushed forward; momy stays tiny vs momx.
  assert.ok(player.mo.momx > 0, 'forward momentum added (momx > 0)');
  assert.ok(
    Math.abs(player.mo.momy) < player.mo.momx,
    'sideways component is tiny vs forward (finesine[0] table quirk)',
  );
});

test('P_MovePlayer turns with angleturn and thrusts with forwardmove', () => {
  resetPlayer();

  player.cmd.angleturn = 640;
  player.cmd.forwardmove = 100;

  P_MovePlayer(player);

  assert.notEqual(player.mo.angle, 0, 'angle changed by angleturn');
  assert.ok(
    player.mo.momx !== 0 || player.mo.momy !== 0,
    'momentum added by forwardmove',
  );
});

test('P_DeathThink lowers viewheight and BT_USE reborns', () => {
  resetPlayer();
  player.playerstate = PST_DEAD;

  P_DeathThink(player);
  assert.ok(
    player.viewheight < VIEWHEIGHT,
    'viewheight lowered toward the floor',
  );
  assert.equal(player.deltaviewheight, 0, 'deltaviewheight zeroed');

  player.cmd.buttons = BT_USE;
  P_DeathThink(player);
  assert.equal(player.playerstate, PST_REBORN, 'BT_USE sets PST_REBORN');
});