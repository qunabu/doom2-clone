// p_user.js — player POV bobbing, movement, death and per-tick think.
// Port of p_user.c (linuxdoom-1.10).
//
// M10g. Deferred callees are NOT imported here (they arrive in M11/M13):
//   P_MovePsprites          -> M13
// M11n: P_PlayerInSpecialSector (p_spec.js) and P_UseLines (p_map.js) have
// arrived; they are imported below and called from P_PlayerThink (the old
// "// TODO M11" call-site notes are replaced by the real calls).

import { FRACUNIT, FixedMul } from './m_fixed.js';
import {
  ANG90,
  ANG180,
  FINEANGLES,
  FINEMASK,
  ANGLETOFINESHIFT,
} from './tables.js';
import { finesine, finecosine } from './gen/tables.js';
import { S_PLAY, S_PLAY_RUN1, states } from './gen/info.js';
import { S } from './doomstat.js';
import { R_PointToAngle2 } from './r_main.js';
import {
  VIEWHEIGHT,
  CF_NOMOMENTUM,
  MF_NOCLIP,
  MF_JUSTATTACKED,
  MF_SHADOW,
  PST_LIVE,
  PST_DEAD,
  PST_REBORN,
  P_SetMobjState,
} from './p_mobj.js';
// M11n: special sector + use-line handling (C p_user.c P_PlayerThink).
// Cycles p_user -> p_map/p_spec -> p_tick -> p_user are safe: function
// declarations only, nothing called at module load time.
import { P_PlayerInSpecialSector } from './p_spec.js';
import { P_UseLines } from './p_map.js';

// Index of the special effects (INVUL inverse) map. (p_user.c)
const INVERSECOLORMAP = 32;

// 16 pixels of bob (p_user.c)
const MAXBOB = 0x100000;

// 10 degree angle (p_user.c, P_DeathThink)
const ANG5 = (ANG90 / 18) | 0;

// Cheat flag: no clipping (d_player.h cheats).
const CF_NOCLIP = 1;

// Button constants (d_event.h). Exported for G_BuildTiccmd (M10h).
export const BT_ATTACK = 1;
export const BT_USE = 2;
export const BT_CHANGE = 4;
export const BT_SPECIAL = 128;
export const BT_WEAPONMASK = 56;
export const BT_WEAPONSHIFT = 3;

// Weapon types (doomdef.h weapontype_t). M13q: corrected to the doomdef.h
// values. The old local copies were wrong: wp_chainsaw was 3 (that is
// wp_chaingun), wp_supershotgun was 4 (that is wp_missile), wp_plasma was 7
// (that is wp_chainsaw) and wp_bfg was 8 (that is wp_supershotgun).
const wp_fist = 0;
const wp_shotgun = 2;
const wp_chainsaw = 7;
const wp_supershotgun = 8;
const wp_plasma = 5;
const wp_bfg = 6;

// Power-up types (doomdef.h powertype_t).
const pw_invulnerability = 0;
const pw_strength = 1;
const pw_invisibility = 2;
const pw_ironfeet = 3;
const pw_infrared = 4;

// Game modes (gamemode_t). shareware is the default until M10h adds
// gameversion/gamemode to S; commercial is Doom II / registered rules.
const shareware = 0;
const commercial = 2;

// port of P_Thrust (p_mobj.c) — moves the given origin along a given angle.
// Not present in p_mobj.js (M10e did not port it); P_MovePlayer needs it.
export function P_Thrust(player, angle, move) {
  // C: angle >>= ANGLETOFINESHIFT (angle_t unsigned logical shift).
  angle >>>= ANGLETOFINESHIFT;
  player.mo.momx += FixedMul(move, finecosine[angle]);
  player.mo.momy += FixedMul(move, finesine[angle]);
}

// port of P_CalcHeight (p_user.c 77-147) — walking / running height adjustment.
export function P_CalcHeight(player) {
  let bob;

  // onground is not a JS global; compute inline (mo.z <= mo.floorz),
  // matching how p_mobj.js does it.
  const onground = player.mo.z <= player.mo.floorz;

  // Regular movement bobbing (needs to be calculated for gun swing
  // even if not on ground).
  player.bob =
    FixedMul(player.mo.momx, player.mo.momx) +
    FixedMul(player.mo.momy, player.mo.momy);

  player.bob >>= 2;

  if (player.bob > MAXBOB) player.bob = MAXBOB;

  if ((player.cheats & CF_NOMOMENTUM) || !onground) {
    player.viewz = player.mo.z + VIEWHEIGHT;

    if (player.viewz > player.mo.ceilingz - 4 * FRACUNIT)
      player.viewz = player.mo.ceilingz - 4 * FRACUNIT;

    player.viewz = player.mo.z + player.viewheight;
    return;
  }

  // C: angle = (FINEANGLES/20*leveltime)&FINEMASK  (integer division first).
  const angle = ((FINEANGLES / 20 | 0) * S.leveltime) & FINEMASK;
  bob = FixedMul(player.bob >> 1, finesine[angle]);

  // move viewheight
  if (player.playerstate === PST_LIVE) {
    player.viewheight += player.deltaviewheight;

    if (player.viewheight > VIEWHEIGHT) {
      player.viewheight = VIEWHEIGHT;
      player.deltaviewheight = 0;
    }

    if (player.viewheight < VIEWHEIGHT / 2) {
      player.viewheight = VIEWHEIGHT / 2;
      if (player.deltaviewheight <= 0) player.deltaviewheight = 1;
    }

    if (player.deltaviewheight) {
      player.deltaviewheight += FRACUNIT / 4;
      if (!player.deltaviewheight) player.deltaviewheight = 1;
    }
  }
  player.viewz = player.mo.z + player.viewheight + bob;

  if (player.viewz > player.mo.ceilingz - 4 * FRACUNIT)
    player.viewz = player.mo.ceilingz - 4 * FRACUNIT;
}

// port of P_MovePlayer (p_user.c 148-181).
export function P_MovePlayer(player) {
  const cmd = player.cmd;

  // C: player->mo->angle += (cmd->angleturn<<16);  angle_t unsigned wrap.
  player.mo.angle = (player.mo.angle + (cmd.angleturn << 16)) >>> 0;

  // Do not let the player control movement if not onground.
  const onground = player.mo.z <= player.mo.floorz;

  if (cmd.forwardmove && onground)
    P_Thrust(player, player.mo.angle, cmd.forwardmove * 2048);

  if (cmd.sidemove && onground)
    P_Thrust(player, player.mo.angle - ANG90, cmd.sidemove * 2048);

  if (
    (cmd.forwardmove || cmd.sidemove) &&
    player.mo.state === states[S_PLAY]
  ) {
    P_SetMobjState(player.mo, S_PLAY_RUN1);
  }
}

// port of P_DeathThink (p_user.c 182-235) — fall on your face when dying.
export function P_DeathThink(player) {
  let angle;
  let delta;

  // port of p_user.c: P_MovePsprites (player); — M13q: p_pspr.js registers
  // P_MovePsprites on S at load time (a static import of p_pspr.js here risks
  // closing an import cycle — p_pspr.js imports p_map.js/p_mobj.js and runs
  // top-level ACTIONS.* side effects — so the S-indirection used for
  // P_DamageMobj / P_SetupPsprites is used here too). Guarded so bare unit
  // tests that never load p_pspr.js keep the previous no-op behavior.
  if (S.P_MovePsprites) S.P_MovePsprites(player);

  // fall to the ground
  if (player.viewheight > 6 * FRACUNIT) player.viewheight -= FRACUNIT;

  if (player.viewheight < 6 * FRACUNIT) player.viewheight = 6 * FRACUNIT;

  player.deltaviewheight = 0;
  P_CalcHeight(player);

  // player.attacker arrives with M12-M14; until then it is undefined (falsy),
  // so the face-attacker branch is skipped (matching the C else path).
  if (player.attacker && player.attacker !== player.mo) {
    angle = R_PointToAngle2(
      player.mo.x,
      player.mo.y,
      player.attacker.x,
      player.attacker.y,
    );

    delta = (angle - player.mo.angle) >>> 0;

    // C: delta < ANG5 || delta > (unsigned)-ANG5
    if (delta < ANG5 || delta > (-ANG5 >>> 0)) {
      // Looking at killer, so fade damage flash down.
      player.mo.angle = angle;

      if (player.damagecount) player.damagecount--;
    } else if (delta < ANG180) {
      player.mo.angle = (player.mo.angle + ANG5) >>> 0;
    } else {
      player.mo.angle = (player.mo.angle - ANG5) >>> 0;
    }
  } else if (player.damagecount) {
    player.damagecount--;
  }

  if (player.cmd.buttons & BT_USE) player.playerstate = PST_REBORN;
}

// port of P_PlayerThink (p_user.c 236-386).
export function P_PlayerThink(player) {
  const cmd = player.cmd;
  let newweapon;

  // gamemode is not in S until M10h; default to shareware (0).
  const gamemode = S.gamemode ?? shareware;

  // fixme: do this in the cheat code
  if (player.cheats & CF_NOCLIP) player.mo.flags |= MF_NOCLIP;
  else player.mo.flags &= ~MF_NOCLIP;

  // chain saw run forward
  if (player.mo.flags & MF_JUSTATTACKED) {
    cmd.angleturn = 0;
    cmd.forwardmove = 0xc800 / 512; // 100
    cmd.sidemove = 0;
    player.mo.flags &= ~MF_JUSTATTACKED;
  }

  if (player.playerstate === PST_DEAD) {
    P_DeathThink(player);
    return;
  }

  // Move around. Reactiontime prevents movement for a bit after a teleport.
  if (player.mo.reactiontime) player.mo.reactiontime--;
  else P_MovePlayer(player);

  P_CalcHeight(player);

  // port of p_user.c: if (player->mo->subsector->sector->special)
  //     P_PlayerInSpecialSector (player);
  if (player.mo.subsector && player.mo.subsector.sector.special)
    P_PlayerInSpecialSector(player);

  // Check for weapon change.

  // A special event has no other buttons.
  if (cmd.buttons & BT_SPECIAL) cmd.buttons = 0;

  if (cmd.buttons & BT_CHANGE) {
    // The actual changing of the weapon is done when the weapon psprite can
    // do it (read: not in the middle of an attack).
    newweapon = (cmd.buttons & BT_WEAPONMASK) >> BT_WEAPONSHIFT;

    if (
      newweapon === wp_fist &&
      player.weaponowned[wp_chainsaw] &&
      !(player.readyweapon === wp_chainsaw && player.powers[pw_strength])
    ) {
      newweapon = wp_chainsaw;
    }

    if (
      gamemode === commercial &&
      newweapon === wp_shotgun &&
      player.weaponowned[wp_supershotgun] &&
      player.readyweapon !== wp_supershotgun
    ) {
      newweapon = wp_supershotgun;
    }

    if (player.weaponowned[newweapon] && newweapon !== player.readyweapon) {
      // Do not go to plasma or BFG in shareware, even if cheated.
      if (
        (newweapon !== wp_plasma && newweapon !== wp_bfg) ||
        gamemode !== shareware
      ) {
        player.pendingweapon = newweapon;
      }
    }
  }

  // check for use
  if (cmd.buttons & BT_USE) {
    if (!player.usedown) {
      // port of p_user.c: P_UseLines (player);
      P_UseLines(player);
      player.usedown = true;
    }
  } else {
    player.usedown = false;
  }

  // cycle psprites
  // port of p_user.c: P_MovePsprites (player); — M13q, see P_DeathThink.
  if (S.P_MovePsprites) S.P_MovePsprites(player);

  // Counters, time dependend power ups.

  // Strength counts up to diminish fade.
  if (player.powers[pw_strength]) player.powers[pw_strength]++;

  if (player.powers[pw_invulnerability]) player.powers[pw_invulnerability]--;

  if (player.powers[pw_invisibility])
    if (!--player.powers[pw_invisibility]) player.mo.flags &= ~MF_SHADOW;

  if (player.powers[pw_infrared]) player.powers[pw_infrared]--;

  if (player.powers[pw_ironfeet]) player.powers[pw_ironfeet]--;

  if (player.damagecount) player.damagecount--;

  if (player.bonuscount) player.bonuscount--;

  // Handling colormaps.
  if (player.powers[pw_invulnerability]) {
    if (
      player.powers[pw_invulnerability] > 4 * 32 ||
      player.powers[pw_invulnerability] & 8
    )
      player.fixedcolormap = INVERSECOLORMAP;
    else player.fixedcolormap = 0;
  } else if (player.powers[pw_infrared]) {
    if (
      player.powers[pw_infrared] > 4 * 32 ||
      player.powers[pw_infrared] & 8
    ) {
      // almost full bright
      player.fixedcolormap = 1;
    } else {
      player.fixedcolormap = 0;
    }
  } else {
    player.fixedcolormap = 0;
  }
}