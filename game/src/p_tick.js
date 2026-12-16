// p_tick.js — thinker list + per-tic dispatch (M10b).
// Port of references/DOOM/linuxdoom-1.10/p_tick.c:
//   P_InitThinkers     (53-64)
//   P_AddThinker       (65-79)
//   P_RemoveThinker    (80-91)
//   P_AllocateThinker  (92-100)
//   P_RunThinkers      (101-129)
//   P_Ticker           (130-158)
//
// thinker_t (d_think.h lines 64-70) is { prev, next, function }. The mobj
// object is its own thinker node (C embeds thinker_t at the head of mobj_t and
// casts (thinker_t*)mobj); other thinkers are plain objects with the same
// three fields. Cross-file thinker pointers are JS object references (§5).
//
// Per 03-PORTING-RULES §5 a function pointer is a JS function reference and a
// removed thinker has `function = -1`, exactly like C's (actionf_v)(-1).
// Removal is LAZY: P_RemoveThinker only marks the thinker; P_RunThinkers does
// the actual unlink when it reaches it. That is what makes removing a thinker
// from inside another thinker's function safe during iteration.

import { S } from './doomstat.js';
// M10i: P_Ticker's player-think loop. players[] / playeringame come from
// g_game.js and P_PlayerThink from p_user.js. The g_game <-> p_tick import
// cycle is safe: both modules only declare functions at module top level, so
// no binding is read during module evaluation (03-PORTING-RULES §5).
import { players, playeringame } from './g_game.js';
import { P_PlayerThink } from './p_user.js';
// M11n: P_Ticker calls P_UpdateSpecials (p_tick.c). The p_tick <-> p_spec
// cycle is safe: both modules only declare functions at module top level.
import { P_UpdateSpecials } from './p_spec.js';

// C: thinker_t thinkercap — the sentinel head of the circular thinker list.
// M10a introduced it as { head } in p_mobj.js; M10b moves it here (shape
// unchanged so existing code and tests keep working).
export const thinkerlist = { head: { prev: null, next: null } };

// port of P_InitThinkers (p_tick.c 53-64).
// Makes the sentinel circular: thinkercap.prev = thinkercap.next = &thinkercap.
export function P_InitThinkers() {
  thinkerlist.head.prev = thinkerlist.head;
  thinkerlist.head.next = thinkerlist.head;
}

// C's thinkercap is a zero-init static and P_InitThinkers runs once at startup;
// call it on module load so the list is usable on import (as M10a did inline).
P_InitThinkers();

// port of P_AddThinker (p_tick.c 65-79).
// Adds a new thinker at the END of the list.
export function P_AddThinker(thinker) {
  const cap = thinkerlist.head;
  cap.prev.next = thinker;
  thinker.next = cap;
  thinker.prev = cap.prev;
  cap.prev = thinker;
}

// port of P_RemoveThinker (p_tick.c 80-91).
// Deallocation is lazy — the thinker is not actually unlinked/freed until its
// thinking turn comes up in P_RunThinkers. C sets the function union to
// (actionf_v)(-1); per 03-PORTING-RULES §5 that is `function = -1` here.
export function P_RemoveThinker(thinker) {
  // C: // FIXME: NOP.
  thinker.function = -1;
}

// port of P_AllocateThinker (p_tick.c 92-100).
// Vestigial in C (empty body — thinkers are plain objects now, §5); kept for
// 1:1 parity. The parameter is unused, exactly as in C.
// eslint-disable-next-line no-unused-vars
export function P_AllocateThinker(thinker) {
}

// port of P_RunThinkers (p_tick.c 101-129).
// Walks the list; a thinker marked -1 is unlinked (C also Z_Free's it — JS
// garbage collection handles that), otherwise its function is called with the
// thinker as its only argument.
export function P_RunThinkers() {
  let currentthinker = thinkerlist.head.next;
  while (currentthinker !== thinkerlist.head) {
    if (currentthinker.function === -1) {
      // time to remove it
      currentthinker.next.prev = currentthinker.prev;
      currentthinker.prev.next = currentthinker.next;
      // C: Z_Free (currentthinker); — nothing to free in JS.
    } else {
      if (currentthinker.function) currentthinker.function(currentthinker);
    }
    currentthinker = currentthinker.next;
  }
}

// port of P_Ticker (p_tick.c 130-158).
// M10b: the thinker tick and the par-time counter are live.
// M10i: the paused check and the per-player P_PlayerThink loop are live. The
// remaining calls depend on globals/functions that later tasks add, so they
// are left as TODO here and filled in by those tasks:
//   netgame/menuactive/         -> M10j (menu) / M12 (demo)
//     demoplayback/consoleplayer
//   P_UpdateSpecials /          -> M11 (p_spec.js)
//     P_RespawnSpecials
export function P_Ticker() {
  // C: if (paused) return;
  if (S.paused) return;

  // C: pause if in menu and at least one tic has been run
  // if (!netgame && menuactive && !demoplayback && players[consoleplayer].viewz != 1)
  //     return;
  // TODO M10j/M12: netgame / menuactive / demoplayback / consoleplayer.

  // C: for (i=0 ; i<MAXPLAYERS ; i++)
  //        if (playeringame[i]) P_PlayerThink (&players[i]);
  // players.length == MAXPLAYERS; players[i] is created on demand (P_SpawnPlayer).
  for (let i = 0; i < players.length; i++) {
    if (playeringame[i] && players[i]) P_PlayerThink(players[i]);
  }

  P_RunThinkers();

  // port of p_tick.c: P_UpdateSpecials ();
  P_UpdateSpecials();

  // C: P_RespawnSpecials (); — lives in p_mobj.c:578, not ported yet.
  // TODO: P_RespawnSpecials (p_mobj.c).

  // for par times
  S.leveltime = (S.leveltime + 1) | 0;
}