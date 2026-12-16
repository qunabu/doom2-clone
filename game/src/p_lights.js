// p_lights.js — sector base lighting effects (M11b).
// Port of references/DOOM/linuxdoom-1.10/p_lights.c (whole file, 357 lines):
//   T_FireFlicker, P_SpawnFireFlicker, T_LightFlash, P_SpawnLightFlash,
//   T_StrobeFlash, P_SpawnStrobeFlash, EV_StartLightStrobing,
//   EV_TurnTagLightsOff, EV_LightTurnOn, T_Glow, P_SpawnGlowingLight.
//
// Thinker convention (p_tick.js, 03-PORTING-RULES §5): C embeds thinker_t at
// the head of each *_t struct and P_RunThinkers calls the function with the
// struct pointer; here the struct object IS its own thinker node ({prev,
// next, function, ...fields}) and P_RunThinkers calls t.function(t).
// Z_Malloc is not ported (R12): thinkers are plain object literals.
//
// Note (faithful to C): none of the spawn functions in p_lights.c set
// sector.specialdata; the only specialdata reference in the file is the READ
// in EV_StartLightStrobing (p_lights.c line 224). Ported as-is.

import { P_Random } from './m_random.js';
import { P_AddThinker } from './p_tick.js';
import { sectors, numsectors } from './p_setup.js';
import {
  P_FindMinSurroundingLight,
  P_FindSectorFromLineTag,
  getNextSector,
} from './p_spec.js';

// p_spec.h lines 176-179 (lighting constants used by p_lights.c and later
// p_switch.c / p_spec.c tasks).
export const GLOWSPEED = 8;
export const STROBEBRIGHT = 5;
export const FASTDARK = 15;
export const SLOWDARK = 35;

//
// FIRELIGHT FLICKER
//

// port of T_FireFlicker (p_lights.c 47-63)
export function T_FireFlicker(flick) {
  if (--flick.count) return;

  const amount = (P_Random() & 3) * 16;

  if (flick.sector.lightlevel - amount < flick.minlight) {
    flick.sector.lightlevel = flick.minlight;
  } else {
    flick.sector.lightlevel = flick.maxlight - amount;
  }

  flick.count = 4;
}

// port of P_SpawnFireFlicker (p_lights.c 69-88)
// Note that we are resetting sector attributes.
// Nothing special about it during gameplay.
export function P_SpawnFireFlicker(sector) {
  sector.special = 0;

  const flick = {
    prev: null,
    next: null,
    function: T_FireFlicker,
    sector,
    maxlight: sector.lightlevel,
    minlight: P_FindMinSurroundingLight(sector, sector.lightlevel) + 16,
    count: 4,
  };

  P_AddThinker(flick);
  return flick;
}

//
// BROKEN LIGHT FLASHING
//

// port of T_LightFlash (p_lights.c 97-116)
// Do flashing lights.
export function T_LightFlash(flash) {
  if (--flash.count) return;

  if (flash.sector.lightlevel === flash.maxlight) {
    flash.sector.lightlevel = flash.minlight;
    flash.count = (P_Random() & flash.mintime) + 1;
  } else {
    flash.sector.lightlevel = flash.maxlight;
    flash.count = (P_Random() & flash.maxtime) + 1;
  }
}

// port of P_SpawnLightFlash (p_lights.c 124-146)
// After the map has been loaded, scan each sector
// for specials that spawn thinkers
export function P_SpawnLightFlash(sector) {
  // nothing special about it during gameplay
  sector.special = 0;

  const flash = {
    prev: null,
    next: null,
    function: T_LightFlash,
    sector,
    maxlight: sector.lightlevel,
    minlight: P_FindMinSurroundingLight(sector, sector.lightlevel),
    maxtime: 64,
    mintime: 7,
    count: 0,
  };
  flash.count = (P_Random() & flash.maxtime) + 1;

  P_AddThinker(flash);
  return flash;
}

//
// STROBE LIGHT FLASHING
//

// port of T_StrobeFlash (p_lights.c 157-174)
export function T_StrobeFlash(flash) {
  if (--flash.count) return;

  if (flash.sector.lightlevel === flash.minlight) {
    flash.sector.lightlevel = flash.maxlight;
    flash.count = flash.brighttime;
  } else {
    flash.sector.lightlevel = flash.minlight;
    flash.count = flash.darktime;
  }
}

// port of P_SpawnStrobeFlash (p_lights.c 182-212)
// After the map has been loaded, scan each sector
// for specials that spawn thinkers
export function P_SpawnStrobeFlash(sector, fastOrSlow, inSync) {
  const flash = {
    prev: null,
    next: null,
    function: T_StrobeFlash,
    sector,
    darktime: fastOrSlow,
    brighttime: STROBEBRIGHT,
    maxlight: sector.lightlevel,
    minlight: P_FindMinSurroundingLight(sector, sector.lightlevel),
    count: 0,
  };

  if (flash.minlight === flash.maxlight) flash.minlight = 0;

  // nothing special about it during gameplay
  sector.special = 0;

  if (!inSync) flash.count = (P_Random() & 7) + 1;
  else flash.count = 1;

  P_AddThinker(flash);
  return flash;
}

// port of EV_StartLightStrobing (p_lights.c 218-230)
// Start strobing lights (usually from a trigger)
export function EV_StartLightStrobing(line) {
  let secnum = -1;
  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    const sec = sectors[secnum];
    if (sec.specialdata) continue;

    P_SpawnStrobeFlash(sec, SLOWDARK, 0);
  }
}

// port of EV_TurnTagLightsOff (p_lights.c 236-260)
// TURN LINE'S TAG LIGHTS OFF
export function EV_TurnTagLightsOff(line) {
  for (let j = 0; j < numsectors; j++) {
    const sector = sectors[j];
    if (sector.tag === line.tag) {
      let min = sector.lightlevel;
      for (let i = 0; i < sector.linecount; i++) {
        const templine = sector.lines[i];
        const tsec = getNextSector(templine, sector);
        if (!tsec) continue;
        if (tsec.lightlevel < min) min = tsec.lightlevel;
      }
      sector.lightlevel = min;
    }
  }
}

// port of EV_LightTurnOn (p_lights.c 266-299)
// TURN LINE'S TAG LIGHTS ON
export function EV_LightTurnOn(line, bright) {
  for (let i = 0; i < numsectors; i++) {
    const sector = sectors[i];
    if (sector.tag === line.tag) {
      // bright = 0 means to search
      // for highest light level
      // surrounding sector
      if (!bright) {
        for (let j = 0; j < sector.linecount; j++) {
          const templine = sector.lines[j];
          const temp = getNextSector(templine, sector);

          if (!temp) continue;

          if (temp.lightlevel > bright) bright = temp.lightlevel;
        }
      }
      sector.lightlevel = bright;
    }
  }
}

// port of T_Glow (p_lights.c 305-330)
// Spawn glowing light
export function T_Glow(g) {
  switch (g.direction) {
    case -1:
      // DOWN
      g.sector.lightlevel -= GLOWSPEED;
      if (g.sector.lightlevel <= g.minlight) {
        g.sector.lightlevel += GLOWSPEED;
        g.direction = 1;
      }
      break;

    case 1:
      // UP
      g.sector.lightlevel += GLOWSPEED;
      if (g.sector.lightlevel >= g.maxlight) {
        g.sector.lightlevel -= GLOWSPEED;
        g.direction = -1;
      }
      break;
  }
}

// port of P_SpawnGlowingLight (p_lights.c 333-350)
export function P_SpawnGlowingLight(sector) {
  const g = {
    prev: null,
    next: null,
    function: T_Glow,
    sector,
    minlight: P_FindMinSurroundingLight(sector, sector.lightlevel),
    maxlight: sector.lightlevel,
    direction: -1,
  };

  P_AddThinker(g);

  sector.special = 0;
  return g;
}