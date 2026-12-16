// d_items.js — items: key cards, artifacts, weapon, ammunition (M13).
// Port of references/DOOM/linuxdoom-1.10/d_items.c: the weaponinfo[NUMWEAPONS]
// table (d_items.c lines 46-128). The weaponinfo_t struct (d_items.h) is:
//   { ammo (ammotype_t), upstate, downstate, readystate, atkstate, flashstate }
// all state fields are `int` state indices (C stores state_t* offsets; here we
// store the state index into gen/info.js states[], same convention as the
// generated mobjinfo spawnstate / S_* constants).
//
// doomdef.h ammotype_t: am_noammo = -1, am_clip = 0, am_shell = 1,
// am_misl = 2, am_cell = 3. (Defined locally, same convention as g_game.js /
// st_stuff.js, to avoid a circular import.)
export const am_noammo = -1;
export const am_clip = 0;
export const am_shell = 1;
export const am_misl = 2;
export const am_cell = 3;
export const NUMAMMO = 4;

// NUMWEAPONS from w_inventory.h / doomdef.h is 9 (wp_fist .. wp_bfg). g_game.js
// exports NUMWEAPONS = 7 (the number of selectable weapon slots, w_dothing.h);
// the weaponinfo table is indexed by weapontype_t (0..8), so it has 9 entries.
import {
  S_PUNCHUP,
  S_PUNCHDOWN,
  S_PUNCH,
  S_PUNCH1,
  S_PISTOLUP,
  S_PISTOLDOWN,
  S_PISTOL,
  S_PISTOL1,
  S_PISTOLFLASH,
  S_SGUNUP,
  S_SGUNDOWN,
  S_SGUN,
  S_SGUN1,
  S_SGUNFLASH1,
  S_CHAINUP,
  S_CHAINDOWN,
  S_CHAIN,
  S_CHAIN1,
  S_CHAINFLASH1,
  S_MISSILEUP,
  S_MISSILEDOWN,
  S_MISSILE,
  S_MISSILE1,
  S_MISSILEFLASH1,
  S_PLASMAUP,
  S_PLASMADOWN,
  S_PLASMA,
  S_PLASMA1,
  S_PLASMAFLASH1,
  S_BFGUP,
  S_BFGDOWN,
  S_BFG,
  S_BFG1,
  S_BFGFLASH1,
  S_SAWUP,
  S_SAWDOWN,
  S_SAW,
  S_SAW1,
  S_DSGUNUP,
  S_DSGUNDOWN,
  S_DSGUN,
  S_DSGUN1,
  S_DSGUNFLASH1,
  S_NULL,
} from './gen/info.js';

// port of d_items.c weaponinfo[NUMWEAPONS].
// Each entry: { ammo, upstate, downstate, readystate, atkstate, flashstate }.
// State fields are state indices into gen/info.js states[] (C stores state_t*
// offsets; the S_* constants are the same indices).
export const weaponinfo = [
  {
    // fist
    ammo: am_noammo,
    upstate: S_PUNCHUP,
    downstate: S_PUNCHDOWN,
    readystate: S_PUNCH,
    atkstate: S_PUNCH1,
    flashstate: S_NULL,
  },
  {
    // pistol
    ammo: am_clip,
    upstate: S_PISTOLUP,
    downstate: S_PISTOLDOWN,
    readystate: S_PISTOL,
    atkstate: S_PISTOL1,
    flashstate: S_PISTOLFLASH,
  },
  {
    // shotgun
    ammo: am_shell,
    upstate: S_SGUNUP,
    downstate: S_SGUNDOWN,
    readystate: S_SGUN,
    atkstate: S_SGUN1,
    flashstate: S_SGUNFLASH1,
  },
  {
    // chaingun
    ammo: am_clip,
    upstate: S_CHAINUP,
    downstate: S_CHAINDOWN,
    readystate: S_CHAIN,
    atkstate: S_CHAIN1,
    flashstate: S_CHAINFLASH1,
  },
  {
    // missile launcher
    ammo: am_misl,
    upstate: S_MISSILEUP,
    downstate: S_MISSILEDOWN,
    readystate: S_MISSILE,
    atkstate: S_MISSILE1,
    flashstate: S_MISSILEFLASH1,
  },
  {
    // plasma rifle
    ammo: am_cell,
    upstate: S_PLASMAUP,
    downstate: S_PLASMADOWN,
    readystate: S_PLASMA,
    atkstate: S_PLASMA1,
    flashstate: S_PLASMAFLASH1,
  },
  {
    // bfg 9000
    ammo: am_cell,
    upstate: S_BFGUP,
    downstate: S_BFGDOWN,
    readystate: S_BFG,
    atkstate: S_BFG1,
    flashstate: S_BFGFLASH1,
  },
  {
    // chainsaw
    ammo: am_noammo,
    upstate: S_SAWUP,
    downstate: S_SAWDOWN,
    readystate: S_SAW,
    atkstate: S_SAW1,
    flashstate: S_NULL,
  },
  {
    // super shotgun
    ammo: am_shell,
    upstate: S_DSGUNUP,
    downstate: S_DSGUNDOWN,
    readystate: S_DSGUN,
    atkstate: S_DSGUN1,
    flashstate: S_DSGUNFLASH1,
  },
];