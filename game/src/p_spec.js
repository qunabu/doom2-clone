// port of p_spec.c (M11a: animations and helpers, C lines 1-490)
// Later M11 tasks append to this file: P_CrossSpecialLine (M11k/M11l),
// EV_DoDonut / P_ShootSpecialLine / P_PlayerInSpecialSector / P_UpdateSpecials /
// P_SpawnSpecials (M11m/M11n).
import { FRACUNIT, MAXINT } from './m_fixed.js';
import { W_CheckNumForName } from './w_wad.js';
import {
  R_FlatNumForName,
  R_TextureNumForName,
  R_CheckTextureNumForName,
  flattranslation,
  texturetranslation,
} from './r_data.js';
import { sectors, numsectors, lines, sides, numlines, ML_TWOSIDED } from './p_setup.js';
// M11k: P_CrossSpecialLine calls into these modules. Circular imports are
// fine (ES modules hoist function declarations); nothing is called at load time.
import {
  MT_ROCKET,
  MT_PLASMA,
  MT_BFG,
  MT_TROOPSHOT,
  MT_HEADSHOT,
  MT_BRUISERSHOT,
} from './gen/info.js';
import {
  EV_DoDoor,
  open,
  close,
  normal,
  close30ThenOpen,
  blazeRaise,
  blazeOpen,
  blazeClose,
  P_SpawnDoorCloseIn30,
  P_SpawnDoorRaiseIn5Mins,
} from './p_doors.js';
import {
  EV_DoFloor,
  EV_BuildStairs,
  lowerFloor,
  lowerFloorToLowest,
  turboLower,
  raiseFloor,
  raiseFloorToNearest,
  raiseFloorTurbo,
  raiseToTexture,
  lowerAndChange,
  raiseFloor24,
  raiseFloor24AndChange,
  raiseFloorCrush,
  build8,
  turbo16,
  T_MoveFloor,
  donutRaise,
  FLOORSPEED,
} from './p_floor.js';
import {
  EV_DoCeiling,
  EV_CeilingCrushStop,
  fastCrushAndRaise,
  crushAndRaise,
  raiseToHighest,
  lowerAndCrush,
  silentCrushAndRaise,
  activeceilings,
  MAXCEILINGS,
} from './p_ceilng.js';
import {
  EV_DoPlat,
  EV_StopPlat,
  downWaitUpStay,
  raiseToNearestAndChange,
  perpetualRaise,
  blazeDWUS,
  activeplats,
  MAXPLATS,
} from './p_plats.js';
import {
  EV_LightTurnOn,
  EV_StartLightStrobing,
  EV_TurnTagLightsOff,
  P_SpawnLightFlash,
  P_SpawnStrobeFlash,
  P_SpawnGlowingLight,
  P_SpawnFireFlicker,
  FASTDARK,
  SLOWDARK,
} from './p_lights.js';
// M11m: P_ShootSpecialLine / P_PlayerInSpecialSector / EV_DoDonut /
// P_CrossSpecialLine case 126 need these. M11n: P_UpdateSpecials and
// P_SpawnSpecials need buttonlist + the top/middle/bottom constants.
import {
  P_ChangeSwitchTexture,
  buttonlist,
  MAXBUTTONS,
  top,
  middle,
  bottom,
} from './p_switch.js';
// M13k: P_DamageMobj now lives in p_inter.js (real port of p_inter.c) and
// registers itself on the shared S object (S.P_DamageMobj) at module load.
// A static import of p_inter.js here would close the cycle
// p_mobj -> p_map -> p_spec -> p_inter -> p_pspr -> p_mobj and TDZ-error on
// p_pspr.js's top-level ACTIONS.* assignments (p_mobj.js is still
// mid-import-phase when p_pspr.js's body runs), so the forwarder below reads
// S.P_DamageMobj at call time instead. doomstat.js is a leaf module.
function P_DamageMobj(target, inflictor, source, damage) {
  if (S.P_DamageMobj) S.P_DamageMobj(target, inflictor, source, damage);
}
import { P_Random } from './m_random.js';
import { S } from './doomstat.js';
import { P_AddThinker } from './p_tick.js';
import { EV_Teleport } from './p_telept.js';
// M15: button-revert sound (s_sound.js port of s_sound.c). Does not close a
// cycle through p_pspr (s_sound -> g_game -> p_mobj -> p_map never imports
// p_pspr), so the ACTIONS TDZ hazard above does not apply.
import { S_StartSound } from './s_sound.js';
import { sfx_swtchn } from './gen/sounds.js';

//
// Animating textures and planes
// There is another anim_t used in wi_stuff, unrelated.
//

// port of p_spec.c anim_t struct:
//   typedef struct { boolean istexture; int picnum, basepic, numpics, speed; } anim_t;
// JS anim objects are the entries of the anims table below.

// port of p_spec.c animdef_t struct:
//   typedef struct { boolean istexture; char endname[9], startname[9]; int speed; } animdef_t;

// port of p_spec.c #define MAXANIMS 32
export const MAXANIMS = 32;

//
//      source animation definition
//
// port of p_spec.c animdefs[]
// Floor/ceiling animation sequences, defined by first and last frame,
// i.e. the flat (64x64 tile) name to be used.
// The full animation sequence is given using all the flats between the start
// and end entry, in the order found in the WAD file.
export const animdefs = [
  { istexture: false, endname: 'NUKAGE3', startname: 'NUKAGE1', speed: 8 },
  { istexture: false, endname: 'FWATER4', startname: 'FWATER1', speed: 8 },
  { istexture: false, endname: 'SWATER4', startname: 'SWATER1', speed: 8 },
  { istexture: false, endname: 'LAVA4', startname: 'LAVA1', speed: 8 },
  { istexture: false, endname: 'BLOOD3', startname: 'BLOOD1', speed: 8 },

  // DOOM II flat animations.
  { istexture: false, endname: 'RROCK08', startname: 'RROCK05', speed: 8 },
  { istexture: false, endname: 'SLIME04', startname: 'SLIME01', speed: 8 },
  { istexture: false, endname: 'SLIME08', startname: 'SLIME05', speed: 8 },
  { istexture: false, endname: 'SLIME12', startname: 'SLIME09', speed: 8 },

  { istexture: true, endname: 'BLODGR4', startname: 'BLODGR1', speed: 8 },
  { istexture: true, endname: 'SLADRIP3', startname: 'SLADRIP1', speed: 8 },

  { istexture: true, endname: 'BLODRIP4', startname: 'BLODRIP1', speed: 8 },
  { istexture: true, endname: 'FIREWALL', startname: 'FIREWALA', speed: 8 },
  { istexture: true, endname: 'GSTFONT3', startname: 'GSTFONT1', speed: 8 },
  { istexture: true, endname: 'FIRELAVA', startname: 'FIRELAV3', speed: 8 },
  { istexture: true, endname: 'FIREMAG3', startname: 'FIREMAG1', speed: 8 },
  { istexture: true, endname: 'FIREBLU2', startname: 'FIREBLU1', speed: 8 },
  { istexture: true, endname: 'ROCKRED3', startname: 'ROCKRED1', speed: 8 },

  { istexture: true, endname: 'BFALL4', startname: 'BFALL1', speed: 8 },
  { istexture: true, endname: 'SFALL4', startname: 'SFALL1', speed: 8 },
  { istexture: true, endname: 'WFALL4', startname: 'WFALL1', speed: 8 },
  { istexture: true, endname: 'DBRAIN4', startname: 'DBRAIN1', speed: 8 },

  { istexture: -1 }, // C terminator: {-1}
];

// port of p_spec.c `anim_t anims[MAXANIMS]; anim_t* lastanim;`
// C: anims is a zero-initialized BSS array; lastanim is a pointer.
// JS: anims is a pre-filled array of anim_t objects; lastanim is an index
// into anims (C pointer arithmetic becomes index arithmetic).
export const anims = Array.from({ length: MAXANIMS }, () => ({
  istexture: false,
  picnum: 0,
  basepic: 0,
  numpics: 0,
  speed: 0,
}));
export let lastanim = 0;

//
// P_InitPicAnims
//

// port of p_spec.c P_InitPicAnims()
export function P_InitPicAnims() {
  // Init animation
  lastanim = 0;
  for (let i = 0; animdefs[i].istexture !== -1; i++) {
    if (animdefs[i].istexture) {
      // different episode ?
      if (R_CheckTextureNumForName(animdefs[i].startname) === -1) continue;

      anims[lastanim].picnum = R_TextureNumForName(animdefs[i].endname);
      anims[lastanim].basepic = R_TextureNumForName(animdefs[i].startname);
    } else {
      if (W_CheckNumForName(animdefs[i].startname) === -1) continue;

      anims[lastanim].picnum = R_FlatNumForName(animdefs[i].endname);
      anims[lastanim].basepic = R_FlatNumForName(animdefs[i].startname);
    }

    anims[lastanim].istexture = animdefs[i].istexture;
    anims[lastanim].numpics = anims[lastanim].picnum - anims[lastanim].basepic + 1;

    if (anims[lastanim].numpics < 2)
      throw new Error(
        `P_InitPicAnims: bad cycle from ${animdefs[i].startname} to ${animdefs[i].endname}`
      );

    anims[lastanim].speed = animdefs[i].speed;
    lastanim++;
  }
}

//
// UTILITIES
//

//
// getSide()
// Will return a side_t*
//  given the number of the current sector,
//  the line number, and the side (0/1) that you want.
//
// port of p_spec.c getSide()
export function getSide(currentSector, line, side) {
  return sides[sectors[currentSector].lines[line].sidenum[side]];
}

//
// getSector()
// Will return a sector_t*
//  given the number of the current sector,
//  the line number and the side (0/1) that you want.
//
// port of p_spec.c getSector()
export function getSector(currentSector, line, side) {
  return sides[sectors[currentSector].lines[line].sidenum[side]].sector;
}

//
// twoSided()
// Given the sector number and the line number,
//  it will tell you whether the line is two-sided or not.
//
// port of p_spec.c twoSided()
// C returns the raw mask (ML_TWOSIDED = 4, or 0); callers test it as a boolean.
export function twoSided(sector, line) {
  return sectors[sector].lines[line].flags & ML_TWOSIDED;
}

//
// getNextSector()
// Return sector_t * of sector next to current.
// NULL if not two-sided line
//
// port of p_spec.c getNextSector()
export function getNextSector(line, sec) {
  if (!(line.flags & ML_TWOSIDED)) return null;

  if (line.frontsector === sec) return line.backsector;

  return line.frontsector;
}

//
// P_FindLowestFloorSurrounding()
// FIND LOWEST FLOOR HEIGHT IN SURROUNDING SECTORS
//
// port of p_spec.c P_FindLowestFloorSurrounding()
export function P_FindLowestFloorSurrounding(sec) {
  let floor = sec.floorheight;

  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    const other = getNextSector(check, sec);

    if (!other) continue;

    if (other.floorheight < floor) floor = other.floorheight;
  }
  return floor;
}

//
// P_FindHighestFloorSurrounding()
// FIND HIGHEST FLOOR HEIGHT IN SURROUNDING SECTORS
//
// port of p_spec.c P_FindHighestFloorSurrounding()
export function P_FindHighestFloorSurrounding(sec) {
  let floor = -500 * FRACUNIT;

  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    const other = getNextSector(check, sec);

    if (!other) continue;

    if (other.floorheight > floor) floor = other.floorheight;
  }
  return floor;
}

// port of p_spec.c #define MAX_ADJOINING_SECTORS 20
export const MAX_ADJOINING_SECTORS = 20;

//
// P_FindNextHighestFloor
// FIND NEXT HIGHEST FLOOR IN SURROUNDING SECTORS
// Note: this should be doable w/o a fixed array.
//
// port of p_spec.c P_FindNextHighestFloor()
export function P_FindNextHighestFloor(sec, currentheight) {
  let height = currentheight;

  const heightlist = new Array(MAX_ADJOINING_SECTORS);

  let h = 0;
  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    const other = getNextSector(check, sec);

    if (!other) continue;

    if (other.floorheight > height) heightlist[h++] = other.floorheight;

    // Check for overflow. Exit.
    if (h >= MAX_ADJOINING_SECTORS) {
      console.error('Sector with more than 20 adjoining sectors');
      break;
    }
  }

  // Find lowest height in list
  if (!h) return currentheight;

  let min = heightlist[0];

  // Range checking?
  for (let i = 1; i < h; i++) if (heightlist[i] < min) min = heightlist[i];

  return min;
}

//
// FIND LOWEST CEILING IN THE SURROUNDING SECTORS
//
// port of p_spec.c P_FindLowestCeilingSurrounding()
export function P_FindLowestCeilingSurrounding(sec) {
  let height = MAXINT;

  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    const other = getNextSector(check, sec);

    if (!other) continue;

    if (other.ceilingheight < height) height = other.ceilingheight;
  }
  return height;
}

//
// FIND HIGHEST CEILING IN THE SURROUNDING SECTORS
//
// port of p_spec.c P_FindHighestCeilingSurrounding()
export function P_FindHighestCeilingSurrounding(sec) {
  let height = 0;

  for (let i = 0; i < sec.linecount; i++) {
    const check = sec.lines[i];
    const other = getNextSector(check, sec);

    if (!other) continue;

    if (other.ceilingheight > height) height = other.ceilingheight;
  }
  return height;
}

//
// RETURN NEXT SECTOR # THAT LINE TAG REFERS TO
//
// port of p_spec.c P_FindSectorFromLineTag()
export function P_FindSectorFromLineTag(line, start) {
  for (let i = start + 1; i < numsectors; i++) if (sectors[i].tag === line.tag) return i;

  return -1;
}

//
// Find minimum light from an adjacent sector
//
// port of p_spec.c P_FindMinSurroundingLight()
export function P_FindMinSurroundingLight(sector, max) {
  let min = max;
  for (let i = 0; i < sector.linecount; i++) {
    const line = sector.lines[i];
    const check = getNextSector(line, sector);

    if (!check) continue;

    if (check.lightlevel < min) min = check.lightlevel;
  }
  return min;
}

//
// P_CrossSpecialLine
//
// port of p_spec.c P_CrossSpecialLine() (C lines 491-720, task M11k).
// M11l appends the remaining cases (C lines 721-957) and rewires the stub
// in p_map.js to this function.
export function P_CrossSpecialLine(linenum, side, thing) {
  let ok;

  const line = lines[linenum];

  //	Triggers that other things can activate
  if (!thing.player) {
    // Things that should NOT trigger specials...
    switch (thing.type) {
      case MT_ROCKET:
      case MT_PLASMA:
      case MT_BFG:
      case MT_TROOPSHOT:
      case MT_HEADSHOT:
      case MT_BRUISERSHOT:
        return;

      default:
        break;
    }

    ok = 0;
    switch (line.special) {
      case 39: // TELEPORT TRIGGER
      case 97: // TELEPORT RETRIGGER
      case 125: // TELEPORT MONSTERONLY TRIGGER
      case 126: // TELEPORT MONSTERONLY RETRIGGER
      case 4: // RAISE DOOR
      case 10: // PLAT DOWN-WAIT-UP-STAY TRIGGER
      case 88: // PLAT DOWN-WAIT-UP-STAY RETRIGGER
        ok = 1;
        break;
    }
    if (!ok) return;
  }

  // Note: could use some const's here.
  switch (line.special) {
    // TRIGGERS.
    // All from here to RETRIGGERS.
    case 2:
      // Open Door
      EV_DoDoor(line, open);
      line.special = 0;
      break;

    case 3:
      // Close Door
      EV_DoDoor(line, close);
      line.special = 0;
      break;

    case 4:
      // Raise Door
      EV_DoDoor(line, normal);
      line.special = 0;
      break;

    case 5:
      // Raise Floor
      EV_DoFloor(line, raiseFloor);
      line.special = 0;
      break;

    case 6:
      // Fast Ceiling Crush & Raise
      EV_DoCeiling(line, fastCrushAndRaise);
      line.special = 0;
      break;

    case 8:
      // Build Stairs
      EV_BuildStairs(line, build8);
      line.special = 0;
      break;

    case 10:
      // PlatDownWaitUp
      EV_DoPlat(line, downWaitUpStay, 0);
      line.special = 0;
      break;

    case 12:
      // Light Turn On - brightest near
      EV_LightTurnOn(line, 0);
      line.special = 0;
      break;

    case 13:
      // Light Turn On 255
      EV_LightTurnOn(line, 255);
      line.special = 0;
      break;

    case 16:
      // Close Door 30
      EV_DoDoor(line, close30ThenOpen);
      line.special = 0;
      break;

    case 17:
      // Start Light Strobing
      EV_StartLightStrobing(line);
      line.special = 0;
      break;

    case 19:
      // Lower Floor
      EV_DoFloor(line, lowerFloor);
      line.special = 0;
      break;

    case 22:
      // Raise floor to nearest height and change texture
      EV_DoPlat(line, raiseToNearestAndChange, 0);
      line.special = 0;
      break;

    case 25:
      // Ceiling Crush and Raise
      EV_DoCeiling(line, crushAndRaise);
      line.special = 0;
      break;

    case 30:
      // Raise floor to shortest texture height
      //  on either side of lines.
      EV_DoFloor(line, raiseToTexture);
      line.special = 0;
      break;

    case 35:
      // Lights Very Dark
      EV_LightTurnOn(line, 35);
      line.special = 0;
      break;

    case 36:
      // Lower Floor (TURBO)
      EV_DoFloor(line, turboLower);
      line.special = 0;
      break;

    case 37:
      // LowerAndChange
      EV_DoFloor(line, lowerAndChange);
      line.special = 0;
      break;

    case 38:
      // Lower Floor To Lowest
      EV_DoFloor(line, lowerFloorToLowest);
      line.special = 0;
      break;

    case 39:
      // TELEPORT!
      // TODO M11m: EV_Teleport(line, side, thing) - p_telept.js not ported yet
      line.special = 0;
      break;

    case 40:
      // RaiseCeilingLowerFloor
      EV_DoCeiling(line, raiseToHighest);
      EV_DoFloor(line, lowerFloorToLowest);
      line.special = 0;
      break;

    case 44:
      // Ceiling Crush
      EV_DoCeiling(line, lowerAndCrush);
      line.special = 0;
      break;

    case 52:
      // EXIT!
      // TODO: G_ExitLevel() not ported yet (g_game.c).
      break;

    case 53:
      // Perpetual Platform Raise
      EV_DoPlat(line, perpetualRaise, 0);
      line.special = 0;
      break;

    case 54:
      // Platform Stop
      EV_StopPlat(line);
      line.special = 0;
      break;

    case 56:
      // Raise Floor Crush
      EV_DoFloor(line, raiseFloorCrush);
      line.special = 0;
      break;

    case 57:
      // Ceiling Crush Stop
      EV_CeilingCrushStop(line);
      line.special = 0;
      break;

    case 58:
      // Raise Floor 24
      EV_DoFloor(line, raiseFloor24);
      line.special = 0;
      break;

    case 59:
      // Raise Floor 24 And Change
      EV_DoFloor(line, raiseFloor24AndChange);
      line.special = 0;
      break;

    case 104:
      // Turn lights off in sector(tag)
      EV_TurnTagLightsOff(line);
      line.special = 0;
      break;

    case 108:
      // Blazing Door Raise (faster than TURBO!)
      EV_DoDoor(line, blazeRaise);
      line.special = 0;
      break;

    case 109:
      // Blazing Door Open (faster than TURBO!)
      EV_DoDoor(line, blazeOpen);
      line.special = 0;
      break;

    case 100:
      // Build Stairs Turbo 16
      EV_BuildStairs(line, turbo16);
      line.special = 0;
      break;

    case 110:
      // Blazing Door Close (faster than TURBO!)
      EV_DoDoor(line, blazeClose);
      line.special = 0;
      break;

    case 119:
      // Raise floor to nearest surr. floor
      EV_DoFloor(line, raiseFloorToNearest);
      line.special = 0;
      break;

    case 121:
      // Blazing PlatDownWaitUpStay
      EV_DoPlat(line, blazeDWUS, 0);
      line.special = 0;
      break;

    case 124:
      // Secret EXIT
      // TODO: G_SecretExitLevel() not ported yet (g_game.c).
      break;

    case 125:
      // TELEPORT MonsterONLY
      if (!thing.player) {
        // TODO M11m: EV_Teleport(line, side, thing) - p_telept.js not ported yet
        line.special = 0;
      }
      break;

    case 130:
      // Raise Floor Turbo
      EV_DoFloor(line, raiseFloorTurbo);
      line.special = 0;
      break;

    case 141:
      // Silent Ceiling Crush & Raise
      EV_DoCeiling(line, silentCrushAndRaise);
      line.special = 0;
      break;

    // RETRIGGERS.  All from here till end.
    case 72:
      // Ceiling Crush
      EV_DoCeiling(line, lowerAndCrush);
      break;

    case 73:
      // Ceiling Crush and Raise
      EV_DoCeiling(line, crushAndRaise);
      break;

    case 74:
      // Ceiling Crush Stop
      EV_CeilingCrushStop(line);
      break;

    case 75:
      // Close Door
      EV_DoDoor(line, close);
      break;

    case 76:
      // Close Door 30
      EV_DoDoor(line, close30ThenOpen);
      break;

    case 77:
      // Fast Ceiling Crush & Raise
      EV_DoCeiling(line, fastCrushAndRaise);
      break;

    case 79:
      // Lights Very Dark
      EV_LightTurnOn(line, 35);
      break;

    case 80:
      // Light Turn On - brightest near
      EV_LightTurnOn(line, 0);
      break;

    case 81:
      // Light Turn On 255
      EV_LightTurnOn(line, 255);
      break;

    case 82:
      // Lower Floor To Lowest
      EV_DoFloor(line, lowerFloorToLowest);
      break;

    case 83:
      // Lower Floor
      EV_DoFloor(line, lowerFloor);
      break;

    case 84:
      // LowerAndChange
      EV_DoFloor(line, lowerAndChange);
      break;

    case 86:
      // Open Door
      EV_DoDoor(line, open);
      break;

    case 87:
      // Perpetual Platform Raise
      EV_DoPlat(line, perpetualRaise, 0);
      break;

    case 88:
      // PlatDownWaitUp
      EV_DoPlat(line, downWaitUpStay, 0);
      break;

    case 89:
      // Platform Stop
      EV_StopPlat(line);
      break;

    case 90:
      // Raise Door
      EV_DoDoor(line, normal);
      break;

    case 91:
      // Raise Floor
      EV_DoFloor(line, raiseFloor);
      break;

    case 92:
      // Raise Floor 24
      EV_DoFloor(line, raiseFloor24);
      break;

    case 93:
      // Raise Floor 24 And Change
      EV_DoFloor(line, raiseFloor24AndChange);
      break;

    case 94:
      // Raise Floor Crush
      EV_DoFloor(line, raiseFloorCrush);
      break;

    case 95:
      // Raise floor to nearest height
      // and change texture.
      EV_DoPlat(line, raiseToNearestAndChange, 0);
      break;

    case 96:
      // Raise floor to shortest texture height
      // on either side of lines.
      EV_DoFloor(line, raiseToTexture);
      break;

    case 97:
      // TELEPORT!
      // TODO M11m: EV_Teleport(line, side, thing) - p_telept.js not ported yet
      break;

    case 98:
      // Lower Floor (TURBO)
      EV_DoFloor(line, turboLower);
      break;

    case 105:
      // Blazing Door Raise (faster than TURBO!)
      EV_DoDoor(line, blazeRaise);
      break;

    case 106:
      // Blazing Door Open (faster than TURBO!)
      EV_DoDoor(line, blazeOpen);
      break;

    case 107:
      // Blazing Door Close (faster than TURBO!)
      EV_DoDoor(line, blazeClose);
      break;

    case 120:
      // Blazing PlatDownWaitUpStay.
      EV_DoPlat(line, blazeDWUS, 0);
      break;

    case 126:
      // TELEPORT MonsterONLY.
      if (!thing.player) {
        EV_Teleport(line, side, thing);
      }
      break;

    case 128:
      // Raise To Nearest Floor
      EV_DoFloor(line, raiseFloorToNearest);
      break;

    case 129:
      // Raise Floor Turbo
      EV_DoFloor(line, raiseFloorTurbo);
      break;
  }
}

//
// P_ShootSpecialLine
// A bullet or other projectile hit a special line
//
// port of p_spec.c P_ShootSpecialLine
// void P_ShootSpecialLine (mobj_t* thing, line_t* line)
export function P_ShootSpecialLine(thing, line) {
  let ok;

  //	Impacts that other things can activate.
  if (!thing.player) {
    ok = 0;
    switch (line.special) {
      case 46:
        // OPEN DOOR IMPACT
        ok = 1;
        break;
    }
    if (!ok) return;
  }

  switch (line.special) {
    case 24:
      // RAISE FLOOR
      EV_DoFloor(line, raiseFloor);
      P_ChangeSwitchTexture(line, 0);
      break;

    case 46:
      // OPEN DOOR
      EV_DoDoor(line, open);
      P_ChangeSwitchTexture(line, 1);
      break;

    case 47:
      // RAISE FLOOR NEAR AND CHANGE
      EV_DoPlat(line, raiseToNearestAndChange, 0);
      P_ChangeSwitchTexture(line, 0);
      break;
  }
}

// pw_ironfeet index into player.powers (d_player.h power_powerup_t; the
// pw_* enum lives in p_user.js and is not exported from there).
const pw_ironfeet = 3;

// C: CF_GODMODE (d_player.h cheatflags_t)
export const CF_GODMODE = 2;

// port of p_spec.c P_PlayerInSpecialSector
// void P_PlayerInSpecialSector (player_t* player)
// Called every tic frame that the player origin is in a special sector.
export function P_PlayerInSpecialSector(player) {
  const sector = player.mo.subsector.sector;

  // Falling, not all the way down yet?
  if (player.mo.z !== sector.floorheight) return;

  // Has hitten ground.
  switch (sector.special) {
    case 5:
      // HELLSLIME DAMAGE
      if (!player.powers[pw_ironfeet])
        if (!(S.leveltime & 0x1f)) P_DamageMobj(player.mo, null, null, 10);
      break;

    case 7:
      // NUKAGE DAMAGE
      if (!player.powers[pw_ironfeet])
        if (!(S.leveltime & 0x1f)) P_DamageMobj(player.mo, null, null, 5);
      break;

    case 16:
      // SUPER HELLSLIME DAMAGE
    case 4:
      // STROBE HURT
      if (!player.powers[pw_ironfeet] || P_Random() < 5) {
        if (!(S.leveltime & 0x1f)) P_DamageMobj(player.mo, null, null, 20);
      }
      break;

    case 9:
      // SECRET SECTOR
      player.secretcount++;
      sector.special = 0;
      break;

    case 11:
      // EXIT SUPER DAMAGE! (for E1M8 finale)
      player.cheats &= ~CF_GODMODE;

      if (!(S.leveltime & 0x1f)) P_DamageMobj(player.mo, null, null, 20);

      if (player.health <= 10) {
        // TODO: G_ExitLevel() not ported yet (g_game.c).
      }
      break;

    default:
      throw new Error(
        `P_PlayerInSpecialSector: unknown special ${sector.special}`
      ); // C: I_Error
  }
}

//
// EV_DoDonut
// Spawn the two floor movers of a donut-shaped raise/lower special.
//
// port of p_spec.c EV_DoDonut
// int EV_DoDonut (line_t* line)
export function EV_DoDonut(line) {
  let secnum = -1;
  let rtn = 0;

  while ((secnum = P_FindSectorFromLineTag(line, secnum)) >= 0) {
    const s1 = sectors[secnum];

    // ALREADY MOVING?  IF SO, KEEP GOING...
    if (s1.specialdata) continue;

    rtn = 1;
    const s2 = getNextSector(s1.lines[0], s1);
    for (let i = 0; i < s2.linecount; i++) {
      // C quirk kept verbatim: (!flags & ML_TWOSIDED) is always 0 because
      // ML_TWOSIDED is 4 and !flags is 0/1 (the original meant
      // !(flags & ML_TWOSIDED)).
      if (!s2.lines[i].flags & ML_TWOSIDED || s2.lines[i].backsector === s1)
        continue;
      const s3 = s2.lines[i].backsector;

      //	Spawn rising slime
      let floor = {
        prev: null,
        next: null,
        function: T_MoveFloor,
        type: donutRaise,
        crush: false,
        direction: 1,
        sector: s2,
        speed: (FLOORSPEED / 2) | 0,
        texture: s3.floorpic,
        newspecial: 0,
        floordestheight: s3.floorheight,
      };
      P_AddThinker(floor);
      s2.specialdata = floor;

      //	Spawn lowering donut-hole
      floor = {
        prev: null,
        next: null,
        function: T_MoveFloor,
        type: lowerFloor,
        crush: false,
        direction: -1,
        sector: s1,
        speed: (FLOORSPEED / 2) | 0,
        texture: 0,
        newspecial: 0,
        floordestheight: s3.floorheight,
      };
      P_AddThinker(floor);
      s1.specialdata = floor;
      break;
    }
  }
  return rtn;
}

//
// M11n: P_UpdateSpecials / P_SpawnSpecials (p_spec.c 1083-1162, 1239-1362).
//

// port of p_spec.c 1080-1081: boolean levelTimer; int levelTimeCount;
// (extern in p_spec.h 33-34, but grep shows they are read/written ONLY in
// p_spec.c -> module-level lets per 03-PORTING-RULES §6, not shared S.)
export let levelTimer = false;
export let levelTimeCount = 0;

// port of p_spec.c 1234-1235: short numlinespecials;
// line_t* linespeciallist[MAXLINEANIMS];  (MAXLINEANIMS = 64, p_spec.c:141)
export let numlinespecials = 0;
export let linespeciallist = [];

// port of p_spec.c P_UpdateSpecials (1083-1162).
export function P_UpdateSpecials() {
  // LEVEL TIMER
  if (levelTimer) {
    levelTimeCount--;
    if (!levelTimeCount) {
      // TODO: G_ExitLevel() not ported (g_game.c).
    }
  }

  // ANIMATE FLATS AND TEXTURES GLOBALLY
  // C: for (anim = anims; anim < lastanim; anim++) — lastanim is the count.
  for (let a = 0; a < lastanim; a++) {
    const anim = anims[a];
    for (let i = anim.basepic; i < anim.basepic + anim.numpics; i++) {
      // C: pic = anim->basepic + ((leveltime/anim->speed + i)%anim->numpics);
      const pic = anim.basepic + ((((S.leveltime / anim.speed) | 0) + i) % anim.numpics);
      if (anim.istexture) texturetranslation[i] = pic;
      else flattranslation[i] = pic;
    }
  }

  // ANIMATE LINE SPECIALS
  for (let i = 0; i < numlinespecials; i++) {
    const line = linespeciallist[i];
    switch (line.special) {
      case 48:
        sides[line.sidenum[0]].textureoffset += FRACUNIT;
        break;
    }
  }

  // DO BUTTONS
  for (let i = 0; i < MAXBUTTONS; i++) {
    if (buttonlist[i].btimer) {
      buttonlist[i].btimer--;
      if (!buttonlist[i].btimer) {
        switch (buttonlist[i].where) {
          case top:
            sides[buttonlist[i].line.sidenum[0]].toptexture = buttonlist[i].btexture;
            break;
          case middle:
            sides[buttonlist[i].line.sidenum[0]].midtexture = buttonlist[i].btexture;
            break;
          case bottom:
            sides[buttonlist[i].line.sidenum[0]].bottomtexture = buttonlist[i].btexture;
            break;
        }
        S_StartSound(buttonlist[i].soundorg, sfx_swtchn);
        // C memset(&buttonlist[i],0,sizeof(button_t)) -> reset every field
        // (where 0 == top):
        buttonlist[i].line = null;
        buttonlist[i].where = top;
        buttonlist[i].btexture = 0;
        buttonlist[i].btimer = 0;
        buttonlist[i].soundorg = null;
      }
    }
  }
}

// port of p_spec.c P_SpawnSpecials (1239-1362).
export function P_SpawnSpecials() {
  let sector;
  let i;

  // C: episode = 1; if (W_CheckNumForName("texture2") >= 0) episode = 2;
  // (episode is dead in C — never read afterwards; kept for fidelity.)
  let episode = 1;
  if (W_CheckNumForName('texture2') >= 0) episode = 2;

  // C: levelTimer = false; then M_CheckParm("-avg"/"-timer") + deathmatch set
  // levelTimer/levelTimeCount. M_CheckParm and deathmatch are not ported
  // (m_misc.c, M16), so levelTimer stays false.
  // TODO: M_CheckParm("-avg") / M_CheckParm("-timer") + deathmatch.
  levelTimer = false;

  // sector specials
  for (i = 0; i < numsectors; i++) {
    sector = sectors[i];
    if (!sector.special) continue;
    switch (sector.special) {
      case 1:
        P_SpawnLightFlash(sector);
        break;
      case 2:
        P_SpawnStrobeFlash(sector, FASTDARK, 0);
        break;
      case 3:
        P_SpawnStrobeFlash(sector, SLOWDARK, 0);
        break;
      case 4:
        P_SpawnStrobeFlash(sector, FASTDARK, 0);
        sector.special = 4;
        break;
      case 8:
        P_SpawnGlowingLight(sector);
        break;
      case 9:
        S.totalsecret++;
        break;
      case 10:
        P_SpawnDoorCloseIn30(sector);
        break;
      case 12:
        P_SpawnStrobeFlash(sector, SLOWDARK, 1);
        break;
      case 13:
        P_SpawnStrobeFlash(sector, FASTDARK, 1);
        break;
      case 14:
        P_SpawnDoorRaiseIn5Mins(sector, i);
        break;
      case 17:
        P_SpawnFireFlicker(sector);
        break;
    }
  }

  // line specials (scrolling walls etc.)
  numlinespecials = 0;
  for (i = 0; i < numlines; i++) {
    switch (lines[i].special) {
      case 48:
        linespeciallist[numlinespecials] = lines[i];
        numlinespecials++;
        break;
    }
  }

  // clear active ceilings / plats / buttons (C: for loops + memset)
  for (i = 0; i < MAXCEILINGS; i++) activeceilings[i] = null;
  for (i = 0; i < MAXPLATS; i++) activeplats[i] = null;
  for (i = 0; i < MAXBUTTONS; i++) {
    // C memset(&buttonlist[i],0,sizeof(button_t)) -> reset every field:
    buttonlist[i].line = null;
    buttonlist[i].where = top;
    buttonlist[i].btexture = 0;
    buttonlist[i].btimer = 0;
    buttonlist[i].soundorg = null;
  }

  // UNUSED: no horizontal sliders. // P_InitSlidingDoorFrames();
}