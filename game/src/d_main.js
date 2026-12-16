// d_main.js — event queue + display + main-loop wiring (port of d_main.c).
// M10j: D_PostEvent / D_ProcessEvents / D_Display (level view only) and the
// I_StartLoop wiring from brief/03-PORTING-RULES.md §7.
//
// C: d_main.c owns eventqueue[MAXEVENTS] and D_DoomLoop; the frame pacing
// (TryRunTics in d_net.c) is replaced by i_system.js I_StartLoop per §7.

import { S } from './doomstat.js';
import { eventq, postEvent } from './i_input.js';
import { I_StartLoop } from './i_system.js';
import { W_CheckNumForName, W_CacheLumpName } from './w_wad.js';
import { I_FinishUpdate } from './i_video.js';
// M16i: D_PageDrawer draws the title/credit page (d_main.c:434-437).
import { V_DrawPatch } from './v_video.js';
import { R_RenderPlayerView, viewheight } from './r_main.js';
import {
  players,
  consoleplayer,
  automapactive,
  G_Responder,
  G_BuildTiccmd,
  G_Ticker,
  netcmds,
  GS_LEVEL,
  GS_INTERMISSION,
  // M16i: D_DoAdvanceDemo sets gamestate = GS_DEMOSCENE; setUsergame for
  // D_DoAdvanceDemo's `usergame = false` (g_game.c global).
  GS_DEMOSCENE,
  setUsergame,
  BACKUPTICS,
} from './g_game.js';
// M16i: D_DoAdvanceDemo resets players[consoleplayer].playerstate = PST_LIVE.
import { PST_LIVE } from './p_mobj.js';
// M16h: C D_Display (d_main.c:240-241) calls WI_Drawer for GS_INTERMISSION.
import { WI_Drawer } from './wi_stuff.js';
// M12g: the status bar drawer (st_stuff.js ST_Drawer; C calls it from
// D_Display, d_main.c:249).
import { ST_Drawer } from './st_stuff.js';
// M12j: the heads-up text (hu_stuff.js; C calls HU_Erase at d_main.c:232 and
// HU_Drawer at d_main.c:271 from D_Display).
import { HU_Erase, HU_Drawer } from './hu_stuff.js';
// M15: C D_DoomLoop (d_main.c:392) calls S_UpdateSounds once per frame.
// M16i: D_DoAdvanceDemo starts the title music (S_StartMusic, d_main.c:475).
import { S_UpdateSounds, S_StartMusic } from './s_sound.js';
// M16i: mus_dm2ttl — the commercial title tune (gen/sounds.js, sounds.h).
import { mus_dm2ttl } from './gen/sounds.js';
// M16j: the menu skull animation ticker now lives in m_menu.js.
// M16l: M_Responder (the real keyboard handler) now lives in m_menu.js too.
import { M_Ticker, M_Drawer, M_Responder } from './m_menu.js';

// port of d_main.c D_PostEvent (d_main.c:150-160): queue one event.
//   events[eventhead] = *ev;
//   eventhead = (++eventhead)&(MAXEVENTS-1);
// The queue itself (C's eventqueue[MAXEVENTS]) lives in i_input.js (`eventq`,
// pushed by postEvent); C's ring buffer overwrites the oldest entry when full,
// postEvent drops the oldest instead — equivalent for our purposes (the queue
// only overflows if the game stalls; see the i_input.js comment).
export function D_PostEvent(ev) {
  postEvent(ev);
}

// M16l: the local M_Responder stub is gone — the real one is imported from
// m_menu.js (above). The menu eats the events it handles; everything else
// goes to G_Responder.

// port of d_main.c D_ProcessEvents (d_main.c:161-192): send all the events of
// the given timestamp down the responder chain.
export function D_ProcessEvents() {
  // IF STORE DEMO, DO NOT ACCEPT INPUT — C: commercial demo playback on a WAD
  // without MAP01 (shareware) ignores input. DOOM2.WAD has MAP01, so this
  // never trips here; ported for fidelity.
  if (S.gamemode === 2 /* commercial */ && W_CheckNumForName('map01') < 0) {
    return;
  }

  // C: for ( ; eventtail != eventhead ; eventtail = (++eventtail)&(MAXEVENTS-1))
  // The JS queue is a plain array: drain it front to back.
  while (eventq.length > 0) {
    const ev = eventq.shift();
    if (M_Responder(ev)) continue; // menu ate the event
    G_Responder(ev);
  }
}

// port of d_main.c D_Display (d_main.c:193-353) — M12g/M12j: level view +
// status bar + heads-up text. Skipped (later milestones / not ported):
// nodrawers (m_misc, M16), setsizeneeded / R_ExecuteSetViewSize (done once at
// startup in main.js), the whole wipe path (f_wipe.c not ported), AM_Drawer /
// WI_Drawer / F_Drawer / D_PageDrawer (M15/M16), the help-screen redraw term
// (M16), the border drawing / the pause pic (M15/M16), I_UpdateNoBlit /
// M_Drawer / NetUpdate (not ported), R_FillBackScreen (M15).
// The palette is set in ST_Ticker -> ST_doPaletteStuff (M12f), not here.
// C: static boolean fullscreen = false; — module-level below (JS has no
// function-local statics).
let fullscreen = false;

export function D_Display() {
  let redrawsbar = false;

  // C: if (gamestate == GS_LEVEL && gametic) HU_Erase (); (d_main.c:231-232)
  if (S.gamestate === GS_LEVEL && S.gametic) HU_Erase();

  // C: switch (gamestate) — do buffered drawing. GS_LEVEL and
  // GS_INTERMISSION are ported (F_Drawer / D_PageDrawer: M16i). C's
  // `case GS_LEVEL: if (!gametic) break;` is covered by the gametic guard.
  if (S.gamestate === GS_LEVEL && S.gametic) {
    // C: if (automapactive) AM_Drawer (); — TODO M15 (automap).
    // C: if (wipe || (viewheight != 200 && fullscreen)) redrawsbar = true;
    // M10 never wipes (the wipe path is not ported), so `wipe` is always false.
    if (viewheight !== 200 && fullscreen) redrawsbar = true;
    // C: if (inhelpscreensstate && !inhelpscreens) redrawsbar = true; —
    // help screens are not ported (M16); skipped.
    ST_Drawer(viewheight === 200, redrawsbar);
    fullscreen = viewheight === 200;
  }

  // C: case GS_INTERMISSION: WI_Drawer (); break; (d_main.c:240-241) — M16h.
  if (S.gamestate === GS_INTERMISSION) WI_Drawer();

  // C: case GS_DEMOSCREEN: D_PageDrawer (); break; — M16i. The title/credit
  // page is drawn straight into the screen buffer; I_FinishUpdate blits it.
  if (S.gamestate === GS_DEMOSCENE) D_PageDrawer();

  // C: I_UpdateNoBlit (); — not ported: I_FinishUpdate copies screens[0]
  // (the buffer ST_Drawer's widgets and the renderer both draw into) to the
  // canvas at the end of the frame instead.

  // C: draw the view directly. automapactive is false until M15 (AM_Drawer),
  // so the `!automapactive` term is always true here. C renders
  // &players[displayplayer]; G_DoLoadLevel sets displayplayer = consoleplayer,
  // and the M10j task names the console player.
  if (S.gamestate === GS_LEVEL && !automapactive && S.gametic) {
    R_RenderPlayerView(players[consoleplayer]);
  }

  // C: if (gamestate == GS_LEVEL && gametic) HU_Drawer (); (d_main.c:270-271)
  if (S.gamestate === GS_LEVEL && S.gametic) HU_Drawer();

  // C: border drawing / pause pic / NetUpdate / the wipe update — not ported
  // (M15/M16; no wipe). M_Drawer (M16k) is ported just below.

  // C: M_Drawer (); — "menus go directly to the screen" (d_main.c:~330): the
  // menu is drawn after the gamestate / HU drawing and before I_FinishUpdate
  // blits screens[0] to the canvas, so it appears on top of the level view.
  M_Drawer();

  // C: if (!wipe) { I_FinishUpdate (); return; } — M10 never wipes, so the
  // normal update always runs: page flip / blit buffer.
  I_FinishUpdate();
}

// ---------------------------------------------------------------------------
// DEMO LOOP (d_main.c:409-530) — M16i. Commercial only (gamemode == 2).
// C globals: demosequence, pagetic, pagename (d_main.c:412-414). These are
// d_main.c-only (not in the S fact list), so they are module-level lets.
// ---------------------------------------------------------------------------
let demosequence = 0;
let pagetic = 0;
let pagename = 'TITLEPIC';

// port of d_main.c D_PageTicker (d_main.c:423-427): handle timing for the
// warped title/credit page. When the page timer runs out, flag advancedemo so
// the main loop (gameTic) calls D_DoAdvanceDemo.
export function D_PageTicker() {
  // C: if (--pagetic < 0) D_AdvanceDemo ();
  if (--pagetic < 0) D_AdvanceDemo();
}

// port of d_main.c D_PageDrawer (d_main.c:434-437): draw the current title/
// credit page. C: V_DrawPatch (0,0, 0, W_CacheLumpName(pagename, PU_CACHE));
// PU_CACHE (z_zone) is not ported (R12).
export function D_PageDrawer() {
  V_DrawPatch(0, 0, 0, W_CacheLumpName(pagename));
}

// port of d_main.c D_AdvanceDemo (d_main.c:444-447): called after each demo or
// intro demosequence finishes — flag the main loop to advance.
export function D_AdvanceDemo() {
  // C: advancedemo = true;
  S.advancedemo = true;
}

// port of d_main.c D_DoAdvanceDemo (d_main.c:448-523): cycle through the demo
// sequences. Commercial only: demosequence = (demosequence+1)%6 (C: retail
// uses %7 and a 7th case, demo4 — not ported).
//
// No demos in this port: C's G_DeferedPlayDemo cases (demo1/2/3/4) are not
// ported; each shows the CREDIT page instead (pagetic 200, GS_DEMOSCENE).
export function D_DoAdvanceDemo() {
  // C: players[consoleplayer].playerstate = PST_LIVE;  // not reborn
  // Guarded: at the title screen no level is loaded, so players[consoleplayer]
  // is null in this port (C's players[] is a static array, always present).
  if (players[consoleplayer]) players[consoleplayer].playerstate = PST_LIVE;

  // C: advancedemo = false;
  S.advancedemo = false;
  // C: usergame = false;  // no save / end game here
  setUsergame(false);
  // C: paused = false;
  S.paused = false;
  // C: gameaction = ga_nothing;
  S.gameaction = 0; // ga_nothing

  // C: if (gamemode == retail) demosequence = (demosequence+1)%7;
  //    else demosequence = (demosequence+1)%6;
  demosequence = (demosequence + 1) % 6; // commercial

  switch (demosequence) {
    case 0:
      // C: if (gamemode == commercial) pagetic = 35 * 11; else pagetic = 170;
      pagetic = 35 * 11; // commercial
      // C: gamestate = GS_DEMOSCREEN;
      S.gamestate = GS_DEMOSCENE;
      // C: pagename = "TITLEPIC";
      pagename = 'TITLEPIC';
      // C: if (gamemode == commercial) S_StartMusic(mus_dm2ttl);
      //    else S_StartMusic(mus_intro);
      // C: non-commercial branch not ported
      try {
        S_StartMusic(mus_dm2ttl);
      } catch (e) {
        // TODO M17 music
      }
      break;
    case 1:
      // C: G_DeferedPlayDemo ("demo1"); — no demos in this port: show CREDIT.
      pagetic = 200;
      S.gamestate = GS_DEMOSCENE;
      pagename = 'CREDIT';
      break;
    case 2:
      pagetic = 200;
      S.gamestate = GS_DEMOSCENE;
      pagename = 'CREDIT';
      break;
    case 3:
      // C: G_DeferedPlayDemo ("demo2"); — no demos in this port: show CREDIT.
      pagetic = 200;
      S.gamestate = GS_DEMOSCENE;
      pagename = 'CREDIT';
      break;
    case 4:
      S.gamestate = GS_DEMOSCENE;
      // C: if (gamemode == commercial) { pagetic = 35*11; pagename =
      //    "TITLEPIC"; S_StartMusic(mus_dm2ttl); } else { pagetic = 200;
      //    pagename = retail ? "CREDIT" : "HELP2"; }
      // C: non-commercial branch not ported
      pagetic = 35 * 11;
      pagename = 'TITLEPIC';
      try {
        S_StartMusic(mus_dm2ttl);
      } catch (e) {
        // TODO M17 music
      }
      break;
    case 5:
      // C: G_DeferedPlayDemo ("demo3"); — no demos in this port: show CREDIT.
      pagetic = 200;
      S.gamestate = GS_DEMOSCENE;
      pagename = 'CREDIT';
      break;
    // C: case 6: G_DeferedPlayDemo ("demo4"); — THE DEFINITIVE DOOM Special
    // Edition, retail only; commercial is mod 6 so this case is never reached.
  }
}

// port of d_main.c D_StartTitle (d_main.c:525-530): enter the title loop.
export function D_StartTitle() {
  // C: gameaction = ga_nothing;
  S.gameaction = 0; // ga_nothing
  // C: demosequence = -1;
  demosequence = -1;
  // C: D_AdvanceDemo ();
  D_AdvanceDemo();
}

// M16i: test-only getter for the current page name (the C global pagename).
export function D_GetPagename() {
  return pagename;
}

// M16j: M_Ticker (menu skull animation) is imported from m_menu.js; the §7
// per-tic order below keeps the call.

// One game tic in the 03-PORTING-RULES §7 order:
//   D_ProcessEvents -> G_BuildTiccmd -> M_Ticker -> G_Ticker -> S.gametic++
// Exported for testapi.js (runTics / press run tics synchronously).
export function gameTic() {
  // C (d_main.c:369-381): the main loop always runs — process events, build
  // the ticcmd, then `if (advancedemo) D_DoAdvanceDemo ()`. The title loop
  // (GS_DEMOSCENE) runs with no level loaded, so players[consoleplayer] is
  // null here (C's players[] is a static array); only the player-dependent
  // ticcmd build is skipped. M16i.
  const hasPlayer = !!players[consoleplayer];

  D_ProcessEvents();

  if (hasPlayer) {
    // C (d_net.c TryRunTics): G_BuildTiccmd (&netcmds[consoleplayer]
    // [maketic%BACKUPTICS], low_tics); — §7 builds into players[0].cmd and
    // puts the cmd into netcmds at the slot G_Ticker reads back
    // (buf = gametic/ticdup % BACKUPTICS, g_game.c:648).
    const cmd = players[consoleplayer].cmd;
    G_BuildTiccmd(cmd);
    const buf = Math.floor(S.gametic / S.ticdup) % BACKUPTICS;
    Object.assign(netcmds[consoleplayer][buf], cmd);
  }

  // C (d_main.c:370): if (advancedemo) D_DoAdvanceDemo (); — M16i.
  if (S.advancedemo) D_DoAdvanceDemo();

  M_Ticker();
  G_Ticker();
  S.gametic++;
}

// pause control for testapi.js (07-TESTS §1): pause(true) makes the rAF loop's
// runOneTic a no-op, so runTics() (which calls gameTic directly) is the only
// source of tics — deterministic tests. The display keeps rendering.
let loopPaused = false;

export function setLoopPaused(on) {
  loopPaused = !!on;
}

// Start the real game loop (M10j), per 03-PORTING-RULES §7:
// I_StartLoop(runOneTic, display) with runOneTic = gameTic (skipped while
// paused) and display = D_Display. `display` is overridable so main.js can
// keep the ?debug=1 prints (M7 visplane count / M9 fixedcolormap).
// M15: C D_DoomLoop (d_main.c:392) calls S_UpdateSounds
// (players[consoleplayer].mo) once per frame — "move positional sounds" —
// right before D_Display, even while paused. The display wrapper below does
// the same.
export function startGameLoop(display = D_Display) {
  I_StartLoop(
    () => {
      if (loopPaused) return;
      gameTic();
    },
    () => {
      // C (d_main.c:392): S_UpdateSounds (players[consoleplayer].mo) — C's
      // players[] is a static array, so .mo is a NULL pointer at the title
      // screen (no level loaded). In this port players[consoleplayer] itself
      // is null until G_InitNew, so guard the access and pass null like C.
      // S_UpdateSounds only dereferences the listener when an active channel
      // has an origin (a positional sound), which never happens at the title.
      S_UpdateSounds(players[consoleplayer] ? players[consoleplayer].mo : null);
      display();
    }
  );
}