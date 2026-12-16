// M13a/M13b/M13c/M13d/M13e: p_pspr.js — weapon psprite state machine
// (port of p_pspr.c). brief/17-M13-SMALL.md task M13a: the p_pspr.c defines,
// P_SetPsprite and P_CalcSwing. M13b: the weapon state machine
// (P_BringUpWeapon, P_CheckAmmo, P_FireWeapon, P_DropWeapon). M13c:
// P_SetupPsprites, P_MovePsprites. M13d: A_WeaponReady, A_ReFire,
// A_CheckReload. M13e: A_Lower, A_Raise, A_GunFlash. M13n: P_BulletSlope,
// P_GunShot, A_FirePistol/A_FireShotgun/A_FireShotgun2/A_FireCGun. M13o:
// A_Punch, A_Saw, A_FireMissile, A_FireBFG, A_FirePlasma, A_Light0/1/2,
// A_BFGSpray, A_BFGsound.
//
// Pointer decisions (brief/17-M13-SMALL.md):
// - pspdef_t.state (C state_t*) is the states[] OBJECT: P_SetPsprite takes a
//   state NUMBER (statenum_t) and resolves states[stnum] itself.
// - Psprite actions are acp2: fn(player, psp), resolved through the ACTIONS
//   map in p_mobj.js. Mobj actions stay acp1: fn(mobj).
// - bulletslope / swingx / swingy are p_pspr.c file-local globals: module
//   lets here (not shared via doomstat.js).
import {
  states,
  S_PLAY_ATK1,
  S_PLAY_ATK2,
  S_PLAY,
  S_SAW,
  S_NULL,
  S_CHAIN1, // M13n: A_FireCGun flashstate pointer arithmetic
  // M13o: missile types for A_FireMissile / A_FireBFG / A_FirePlasma and
  // A_BFGSpray's extra BFG explosion.
  MT_ROCKET,
  MT_BFG,
  MT_PLASMA,
  MT_EXTRABFG,
} from './gen/info.js';
import {
  resolveAction,
  ACTIONS,
  P_SetMobjState,
  PST_DEAD,
  // M13o: A_BFGSpray spawns MT_EXTRABFG; A_FireMissile/A_FireBFG/
  // A_FirePlasma spawn the player missile; A_Saw sets MF_JUSTATTACKED.
  P_SpawnMobj,
  P_SpawnPlayerMissile,
  MF_JUSTATTACKED,
} from './p_mobj.js';
import {
  weaponinfo,
  am_noammo,
  am_clip,
  am_shell,
  am_misl,
  am_cell,
} from './d_items.js';
import { FRACBITS, FRACUNIT, FixedMul } from './m_fixed.js';
// M13o: ANG90 / ANG180 for A_Saw's turn-to-face-target and A_BFGSpray's
// angle spread.
import { FINEANGLES, FINEMASK, ANG90, ANG180 } from './tables.js';
import { finesine, finecosine } from './gen/tables.js';
import { S } from './doomstat.js';
// M13n: P_GunShot / A_FireShotgun2 use P_Random; P_BulletSlope / P_GunShot
// use the p_map.c hitscan entry points. No import cycle: only p_inter.js
// imports p_pspr.js, and p_map.js's dependency chain (p_mobj, p_spec,
// p_switch, ...) never imports p_inter.js or p_pspr.js.
// M13o: MELEERANGE (A_Punch / A_Saw) and P_DamageMobj (A_BFGSpray). The
// P_DamageMobj export here is p_map.js's forwarder that reads S.P_DamageMobj
// (registered by p_inter.js at load, side-effect imported by main.js), so
// p_pspr.js keeps a static import edge to p_map.js only — importing
// p_inter.js directly would close the p_pspr <-> p_inter cycle.
import { P_Random } from './m_random.js';
import { P_AimLineAttack, P_LineAttack, MELEERANGE, P_DamageMobj } from './p_map.js';
// M13o: A_Punch / A_Saw turn the player mobj to face S.linetarget.
import { R_PointToAngle2 } from './r_main.js';
// M15: weapon sounds (the `// TODO sound:` markers left by M13 become real
// S_StartSound calls). No import cycle: s_sound.js only imports w_wad,
// doomstat, g_game, m_random, r_main, gen/* and i_sound — never p_pspr.
import { S_StartSound } from './s_sound.js';
import {
  sfx_sawup,
  sfx_sawidl,
  sfx_pistol,
  sfx_shotgn,
  sfx_dshtgn,
  sfx_punch,
  sfx_sawful,
  sfx_sawhit,
  sfx_bfg,
} from './gen/sounds.js';

// p_pspr.c 44-52 defines.
export const LOWERSPEED = FRACUNIT * 6;
export const RAISESPEED = FRACUNIT * 6;
export const WEAPONBOTTOM = 128 * FRACUNIT;
export const WEAPONTOP = 32 * FRACUNIT;
// plasma cells for a bfg attack
export const BFGCELLS = 40;

// p_local.h: MISSILERANGE — the hitscan distance used by P_GunShot and the
// supershotgun spread (M13n). C: #define MISSILERANGE (32*64*FRACUNIT).
export const MISSILERANGE = 32 * 64 * FRACUNIT;

// p_pspr.h: ps_weapon=0, ps_flash=1, NUMPSPRITES=2.
export const ps_weapon = 0;
export const ps_flash = 1;
export const NUMPSPRITES = 2;

// doomdef.h 180-196 weapontype_t. NOTE: p_user.js currently keeps WRONG
// copies of these (brief/17-M13-SMALL.md "Known bug"); M13q fixes them there.
// These are the correct values, exported for the later M13 modules.
export const wp_fist = 0;
export const wp_pistol = 1;
export const wp_shotgun = 2;
export const wp_chaingun = 3;
export const wp_missile = 4;
export const wp_plasma = 5;
export const wp_bfg = 6;
export const wp_chainsaw = 7;
export const wp_supershotgun = 8;
export const wp_nochange = 9;

// doomdef.h gamemode_t — local copies, same convention as g_game.js/p_switch.js.
const shareware = 0;
const commercial = 2;

// doomdef.h button flags — local copy, same convention as g_game.js/p_user.js
// (each module keeps its own copy to avoid a circular import; p_pspr.js will
// be imported by p_user.js in M13q, and g_game.js imports p_user.js).
const BT_ATTACK = 1;

// doomdef.h powertype_t pw_strength — local copy, same convention as
// p_user.js / st_stuff.js / p_inter.js (A_Punch reads player.powers).
const pw_strength = 1;

// p_pspr.c 109-110: file-local globals, used by P_CalcSwing (and later A_Saw).
let swingx = 0;
let swingy = 0;

// p_pspr.c 598: file-local global, set by P_BulletSlope (M13n) and read by
// P_GunShot / A_FireShotgun2. C: fixed_t bulletslope.
let bulletslope = 0;

// port of P_SetPsprite (p_pspr.c 58-102).
// C: psp = &player->psprites[position]; state = &states[stnum];
//    if (state->action.acp2) state->action.acp2(player, psp);
// JS: pspdef_t.state is the states[] object; the action NAME string is
// resolved through the ACTIONS map and called as fn(player, psp).
export function P_SetPsprite(player, position, stnum) {
  const psp = player.psprites[position];
  let state;

  do {
    if (!stnum) {
      // object removed itself
      psp.state = null;
      break;
    }

    state = states[stnum];
    psp.state = state;
    psp.tics = state.tics; // could be 0

    if (state.misc1) {
      // coordinate set
      psp.sx = state.misc1 << FRACBITS;
      psp.sy = state.misc2 << FRACBITS;
    }

    // Call action routine. Modified handling: acp2(player, psp).
    if (state.action) {
      const fn = resolveAction(state.action);
      if (fn) {
        fn(player, psp);
        if (!psp.state) break;
      }
    }

    stnum = psp.state.nextstate;
  } while (!psp.tics);
  // an initial state of 0 could cycle through
}

// port of P_CalcSwing (p_pspr.c 112-128).
export function P_CalcSwing(player) {
  let swing;
  let angle;

  // OPTIMIZE: tablify this.
  // A LUT would allow for different modes,
  // and add flexibility.

  swing = player.bob;

  // C: angle = (FINEANGLES/70*leveltime)&FINEMASK — integer division first.
  angle = (((FINEANGLES / 70) | 0) * S.leveltime) & FINEMASK;
  swingx = FixedMul(swing, finesine[angle]);

  // C: angle = (FINEANGLES/70*leveltime+FINEANGLES/2)&FINEMASK
  angle = ((((FINEANGLES / 70) | 0) * S.leveltime + (FINEANGLES / 2)) & FINEMASK);
  swingy = -FixedMul(swingx, finesine[angle]);
}

// port of P_BringUpWeapon (p_pspr.c 138-154).
// Starts bringing the pending weapon up from the bottom of the screen.
export function P_BringUpWeapon(player) {
  let newstate;

  if (player.pendingweapon === wp_nochange) {
    player.pendingweapon = player.readyweapon;
  }

  if (player.pendingweapon === wp_chainsaw) {
    S_StartSound(player.mo, sfx_sawup);
  }

  newstate = weaponinfo[player.pendingweapon].upstate;

  player.pendingweapon = wp_nochange;
  player.psprites[ps_weapon].sy = WEAPONBOTTOM;

  P_SetPsprite(player, ps_weapon, newstate);
}

// port of P_CheckAmmo (p_pspr.c 161-240).
// Returns true if there is enough ammo to shoot.
// If not, selects the next weapon to use.
export function P_CheckAmmo(player) {
  let ammo;
  let count;

  ammo = weaponinfo[player.readyweapon].ammo;

  // Minimal amount for one shot varies.
  if (player.readyweapon === wp_bfg) {
    count = BFGCELLS;
  } else if (player.readyweapon === wp_supershotgun) {
    count = 2; // Double barrel.
  } else {
    count = 1; // Regular.
  }

  // Some do not need ammunition anyway.
  // Return if current ammunition sufficient.
  if (ammo === am_noammo || player.ammo[ammo] >= count) {
    return true;
  }

  // Out of ammo, pick a weapon to change to.
  // Preferences are set here.
  do {
    if (
      player.weaponowned[wp_plasma] &&
      player.ammo[am_cell] &&
      S.gamemode !== shareware
    ) {
      player.pendingweapon = wp_plasma;
    } else if (
      player.weaponowned[wp_supershotgun] &&
      player.ammo[am_shell] > 2 &&
      S.gamemode === commercial
    ) {
      player.pendingweapon = wp_supershotgun;
    } else if (player.weaponowned[wp_chaingun] && player.ammo[am_clip]) {
      player.pendingweapon = wp_chaingun;
    } else if (player.weaponowned[wp_shotgun] && player.ammo[am_shell]) {
      player.pendingweapon = wp_shotgun;
    } else if (player.ammo[am_clip]) {
      player.pendingweapon = wp_pistol;
    } else if (player.weaponowned[wp_chainsaw]) {
      player.pendingweapon = wp_chainsaw;
    } else if (player.weaponowned[wp_missile] && player.ammo[am_misl]) {
      player.pendingweapon = wp_missile;
    } else if (
      player.weaponowned[wp_bfg] &&
      player.ammo[am_cell] > 40 &&
      S.gamemode !== shareware
    ) {
      player.pendingweapon = wp_bfg;
    } else {
      // If everything fails.
      player.pendingweapon = wp_fist;
    }
  } while (player.pendingweapon === wp_nochange);

  // Now set appropriate weapon overlay.
  P_SetPsprite(player, ps_weapon, weaponinfo[player.readyweapon].downstate);

  return false;
}

// port of P_FireWeapon (p_pspr.c 246-257).
export function P_FireWeapon(player) {
  let newstate;

  if (!P_CheckAmmo(player)) {
    return;
  }

  P_SetMobjState(player.mo, S_PLAY_ATK1);
  newstate = weaponinfo[player.readyweapon].atkstate;
  P_SetPsprite(player, ps_weapon, newstate);
  // TODO: P_NoiseAlert (player.mo, player.mo) — p_mobj.c, not ported yet.
}

// port of P_DropWeapon (p_pspr.c 265-270).
// Player died, so put the weapon away.
export function P_DropWeapon(player) {
  P_SetPsprite(player, ps_weapon, weaponinfo[player.readyweapon].downstate);
}

// port of P_SetupPsprites (p_pspr.c 831-842).
export function P_SetupPsprites(player) {
  // remove all psprites
  for (let i = 0; i < NUMPSPRITES; i++) {
    player.psprites[i].state = null;
  }

  // spawn the gun
  player.pendingweapon = player.readyweapon;
  P_BringUpWeapon(player);
}

// port of P_MovePsprites (p_pspr.c 851-877).
// Called every tic by player thinking routine.
export function P_MovePsprites(player) {
  for (let i = 0; i < NUMPSPRITES; i++) {
    const psp = player.psprites[i];
    // a null state means not active
    const state = psp.state;
    if (state) {
      // drop tic count and possibly change state
      // a -1 tic count never changes
      if (psp.tics !== -1) {
        psp.tics--;
        if (!psp.tics) {
          P_SetPsprite(player, i, psp.state.nextstate);
        }
      }
    }
  }

  player.psprites[ps_flash].sx = player.psprites[ps_weapon].sx;
  player.psprites[ps_flash].sy = player.psprites[ps_weapon].sy;
}

// port of A_WeaponReady (p_pspr.c 281-334).
// acp2 psprite action: fn(player, psp).
export function A_WeaponReady(player, psp) {
  let newstate;
  let angle;

  // get out of attack state
  // C: player->mo->state == &states[S_PLAY_ATK1] — JS mobj.state IS the
  // states[] object, so compare objects directly.
  if (
    player.mo.state === states[S_PLAY_ATK1] ||
    player.mo.state === states[S_PLAY_ATK2]
  ) {
    P_SetMobjState(player.mo, S_PLAY);
  }

  if (player.readyweapon === wp_chainsaw && psp.state === states[S_SAW]) {
    S_StartSound(player.mo, sfx_sawidl);
  }

  // check for change
  //  if player is dead, put the weapon away
  if (player.pendingweapon !== wp_nochange || !player.health) {
    // change weapon
    //  (pending weapon should allready be validated)
    newstate = weaponinfo[player.readyweapon].downstate;
    P_SetPsprite(player, ps_weapon, newstate);
    return;
  }

  // check for fire
  //  the missile launcher and bfg do not auto fire
  if (player.cmd.buttons & BT_ATTACK) {
    if (
      !player.attackdown ||
      (player.readyweapon !== wp_missile && player.readyweapon !== wp_bfg)
    ) {
      player.attackdown = true;
      P_FireWeapon(player);
      return;
    }
  } else {
    player.attackdown = false;
  }

  // bob the weapon based on movement speed
  angle = (128 * S.leveltime) & FINEMASK;
  psp.sx = FRACUNIT + FixedMul(player.bob, finecosine[angle]);
  angle &= FINEANGLES / 2 - 1;
  psp.sy = WEAPONTOP + FixedMul(player.bob, finesine[angle]);
}

// port of A_ReFire (p_pspr.c 343-362).
// The player can re-fire the weapon without lowering it entirely.
export function A_ReFire(player, psp) {
  // check for fire
  //  (if a weaponchange is pending, let it go through instead)
  if (
    player.cmd.buttons & BT_ATTACK &&
    player.pendingweapon === wp_nochange &&
    player.health
  ) {
    player.refire++;
    P_FireWeapon(player);
  } else {
    player.refire = 0;
    P_CheckAmmo(player);
  }
}

// port of A_CheckReload (p_pspr.c 365-375).
export function A_CheckReload(player, psp) {
  P_CheckAmmo(player);
  // C has an #if 0 block (S_DSNR1 double-barrel reload) — dead code, skipped.
}

// port of A_Lower (p_pspr.c 384-416).
// acp2 psprite action: fn(player, psp).
// The weapon goes down; once it is fully below the screen, swap in the
// pending weapon and bring it up.
export function A_Lower(player, psp) {
  psp.sy += LOWERSPEED;

  // Is already down.
  if (psp.sy < WEAPONBOTTOM) return;

  // Player is dead.
  if (player.playerstate === PST_DEAD) {
    psp.sy = WEAPONBOTTOM;

    // don't bring weapon back up
    return;
  }

  // The old weapon has been lowered off the screen,
  // so change the weapon and start raising it
  if (!player.health) {
    // Player is dead, so keep the weapon off screen.
    P_SetPsprite(player, ps_weapon, S_NULL);
    return;
  }

  player.readyweapon = player.pendingweapon;

  P_BringUpWeapon(player);
}

// port of A_Raise (p_pspr.c 422-441).
// acp2 psprite action: fn(player, psp).
// The weapon comes up; once it is fully on screen, switch to the ready state.
export function A_Raise(player, psp) {
  let newstate;

  psp.sy -= RAISESPEED;

  if (psp.sy > WEAPONTOP) return;

  psp.sy = WEAPONTOP;

  // The weapon has been raised all the way,
  //  so change to the ready state.
  newstate = weaponinfo[player.readyweapon].readystate;

  P_SetPsprite(player, ps_weapon, newstate);
}

// port of A_GunFlash (p_pspr.c 448-455).
// acp2 psprite action: fn(player, psp).
// Shows the gun flash psprite and the attack frame on the player mobj.
export function A_GunFlash(player, psp) {
  P_SetMobjState(player.mo, S_PLAY_ATK2);
  P_SetPsprite(player, ps_flash, weaponinfo[player.readyweapon].flashstate);
}

// --- M13n: bullet/aim and pistol/shotgun fire actions (p_pspr.c 598-754) ---

// port of P_BulletSlope (p_pspr.c 601-619).
// Sets the module-local bulletslope by aiming at whatever the mobj faces,
// then +-45 degrees either side. C reads/writes the p_map.c global
// `linetarget`; here that is S.linetarget (set by P_AimLineAttack).
export function P_BulletSlope(mo) {
  let an;

  // see which target is to be aimed at
  an = mo.angle;
  bulletslope = P_AimLineAttack(mo, an, 16 * 64 * FRACUNIT);

  if (!S.linetarget) {
    // C: an += 1<<26 (angle_t wraps mod 2^32)
    an = (an + (1 << 26)) >>> 0;
    bulletslope = P_AimLineAttack(mo, an, 16 * 64 * FRACUNIT);
    if (!S.linetarget) {
      // C: an -= 2<<26
      an = (an - (2 << 26)) >>> 0;
      bulletslope = P_AimLineAttack(mo, an, 16 * 64 * FRACUNIT);
    }
  }
}

// port of P_GunShot (p_pspr.c 625-640).
// One hitscan shot along mo->angle (+/- spread when !accurate) with the
// slope set by the last P_BulletSlope call.
export function P_GunShot(mo, accurate) {
  let damage;
  let angle;

  damage = 5 * (P_Random() % 3 + 1);
  angle = mo.angle;

  if (!accurate) {
    // C: angle += (P_Random()-P_Random())<<18 (angle_t wraps mod 2^32)
    angle = (angle + ((P_Random() - P_Random()) << 18)) >>> 0;
  }

  P_LineAttack(mo, angle, MISSILERANGE, bulletslope, damage);
}

// port of A_FirePistol (p_pspr.c 646-662).
// acp2 psprite action: fn(player, psp).
export function A_FirePistol(player, psp) {
  S_StartSound(player.mo, sfx_pistol);

  P_SetMobjState(player.mo, S_PLAY_ATK2);
  player.ammo[weaponinfo[player.readyweapon].ammo]--;

  P_SetPsprite(player, ps_flash, weaponinfo[player.readyweapon].flashstate);

  P_BulletSlope(player.mo);
  P_GunShot(player.mo, !player.refire);
}

// port of A_FireShotgun (p_pspr.c 668-688).
// acp2 psprite action: fn(player, psp).
// One shell, seven inaccurate pellets.
export function A_FireShotgun(player, psp) {
  S_StartSound(player.mo, sfx_shotgn);
  P_SetMobjState(player.mo, S_PLAY_ATK2);

  player.ammo[weaponinfo[player.readyweapon].ammo]--;

  P_SetPsprite(player, ps_flash, weaponinfo[player.readyweapon].flashstate);

  P_BulletSlope(player.mo);

  for (let i = 0; i < 7; i++) {
    P_GunShot(player.mo, false);
  }
}

// port of A_FireShotgun2 (p_pspr.c 695-726).
// acp2 psprite action: fn(player, psp).
// Two shells, twenty pellets with extra angle AND slope spread.
export function A_FireShotgun2(player, psp) {
  let damage;
  let angle;

  S_StartSound(player.mo, sfx_dshtgn);
  P_SetMobjState(player.mo, S_PLAY_ATK2);

  player.ammo[weaponinfo[player.readyweapon].ammo] -= 2;

  P_SetPsprite(player, ps_flash, weaponinfo[player.readyweapon].flashstate);

  P_BulletSlope(player.mo);

  for (let i = 0; i < 20; i++) {
    damage = 5 * (P_Random() % 3 + 1);
    // C: angle = player->mo->angle + (P_Random()-P_Random())<<19
    angle = (player.mo.angle + ((P_Random() - P_Random()) << 19)) >>> 0;
    // C: slope = bulletslope + (P_Random()-P_Random())<<5 (fixed_t int math)
    P_LineAttack(
      player.mo,
      angle,
      MISSILERANGE,
      bulletslope + ((P_Random() - P_Random()) << 5),
      damage
    );
  }
}

// port of A_FireCGun (p_pspr.c 732-754).
// acp2 psprite action: fn(player, psp).
// Chaingun: one bullet per shot, flash frame picked by the current chain
// state (C pointer arithmetic flashstate + psp->state - &states[S_CHAIN1]
// becomes state-number arithmetic; psp.state is the states[] object).
export function A_FireCGun(player, psp) {
  S_StartSound(player.mo, sfx_pistol);

  if (!player.ammo[weaponinfo[player.readyweapon].ammo]) return;

  P_SetMobjState(player.mo, S_PLAY_ATK2);
  player.ammo[weaponinfo[player.readyweapon].ammo]--;

  P_SetPsprite(
    player,
    ps_flash,
    weaponinfo[player.readyweapon].flashstate +
      states.indexOf(psp.state) -
      S_CHAIN1
  );

  P_BulletSlope(player.mo);

  P_GunShot(player.mo, !player.refire);
}

// --- M13o: melee, missile, BFG and light actions (p_pspr.c 467-589,
// 761-823) ---

// port of A_Punch (p_pspr.c 467-495).
// acp2 psprite action: fn(player, psp). Melee fist attack: random 2-20
// damage (x10 with pw_strength), a jittered angle around mo->angle, a
// MELEERANGE hitscan, then turn to face the target if something was hit.
// C angle_t arithmetic wraps mod 2^32: the jittered angle gets >>> 0.
export function A_Punch(player, psp) {
  let damage = ((P_Random() % 10 + 1) << 1) | 0;

  if (player.powers[pw_strength]) damage *= 10;

  let angle = player.mo.angle;
  angle = (angle + (((P_Random() - P_Random()) << 18) | 0)) >>> 0;
  const slope = P_AimLineAttack(player.mo, angle, MELEERANGE);
  P_LineAttack(player.mo, angle, MELEERANGE, slope, damage);

  // turn to face target
  if (S.linetarget) {
    S_StartSound(player.mo, sfx_punch);
    player.mo.angle = R_PointToAngle2(
      player.mo.x,
      player.mo.y,
      S.linetarget.x,
      S.linetarget.y
    );
  }
}

// port of A_Saw (p_pspr.c 501-543).
// acp2 psprite action: fn(player, psp). Chainsaw attack: random 2-20
// damage, jittered angle, MELEERANGE+1 hitscan (so the puff doesn't skip
// the flash), then a small turn-to-face-target adjustment and
// MF_JUSTATTACKED so P_UserMove skips the next move. C compares the
// angle_t difference unsigned: diff = (angle - mo->angle) >>> 0, and
// -ANG90/20 parses as ((-ANG90) >>> 0) / 20 = 0x0C000000.
export function A_Saw(player, psp) {
  const damage = (2 * (P_Random() % 10 + 1)) | 0;
  let angle = player.mo.angle;
  angle = (angle + (((P_Random() - P_Random()) << 18) | 0)) >>> 0;

  // use meleerange + 1 so the puff doesn't skip the flash
  const slope = P_AimLineAttack(player.mo, angle, MELEERANGE + 1);
  P_LineAttack(player.mo, angle, MELEERANGE + 1, slope, damage);

  if (!S.linetarget) {
    S_StartSound(player.mo, sfx_sawful);
    return;
  }
  S_StartSound(player.mo, sfx_sawhit);

  // turn to face target
  angle = R_PointToAngle2(
    player.mo.x,
    player.mo.y,
    S.linetarget.x,
    S.linetarget.y
  );
  const diff = (angle - player.mo.angle) >>> 0;
  const negAng90_20 = (((0 - ANG90) >>> 0) / 20) | 0; // C: -ANG90/20 = 0x0C000000
  const ang90_20 = (ANG90 / 20) | 0;
  const ang90_21 = (ANG90 / 21) | 0;
  if (diff > ANG180) {
    if (diff < negAng90_20) player.mo.angle = (angle + ang90_21) >>> 0;
    else player.mo.angle = (player.mo.angle - ang90_20) >>> 0;
  } else {
    if (diff > ang90_20) player.mo.angle = (angle - ang90_21) >>> 0;
    else player.mo.angle = (player.mo.angle + ang90_20) >>> 0;
  }
  player.mo.flags |= MF_JUSTATTACKED;
}

// port of A_FireMissile (p_pspr.c 550-557).
// acp2 psprite action: fn(player, psp). Rocket launcher: spend one cell,
// spawn a MT_ROCKET player missile.
export function A_FireMissile(player, psp) {
  player.ammo[weaponinfo[player.readyweapon].ammo]--;
  P_SpawnPlayerMissile(player.mo, MT_ROCKET);
}

// port of A_FireBFG (p_pspr.c 563-570).
// acp2 psprite action: fn(player, psp). BFG: spend BFGCELLS (40) cells,
// spawn a MT_BFG player missile.
export function A_FireBFG(player, psp) {
  player.ammo[weaponinfo[player.readyweapon].ammo] -= BFGCELLS;
  P_SpawnPlayerMissile(player.mo, MT_BFG);
}

// port of A_FirePlasma (p_pspr.c 577-589).
// acp2 psprite action: fn(player, psp). Plasma gun: spend one cell, set the
// flash psprite to flashstate + (P_Random()&1) (the two flash frames), then
// spawn a MT_PLASMA player missile.
export function A_FirePlasma(player, psp) {
  player.ammo[weaponinfo[player.readyweapon].ammo]--;

  P_SetPsprite(
    player,
    ps_flash,
    weaponinfo[player.readyweapon].flashstate + (P_Random() & 1)
  );

  P_SpawnPlayerMissile(player.mo, MT_PLASMA);
}

// port of A_Light0 (p_pspr.c 761-764). acp2: fn(player, psp).
export function A_Light0(player, psp) {
  player.extralight = 0;
}

// port of A_Light1 (p_pspr.c 766-769). acp2: fn(player, psp).
export function A_Light1(player, psp) {
  player.extralight = 1;
}

// port of A_Light2 (p_pspr.c 771-774). acp2: fn(player, psp).
export function A_Light2(player, psp) {
  player.extralight = 2;
}

// port of A_BFGSpray (p_pspr.c 781-811).
// acp1 mobj action: fn(mobj) — the BFG missile's spawn state action. Spawn
// a BFG explosion on every monster in view: 40 angles spread across the
// missile's facing (ANG90/2 either side), each aimed with P_AimLineAttack
// from mo->target (the originator, i.e. the player) over 16*64*FRACUNIT;
// each hit spawns a MT_EXTRABFG explosion and takes 15 x (P_Random()&7 + 1)
// damage (average ~60, up to 120).
export function A_BFGSpray(mo) {
  const ang90_2 = (ANG90 / 2) | 0;
  const ang90_40 = (ANG90 / 40) | 0;
  for (let i = 0; i < 40; i++) {
    // offset angles from its attack angle
    const an = (mo.angle - ang90_2 + ang90_40 * i) >>> 0;

    // mo.target is the originator (player) of the missile
    P_AimLineAttack(mo.target, an, 16 * 64 * FRACUNIT);

    if (!S.linetarget) continue;

    P_SpawnMobj(
      S.linetarget.x,
      S.linetarget.y,
      S.linetarget.z + (S.linetarget.height >> 2),
      MT_EXTRABFG
    );

    let damage = 0;
    for (let j = 0; j < 15; j++) damage += (P_Random() & 7) + 1;

    P_DamageMobj(S.linetarget, mo.target, mo.target, damage);
  }
}

// port of A_BFGsound (p_pspr.c 817-823). acp2: fn(player, psp).
export function A_BFGsound(player, psp) {
  S_StartSound(player.mo, sfx_bfg);
}

// Register the M13d/M13e psprite actions (acp2: fn(player, psp)).
ACTIONS.A_WeaponReady = A_WeaponReady;
ACTIONS.A_ReFire = A_ReFire;
ACTIONS.A_CheckReload = A_CheckReload;
ACTIONS.A_Lower = A_Lower;
ACTIONS.A_Raise = A_Raise;
ACTIONS.A_GunFlash = A_GunFlash;
// Register the M13n fire actions (acp2: fn(player, psp)).
ACTIONS.A_FirePistol = A_FirePistol;
ACTIONS.A_FireShotgun = A_FireShotgun;
ACTIONS.A_FireShotgun2 = A_FireShotgun2;
ACTIONS.A_FireCGun = A_FireCGun;
// Register the M13o actions. A_BFGSpray is the only acp1 mobj action
// (fn(mobj), called by P_SetMobjState); the rest are acp2 (fn(player, psp)).
ACTIONS.A_Punch = A_Punch;
ACTIONS.A_Saw = A_Saw;
ACTIONS.A_FireMissile = A_FireMissile;
ACTIONS.A_FireBFG = A_FireBFG;
ACTIONS.A_FirePlasma = A_FirePlasma;
ACTIONS.A_Light0 = A_Light0;
ACTIONS.A_Light1 = A_Light1;
ACTIONS.A_Light2 = A_Light2;
ACTIONS.A_BFGSpray = A_BFGSpray;
ACTIONS.A_BFGsound = A_BFGsound;

// M13q: P_SetupPsprites / P_MovePsprites are called from p_mobj.js
// (P_SpawnPlayer) and p_user.js (P_PlayerThink / P_DeathThink). Those modules
// cannot statically import p_pspr.js: this module's top-level ACTIONS.*
// assignments above read the ACTIONS binding from p_mobj.js, which would
// TDZ-error while p_mobj.js is still mid-import-phase (the same trap that is
// documented on the P_DamageMobj forwarder in p_map.js). Register them on the
// shared S object instead; the callers guard with `if (S.P_*)`.
S.P_SetupPsprites = P_SetupPsprites;
S.P_MovePsprites = P_MovePsprites;