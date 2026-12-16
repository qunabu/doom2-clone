// test API (07-TESTS.md section 1). Created incrementally per milestone; M5 adds
// mapStats(). M10j adds ready, state(), press(), runTics(), teleport(),
// mobjs() and pause() (07-TESTS section 1). window.__doom is the single hook.
//
// Rule: tests call pause(true) first, then press/runTics, so that real time
// does not add tics.

import {
  numvertexes,
  numlines,
  numsides,
  numsectors,
  numsegs,
  numsubsectors,
  numnodes,
  mapthings,
  sectors,
  lines,
} from './p_setup.js';
import { screens } from './i_video.js';
import { S } from './doomstat.js';
import { players, consoleplayer } from './g_game.js';
import { KEYMAP, ev_keydown, ev_keyup } from './i_input.js';
import { D_PostEvent, gameTic, setLoopPaused } from './d_main.js';
import { P_UnsetThingPosition, P_SetThingPosition } from './p_maputl.js';
import { P_CheckPosition } from './p_map.js';
import { P_CalcHeight } from './p_user.js';
import * as info from './gen/info.js';
// M15: sound test hooks (01-PLAN M15 T15a/T15b).
import { soundLog, S_MusicPlaying } from './s_sound.js';
import { getSourceNodesCreated, getActivePans } from './i_sound.js';
// M17: music test hook.
import { I_MusicState } from './i_music.js';

// 'MT_POSSESSED' -> mobjinfo index, built from the exported MT_* constants
// (gen/info.js has no name table).
const MT_BY_NAME = {};
for (const [name, value] of Object.entries(info)) {
  if (name.startsWith('MT_')) MT_BY_NAME[name] = value;
}

export function initTestApi() {
  window.__doom = window.__doom || {};

  // M5: map geometry counts (07-TESTS T5). M16n: with no level loaded (the
  // title path) the counts are all 0 - return null instead; main.js guards
  // the log and browser checks use ?warp=1 so a level is always loaded there.
  window.__doom.mapStats = () => {
    if (numlines === 0) return null;
    return {
      things: mapthings.length,
      linedefs: numlines,
      sidedefs: numsides,
      vertexes: numvertexes,
      segs: numsegs,
      ssectors: numsubsectors,
      nodes: numnodes,
      sectors: numsectors,
    };
  };

  // M10j: ready — true once the WAD and the level are loaded. main.js calls
  // initTestApi right after G_InitNew (which loads MAP01 + spawns the
  // players), so from this point on the game is ready.
  window.__doom.ready = true;

  // M10j: state() — the 07-TESTS section 1 snapshot. x/y/z in map units
  // (>> 16), angleDeg = angle / 2**32 * 360. armor/ammo are zero until M12
  // (armorpoints) / M13 (ammo[]); kills/items counters are filled by M12.
  window.__doom.state = () => {
    const p = players[consoleplayer];
    const mo = p ? p.mo : null;
    return {
      gamestate: S.gamestate,
      gametic: S.gametic,
      map: `MAP${String(S.gamemap).padStart(2, '0')}`,
      player: mo
        ? {
            x: mo.x >> 16,
            y: mo.y >> 16,
            z: mo.z >> 16,
            angleDeg: (mo.angle / 4294967296) * 360,
            health: mo.health,
            armor: 0, // TODO M12: player.armorpoints
            ammo: [0, 0, 0, 0], // TODO M13: player.ammo[] (clip/shell/rocket/cell)
            readyweapon: p.readyweapon,
            // M12k: this port never sets mo.sector (C P_SetThingPosition
            // sets mobj_t.sector, but the port only keeps mo.subsector), so
            // the old `mo.sector ? ... : -1` always returned -1. C code that
            // wants the sector goes through the subsector: mo->subsector->sector.
            sector: mo.subsector ? mo.subsector.sector.index : -1,
            momx: mo.momx,
            momy: mo.momy,
          }
        : null,
      kills: p ? p.killcount : 0, // TODO M12: counting
      totalkills: S.totalkills, // M14b: wired to S (p_mobj.c totalkills)
      items: p ? p.itemcount : 0, // TODO M12: counting
      totalitems: S.totalitems, // M14b: wired to S (p_mobj.c totalitems)
    };
  };

  // M10j: press(code, tics) — puts a keydown event for the browser
  // event.code into the SAME queue i_input.js uses (D_PostEvent), runs `tics`
  // game tics synchronously, then posts the keyup. Returns state().
  // (The keyup is processed by the next tic — the rAF loop once unpaused, or
  // the next press/runTics — so a following runTics starts by releasing it.)
  window.__doom.press = (code, tics = 1) => {
    const key = KEYMAP[code];
    if (key === undefined) {
      throw new Error(`press: unknown browser event.code "${code}"`);
    }
    D_PostEvent({ type: ev_keydown, data1: key, data2: 0, data3: 0 });
    for (let i = 0; i < tics; i++) gameTic();
    D_PostEvent({ type: ev_keyup, data1: key, data2: 0, data3: 0 });
    return window.__doom.state();
  };

  // M10j: runTics(n) — runs n game tics synchronously (no input) and returns
  // state(). Bypasses the pause flag (that is the point of pause(true)).
  window.__doom.runTics = (n) => {
    for (let i = 0; i < n; i++) gameTic();
    return window.__doom.state();
  };

  // M10j: teleport(x, y, angleDeg) — moves the player like p_telept.c
  // (P_TeleportMove: P_CheckPosition, then unset/set position), sets the
  // angle (degrees -> angle_t) and zeroes the momentum. For tests only.
  // Returns false (and moves nothing) when the destination is blocked, like C.
  window.__doom.teleport = (x, y, angleDeg) => {
    const p = players[consoleplayer];
    const mo = p.mo;
    const fx = x << 16;
    const fy = y << 16;
    // C P_TeleportMove: if (!P_CheckPosition (thing, x, y)) return false;
    if (!P_CheckPosition(mo, fx, fy)) return false;
    P_UnsetThingPosition(mo);
    mo.x = fx;
    mo.y = fy;
    P_SetThingPosition(mo);
    // M10k: C P_TeleportMove (p_map.c) refreshes thing->floorz/ceilingz from
    // the destination subsector (thing->floorz = tmfloorz), and EV_Teleport
    // (p_telept.c) then snaps thing->z = thing->floorz. Without this the player
    // keeps the old z, and P_MovePlayer's onground test (z <= floorz) plus
    // P_TryMove's "too big a step up" check (tmfloorz - z > 24*FRACUNIT) reject
    // every move. mo.subsector was just set by P_SetThingPosition, so its
    // sector floor/ceiling are the destination's (== the tmfloorz P_CheckPosition
    // computed above).
    mo.floorz = mo.subsector.sector.floorheight;
    mo.ceilingz = mo.subsector.sector.ceilingheight;
    mo.z = mo.floorz;
    // degrees -> angle_t (BAM): deg * 2^32 / 360, mod 2^32.
    mo.angle = Math.round((angleDeg * 4294967296) / 360) % 4294967296;
    mo.momx = 0;
    mo.momy = 0;
    mo.momz = 0;
    // Refresh the view height for the new position (P_CalcHeight reads the
    // sector floor + bob state).
    P_CalcHeight(p);
    return true;
  };

  // M10j: mobjs(typeName) — list of { type, x, y, health, state, flags } for
  // the living (spawned, on a sector thinglist) mobjs; `typeName` like
  // 'MT_POSSESSED', or null for all. x/y in map units (>> 16), state is the
  // index into gen/info.js states[] (-1 when null).
  window.__doom.mobjs = (typeName = null) => {
    let typeIndex = null;
    if (typeName !== null) {
      typeIndex = MT_BY_NAME[typeName];
      if (typeIndex === undefined) {
        throw new Error(`mobjs: unknown mobj type "${typeName}"`);
      }
    }
    const out = [];
    for (let i = 0; i < numsectors; i++) {
      // C: sector->thinglist is an mobj_t* chain via snext/sprev
      // (P_SetThingPosition / P_UnsetThingPosition, p_maputl.c).
      for (let t = sectors[i].thinglist; t; t = t.snext) {
        if (typeIndex !== null && t.type !== typeIndex) continue;
        out.push({
          type: t.type,
          x: t.x >> 16,
          y: t.y >> 16,
          health: t.health,
          state: t.state ? info.states.indexOf(t.state) : -1,
          // M14r: raw mobj flags so browser checks can verify MF_CORPSE
          // (0x100000) / MF_DROPPED (0x20000) / MF_SHOOTABLE (4) etc.
          flags: t.flags,
        });
      }
    }
    return out;
  };

  // M10k: holdKey(code, down) — posts a keydown/keyup WITHOUT running tics,
  // so a check can hold a modifier across several press() calls (07-TESTS
  // T10e: walk with ShiftLeft held = run). The event is consumed by the next
  // gameTic's D_ProcessEvents, exactly like press()'s events.
  window.__doom.holdKey = (code, down) => {
    const key = KEYMAP[code];
    if (key === undefined) {
      throw new Error(`holdKey: unknown browser event.code "${code}"`);
    }
    D_PostEvent({
      type: down ? ev_keydown : ev_keyup,
      data1: key,
      data2: 0,
      data3: 0,
    });
  };

  // M10j: pause(on) — stops/starts the requestAnimationFrame tic loop so
  // that runTics is deterministic (07-TESTS section 1 rule: tests call
  // pause(true) first, then press/runTics).
  window.__doom.pause = (on) => {
    setLoopPaused(on);
  };

  // TLb: lines(filter) — {i, special, tag, x, y, front, back} per linedef (x/y = middle in map units, front/back = sector index or -1); filter {special:[..]} and/or {tag:n} optional.
  window.__doom.lines = (filter = {}) => {
    const out = [];
    for (let i = 0; i < numlines; i++) {
      const li = lines[i];
      if (filter.special && !filter.special.includes(li.special)) continue;
      if (filter.tag !== undefined && li.tag !== filter.tag) continue;
      out.push({
        i,
        special: li.special,
        tag: li.tag,
        x: ((li.v1.x + li.v2.x) >> 1) >> 16,
        y: ((li.v1.y + li.v2.y) >> 1) >> 16,
        front: li.frontsector ? li.frontsector.index : -1,
        back: li.backsector ? li.backsector.index : -1,
      });
    }
    return out;
  };

  // TLb: sector(i) — {floor, ceiling, special, tag, active} in map units; active = specialdata is set.
  window.__doom.sector = (i) => {
    const s = sectors[i];
    return {
      floor: s.floorheight >> 16,
      ceiling: s.ceilingheight >> 16,
      special: s.special,
      tag: s.tag,
      active: s.specialdata !== null,
    };
  };

  // TLb: faceLine(i, dist=40) — teleport dist units in front of line i facing it (front normal = (dy,-dx)/len, front is right of v1->v2); returns state().
  window.__doom.faceLine = (i, dist = 40) => {
    const li = lines[i];
    const len = Math.hypot(li.dx, li.dy); // fixed point
    const nx = li.dy / len;
    const ny = -li.dx / len;
    const px = ((li.v1.x + li.v2.x) >> 1) + nx * (dist << 16);
    const py = ((li.v1.y + li.v2.y) >> 1) + ny * (dist << 16);
    // face back along -normal; normalize to [0,360) so teleport's % 2**32 stays positive
    const angleDeg = ((Math.atan2(-ny, -nx) * 180) / Math.PI + 360) % 360;
    window.__doom.teleport(Math.round(px / 65536), Math.round(py / 65536), angleDeg);
    return window.__doom.state();
  };

  // TLb: frameHash() — 32-bit FNV-1a hash of the current frame's pixels (screens[0], the buffer I_FinishUpdate draws from).
  window.__doom.frameHash = () => {
    const fb = screens[0];
    let h = 2166136261; // FNV-1a 32-bit offset basis
    for (let i = 0; i < fb.length; i++) {
      h ^= fb[i];
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  // M15 T15a: soundLog() — the names (lump names, e.g. 'DSPISTOL') of the
  // last 20 started sfx, oldest first (s_sound.js soundLog).
  window.__doom.soundLog = () => [...soundLog];

  // M15 T15a: soundStats() — how many AudioBufferSourceNodes i_sound.js has
  // created since page load.
  window.__doom.soundStats = () => ({ sourceNodesCreated: getSourceNodesCreated() });

  // M15 T15b: soundPans() — the StereoPannerNode pan value (-1..1) of every
  // currently active sound, in start order.
  window.__doom.soundPans = () => getActivePans();

  // M12l: players() — the live player_t array (g_game.js). Browser checks
  // (T12) set fields directly the way the C pickup code does (P_GiveAmmo
  // sets message, P_GiveArmor/P_GiveBackPack set bonuscount), e.g.
  // __doom.players()[0].message = "Picked up a clip.".
  window.__doom.players = () => players;

  // M17: music() — I_MusicState() (playing, paused, looping, eventIndex,
  // notesScheduled, volume) plus num: the music number s_sound.js is playing
  // (S_MusicPlaying(), null when nothing is playing).
  window.__doom.music = () => ({ ...I_MusicState(), num: S_MusicPlaying() });
}