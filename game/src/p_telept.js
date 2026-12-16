// port of p_telept.c (M11m)
//
// TELEPORTATION.
import { sectors, numsectors } from './p_setup.js';
import { thinkerlist } from './p_tick.js';
import { P_MobjThinker, MF_MISSILE, P_SpawnMobj } from './p_mobj.js';
import { P_TeleportMove } from './p_map.js';
import { MT_TELEPORTMAN, MT_TFOG } from './gen/info.js';
import { finecosine, finesine } from './gen/tables.js';
import { ANGLETOFINESHIFT } from './tables.js';
// M15: teleport fog sound (s_sound.js port of s_sound.c).
import { S_StartSound } from './s_sound.js';
import { sfx_telept } from './gen/sounds.js';

// port of p_telept.c EV_Teleport
// int EV_Teleport (line_t* line, int side, mobj_t* thing)
// Teleport `thing` to the teleportman that stands in a sector tagged with
// the line's tag. Returns 1 on success.
export function EV_Teleport(line, side, thing) {
  let i;
  const tag = line.tag;

  // don't teleport missiles
  if (thing.flags & MF_MISSILE) return 0;

  // Don't teleport if hit back of line,
  //  so you can get out of teleporter.
  if (side === 1) return 0;

  for (i = 0; i < numsectors; i++) {
    if (sectors[i].tag === tag) {
      // C: for (thinker = thinkercap.next; thinker != &thinkercap;
      //     thinker = thinker->next)
      for (
        let thinker = thinkerlist.head.next;
        thinker !== thinkerlist.head;
        thinker = thinker.next
      ) {
        // not a mobj
        if (thinker.function !== P_MobjThinker) continue;

        const m = thinker;

        // not a teleportman
        if (m.type !== MT_TELEPORTMAN) continue;

        const sector = m.subsector.sector;
        // wrong sector (C: sector - sectors != i)
        if (sector.index !== i) continue;

        const oldx = thing.x;
        const oldy = thing.y;
        const oldz = thing.z;

        if (!P_TeleportMove(thing, m.x, m.y)) return 0;

        thing.z = thing.floorz; //fixme: not needed?
        if (thing.player) thing.player.viewz = thing.z + thing.player.viewheight;

        // spawn teleport fog at source and destination
        let fog = P_SpawnMobj(oldx, oldy, oldz, MT_TFOG);
        S_StartSound(fog, sfx_telept);
        const an = m.angle >>> ANGLETOFINESHIFT;
        fog = P_SpawnMobj(
          m.x + 20 * finecosine[an],
          m.y + 20 * finesine[an],
          thing.z,
          MT_TFOG
        );

        // emit sound, where?
        S_StartSound(fog, sfx_telept);

        // don't move for a bit
        if (thing.player) thing.reactiontime = 18;

        thing.angle = m.angle;
        thing.momx = thing.momy = thing.momz = 0;
        return 1;
      }
    }
  }
  return 0;
}