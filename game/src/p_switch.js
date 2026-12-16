// Port of references/DOOM/linuxdoom-1.10/p_switch.c:
//   lines 1-274 (M11i): switches, buttons, two-state animation.
//   lines 275-654 (M11j): P_UseSpecialLine, the whole switch.
//
// doomdef.h / p_spec.h facts used here:
//   MAXSWITCHES 50, MAXBUTTONS 16, BUTTONTIME 35 (p_spec.h 241-247)
//   bwhere_e: top = 0, middle = 1, bottom = 2 (p_spec.h 220-222)
//   button_t: {line, where, btexture, btimer, soundorg} (p_spec.h 226-235)

import { R_TextureNumForName } from './r_data.js';
import { sides, ML_SECRET } from './p_setup.js';
import { sfx_swtchn, sfx_swtchx } from './gen/sounds.js';
// M15: switch/button sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import { S } from './doomstat.js';
import {
  EV_VerticalDoor,
  EV_DoLockedDoor,
  EV_DoDoor,
  normal,
  close,
  open,
  blazeRaise,
  blazeOpen,
  blazeClose,
} from './p_doors.js';
import {
  EV_DoFloor,
  EV_BuildStairs,
  build8,
  turbo16,
  raiseFloorToNearest,
  lowerFloorToLowest,
  turboLower,
  raiseFloorCrush,
  raiseFloor,
  lowerFloor,
  raiseFloorTurbo,
  raiseFloor512,
} from './p_floor.js';
import {
  EV_DoPlat,
  raiseAndChange,
  raiseToNearestAndChange,
  downWaitUpStay,
  blazeDWUS,
} from './p_plats.js';
import { EV_DoCeiling, lowerToFloor, crushAndRaise } from './p_ceilng.js';
import { EV_LightTurnOn } from './p_lights.js';
// M11o: G_ExitLevel (g_game.c) — the exit switch (linedef special 11) sets
// S.gameaction = ga_completed. The p_switch <-> g_game import cycle is safe
// (ES modules hoist function declarations; nothing runs at module load time).
import { G_ExitLevel } from './g_game.js';

// doomdef.h gamemode_t (g_game.js / p_user.js keep their own copies too).
const registered = 1;
const commercial = 2;

// p_spec.h 220-222: bwhere_e.
export const top = 0;
export const middle = 1;
export const bottom = 2;

// p_spec.h 241-247.
export const MAXSWITCHES = 50;
export const MAXBUTTONS = 16;
export const BUTTONTIME = 35;

//
// CHANGE THE TEXTURE OF A WALL SWITCH TO ITS OPPOSITE
//
// port of C: switchlist_t alphSwitchList[] (p_switch.c 51-96).
// C {"\0","\0",0} terminator becomes an empty-name entry with episode 0.
export const alphSwitchList = [
  // Doom shareware episode 1 switches
  { name1: 'SW1BRCOM', name2: 'SW2BRCOM', episode: 1 },
  { name1: 'SW1BRN1', name2: 'SW2BRN1', episode: 1 },
  { name1: 'SW1BRN2', name2: 'SW2BRN2', episode: 1 },
  { name1: 'SW1BRNGN', name2: 'SW2BRNGN', episode: 1 },
  { name1: 'SW1BROWN', name2: 'SW2BROWN', episode: 1 },
  { name1: 'SW1COMM', name2: 'SW2COMM', episode: 1 },
  { name1: 'SW1COMP', name2: 'SW2COMP', episode: 1 },
  { name1: 'SW1DIRT', name2: 'SW2DIRT', episode: 1 },
  { name1: 'SW1EXIT', name2: 'SW2EXIT', episode: 1 },
  { name1: 'SW1GRAY', name2: 'SW2GRAY', episode: 1 },
  { name1: 'SW1GRAY1', name2: 'SW2GRAY1', episode: 1 },
  { name1: 'SW1METAL', name2: 'SW2METAL', episode: 1 },
  { name1: 'SW1PIPE', name2: 'SW2PIPE', episode: 1 },
  { name1: 'SW1SLAD', name2: 'SW2SLAD', episode: 1 },
  { name1: 'SW1STARG', name2: 'SW2STARG', episode: 1 },
  { name1: 'SW1STON1', name2: 'SW2STON1', episode: 1 },
  { name1: 'SW1STON2', name2: 'SW2STON2', episode: 1 },
  { name1: 'SW1STONE', name2: 'SW2STONE', episode: 1 },
  { name1: 'SW1STRTN', name2: 'SW2STRTN', episode: 1 },

  // Doom registered episodes 2&3 switches
  { name1: 'SW1BLUE', name2: 'SW2BLUE', episode: 2 },
  { name1: 'SW1CMT', name2: 'SW2CMT', episode: 2 },
  { name1: 'SW1GARG', name2: 'SW2GARG', episode: 2 },
  { name1: 'SW1GSTON', name2: 'SW2GSTON', episode: 2 },
  { name1: 'SW1HOT', name2: 'SW2HOT', episode: 2 },
  { name1: 'SW1LION', name2: 'SW2LION', episode: 2 },
  { name1: 'SW1SATYR', name2: 'SW2SATYR', episode: 2 },
  { name1: 'SW1SKIN', name2: 'SW2SKIN', episode: 2 },
  { name1: 'SW1VINE', name2: 'SW2VINE', episode: 2 },
  { name1: 'SW1WOOD', name2: 'SW2WOOD', episode: 2 },

  // Doom II switches
  { name1: 'SW1PANEL', name2: 'SW2PANEL', episode: 3 },
  { name1: 'SW1ROCK', name2: 'SW2ROCK', episode: 3 },
  { name1: 'SW1MET2', name2: 'SW2MET2', episode: 3 },
  { name1: 'SW1WDMET', name2: 'SW2WDMET', episode: 3 },
  { name1: 'SW1BRIK', name2: 'SW2BRIK', episode: 3 },
  { name1: 'SW1MOD1', name2: 'SW2MOD1', episode: 3 },
  { name1: 'SW1ZIM', name2: 'SW2ZIM', episode: 3 },
  { name1: 'SW1STON6', name2: 'SW2STON6', episode: 3 },
  { name1: 'SW1TEK', name2: 'SW2TEK', episode: 3 },
  { name1: 'SW1MARB', name2: 'SW2MARB', episode: 3 },
  { name1: 'SW1SKULL', name2: 'SW2SKULL', episode: 3 },

  { name1: '', name2: '', episode: 0 },
];

// port of C: int switchlist[MAXSWITCHES * 2]; int numswitches;
// (p_switch.c 99-100). C globals are zero-initialized; the tail past
// numswitches*2 is never read.
export const switchlist = new Array(MAXSWITCHES * 2).fill(0);
export let numswitches = 0;

// port of C: button_t buttonlist[MAXBUTTONS]; (p_switch.c 101).
// button_t (p_spec.h 226-235): line, where (bwhere_e), btexture, btimer,
// soundorg. C soundorg is (mobj_t*)&line->frontsector->soundorg; in JS the
// sector's soundorg {x,y,z} object is used directly.
export const buttonlist = Array.from({ length: MAXBUTTONS }, () => ({
  line: null,
  where: top,
  btexture: 0,
  btimer: 0,
  soundorg: null,
}));

//
// P_InitSwitchList
// Only called at game initialization.
//
// port of P_InitSwitchList (p_switch.c 106-141).
export function P_InitSwitchList() {
  let episode = 1;

  if (S.gamemode === registered) episode = 2;
  else if (S.gamemode === commercial) episode = 3;

  let index = 0;
  for (let i = 0; i < MAXSWITCHES; i++) {
    if (!alphSwitchList[i].episode) {
      numswitches = Math.floor(index / 2);
      switchlist[index] = -1;
      break;
    }

    if (alphSwitchList[i].episode <= episode) {
      switchlist[index++] = R_TextureNumForName(alphSwitchList[i].name1);
      switchlist[index++] = R_TextureNumForName(alphSwitchList[i].name2);
    }
  }
}

//
// Start a button counting down till it turns off.
//
// port of P_StartButton (p_switch.c 146-186).
export function P_StartButton(line, w, texture, time) {
  // See if button is already pressed
  for (let i = 0; i < MAXBUTTONS; i++) {
    if (buttonlist[i].btimer && buttonlist[i].line === line) {
      return;
    }
  }

  for (let i = 0; i < MAXBUTTONS; i++) {
    if (!buttonlist[i].btimer) {
      buttonlist[i].line = line;
      buttonlist[i].where = w;
      buttonlist[i].btexture = texture;
      buttonlist[i].btimer = time;
      buttonlist[i].soundorg = line.frontsector.soundorg;
      return;
    }
  }

  throw new Error('P_StartButton: no button slots left!');
}

//
// Function that changes wall texture.
// Tell it if switch is ok to use again (1=yes, it's a button).
//
// port of P_ChangeSwitchTexture (p_switch.c 194-262). Note the C order is
// kept: line->special is zeroed BEFORE the exit-switch (11) sound check, so
// the sfx_swtchx branch only fires when useAgain is true.
export function P_ChangeSwitchTexture(line, useAgain) {
  if (!useAgain) line.special = 0;

  const texTop = sides[line.sidenum[0]].toptexture;
  const texMid = sides[line.sidenum[0]].midtexture;
  const texBot = sides[line.sidenum[0]].bottomtexture;

  let sound = sfx_swtchn;

  // EXIT SWITCH?
  if (line.special === 11) sound = sfx_swtchx;

  for (let i = 0; i < numswitches * 2; i++) {
    if (switchlist[i] === texTop) {
      // C quirk (p_switch.c:228): `buttonlist->soundorg` == buttonlist[0].
      // soundorg (the static array's first entry), not the matching button.
      S_StartSound(buttonlist[0].soundorg, sound);
      sides[line.sidenum[0]].toptexture = switchlist[i ^ 1];

      if (useAgain) P_StartButton(line, top, switchlist[i], BUTTONTIME);

      return;
    } else {
      if (switchlist[i] === texMid) {
        // C quirk (p_switch.c:240): buttonlist[0].soundorg, as above.
        S_StartSound(buttonlist[0].soundorg, sound);
        sides[line.sidenum[0]].midtexture = switchlist[i ^ 1];

        if (useAgain) P_StartButton(line, middle, switchlist[i], BUTTONTIME);

        return;
      } else {
        if (switchlist[i] === texBot) {
          // C quirk (p_switch.c:252): buttonlist[0].soundorg, as above.
          S_StartSound(buttonlist[0].soundorg, sound);
          sides[line.sidenum[0]].bottomtexture = switchlist[i ^ 1];

          if (useAgain) P_StartButton(line, bottom, switchlist[i], BUTTONTIME);

          return;
        }
      }
    }
  }
}

//
// P_UseSpecialLine
// A thing used a line special
//
// port of P_UseSpecialLine (p_switch.c 275-654). Every C case is ported.
// Two dependencies are not ported yet and are left as TODOs:
//   case 9  EV_DoDonut        (M11m, p_spec.c 1163+)
//   case 11 G_ExitLevel       (g_game.c)
//   case 51 G_SecretExitLevel (g_game.c)
export function P_UseSpecialLine(thing, line, side) {
  // Err...
  // Use the back sides of VERY SPECIAL lines...
  if (side) {
    switch (line.special) {
      case 124:
        // Sliding door open&close
        // UNUSED?
        break;

      default:
        return false;
    }
  }

  // Switches that other things can activate.
  if (!thing.player) {
    // never open secret doors
    if (line.flags & ML_SECRET) return false;

    switch (line.special) {
      case 1: // MANUAL DOOR RAISE
      case 32: // MANUAL BLUE
      case 33: // MANUAL RED
      case 34: // MANUAL YELLOW
        break;

      default:
        return false;
    }
  }

  // do something
  switch (line.special) {
    // MANUALS
    case 1: // Vertical Door
    case 26: // Blue Door/Locked
    case 27: // Yellow Door /Locked
    case 28: // Red Door /Locked

    case 31: // Manual door open
    case 32: // Blue locked door open
    case 33: // Red locked door open
    case 34: // Yellow locked door open

    case 117: // Blazing door raise
    case 118: // Blazing door open
      EV_VerticalDoor(line, thing);
      break;

    //UNUSED - Door Slide Open&Close
    // case 124:
    // EV_SlidingDoor (line, thing);
    // break;

    // SWITCHES
    case 7:
      // Build Stairs
      if (EV_BuildStairs(line, build8)) P_ChangeSwitchTexture(line, 0);
      break;

    case 9:
      // Change Donut
      // TODO M11m: EV_DoDonut not ported yet (p_spec.c 1163+).
      // C: if (EV_DoDonut(line)) P_ChangeSwitchTexture(line, 0);
      break;

    case 11:
      // Exit level
      P_ChangeSwitchTexture(line, 0);
      // port of p_switch.c: G_ExitLevel (); — sets S.gameaction = ga_completed.
      G_ExitLevel();
      break;

    case 14:
      // Raise Floor 32 and change texture
      if (EV_DoPlat(line, raiseAndChange, 32)) P_ChangeSwitchTexture(line, 0);
      break;

    case 15:
      // Raise Floor 24 and change texture
      if (EV_DoPlat(line, raiseAndChange, 24)) P_ChangeSwitchTexture(line, 0);
      break;

    case 18:
      // Raise Floor to next highest floor
      if (EV_DoFloor(line, raiseFloorToNearest))
        P_ChangeSwitchTexture(line, 0);
      break;

    case 20:
      // Raise Plat next highest floor and change texture
      if (EV_DoPlat(line, raiseToNearestAndChange, 0))
        P_ChangeSwitchTexture(line, 0);
      break;

    case 21:
      // PlatDownWaitUpStay
      if (EV_DoPlat(line, downWaitUpStay, 0)) P_ChangeSwitchTexture(line, 0);
      break;

    case 23:
      // Lower Floor to Lowest
      if (EV_DoFloor(line, lowerFloorToLowest))
        P_ChangeSwitchTexture(line, 0);
      break;

    case 29:
      // Raise Door
      if (EV_DoDoor(line, normal)) P_ChangeSwitchTexture(line, 0);
      break;

    case 41:
      // Lower Ceiling to Floor
      if (EV_DoCeiling(line, lowerToFloor)) P_ChangeSwitchTexture(line, 0);
      break;

    case 71:
      // Turbo Lower Floor
      if (EV_DoFloor(line, turboLower)) P_ChangeSwitchTexture(line, 0);
      break;

    case 49:
      // Ceiling Crush And Raise
      if (EV_DoCeiling(line, crushAndRaise)) P_ChangeSwitchTexture(line, 0);
      break;

    case 50:
      // Close Door
      if (EV_DoDoor(line, close)) P_ChangeSwitchTexture(line, 0);
      break;

    case 51:
      // Secret EXIT
      P_ChangeSwitchTexture(line, 0);
      // TODO: G_SecretExitLevel() not ported yet (g_game.c).
      break;

    case 55:
      // Raise Floor Crush
      if (EV_DoFloor(line, raiseFloorCrush)) P_ChangeSwitchTexture(line, 0);
      break;

    case 101:
      // Raise Floor
      if (EV_DoFloor(line, raiseFloor)) P_ChangeSwitchTexture(line, 0);
      break;

    case 102:
      // Lower Floor to Surrounding floor height
      if (EV_DoFloor(line, lowerFloor)) P_ChangeSwitchTexture(line, 0);
      break;

    case 103:
      // Open Door
      if (EV_DoDoor(line, open)) P_ChangeSwitchTexture(line, 0);
      break;

    case 111:
      // Blazing Door Raise (faster than TURBO!)
      if (EV_DoDoor(line, blazeRaise)) P_ChangeSwitchTexture(line, 0);
      break;

    case 112:
      // Blazing Door Open (faster than TURBO!)
      if (EV_DoDoor(line, blazeOpen)) P_ChangeSwitchTexture(line, 0);
      break;

    case 113:
      // Blazing Door Close (faster than TURBO!)
      if (EV_DoDoor(line, blazeClose)) P_ChangeSwitchTexture(line, 0);
      break;

    case 122:
      // Blazing PlatDownWaitUpStay
      if (EV_DoPlat(line, blazeDWUS, 0)) P_ChangeSwitchTexture(line, 0);
      break;

    case 127:
      // Build Stairs Turbo 16
      if (EV_BuildStairs(line, turbo16)) P_ChangeSwitchTexture(line, 0);
      break;

    case 131:
      // Raise Floor Turbo
      if (EV_DoFloor(line, raiseFloorTurbo)) P_ChangeSwitchTexture(line, 0);
      break;

    case 133:
      // BlzOpenDoor BLUE
    case 135:
      // BlzOpenDoor RED
    case 137:
      // BlzOpenDoor YELLOW
      if (EV_DoLockedDoor(line, blazeOpen, thing))
        P_ChangeSwitchTexture(line, 0);
      break;

    case 140:
      // Raise Floor 512
      if (EV_DoFloor(line, raiseFloor512)) P_ChangeSwitchTexture(line, 0);
      break;

    // BUTTONS
    case 42:
      // Close Door
      if (EV_DoDoor(line, close)) P_ChangeSwitchTexture(line, 1);
      break;

    case 43:
      // Lower Ceiling to Floor
      if (EV_DoCeiling(line, lowerToFloor)) P_ChangeSwitchTexture(line, 1);
      break;

    case 45:
      // Lower Floor to Surrounding floor height
      if (EV_DoFloor(line, lowerFloor)) P_ChangeSwitchTexture(line, 1);
      break;

    case 60:
      // Lower Floor to Lowest
      if (EV_DoFloor(line, lowerFloorToLowest))
        P_ChangeSwitchTexture(line, 1);
      break;

    case 61:
      // Open Door
      if (EV_DoDoor(line, open)) P_ChangeSwitchTexture(line, 1);
      break;

    case 62:
      // PlatDownWaitUpStay
      if (EV_DoPlat(line, downWaitUpStay, 1)) P_ChangeSwitchTexture(line, 1);
      break;

    case 63:
      // Raise Door
      if (EV_DoDoor(line, normal)) P_ChangeSwitchTexture(line, 1);
      break;

    case 64:
      // Raise Floor to ceiling
      if (EV_DoFloor(line, raiseFloor)) P_ChangeSwitchTexture(line, 1);
      break;

    case 66:
      // Raise Floor 24 and change texture
      if (EV_DoPlat(line, raiseAndChange, 24)) P_ChangeSwitchTexture(line, 1);
      break;

    case 67:
      // Raise Floor 32 and change texture
      if (EV_DoPlat(line, raiseAndChange, 32)) P_ChangeSwitchTexture(line, 1);
      break;

    case 65:
      // Raise Floor Crush
      if (EV_DoFloor(line, raiseFloorCrush)) P_ChangeSwitchTexture(line, 1);
      break;

    case 68:
      // Raise Plat to next highest floor and change texture
      if (EV_DoPlat(line, raiseToNearestAndChange, 0))
        P_ChangeSwitchTexture(line, 1);
      break;

    case 69:
      // Raise Floor to next highest floor
      if (EV_DoFloor(line, raiseFloorToNearest))
        P_ChangeSwitchTexture(line, 1);
      break;

    case 70:
      // Turbo Lower Floor
      if (EV_DoFloor(line, turboLower)) P_ChangeSwitchTexture(line, 1);
      break;

    case 114:
      // Blazing Door Raise (faster than TURBO!)
      if (EV_DoDoor(line, blazeRaise)) P_ChangeSwitchTexture(line, 1);
      break;

    case 115:
      // Blazing Door Open (faster than TURBO!)
      if (EV_DoDoor(line, blazeOpen)) P_ChangeSwitchTexture(line, 1);
      break;

    case 116:
      // Blazing Door Close (faster than TURBO!)
      if (EV_DoDoor(line, blazeClose)) P_ChangeSwitchTexture(line, 1);
      break;

    case 123:
      // Blazing PlatDownWaitUpStay
      // C quirk kept: amount is 0 here (and in case 122), not 1.
      if (EV_DoPlat(line, blazeDWUS, 0)) P_ChangeSwitchTexture(line, 1);
      break;

    case 132:
      // Raise Floor Turbo
      if (EV_DoFloor(line, raiseFloorTurbo)) P_ChangeSwitchTexture(line, 1);
      break;

    case 99:
      // BlzOpenDoor BLUE
    case 134:
      // BlzOpenDoor RED
    case 136:
      // BlzOpenDoor YELLOW
      if (EV_DoLockedDoor(line, blazeOpen, thing))
        P_ChangeSwitchTexture(line, 1);
      break;

    case 138:
      // Light Turn On
      EV_LightTurnOn(line, 255);
      P_ChangeSwitchTexture(line, 1);
      break;

    case 139:
      // Light Turn Off
      EV_LightTurnOn(line, 35);
      P_ChangeSwitchTexture(line, 1);
      break;
  }

  return true;
}