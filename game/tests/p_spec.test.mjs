// T11a: p_spec.test.mjs (brief/14-M11-SMALL.md M11a)
// After loading MAP01 (setup copied from p_setup.test.mjs), P_FindSectorFromLineTag
// finds a sector whose tag matches a tagged line.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { W_InitFile } from '../src/w_wad.js';
import { R_InitData } from '../src/r_data.js';
import {
  P_SetupLevel,
  sectors,
  numsectors,
  lines,
  numlines,
  sides,
  mapthings,
} from '../src/p_setup.js';
import { R_PointInSubsector } from '../src/r_main.js';
import {
  P_FindSectorFromLineTag,
  P_FindMinSurroundingLight,
  P_FindLowestFloorSurrounding,
  P_FindLowestCeilingSurrounding,
  P_CrossSpecialLine,
  P_UpdateSpecials,
  numlinespecials,
  linespeciallist,
} from '../src/p_spec.js';
import { S } from '../src/doomstat.js';
import { P_SpawnGlowingLight, T_Glow, GLOWSPEED } from '../src/p_lights.js';
import { thinkerlist } from '../src/p_tick.js';
import { MT_ROCKET, MT_POSSESSED, MT_TELEPORTMAN } from '../src/gen/info.js';
import { P_SpawnMobj } from '../src/p_mobj.js';
import { EV_Teleport } from '../src/p_telept.js';
import {
  T_MovePlane,
  ok,
  EV_DoFloor,
  lowerFloorToLowest,
  lowerFloor,
  FLOORSPEED,
  T_MoveFloor,
} from '../src/p_floor.js';
import { FRACUNIT } from '../src/m_fixed.js';
import {
  T_VerticalDoor,
  normal,
  EV_VerticalDoor,
  blazeRaise,
  VDOORSPEED,
} from '../src/p_doors.js';
import {
  EV_DoPlat,
  T_PlatRaise,
  blazeDWUS,
  down,
  PLATSPEED,
  PLATWAIT,
  activeplats,
} from '../src/p_plats.js';
import {
  EV_DoCeiling,
  T_MoveCeiling,
  lowerToFloor,
  CEILSPEED,
  activeceilings,
} from '../src/p_ceilng.js';
import {
  P_InitSwitchList,
  numswitches,
  switchlist,
  alphSwitchList,
  MAXSWITCHES,
  MAXBUTTONS,
  BUTTONTIME,
  buttonlist,
} from '../src/p_switch.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
  .map((p) => path.join(root, p))
  .find((p) => existsSync(p));

before(() => {
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);
  R_InitData();
  P_SetupLevel(0, 1, 1, 3);
});

test('T11a: P_FindSectorFromLineTag finds a sector for a tagged line', () => {
  // find the first line whose tag matches some sector's tag
  let lineIdx = -1;
  for (let i = 0; i < numlines; i++) {
    const tag = lines[i].tag;
    if (tag === 0) continue;
    for (let s = 0; s < numsectors; s++) {
      if (sectors[s].tag === tag) {
        lineIdx = i;
        break;
      }
    }
    if (lineIdx !== -1) break;
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a line whose tag matches a sector tag');

  const line = lines[lineIdx];
  const found = P_FindSectorFromLineTag(line, -1);
  assert.ok(found >= 0, 'P_FindSectorFromLineTag found a sector');
  assert.equal(sectors[found].tag, line.tag, 'returned sector carries the line tag');

  // C loop starts at start+1: searching from the found index onward skips it
  const again = P_FindSectorFromLineTag(line, found);
  if (again !== -1) assert.notEqual(again, found, 'search resumes after start');
});

// M11b (brief/14-M11-SMALL.md): P_SpawnGlowingLight on a sector, run its
// thinker 10 times, lightlevel changed.
test('T11b: P_SpawnGlowingLight thinker changes sector lightlevel', () => {
  // find a sector whose min surrounding light is at least 10*GLOWSPEED below
  // its own, so 10 downward T_Glow steps cannot hit minlight and bounce
  let sector = null;
  for (let i = 0; i < numsectors; i++) {
    const s = sectors[i];
    const min = P_FindMinSurroundingLight(s, s.lightlevel);
    if (s.lightlevel - min >= 10 * GLOWSPEED) {
      sector = s;
      break;
    }
  }
  assert.ok(sector, 'MAP01 has a sector with a dark enough neighbour');

  const before = sector.lightlevel;
  const g = P_SpawnGlowingLight(sector);

  // C: sector->special = 0; thinker added to the list; direction starts DOWN
  assert.equal(sector.special, 0, 'spawn resets sector.special');
  assert.equal(g.function, T_Glow, 'thinker function is T_Glow');
  assert.equal(g.direction, -1, 'glow starts going down');
  assert.equal(g.maxlight, before, 'maxlight is the spawn lightlevel');
  assert.ok(g.minlight < before, 'minlight is a darker surrounding level');
  assert.equal(thinkerlist.head.prev, g, 'thinker was appended to the list');

  // run the thinker 10 times (as P_RunThinkers would per tic)
  for (let i = 0; i < 10; i++) g.function(g);

  assert.notEqual(sector.lightlevel, before, 'lightlevel changed');
  assert.equal(
    sector.lightlevel,
    before - 10 * GLOWSPEED,
    'ten downward steps of GLOWSPEED, no bounce'
  );
  assert.equal(g.direction, -1, 'still going down');
});

// M11c (brief/14-M11-SMALL.md): T_MovePlane moving a floor up by 8 units
// returns ok and changes floorheight.
test('T11c: T_MovePlane raises a floor 8 units and returns ok', () => {
  // Synthetic sector: no map thing has this sector as its subsector, so the
  // things P_ChangeSector iterates (blockmap cell 0,0) are height-clipped
  // against their own unchanged sectors and always fit -> nofit stays false
  // -> T_MovePlane returns ok.
  const sector = {
    floorheight: 0,
    ceilingheight: 128 * FRACUNIT,
    blockbox: [0, 0, 0, 0], // BOXTOP, BOXBOTTOM, BOXLEFT, BOXRIGHT all 0
  };

  const speed = 8 * FRACUNIT; // 8 map units up
  const dest = speed; // floorheight + speed === dest -> not pastdest

  const res = T_MovePlane(sector, speed, dest, false, 0, 1); // floor, up

  assert.equal(res, ok, 'T_MovePlane returns ok');
  assert.equal(sector.floorheight, speed, 'floorheight rose by 8 units');
});

// M11d (brief/14-M11-SMALL.md): EV_DoFloor(line, lowerFloorToLowest) on a
// tagged MAP01 line creates a thinker in sector.specialdata.
test('T11d: EV_DoFloor lowerFloorToLowest spawns a floor thinker', () => {
  // find the first line whose tag matches some sector's tag (like T11a)
  let lineIdx = -1;
  for (let i = 0; i < numlines; i++) {
    const tag = lines[i].tag;
    if (tag === 0) continue;
    for (let s = 0; s < numsectors; s++) {
      if (sectors[s].tag === tag) {
        lineIdx = i;
        break;
      }
    }
    if (lineIdx !== -1) break;
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a line whose tag matches a sector tag');

  const line = lines[lineIdx];
  const rtn = EV_DoFloor(line, lowerFloorToLowest);
  assert.equal(rtn, 1, 'EV_DoFloor started at least one floor');

  // every sector carrying the tag got a floor thinker in specialdata
  let started = 0;
  for (let s = 0; s < numsectors; s++) {
    const sec = sectors[s];
    if (sec.tag !== line.tag) continue;
    assert.ok(sec.specialdata, `sector ${s} has specialdata set`);
    const floor = sec.specialdata;
    assert.equal(floor.function, T_MoveFloor, 'thinker function is T_MoveFloor');
    assert.equal(floor.type, lowerFloorToLowest, 'type is lowerFloorToLowest');
    assert.equal(floor.direction, -1, 'direction is down');
    assert.equal(floor.speed, FLOORSPEED, 'speed is FLOORSPEED');
    assert.equal(floor.crush, false, 'crush is false');
    assert.equal(floor.sector, sec, 'floor points back at its sector');
    assert.equal(
      floor.floordestheight,
      P_FindLowestFloorSurrounding(sec),
      'dest is the lowest surrounding floor'
    );
    started++;
  }
  assert.ok(started >= 1, 'at least one sector was started');
});

// M11e (brief/14-M11-SMALL.md): a door thinker in state "opening" raises
// ceilingheight after a few calls.
test('T11e: T_VerticalDoor opening raises ceilingheight', () => {
  // Synthetic sector (same approach as T11c): no map thing is height-clipped
  // against this sector, so P_ChangeSector always fits -> T_MovePlane ok.
  const sector = {
    floorheight: 0,
    ceilingheight: 0,
    specialdata: null,
    blockbox: [0, 0, 0, 0], // BOXTOP, BOXBOTTOM, BOXLEFT, BOXRIGHT all 0
  };

  const speed = 2 * FRACUNIT; // 2 map units per tic
  const topheight = 64 * FRACUNIT; // door fully open 64 units up
  const door = {
    prev: null,
    next: null,
    function: T_VerticalDoor,
    type: normal, // normal door: wait at top, then close
    sector: sector,
    topheight: topheight,
    speed: speed,
    direction: 1, // UP = opening
    topwait: 150, // VDOORWAIT
    topcountdown: 0,
  };

  const before = sector.ceilingheight;
  // run the thinker a few times (as P_RunThinkers would per tic)
  for (let i = 0; i < 5; i++) T_VerticalDoor(door);

  assert.ok(sector.ceilingheight > before, 'ceilingheight rose');
  assert.equal(sector.ceilingheight, 5 * speed, 'rose 5 tics * speed');
  assert.equal(door.direction, 1, 'still opening (has not reached topheight)');
});

// M11f: EV_VerticalDoor on the first MAP01 line with special 117 sets
// sector.specialdata. The door sector is the back sector: C uses
// sides[line->sidenum[side^1]].sector with side = 0.
test('T11f: EV_VerticalDoor on a special-117 line sets sector.specialdata', () => {
  // first special-117 line whose door sector is still free (earlier tests in
  // this file may have left thinkers on other sectors)
  let lineIdx = -1;
  let sec = null;
  for (let i = 0; i < numlines; i++) {
    if (lines[i].special !== 117) continue;
    if (lines[i].sidenum[1] === -1) continue;
    const s = sides[lines[i].sidenum[1]].sector;
    if (s.specialdata) continue;
    lineIdx = i;
    sec = s;
    break;
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a free special-117 door sector');

  EV_VerticalDoor(lines[lineIdx], { player: null });

  assert.ok(sec.specialdata, 'sector.specialdata is set');
  assert.equal(sec.specialdata.function, T_VerticalDoor);
  assert.equal(sec.specialdata.type, blazeRaise);
  assert.equal(sec.specialdata.direction, 1);
  assert.equal(sec.specialdata.speed, VDOORSPEED * 4);
  assert.equal(sec.specialdata.topwait, 150);
  assert.equal(
    sec.specialdata.topheight,
    P_FindLowestCeilingSurrounding(sec) - 4 * FRACUNIT
  );
});
// M11g (brief/14-M11-SMALL.md): EV_DoPlat(line, blazeDWUS, 0) on the
// special-120 line's tag starts a plat.
test('T11g: EV_DoPlat blazeDWUS on a special-120 line starts a plat', () => {
  // find a special-120 line whose first tagged sector is still free
  let lineIdx = -1;
  let sec = null;
  for (let i = 0; i < numlines; i++) {
    if (lines[i].special !== 120) continue;
    let sn = P_FindSectorFromLineTag(lines[i], -1);
    while (sn >= 0) {
      if (!sectors[sn].specialdata) {
        lineIdx = i;
        sec = sectors[sn];
        break;
      }
      sn = P_FindSectorFromLineTag(lines[i], sn);
    }
    if (lineIdx >= 0) break;
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a free special-120 plat sector');

  const rtn = EV_DoPlat(lines[lineIdx], blazeDWUS, 0);

  assert.equal(rtn, 1, 'EV_DoPlat started a plat');
  assert.ok(sec.specialdata, 'sector.specialdata is set');
  assert.equal(sec.specialdata.function, T_PlatRaise);
  assert.equal(sec.specialdata.type, blazeDWUS);
  assert.equal(sec.specialdata.speed, PLATSPEED * 8);
  assert.equal(sec.specialdata.status, down);
  assert.equal(sec.specialdata.wait, 35 * PLATWAIT);
  assert.equal(sec.specialdata.crush, false);
  assert.equal(sec.specialdata.tag, lines[lineIdx].tag);
  assert.ok(activeplats.includes(sec.specialdata), 'plat is in activeplats');
});

// M11h (brief/14-M11-SMALL.md): one EV_DoCeiling call on a sector creates
// a thinker.
test('T11h: EV_DoCeiling lowerToFloor spawns a ceiling thinker', () => {
  // find the first tagged line whose tagged sector is still free (earlier
  // tests in this file may have left thinkers on other sectors)
  let lineIdx = -1;
  let sec = null;
  for (let i = 0; i < numlines; i++) {
    if (lines[i].tag === 0) continue;
    let sn = P_FindSectorFromLineTag(lines[i], -1);
    while (sn >= 0) {
      if (!sectors[sn].specialdata) {
        lineIdx = i;
        sec = sectors[sn];
        break;
      }
      sn = P_FindSectorFromLineTag(lines[i], sn);
    }
    if (lineIdx >= 0) break;
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a free tagged sector');

  const rtn = EV_DoCeiling(lines[lineIdx], lowerToFloor);

  assert.equal(rtn, 1, 'EV_DoCeiling started a ceiling');
  assert.ok(sec.specialdata, 'sector.specialdata is set');
  assert.equal(sec.specialdata.function, T_MoveCeiling);
  assert.equal(sec.specialdata.type, lowerToFloor);
  assert.equal(sec.specialdata.direction, -1);
  assert.equal(sec.specialdata.speed, CEILSPEED);
  assert.equal(sec.specialdata.crush, false);
  assert.equal(sec.specialdata.bottomheight, sec.floorheight);
  assert.equal(sec.specialdata.sector, sec);
  assert.equal(sec.specialdata.tag, sec.tag);
  assert.ok(activeceilings.includes(sec.specialdata), 'ceiling is in activeceilings');
});

// M11i: after R_InitData (run in before()), P_InitSwitchList resolves the
// alphSwitchList texture names against the WAD. S.gamemode defaults to 2
// (commercial), so all 40 switch pairs are loaded.
test('M11i: P_InitSwitchList gives numswitches > 0 after R_InitData', () => {
  P_InitSwitchList();

  assert.ok(numswitches > 0, 'numswitches > 0');
  assert.equal(numswitches, 40, 'commercial loads all 40 switch pairs');
  assert.equal(alphSwitchList.length, 41, '40 entries + terminator');
  assert.equal(MAXSWITCHES, 50);
  assert.equal(MAXBUTTONS, 16);
  assert.equal(BUTTONTIME, 35);
  assert.equal(buttonlist.length, 16);

  // every loaded pair resolved to a real texture number
  for (let i = 0; i < numswitches * 2; i++) {
    assert.ok(switchlist[i] >= 0, `switchlist[${i}] is a texture number`);
  }
  assert.equal(switchlist[numswitches * 2], -1, 'terminator slot is -1');
});

// M11j: P_UseSpecialLine (p_switch.c 275-654) ports every C case. Grep-style
// check that the switch labels survive in the source, plus a link check that
// the whole p_switch.js module graph (doors/floors/plats/ceilings/lights)
// resolves and P_UseSpecialLine is exported.
test('M11j: P_UseSpecialLine has case 11, case 103 and case 123', async () => {
  const src = readFileSync(new URL('../src/p_switch.js', import.meta.url), 'utf8');

  assert.ok(src.includes('case 11:'), 'has case 11 (exit level)');
  assert.ok(src.includes('case 103:'), 'has case 103 (open door)');
  assert.ok(src.includes('case 123:'), 'has case 123 (blazing DWUS button)');

  const mod = await import('../src/p_switch.js');
  assert.equal(typeof mod.P_UseSpecialLine, 'function');
});

// M11k (brief/14-M11-SMALL.md): P_CrossSpecialLine part 1 (p_spec.c 491-720).
// On MAP01's first special-19 (W1 lower floor) line: non-player things must
// not trigger it (MT_ROCKET is on the never-trigger list; special 19 is not
// in the ok list of 39/97/125/126/4/10/88), a player thing must run case 19
// (EV_DoFloor lowerFloor + line.special = 0).
test('T11k: P_CrossSpecialLine trigger filter and case 19', () => {
  let lineIdx = -1;
  for (let i = 0; i < numlines; i++) {
    if (lines[i].special === 19) {
      lineIdx = i;
      break;
    }
  }
  assert.notEqual(lineIdx, -1, 'MAP01 has a special-19 line');

  const line = lines[lineIdx];
  const secnum = P_FindSectorFromLineTag(line, -1);
  assert.ok(secnum >= 0, 'the special-19 line tags a sector');
  const sec = sectors[secnum];

  // a rocket never triggers specials
  P_CrossSpecialLine(lineIdx, 0, { player: null, type: MT_ROCKET });
  assert.equal(line.special, 19, 'MT_ROCKET did not trigger the line');

  // a monster can only trigger ok-list specials; 19 is not one
  P_CrossSpecialLine(lineIdx, 0, { player: null, type: MT_POSSESSED });
  assert.equal(line.special, 19, 'monster did not trigger a non-ok special');

  // a player triggers case 19
  const hadThinker = Boolean(sec.specialdata);
  P_CrossSpecialLine(lineIdx, 0, { player: {} });
  assert.equal(line.special, 0, 'case 19 cleared line.special');
  if (!hadThinker) {
    assert.ok(sec.specialdata, 'EV_DoFloor spawned a floor thinker');
    assert.equal(sec.specialdata.type, lowerFloor, 'thinker type is lowerFloor');
    assert.equal(sec.specialdata.direction, -1, 'floor moves down');
  }
});

// M11l (brief/14-M11-SMALL.md): T11a — every linedef special MAP01 uses must
// be handled as `case N:` somewhere in game/src (P_CrossSpecialLine in
// p_spec.js, P_UseSpecialLine in p_switch.js).
//
// Documented exception: special 48 (scrolling wall) is a LINE EFFECT in
// linuxdoom-1.10 p_spec.c — there is no `case 48:` in P_CrossSpecialLine
// (C 491-957), P_UseSpecialLine (p_switch.c) or P_ShootSpecialLine (C
// 958-1008). C handles it in P_SpawnSpecials (builds linespeciallist, C
// 1341) and P_UpdateSpecials (animates textureoffset, C 1119), both M11n
// scope (C 1083-1238 / 1239-1362). Until M11n lands, 48 is the only
// special allowed to be uncovered; once M11n adds `case 48:` this
// assertion keeps passing (the filter just becomes vacuous).
test('T11a: every MAP01 linedef special has a case N: in game/src', () => {
  const facts = JSON.parse(
    readFileSync(new URL('./map01-facts.json', import.meta.url), 'utf8')
  );
  const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
  const allSrc = readdirSync(srcDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(path.join(srcDir, f), 'utf8'))
    .join('\n');

  const PENDING = new Set(['48']); // M11n: P_SpawnSpecials / P_UpdateSpecials
  const uncovered = Object.keys(facts.linedefSpecials).filter(
    (s) => !allSrc.includes(`case ${s}:`)
  );
  const unexpected = uncovered.filter((s) => !PENDING.has(s));
  assert.deepEqual(
    unexpected,
    [],
    `no case label found for specials: ${unexpected.join(', ')}`
  );
});

test('M11m: EV_Teleport with the special-97 line moves a mobj to the teleport destination', () => {
  // find the first line with special 97 (WR teleport)
  let lineIdx = -1;
  for (let i = 0; i < numlines; i++) {
    if (lines[i].special === 97) {
      lineIdx = i;
      break;
    }
  }
  assert.ok(lineIdx >= 0, 'no special-97 line in MAP01');
  const line = lines[lineIdx];

  // destination sector: tagged with the line's tag
  const destSec = sectors.find((s) => s.tag === line.tag && s.tag !== 0);
  assert.ok(destSec, `no sector tagged ${line.tag}`);

  // spawn a teleportman at the map's teleport-destination thing (type 14)
  // that stands in the destination sector. (soundorg is NOT usable here:
  // sector 167's soundorg lies outside the sector.)
  const destThing = mapthings.find(
    (t) =>
      t.type === 14 &&
      R_PointInSubsector(t.x << 16, t.y << 16).sector.index === destSec.index
  );
  assert.ok(destThing, 'no teleport-destination thing in the tagged sector');
  const teleman = P_SpawnMobj(
    destThing.x << 16,
    destThing.y << 16,
    destSec.floorheight,
    MT_TELEPORTMAN
  );
  assert.ok(teleman, 'P_SpawnMobj failed for the teleportman');

  // spawn the thing to teleport in the line's front sector
  const srcSec = line.frontsector;
  const thing = P_SpawnMobj(
    srcSec.soundorg.x,
    srcSec.soundorg.y,
    srcSec.floorheight,
    MT_POSSESSED
  );
  assert.ok(thing, 'P_SpawnMobj failed for the thing');
  const oldx = thing.x;
  const oldy = thing.y;

  // side 1 (hit the back of the line) must not teleport
  assert.equal(EV_Teleport(line, 1, thing), 0);
  assert.equal(thing.x, oldx);
  assert.equal(thing.y, oldy);

  // side 0 teleports to the teleportman
  assert.equal(EV_Teleport(line, 0, thing), 1);
  assert.equal(thing.x, teleman.x);
  assert.equal(thing.y, teleman.y);
  assert.equal(thing.angle, teleman.angle);
  assert.equal(thing.momx, 0);
  assert.equal(thing.momy, 0);
  assert.equal(thing.momz, 0);
});

//
// M11n (brief/14-M11-SMALL.md): wiring — P_SetupLevel ends with
// P_SpawnSpecials (p_setup.c:682) and P_Ticker calls P_UpdateSpecials.
// before() above ran P_SetupLevel(0, 1, 1, 3) on MAP01, so the specials
// are already spawned here.
test('M11n: P_SpawnSpecials ran via P_SetupLevel and P_UpdateSpecials scrolls special-48 lines', () => {
  // MAP01 has 3 special-48 (scrolling wall) lines (map01-facts.json).
  assert.equal(numlinespecials, 3, 'P_SpawnSpecials collected the 3 special-48 lines');
  for (let i = 0; i < numlinespecials; i++) {
    assert.equal(linespeciallist[i].special, 48);
  }

  // case 9 (secret sector) counted into S.totalsecret; MAP01 has 3
  // special-9 sectors (map01-facts.json sector specials).
  assert.equal(S.totalsecret, 3, 'P_SpawnSpecials counted the secret sectors');

  // case 8: P_SpawnGlowingLight clears sector.special (p_lights.js sets
  // sector.special = 0 and adds a T_Glow thinker), so no special-8 sectors
  // remain.
  assert.equal(
    sectors.filter((s) => s.special === 8).length,
    0,
    'special-8 sectors were consumed by P_SpawnGlowingLight'
  );

  // P_UpdateSpecials animates the scrolling walls: textureoffset += FRACUNIT.
  const line = linespeciallist[0];
  const side = sides[line.sidenum[0]];
  const before = side.textureoffset;
  P_UpdateSpecials();
  assert.equal(side.textureoffset, before + FRACUNIT, 'textureoffset advanced by FRACUNIT');
});
