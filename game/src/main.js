// port of d_main.c (boot; M10j: the real game loop).
// M10j: the ?cam=1 temporary camera (M6.2, fake player) and the title-screen
// stopgap are replaced by the real game: G_InitNew loads MAP01 with the real
// player (consoleplayer 0) and the I_StartLoop main loop runs
// (03-PORTING-RULES §7): runOneTic = D_ProcessEvents -> G_BuildTiccmd ->
// M_Ticker -> G_Ticker -> gametic++, display = D_Display. M16n: the page
// boots straight into MAPNN with ?warp=N (skill from ?skill, clamped 0..4,
// default 2); without ?warp it starts the title loop (D_StartTitle, M16i).
// ?debug=1 keeps printing the visplane count (M7 check, once per second) and
// the fixedcolormap global (M9 check, once after the first rendered frame).
import { W_InitFile, W_NumLumps, W_CacheLumpName } from './w_wad.js';
import { I_InitGraphics, I_SetPalette } from './i_video.js';
// Full renderer entry points (R_Init includes R_InitData and defers
// R_SetViewSize; R_ExecuteSetViewSize applies it: screenblocks 10,
// detailLevel 0).
import { R_Init, R_ExecuteSetViewSize } from './r_main.js';
// M8d: sprite definition tables. C calls R_InitSprites(sprnames) from P_Init
// (p_setup.c:704); the JS port has no P_Init yet, so main calls it right
// after R_Init() (which runs R_InitData, setting firstspritelump).
import { R_InitSprites } from './r_things.js';
import { spritenames } from './gen/info.js';
// M11n: C P_Init (p_setup.c 700-705) calls P_InitSwitchList() then
// P_InitPicAnims(); both need the texture/flat tables from R_InitData
// (which R_Init() runs below).
import { P_InitSwitchList } from './p_switch.js';
import { P_InitPicAnims } from './p_spec.js';
// M13k: side-effect import — p_inter.js registers the real P_DamageMobj on
// the shared S object (S.P_DamageMobj) at module load, which p_map.js
// (PIT_CheckThing) and p_spec.js (slime damage) forward to at call time.
// Nothing else in the runtime graph imports p_inter.js, so without this the
// registration would never happen in the browser.
import './p_inter.js';
// M14r: side-effect import — p_enemy.js registers every A_* monster action
// (A_Look, A_Chase, A_PosAttack, A_VileChase, ...) on the shared ACTIONS map
// at module load. Nothing else in the runtime graph imports p_enemy.js (it is
// a leaf module), so without this the monster actions would never be
// registered in the browser.
import './p_enemy.js';
// M15: C D_DoomMain (d_main.c:1106-1107) calls S_Init (snd_SfxVolume,
// snd_MusicVolume) after D_CheckNetGame and before HU_Init/ST_Init.
import { S_Init } from './s_sound.js';
// M12g/M12j: C D_DoomMain calls HU_Init (d_main.c:1110) then ST_Init
// (d_main.c:1113) after R_Init/P_Init and before the game starts.
import { ST_Init } from './st_stuff.js';
import { HU_Init } from './hu_stuff.js';
// M7: visplane count for the ?debug=1 console check (01-PLAN M7: "Visplane
// count printed in console with ?debug=1 stays below 1024").
import { getLastvisplane } from './r_plane.js';
// M9: the ?debug=1&fullbright=1 check reads the global fixedcolormap.
import { S } from './doomstat.js';
// M10i/M10j: game flow + the real main loop.
import { G_InitNew } from './g_game.js';
// M16n: D_StartTitle (d_main.c:525-530) enters the title loop when no ?warp.
import { startGameLoop, D_Display, D_StartTitle } from './d_main.js';
// M16j: C D_DoomMain calls M_Init (m_menu.c) to build the menu tables.
import { M_Init } from './m_menu.js';
import { initTestApi } from './testapi.js';
import { I_InitInput } from './i_input.js';

// 00-BRIEF section 6: try these URLs in order, use the first that answers HTTP 200
const WAD_URLS = ['../wad/DOOM2.WAD', '../wad/doom2.wad', '../wad/freedoom2.wad'];

async function main() {
  for (const url of WAD_URLS) {
    let response;
    try {
      response = await fetch(url);
    } catch {
      continue;
    }
    if (response.status !== 200) continue;
    const buffer = await response.arrayBuffer();
    W_InitFile(buffer);
    console.log('WAD loaded', W_NumLumps());

    // M3: palette.
    I_InitGraphics();
    I_SetPalette(W_CacheLumpName('PLAYPAL').subarray(0, 768));

    // M10j: full renderer, then the real game.
    R_Init();
    // M11n: port of C P_Init (p_setup.c 700-705).
    P_InitSwitchList();
    P_InitPicAnims();
    R_InitSprites(spritenames); // M8d: build sprites[] (C: P_Init, p_setup.c:704)
    R_ExecuteSetViewSize();

    // M15: C D_DoomMain (d_main.c:1107): S_Init (snd_SfxVolume,
    // snd_MusicVolume), after D_CheckNetGame and before HU_Init/ST_Init.
    // s_sound.js self-initializes at module load (node-test safety); this is
    // the faithful D_DoomMain call (S_Init is idempotent).
    S_Init(S.snd_SfxVolume, S.snd_MusicVolume);

    // M16j: C D_DoomMain calls M_Init (m_menu.c) to set up the menu tables
    // before the HUD is initialised.
    M_Init();

    // M12g/M12j: C D_DoomMain: HU_Init (d_main.c:1110) then ST_Init
    // (d_main.c:1113), after R_Init/P_Init and before the game starts.
    HU_Init();
    ST_Init();

    // M16n: boot branch. ?warp=N starts straight in MAPNN (07-TESTS: the
    // browser checks use ?warp=1&skill=3); without ?warp the title loop
    // starts (D_StartTitle: TITLEPIC page + demo loop, M16i). Skill is
    // clamped to 0..4 (default 2); episode is always 1 (commercial).
    const params = new URLSearchParams(location.search);
    const warp = parseInt(params.get('warp'), 10);
    if (warp >= 1) {
      let skill = parseInt(params.get('skill'), 10);
      if (!(skill >= 0 && skill <= 4)) skill = 2;
      // G_InitNew(skill, episode, map) loads the map (G_DoLoadLevel:
      // P_SetupLevel + P_SpawnMapThing for every mapthing, real players via
      // P_SpawnPlayer) and sets gamestate = GS_LEVEL. G_DoLoadLevel passes
      // playermask 0 (P_SpawnPlayer filters on playeringame[] instead).
      G_InitNew(skill, 1, warp);
    } else {
      D_StartTitle();
    }

    // Test API (07-TESTS §1): ready = true from here on (WAD loaded).
    // M16n: the title path has no level loaded, so mapStats() returns null
    // there - guard the log.
    initTestApi();
    const stats = window.__doom.mapStats();
    if (stats) console.log('mapStats', stats);

    // Keyboard/mouse -> event queue (was never wired: only the test API fed keys).
    I_InitInput(document.getElementById('screen'));

    // M10j: the real main loop (03-PORTING-RULES §7). ?debug=1 wraps the
    // display to keep the M7 visplane-count print (once per second) and the
    // M9 fixedcolormap print (once, after the first rendered frame).
    // (params was parsed above for the ?warp/?skill boot branch.)
    if (params.get('debug') === '1') {
      let frames = 0;
      let fixedcolormapPrinted = false;
      startGameLoop(() => {
        D_Display();
        if (++frames % 60 === 1) console.log('visplanes', getLastvisplane());
        if (!fixedcolormapPrinted && S.gametic > 0) {
          fixedcolormapPrinted = true;
          console.log('fixedcolormap', S.fixedcolormap);
        }
      });
    } else {
      startGameLoop();
    }
    return;
  }
  const error = document.getElementById('error');
  error.textContent = 'No WAD found. Put DOOM2.WAD or freedoom2.wad into doom2-clone/wad/';
  error.hidden = false;
}

main();