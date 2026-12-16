// M10h: g_game.test.mjs (M10i: game-flow tests appended at the end)
// Verifies (brief/13-M10-SMALL.md, task M10h):
// - after posting a KEY_UPARROW event, G_BuildTiccmd produces cmd.forwardmove > 0;
// - a KEY_RIGHTARROW event produces a non-zero turn delta (angledelta).
//
// Sign note: the task text says "KEY_RIGHTARROW produces angledelta > 0", but
// the faithful C port (g_game.c:301-304) does `cmd->angleturn -= angleturn[...]`
// for key_right, so a right turn is a NEGATIVE angleturn (Doom angles increase
// clockwise; P_MovePlayer does angle -= angleturn). The test asserts the
// C-correct sign and that a turn delta is produced; KEY_LEFTARROW is positive.
//
// G_BuildTiccmd reads only the key/mouse state (set by G_Responder from the
// event queue), so no WAD/level load is needed.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  postEvent,
  eventq,
  ev_keydown,
  ev_keyup,
  KEY_UPARROW,
  KEY_DOWNARROW,
  KEY_LEFTARROW,
  KEY_RIGHTARROW,
  KEY_RCTRL,
  KEY_SPACE,
} from '../src/i_input.js';
import {
  G_BuildTiccmd,
  G_Responder,
  new_ticcmd_t,
  BT_ATTACK,
  BT_USE,
  // M10i: game flow.
  G_InitNew,
  G_Ticker,
  players,
  GS_LEVEL,
  MAXHEALTH,
} from '../src/g_game.js';
// M10i: PST_LIVE (p_mobj.js) + the S globals (doomstat.js) + sk_medium.
import { PST_LIVE } from '../src/p_mobj.js';
import { S } from '../src/doomstat.js';
import { sk_medium } from '../src/tables.js';
// M10i: G_DoLoadLevel needs the WAD (sky flats/textures) + R_InitData.
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
// M12j: HU_Start (called from G_DoLoadLevel) needs the HU font loaded.
import { HU_Init } from '../src/hu_stuff.js';

// Drain the event queue through G_Responder, exactly like D_ProcessEvents
// (M10j, d_main.js) will.
function drainEvents() {
  while (eventq.length) G_Responder(eventq.shift());
}

// Press a key, build a ticcmd from it, then release the key so each test is
// independent. Returns the cmd.
function pressAndBuild(key) {
  postEvent({ type: ev_keydown, data1: key, data2: 0, data3: 0 });
  drainEvents();
  const cmd = new_ticcmd_t();
  G_BuildTiccmd(cmd);
  postEvent({ type: ev_keyup, data1: key, data2: 0, data3: 0 });
  drainEvents();
  return cmd;
}

test('KEY_UPARROW -> G_BuildTiccmd forwardmove > 0', () => {
  const cmd = pressAndBuild(KEY_UPARROW);
  assert.ok(cmd.forwardmove > 0, `forwardmove should be > 0, got ${cmd.forwardmove}`);
});

test('KEY_DOWNARROW -> G_BuildTiccmd forwardmove < 0', () => {
  const cmd = pressAndBuild(KEY_DOWNARROW);
  assert.ok(cmd.forwardmove < 0, `forwardmove should be < 0, got ${cmd.forwardmove}`);
});

test('KEY_RIGHTARROW -> G_BuildTiccmd produces a (negative) turn delta', () => {
  const cmd = pressAndBuild(KEY_RIGHTARROW);
  assert.notEqual(cmd.angleturn, 0, 'a turn delta is produced');
  // C: key_right -> angleturn -= angleturn[tspeed]  =>  negative (turn right).
  assert.ok(cmd.angleturn < 0, `right turn is negative angleturn, got ${cmd.angleturn}`);
});

test('KEY_LEFTARROW -> G_BuildTiccmd produces a (positive) turn delta', () => {
  const cmd = pressAndBuild(KEY_LEFTARROW);
  assert.notEqual(cmd.angleturn, 0, 'a turn delta is produced');
  // C: key_left -> angleturn += angleturn[tspeed]  =>  positive (turn left).
  assert.ok(cmd.angleturn > 0, `left turn is positive angleturn, got ${cmd.angleturn}`);
});

test('KEY_RCTRL (fire) -> BT_ATTACK set', () => {
  const cmd = pressAndBuild(KEY_RCTRL);
  assert.ok(cmd.buttons & BT_ATTACK, 'BT_ATTACK set by fire key');
});

test('KEY_SPACE (use) -> BT_USE set', () => {
  const cmd = pressAndBuild(KEY_SPACE);
  assert.ok(cmd.buttons & BT_USE, 'BT_USE set by use key');
});

test('no keys -> empty ticcmd', () => {
  const cmd = new_ticcmd_t();
  G_BuildTiccmd(cmd);
  assert.equal(cmd.forwardmove, 0);
  assert.equal(cmd.sidemove, 0);
  assert.equal(cmd.angleturn, 0);
  assert.equal(cmd.buttons, 0);
});

// ---- M10i: game flow (G_InitNew / G_DoLoadLevel / G_Ticker / G_PlayerReborn)
//
// G_InitNew -> G_DoLoadLevel -> P_SetupLevel + the mapthing spawn loop, so the
// WAD must be loaded and R_InitData run (sky flat/textures). P_SetupLevel is
// NOT called here — G_DoLoadLevel does it (that is what is being tested).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

// MAP01 player 1 start (map01-facts.json): x = -192, y = -192 map units.
const SPAWN_X = (-192 << 16) | 0;
const SPAWN_Y = (-192 << 16) | 0;

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  // M12j: G_DoLoadLevel now calls HU_Start (C: P_SpawnPlayer p_mobj.c:698),
  // which dereferences hu_font[0] — main.js calls HU_Init (d_main.c:1110)
  // before the game starts, so the test setup mirrors that order.
  HU_Init();
});

test('M10i: G_InitNew loads MAP01, gamestate = GS_LEVEL, live player at player 1 start', () => {
  // episode 0 / map 0 are clamped by G_InitNew (episode -> 1, map -> 1).
  G_InitNew(sk_medium, 0, 0);

  assert.equal(S.gamestate, GS_LEVEL);
  assert.equal(S.gameaction, 0, 'ga_nothing after the level load');

  const p = players[0];
  assert.ok(p, 'players[0] exists');
  // G_InitNew set PST_REBORN; P_SpawnPlayer -> G_PlayerReborn made it live.
  assert.equal(p.playerstate, PST_LIVE);
  // G_PlayerReborn: health = MAXHEALTH, pistol ready + owned.
  assert.equal(p.health, MAXHEALTH);
  assert.equal(p.readyweapon, 1, 'wp_pistol');
  assert.equal(p.pendingweapon, 1, 'wp_pistol');
  assert.equal(p.weaponowned[0], true, 'wp_fist owned');
  assert.equal(p.weaponowned[1], true, 'wp_pistol owned');
  // The player mobj spawned at the MAP01 player 1 start.
  assert.ok(p.mo, 'player mobj exists');
  assert.equal(p.mo.x, SPAWN_X);
  assert.equal(p.mo.y, SPAWN_Y);
});

test('M10i: G_Ticker runs the level (GS_LEVEL -> P_Ticker) without throwing', () => {
  // State from the previous test: GS_LEVEL, one live player mobj in the
  // thinker list. G_Ticker copies netcmds into players[0].cmd, finds no
  // special buttons and calls P_Ticker (P_RunThinkers over the player mobj).
  G_Ticker();
  assert.equal(S.gamestate, GS_LEVEL);
  assert.equal(players[0].playerstate, PST_LIVE);
});