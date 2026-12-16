// p_display.js — display mobjs (M8a).
// Port of the spawn half of P_SpawnMobj (references/DOOM/linuxdoom-1.10/p_mobj.c,
// line 671: mobj->angle = ANG45 * (mthing->angle/45); head insertion into
// subsector->sector->thinglist). There is no player_t / game tick yet, so these
// are display-only mobjs: plain objects linked onto sector.thinglist via snext.
// z_zone is not ported (R12); mobjinfo[0] is S_NULL (doomednum -1) and is skipped.

import { ANG45 } from './tables.js';
import { mapthings, sectors, numsectors } from './p_setup.js';
import { R_PointInSubsector } from './r_main.js';
import { states, mobjinfo } from './gen/info.js';

// Display mobj factory: the subset of mobj_t (r_defs.h) used for display.
// x/y/z are fixed_t, angle is angle_t, sprite/frame index states/sprites.
export function new_displaymobj_t() {
  return { x: 0, y: 0, z: 0, angle: 0, sprite: 0, frame: 0, flags: 0, snext: null };
}

// port of P_SpawnMobj (p_mobj.c) — display-only variant.
// For every mapthing, find the mobjinfo entry whose doomednum equals mt.type;
// skip the mapthing if there is none (player starts, teleport destinations,
// other non-mobj types).
export function P_SpawnDisplayMobjs() {
  for (let i = 0; i < mapthings.length; i++) {
    const mt = mapthings[i];

    // find the mobj type with this doomednum (mobjinfo[0] is S_NULL, doomednum -1)
    let mi = null;
    for (let j = 1; j < mobjinfo.length; j++) {
      if (mobjinfo[j].doomednum === mt.type) {
        mi = mobjinfo[j];
        break;
      }
    }
    if (!mi) continue; // no mobjinfo claims this doomednum -> not a display mobj

    const x = mt.x << 16;
    const y = mt.y << 16;
    const ss = R_PointInSubsector(x, y);

    const mobj = new_displaymobj_t();
    mobj.x = x;
    mobj.y = y;
    mobj.z = ss.sector.floorheight;
    // port of p_mobj.c: mobj->angle = ANG45 * (mthing->angle/45);
    mobj.angle = (ANG45 * Math.floor(mt.angle / 45)) >>> 0;
    mobj.sprite = states[mi.spawnstate].sprite;
    mobj.frame = states[mi.spawnstate].frame;
    mobj.flags = 0;
    mobj.snext = null;

    // link into the sector's thinglist (head insertion, like C's P_SpawnMobj)
    mobj.snext = ss.sector.thinglist;
    ss.sector.thinglist = mobj;
  }
}

// helper for tests / later milestones: total display mobjs across all sectors
export function countDisplayMobjs() {
  let n = 0;
  for (let i = 0; i < numsectors; i++) {
    for (let m = sectors[i].thinglist; m; m = m.snext) n++;
  }
  return n;
}