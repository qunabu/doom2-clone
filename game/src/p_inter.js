// p_inter.js — item interaction (M13i onward).
// Port of references/DOOM/linuxdoom-1.10/p_inter.c.
//
// M13i: P_GiveAmmo, P_GiveWeapon, P_GiveBody, P_GiveArmor, P_GiveCard,
// P_GivePower (p_inter.c lines 66-331).
// Later M13 tasks append to this file: M13j P_KillMobj, M13k P_DamageMobj,
// M13p/M13q P_TouchSpecialThing.
import {
  weaponinfo,
  am_noammo,
  am_clip,
  am_shell,
  am_misl,
  am_cell,
  NUMAMMO,
} from './d_items.js';
import {
  wp_fist,
  wp_pistol,
  wp_shotgun,
  wp_chaingun,
  wp_missile,
  wp_plasma,
  wp_chainsaw,
  // M13q: the weapon cases of P_TouchSpecialThing (SPR_BFUG, SPR_SGN2).
  wp_bfg,
  wp_supershotgun,
  P_DropWeapon,
} from './p_pspr.js';
import {
  MF_SHADOW,
  MF_SHOOTABLE,
  MF_FLOAT,
  MF_SKULLFLY,
  MF_NOGRAVITY,
  MF_CORPSE,
  MF_DROPOFF,
  MF_COUNTKILL,
  MF_SOLID,
  MF_DROPPED,
  MF_NOCLIP,
  MF_JUSTHIT,
  // M13q: the P_TouchSpecialThing tail (MF_COUNTITEM item count, P_RemoveMobj).
  MF_COUNTITEM,
  ONFLOORZ,
  PST_DEAD,
  P_SpawnMobj,
  P_SetMobjState,
  P_RemoveMobj,
  // M13p: keycard / skull key indices for P_TouchSpecialThing's card cases.
  it_bluecard,
  it_yellowcard,
  it_redcard,
  it_blueskull,
  it_yellowskull,
  it_redskull,
} from './p_mobj.js';
import {
  netgame,
  deathmatch,
  players,
  consoleplayer,
  MAXHEALTH,
  automapactive,
} from './g_game.js';
import { sk_baby, sk_nightmare, ANG180, ANGLETOFINESHIFT } from './tables.js';
import { S } from './doomstat.js';
import { P_Random } from './m_random.js';
// M13l: FRACUNIT added — the thrust branch of P_DamageMobj (p_inter.c
// 830-850) uses it; the M13k test passed inflictor=null so the branch never
// ran and the missing import went unnoticed.
import { FRACUNIT, FixedMul } from './m_fixed.js';
import { R_PointToAngle2 } from './r_main.js';
import { finecosine, finesine } from './gen/tables.js';
import {
  MT_SKULL,
  MT_WOLFSS,
  MT_POSSESSED,
  MT_SHOTGUY,
  MT_CHAINGUY,
  MT_CLIP,
  MT_SHOTGUN,
  MT_CHAINGUN,
  MT_VILE,
  states,
  S_NULL,
  // M13p: sprite indices P_TouchSpecialThing switches on (first half,
  // p_inter.c 333-500). M13q adds the rest (SPR_CLIP, SPR_SHOT, ...).
  SPR_ARM1,
  SPR_ARM2,
  SPR_BON1,
  SPR_BON2,
  SPR_SOUL,
  SPR_MEGA,
  SPR_BKEY,
  SPR_YKEY,
  SPR_RKEY,
  SPR_BSKU,
  SPR_YSKU,
  SPR_RSKU,
  SPR_STIM,
  SPR_MEDI,
  SPR_PINV,
  SPR_PSTR,
  // M13q: sprite indices for the rest of P_TouchSpecialThing (p_inter.c
  // 501-661): power-ups, ammo, weapons.
  SPR_PINS,
  SPR_SUIT,
  SPR_PMAP,
  SPR_PVIS,
  SPR_CLIP,
  SPR_AMMO,
  SPR_ROCK,
  SPR_BROK,
  SPR_CELL,
  SPR_CELP,
  SPR_SHEL,
  SPR_SBOX,
  SPR_BPAK,
  SPR_BFUG,
  SPR_MGUN,
  SPR_CSAW,
  SPR_LAUN,
  SPR_PLAS,
  SPR_SHOT,
  SPR_SGN2,
} from './gen/info.js';
// M13p: the `sound` variable of P_TouchSpecialThing is assigned these;
// M13q adds sfx_wpnup (the weapon-pickup sound). M15: the S_StartSound calls
// are now real (s_sound.js port of s_sound.c).
import { sfx_itemup, sfx_getpow, sfx_wpnup } from './gen/sounds.js';
// M15: pickup sounds (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
// M13k: CF_GODMODE for P_DamageMobj's god-mode check. p_spec.js top level is
// side-effect-free (only const/function declarations), so this import edge is
// cycle-safe like the existing p_map <-> p_spec cycle.
import { CF_GODMODE } from './p_spec.js';

// p_local.h line 61: #define BASETHRESHOLD 100 (P_DamageMobj sets a mobj's
// threshold to this when it starts chasing its attacker).
export const BASETHRESHOLD = 100;

// p_inter.c line 51: #define BONUSADD 6 (status-bar bonus counting).
export const BONUSADD = 6;

// p_inter.c line 59: int clipammo[NUMAMMO] = {10, 4, 20, 1};
// NOTE: the C array follows the doomdef.h ammotype_t order (am_clip,
// am_shell, am_cell, am_misl). d_items.js (established in M13a, not edited
// here) uses am_clip=0, am_shell=1, am_misl=2, am_cell=3, so the table is
// reordered to keep the same per-ammo values: clip 10, shell 4, misl 1,
// cell 20.
export const clipammo = [10, 4, 1, 20];

// doomdef.h powertype_t (power-up artifacts).
export const pw_invulnerability = 0;
export const pw_strength = 1;
export const pw_invisibility = 2;
export const pw_ironfeet = 3;
export const pw_allmap = 4;
export const pw_infrared = 5;
export const NUMPOWERS = 6;

// doomdef.h powerduration_t (TICRATE = 35, doomdef.h; same local const as
// st_stuff.js / hu_stuff.js).
const TICRATE = 35;
export const INVULNTICS = 30 * TICRATE;
export const INVISTICS = 60 * TICRATE;
export const INFRATICS = 120 * TICRATE;
export const IRONTICS = 60 * TICRATE;

// port of P_GiveAmmo (p_inter.c 74-160).
// Num is the number of clip loads, not the individual count (0 = 1/2 clip).
// Returns false if the ammo can't be picked up at all.
export function P_GiveAmmo(player, ammo, num) {
  let oldammo;

  if (ammo === am_noammo) return false;

  if (ammo < 0 || ammo > NUMAMMO)
    throw new Error(`P_GiveAmmo: bad type ${ammo}`); // C: I_Error

  if (player.ammo[ammo] === player.maxammo[ammo]) return false;

  if (num) num *= clipammo[ammo];
  else num = (clipammo[ammo] / 2) | 0;

  if (S.gameskill === sk_baby || S.gameskill === sk_nightmare) {
    // give double ammo in trainer mode, you'll need in nightmare
    num <<= 1;
  }

  oldammo = player.ammo[ammo];
  player.ammo[ammo] += num;

  if (player.ammo[ammo] > player.maxammo[ammo])
    player.ammo[ammo] = player.maxammo[ammo];

  // If non zero ammo,
  // don't change up weapons,
  // player was lower on purpose.
  if (oldammo) return true;

  // We were down to zero,
  // so select a new weapon.
  // Preferences are not user selectable.
  switch (ammo) {
    case am_clip:
      if (player.readyweapon === wp_fist) {
        if (player.weaponowned[wp_chaingun]) player.pendingweapon = wp_chaingun;
        else player.pendingweapon = wp_pistol;
      }
      break;

    case am_shell:
      if (player.readyweapon === wp_fist || player.readyweapon === wp_pistol) {
        if (player.weaponowned[wp_shotgun]) player.pendingweapon = wp_shotgun;
      }
      break;

    case am_cell:
      if (player.readyweapon === wp_fist || player.readyweapon === wp_pistol) {
        if (player.weaponowned[wp_plasma]) player.pendingweapon = wp_plasma;
      }
      break;

    case am_misl:
      if (player.readyweapon === wp_fist) {
        if (player.weaponowned[wp_missile]) player.pendingweapon = wp_missile;
      }
    // C: no break here — falls through to default.
    default:
      break;
  }

  return true;
}

// port of P_GiveWeapon (p_inter.c 168-220).
// The weapon name may have a MF_DROPPED flag ored in.
export function P_GiveWeapon(player, weapon, dropped) {
  let gaveammo;
  let gaveweapon;

  if (netgame && deathmatch !== 2 && !dropped) {
    // leave placed weapons forever on net games
    if (player.weaponowned[weapon]) return false;

    player.bonuscount += BONUSADD;
    player.weaponowned[weapon] = true;

    if (deathmatch) P_GiveAmmo(player, weaponinfo[weapon].ammo, 5);
    else P_GiveAmmo(player, weaponinfo[weapon].ammo, 2);
    player.pendingweapon = weapon;

    if (player === players[consoleplayer]) {
      S_StartSound(null, sfx_wpnup);
    }
    return false;
  }

  if (weaponinfo[weapon].ammo !== am_noammo) {
    // give one clip with a dropped weapon,
    // two clips with a found weapon
    if (dropped) gaveammo = P_GiveAmmo(player, weaponinfo[weapon].ammo, 1);
    else gaveammo = P_GiveAmmo(player, weaponinfo[weapon].ammo, 2);
  } else {
    gaveammo = false;
  }

  if (player.weaponowned[weapon]) {
    gaveweapon = false;
  } else {
    gaveweapon = true;
    player.weaponowned[weapon] = true;
    player.pendingweapon = weapon;
  }

  return gaveweapon || gaveammo;
}

// port of P_GiveBody (p_inter.c 229-242).
// Returns false if the body isn't needed at all.
export function P_GiveBody(player, num) {
  if (player.health >= MAXHEALTH) return false;

  player.health += num;
  if (player.health > MAXHEALTH) player.health = MAXHEALTH;
  player.mo.health = player.health;

  return true;
}

// port of P_GiveArmor (p_inter.c 252-266).
// Returns false if the armor is worse than the current armor.
export function P_GiveArmor(player, armortype) {
  let hits;

  hits = armortype * 100;
  if (player.armorpoints >= hits) return false; // don't pick up

  player.armortype = armortype;
  player.armorpoints = hits;

  return true;
}

// port of P_GiveCard (p_inter.c 274-283).
export function P_GiveCard(player, card) {
  if (player.cards[card]) return;

  player.bonuscount = BONUSADD;
  player.cards[card] = 1;
}

// port of P_GivePower (p_inter.c 290-331).
export function P_GivePower(player, power) {
  if (power === pw_invulnerability) {
    player.powers[power] = INVULNTICS;
    return true;
  }

  if (power === pw_invisibility) {
    player.powers[power] = INVISTICS;
    player.mo.flags |= MF_SHADOW;
    return true;
  }

  if (power === pw_infrared) {
    player.powers[power] = INFRATICS;
    return true;
  }

  if (power === pw_ironfeet) {
    player.powers[power] = IRONTICS;
    return true;
  }

  if (power === pw_strength) {
    P_GiveBody(player, 100);
    player.powers[power] = 1;
    return true;
  }

  if (player.powers[power]) return false; // already got it

  player.powers[power] = 1;
  return true;
}

// port of P_KillMobj (p_inter.c 663-758).
// Kills target (a monster or a player mobj). source may be null (an
// environment kill). Clears the shootable/float/skullfly flags, marks the
// corpse, counts the kill / frag, switches to the death (or gib) state and
// drops the monster's weapon (clip / shotgun / chaingun) as an MF_DROPPED
// pickup. C pointer arithmetic `target->player - players` becomes
// players.indexOf(target.player); `target->player == &players[consoleplayer]`
// becomes `target.player === players[consoleplayer]`.
export function P_KillMobj(source, target) {
  let item;
  let mo;

  target.flags &= ~(MF_SHOOTABLE | MF_FLOAT | MF_SKULLFLY);

  if (target.type !== MT_SKULL) target.flags &= ~MF_NOGRAVITY;

  target.flags |= MF_CORPSE | MF_DROPOFF;
  target.height >>= 2;

  if (source && source.player) {
    // count for intermission
    if (target.flags & MF_COUNTKILL) source.player.killcount++;

    if (target.player) source.player.frags[players.indexOf(target.player)]++;
  } else if (!netgame && target.flags & MF_COUNTKILL) {
    // count all monster deaths,
    // even those caused by other monsters
    players[0].killcount++;
  }

  if (target.player) {
    // count environment kills against you
    if (!source) target.player.frags[players.indexOf(target.player)]++;

    target.flags &= ~MF_SOLID;
    target.player.playerstate = PST_DEAD;
    P_DropWeapon(target.player);

    if (target.player === players[consoleplayer] && automapactive) {
      // don't die in auto map,
      // switch view prior to dying
      // TODO M16: AM_Stop(); (automap is not ported)
    }
  }

  if (target.health < -target.info.spawnhealth && target.info.xdeathstate) {
    P_SetMobjState(target, target.info.xdeathstate);
  } else {
    P_SetMobjState(target, target.info.deathstate);
  }
  target.tics -= P_Random() & 3;

  if (target.tics < 1) target.tics = 1;

  // C p_inter.c:731 has this line commented out (`// I_StartSound
  // (&actor->r, actor->info->deathsound);`) — no death sound here, ported
  // bug-for-bug. (Monster death sounds come from the death states' A_Scream
  // action; missiles use P_ExplodeMissile's deathsound.)

  // Drop stuff.
  // This determines the kind of object spawned
  // during the death frame of a thing.
  switch (target.type) {
    case MT_WOLFSS:
    case MT_POSSESSED:
      item = MT_CLIP;
      break;

    case MT_SHOTGUY:
      item = MT_SHOTGUN;
      break;

    case MT_CHAINGUY:
      item = MT_CHAINGUN;
      break;

    default:
      return;
  }

  mo = P_SpawnMobj(target.x, target.y, ONFLOORZ, item);
  mo.flags |= MF_DROPPED; // special versions of items
}

// port of p_inter.c P_DamageMobj (lines 760-917).
// Damages both enemies and players.
// "inflictor" is the thing that caused the damage (creature or missile,
// can be null — slime, etc). "source" is the thing to target after taking
// damage (creature or null). Source and inflictor are the same for melee
// attacks. Source can be null for slime / barrel explosions / environment.
//
// Number rules (03-PORTING-RULES §2): `ang` is angle_t (unsigned, wrapped
// with >>> 0; unsigned right shift >>> for the fine-table index); integer
// divisions end with | 0; fixed_t thrust keeps | 0 after the *4 branch.
// gameskill lives in S (doomstat.js). I_Tactile is not ported (M15).
export function P_DamageMobj(target, inflictor, source, damage) {
  let ang;
  let saved;
  let thrust;
  const player = target.player;

  if (!(target.flags & MF_SHOOTABLE)) return; // shouldn't happen...

  if (target.health <= 0) return;

  if (target.flags & MF_SKULLFLY) {
    target.momx = target.momy = target.momz = 0;
  }

  if (player && S.gameskill === sk_baby) damage >>= 1; // half damage in trainer mode

  // Some close combat weapons should not inflict thrust and push the victim
  // out of reach, thus kick away unless using the chainsaw.
  if (
    inflictor &&
    !(target.flags & MF_NOCLIP) &&
    (!source || !source.player || source.player.readyweapon !== wp_chainsaw)
  ) {
    ang = R_PointToAngle2(inflictor.x, inflictor.y, target.x, target.y);

    thrust = ((damage * (FRACUNIT >> 3) * 100) / target.info.mass) | 0;

    // make fall forwards sometimes
    if (
      damage < 40 &&
      damage > target.health &&
      target.z - inflictor.z > 64 * FRACUNIT &&
      P_Random() & 1
    ) {
      ang = (ang + ANG180) >>> 0;
      thrust = (thrust * 4) | 0;
    }

    ang = ang >>> ANGLETOFINESHIFT;
    target.momx += FixedMul(thrust, finecosine[ang]);
    target.momy += FixedMul(thrust, finesine[ang]);
  }

  // player specific
  if (player) {
    // end of game hell hack
    if (target.subsector.sector.special === 11 && damage >= target.health) {
      damage = target.health - 1;
    }

    // Below certain threshold, ignore damage in GOD mode, or with INVUL power.
    if (
      damage < 1000 &&
      ((player.cheats & CF_GODMODE) || player.powers[pw_invulnerability])
    ) {
      return;
    }

    if (player.armortype) {
      if (player.armortype === 1) saved = (damage / 3) | 0;
      else saved = (damage / 2) | 0;

      if (player.armorpoints <= saved) {
        // armor is used up
        saved = player.armorpoints;
        player.armortype = 0;
      }
      player.armorpoints -= saved;
      damage -= saved;
    }
    player.health -= damage; // mirror mobj health here for Dave
    if (player.health < 0) player.health = 0;

    player.attacker = source;
    player.damagecount += damage; // add damage after armor / invuln

    if (player.damagecount > 100) player.damagecount = 100; // teleport stomp does 10k points...

    // TODO M15: I_Tactile(40, 10, 40 + temp * 2); (controller rumble, not ported)
  }

  // do the damage
  target.health -= damage;
  if (target.health <= 0) {
    P_KillMobj(source, target);
    return;
  }

  if (P_Random() < target.info.painchance && !(target.flags & MF_SKULLFLY)) {
    target.flags |= MF_JUSTHIT; // fight back!

    P_SetMobjState(target, target.info.painstate);
  }

  target.reactiontime = 0; // we're awake now...

  if (
    (!target.threshold || target.type === MT_VILE) &&
    source &&
    source !== target &&
    source.type !== MT_VILE
  ) {
    // if not intent on another player, chase after this one
    target.target = source;
    target.threshold = BASETHRESHOLD;
    if (
      target.state === states[target.info.spawnstate] &&
      target.info.seestate !== S_NULL
    ) {
      P_SetMobjState(target, target.info.seestate);
    }
  }
}

// M13k: register the real P_DamageMobj on the shared S object so p_map.js
// (PIT_CheckThing) and p_spec.js (slime damage) can reach it without a
// static import. A static import from p_map.js / p_spec.js would close the
// cycle p_mobj -> p_map -> p_spec -> p_inter -> p_pspr -> p_mobj and
// TDZ-error on p_pspr.js's top-level ACTIONS.* assignments (p_mobj.js is
// still mid-import-phase when p_pspr.js's body runs). doomstat.js is a leaf
// module, so this registration adds no import edge. main.js imports this
// module for the side effect so the registration always happens at startup.
S.P_DamageMobj = P_DamageMobj;
// M13q: same S-indirection for P_TouchSpecialThing — p_map.js's PIT_CheckThing
// calls it through a forwarder that reads S.P_TouchSpecialThing (a static
// import of p_inter.js from p_map.js would close the cycle p_map -> p_inter ->
// p_pspr -> p_mobj -> p_map and TDZ-error on p_pspr.js's top-level ACTIONS.*
// assignments; see the P_DamageMobj forwarder comment in p_map.js).
S.P_TouchSpecialThing = P_TouchSpecialThing;

// ---------------------------------------------------------------------------
// M13p: P_TouchSpecialThing, first half (p_inter.c 333-500).
// ---------------------------------------------------------------------------

// doomdef.h gamemode_t — local copy, same convention as g_game.js / p_pspr.js
// / p_user.js / p_switch.js (S.gamemode is the shared value).
const commercial = 2;

// d_englsh.h pickup message strings (player_t.message). M13q adds the rest
// (GOTINVIS, GOTSUIT, ..., GOTSHOTGUN2) for the second half of
// P_TouchSpecialThing.
const GOTARMOR = 'Picked up the armor.';
const GOTMEGA = 'Picked up the MegaArmor!';
const GOTHTHBONUS = 'Picked up a health bonus.';
const GOTARMBONUS = 'Picked up an armor bonus.';
const GOTSUPER = 'Supercharge!';
const GOTMSPHERE = 'MegaSphere!';
const GOTBLUECARD = 'Picked up a blue keycard.';
const GOTYELWCARD = 'Picked up a yellow keycard.';
const GOTREDCARD = 'Picked up a red keycard.';
const GOTBLUESKUL = 'Picked up a blue skull key.';
const GOTYELWSKUL = 'Picked up a yellow skull key.';
const GOTREDSKULL = 'Picked up a red skull key.';
const GOTSTIM = 'Picked up a stimpack.';
const GOTMEDINEED = 'Picked up a medikit that you REALLY need!';
const GOTMEDIKIT = 'Picked up a medikit.';
const GOTINVUL = 'Invulnerability!';
const GOTBERSERK = 'Berserk!';
// M13q: the rest of the d_englsh.h pickup messages (p_inter.c 501-661).
const GOTINVIS = 'Partial Invisibility';
const GOTSUIT = 'Radiation Shielding Suit';
const GOTMAP = 'Computer Area Map';
const GOTVISOR = 'Light Amplification Visor';
const GOTCLIP = 'Picked up a clip.';
const GOTCLIPBOX = 'Picked up a box of bullets.';
const GOTROCKET = 'Picked up a rocket.';
const GOTROCKBOX = 'Picked up a box of rockets.';
const GOTCELL = 'Picked up an energy cell.';
const GOTCELLBOX = 'Picked up an energy cell pack.';
const GOTSHELLS = 'Picked up 4 shotgun shells.';
const GOTSHELLBOX = 'Picked up a box of shotgun shells.';
const GOTBACKPACK = 'Picked up a backpack full of ammo!';
const GOTBFG9000 = 'You got the BFG9000!  Oh, yes.';
const GOTCHAINGUN = 'You got the chaingun!';
const GOTCHAINSAW = 'A chainsaw!  Find some meat!';
const GOTLAUNCHER = 'You got the rocket launcher!';
const GOTPLASMA = 'You got the plasma gun!';
const GOTSHOTGUN = 'You got the shotgun!';
const GOTSHOTGUN2 = 'You got the super shotgun!';

// port of P_TouchSpecialThing (p_inter.c 339-661), COMPLETE (M13p first half
// 333-500 + M13q second half 501-661). Handles the delta-z reach check, the
// dead-toucher guard, and all sprite cases: armor, bonus items, soul sphere,
// megaarmor, the six keycards / skull keys, stimpack, medikit, the six
// power-ups, the ammo cases (SPR_CLIP ... SPR_BPAK), the weapon cases
// (SPR_BFUG ... SPR_SGN2), the default I_Error, and the function tail
// (MF_COUNTITEM / P_RemoveMobj / bonuscount / S_StartSound).
//
// The C `player = toucher->player` is `toucher.player`. The card cases use the
// C fall-through pattern `if (!netgame) break; return;` — the `return` is only
// reached in netgame mode (cards are left in the level for everyone there).
export function P_TouchSpecialThing(special, toucher) {
  let delta;
  let sound;
  // C: file-scope `int i` used by the SPR_BPAK loops.
  let i;
  const player = toucher.player;

  delta = special.z - toucher.z;

  if (delta > toucher.height || delta < -8 * FRACUNIT) {
    // out of reach
    return;
  }

  sound = sfx_itemup;

  // Dead thing touching.
  // Can happen with a sliding player corpse.
  if (toucher.health <= 0) return;

  // Identify by sprite.
  switch (special.sprite) {
    // armor
    case SPR_ARM1:
      if (!P_GiveArmor(player, 1)) return;
      player.message = GOTARMOR;
      break;

    case SPR_ARM2:
      if (!P_GiveArmor(player, 2)) return;
      player.message = GOTMEGA;
      break;

    // bonus items
    case SPR_BON1:
      player.health++; // can go over 100%
      if (player.health > 200) player.health = 200;
      player.mo.health = player.health;
      player.message = GOTHTHBONUS;
      break;

    case SPR_BON2:
      player.armorpoints++; // can go over 100%
      if (player.armorpoints > 200) player.armorpoints = 200;
      if (!player.armortype) player.armortype = 1;
      player.message = GOTARMBONUS;
      break;

    case SPR_SOUL:
      player.health += 100;
      if (player.health > 200) player.health = 200;
      player.mo.health = player.health;
      player.message = GOTSUPER;
      sound = sfx_getpow;
      break;

    case SPR_MEGA:
      if (S.gamemode !== commercial) return;
      player.health = 200;
      player.mo.health = player.health;
      P_GiveArmor(player, 2);
      player.message = GOTMSPHERE;
      sound = sfx_getpow;
      break;

    // cards
    // leave cards for everyone
    case SPR_BKEY:
      if (!player.cards[it_bluecard]) player.message = GOTBLUECARD;
      P_GiveCard(player, it_bluecard);
      if (!netgame) break;
      return;

    case SPR_YKEY:
      if (!player.cards[it_yellowcard]) player.message = GOTYELWCARD;
      P_GiveCard(player, it_yellowcard);
      if (!netgame) break;
      return;

    case SPR_RKEY:
      if (!player.cards[it_redcard]) player.message = GOTREDCARD;
      P_GiveCard(player, it_redcard);
      if (!netgame) break;
      return;

    case SPR_BSKU:
      if (!player.cards[it_blueskull]) player.message = GOTBLUESKUL;
      P_GiveCard(player, it_blueskull);
      if (!netgame) break;
      return;

    case SPR_YSKU:
      if (!player.cards[it_yellowskull]) player.message = GOTYELWSKUL;
      P_GiveCard(player, it_yellowskull);
      if (!netgame) break;
      return;

    case SPR_RSKU:
      if (!player.cards[it_redskull]) player.message = GOTREDSKULL;
      P_GiveCard(player, it_redskull);
      if (!netgame) break;
      return;

    // medikits, heals
    case SPR_STIM:
      if (!P_GiveBody(player, 10)) return;
      player.message = GOTSTIM;
      break;

    case SPR_MEDI:
      if (!P_GiveBody(player, 25)) return;

      if (player.health < 25) player.message = GOTMEDINEED;
      else player.message = GOTMEDIKIT;
      break;

    // power ups
    case SPR_PINV:
      if (!P_GivePower(player, pw_invulnerability)) return;
      player.message = GOTINVUL;
      sound = sfx_getpow;
      break;

    case SPR_PSTR:
      if (!P_GivePower(player, pw_strength)) return;
      player.message = GOTBERSERK;
      if (player.readyweapon !== wp_fist) player.pendingweapon = wp_fist;
      sound = sfx_getpow;
      break;

    // M13q: remaining power-ups (p_inter.c 501-530).
    case SPR_PINS:
      if (!P_GivePower(player, pw_invisibility)) return;
      player.message = GOTINVIS;
      sound = sfx_getpow;
      break;

    case SPR_SUIT:
      if (!P_GivePower(player, pw_ironfeet)) return;
      player.message = GOTSUIT;
      sound = sfx_getpow;
      break;

    case SPR_PMAP:
      if (!P_GivePower(player, pw_allmap)) return;
      player.message = GOTMAP;
      sound = sfx_getpow;
      break;

    case SPR_PVIS:
      if (!P_GivePower(player, pw_infrared)) return;
      player.message = GOTVISOR;
      sound = sfx_getpow;
      break;

    // M13q: ammo cases (p_inter.c 533-604).
    case SPR_CLIP:
      if (special.flags & MF_DROPPED) {
        // a dropped clip is worth half a clip
        if (!P_GiveAmmo(player, am_clip, 0)) return;
      } else {
        if (!P_GiveAmmo(player, am_clip, 1)) return;
      }
      player.message = GOTCLIP;
      break;

    case SPR_AMMO:
      if (!P_GiveAmmo(player, am_clip, 5)) return;
      player.message = GOTCLIPBOX;
      break;

    case SPR_ROCK:
      if (!P_GiveAmmo(player, am_misl, 1)) return;
      player.message = GOTROCKET;
      break;

    case SPR_BROK:
      if (!P_GiveAmmo(player, am_misl, 5)) return;
      player.message = GOTROCKBOX;
      break;

    case SPR_CELL:
      if (!P_GiveAmmo(player, am_cell, 1)) return;
      player.message = GOTCELL;
      break;

    case SPR_CELP:
      if (!P_GiveAmmo(player, am_cell, 5)) return;
      player.message = GOTCELLBOX;
      break;

    case SPR_SHEL:
      if (!P_GiveAmmo(player, am_shell, 1)) return;
      player.message = GOTSHELLS;
      break;

    case SPR_SBOX:
      if (!P_GiveAmmo(player, am_shell, 5)) return;
      player.message = GOTSHELLBOX;
      break;

    case SPR_BPAK:
      if (!player.backpack) {
        for (i = 0; i < NUMAMMO; i++) player.maxammo[i] *= 2;
        player.backpack = true;
      }
      for (i = 0; i < NUMAMMO; i++) P_GiveAmmo(player, i, 1);
      player.message = GOTBACKPACK;
      break;

    // M13q: weapon cases (p_inter.c 606-655). Dropped weapons (zombiemen /
    // shotgun guys) use `special.flags & MF_DROPPED` as the `dropped` arg.
    case SPR_BFUG:
      if (!P_GiveWeapon(player, wp_bfg, false)) return;
      player.message = GOTBFG9000;
      sound = sfx_wpnup;
      break;

    case SPR_MGUN:
      if (!P_GiveWeapon(player, wp_chaingun, special.flags & MF_DROPPED))
        return;
      player.message = GOTCHAINGUN;
      sound = sfx_wpnup;
      break;

    case SPR_CSAW:
      if (!P_GiveWeapon(player, wp_chainsaw, false)) return;
      player.message = GOTCHAINSAW;
      sound = sfx_wpnup;
      break;

    case SPR_LAUN:
      if (!P_GiveWeapon(player, wp_missile, false)) return;
      player.message = GOTLAUNCHER;
      sound = sfx_wpnup;
      break;

    case SPR_PLAS:
      if (!P_GiveWeapon(player, wp_plasma, false)) return;
      player.message = GOTPLASMA;
      sound = sfx_wpnup;
      break;

    case SPR_SHOT:
      if (!P_GiveWeapon(player, wp_shotgun, special.flags & MF_DROPPED))
        return;
      player.message = GOTSHOTGUN;
      sound = sfx_wpnup;
      break;

    case SPR_SGN2:
      if (!P_GiveWeapon(player, wp_supershotgun, special.flags & MF_DROPPED))
        return;
      player.message = GOTSHOTGUN2;
      sound = sfx_wpnup;
      break;

    default:
      throw new Error('P_SpecialThing: Unknown gettable thing'); // C: I_Error
  }

  // M13q: function tail (p_inter.c 657-661).
  if (special.flags & MF_COUNTITEM) player.itemcount++;
  P_RemoveMobj(special);
  player.bonuscount += BONUSADD;
  if (player === players[consoleplayer]) {
    S_StartSound(null, sound);
  }
}