// port of doomstat.h / the globals that several .c files write (03-PORTING-RULES §6).
// C globals declared extern and written by more than one .c file live here in one
// object `S`. Fields and zero-init follow the M6 fact list in brief/10-M6-SMALL.md.
export const S = {
  // m_misc.c config globals (extern in m_misc.h): written by M_ReadEvent
  // (m_misc.c, ported in M16) and read by R_Init (r_main.c). They live in S so
  // m_misc.js can write them without the "can't write an imported let" problem.
  // NOTE: m_misc.js (M16) MUST use S.screenblocks / S.detailLevel, not a
  // module-level variable.
  screenblocks: 10, // M6.1: set to 10
  detailLevel: 0, // M6.1: 0 = high detail
  // p_lights.c / p_spec.c: "seen" generation counter and subsector count
  validcount: 0,
  sscount: 0,
  // p_lights.c: byte* dynamic light array (allocated in M9, null until then)
  walllights: null,
  // r_main.c / g_game.c: current view position, orientation and lighting
  viewx: 0,
  viewy: 0,
  viewz: 0,
  viewangle: 0,
  viewcos: 0,
  viewsin: 0,
  extralight: 0,
  fixedcolormap: 0,
  // r_draw.c dc_* column-drawing state. Declared extern in r_draw.h, written by
  // r_segs.c / r_plane.c and read by r_draw.c -> the shared object S (§6).
  // dc_colormap is a lighttable_t* = offset into the COLORMAP lump (§10), so it
  // is stored as an integer offset (dc_colormapOfs), not a pointer.
  dc_colormapOfs: 0,
  dc_x: 0,
  dc_yl: 0,
  dc_yh: 0,
  dc_iscale: 0, // fixed_t
  dc_texturemid: 0, // fixed_t
  // dc_source is a byte* into a texture composite -> (Uint8Array, offset) pair (§5).
  dc_source: null,
  dc_sourceOfs: 0,
  // Porting addition (no C counterpart): pixel height of the column dc_source
  // points at. C's R_DrawColumn wraps with (frac>>FRACBITS)&127 and never needs
  // the height; §9.4 replaces that with a positive modulo by the texture height,
  // so the caller (r_segs.c) supplies it here.
  dc_sourceHeight: 0,
  // M7: r_draw.c ds_* span-drawing state. Declared extern in r_local.h, written
  // by r_plane.c (R_MapPlane) and read by r_draw.c (R_DrawSpan) -> shared object
  // S (§6). ds_colormap is a lighttable_t* = offset into the COLORMAP lump (§10),
  // stored as an integer offset (ds_colormapOfs). ds_source is a byte* to a flat
  // lump (4096 bytes, indexed from 0 by R_DrawSpan's spot formula), so it is a
  // plain Uint8Array reference with no offset (§5).
  ds_y: 0,
  ds_x1: 0,
  ds_x2: 0,
  ds_colormapOfs: 0,
  ds_xfrac: 0, // fixed_t
  ds_yfrac: 0, // fixed_t
  ds_xstep: 0, // fixed_t
  ds_ystep: 0, // fixed_t
  ds_source: null,
  // M6f: pointers that cross files and are written by more than one file are
  // stored in S as integers (§6). ds_p is an index into r_bsp.js drawsegs;
  // lastopening is an index into r_plane.js openings; floorplane/ceilingplane
  // are visplane objects (or null) owned by r_plane.js; rw_normalangle/rw_distance
  // are written by r_segs.c (R_StoreWallRange) and read by r_main.c
  // (R_ScaleFromGlobalAngle).
  ds_p: 0,
  lastopening: 0,
  floorplane: null,
  ceilingplane: null,
  rw_normalangle: 0, // angle_t (uint32 BAM)
  rw_distance: 0, // fixed_t
  rw_angle1: 0, // angle_t (uint32 BAM)
  // M6j: r_bsp.c globals `seg_t* curline; side_t* sidedef; line_t* linedef;
  // sector_t* frontsector, backsector` (extern in r_local.h). They were module
  // lets in r_bsp.js (M6f), but curline/frontsector/backsector are written by
  // BOTH r_bsp.c (R_AddLine/R_Subsector) and r_segs.c (R_StoreWallRange,
  // R_RenderMaskedSegRange), and sidedef/linedef are written by r_segs.c
  // (R_StoreWallRange) — JS cannot assign imported bindings, so per §6 they
  // live in S. Object references (seg_t/side_t/line_t/sector_t).
  curline: null,
  sidedef: null,
  linedef: null,
  frontsector: null,
  backsector: null,
  // M8c: r_things.c lines 345-346: short* mfloorclip/mceilingclip are set by
  // R_RenderMaskedSegRange (r_segs.c lines 140-141) from ds->sprbottomclip /
  // ds->sprtopclip, which point into r_plane.js's openings. They cross files
  // (r_segs.js writes, r_things.js reads) -> stored in S as (array, offset)
  // pairs (§6); reading mfloorclip[x] becomes
  // S.mfloorclip[S.mfloorclipOfs + x].
  mfloorclip: null,
  mfloorclipOfs: 0,
  mceilingclip: null,
  mceilingclipOfs: 0,
  // M8c: r_draw.c dc_translation: a byte* into translationtables (r_draw.js
  // module-level). Stored as an offset into the translationtables buffer, or
  // null when the column is not translated. Set by R_DrawVisSprite's
  // MF_TRANSLATION branch, read by R_DrawTranslatedColumn (M8g).
  dc_translation: null,
  // M8c: r_main.c draw-function pointers colfunc / basecolfunc / fuzzcolfunc /
  // transcolfunc. C assigns them in R_ExecuteSetViewSize (r_main.c) AND in
  // R_DrawVisSprite (r_things.c, shadow/translation dispatch) — two files write
  // them, and JS cannot assign imported bindings, so per §6 they live in S
  // (same treatment as curline/frontsector/backsector in M6f). spanfunc stays a
  // module let in r_main.js: only R_ExecuteSetViewSize writes it.
  colfunc: null,
  basecolfunc: null,
  fuzzcolfunc: null,
  transcolfunc: null,
  // M10a: p_mobj.c / g_game.c globals. gameskill is set by G_InitNew (M10i,
  // g_game.c); the default here is sk_medium (doomdef.h skill_t). leveltime
  // is advanced by G_Ticker (M10i). The item respawn queue is written by
  // P_RemoveMobj (p_mobj.c) and consumed by P_RespawnSpecials (p_spec.c,
  // M11) — written by more than one .c file -> shared object S (§6).
  gameskill: 2, // sk_medium
  leveltime: 0,
  itemrespawnque: new Array(128).fill(null), // ITEMQUESIZE (p_local.h:99)
  itemrespawntime: new Array(128).fill(0),
  iquehead: 0,
  iquetail: 0,
  // M11n: doomstat.h `totalsecret` (extern doomstat.h:168). Incremented by
  // P_SpawnSpecials (p_spec.c:1305, secret sectors), reset by P_SetupLevel
  // (p_setup.c:594), read by the intermission (g_game.c:1114) -> shared S (§6).
  totalsecret: 0,
  // M10e: g_game.c `respawnmonsters` (extern in g_game.h). Written by
  // G_InitNew (M10i) from the -respawn command line option, read by
  // P_MobjThinker's nightmare-respawn branch (p_mobj.c) -> shared object S
  // (§6). Default false (C's global is zero-initialized).
  respawnmonsters: false,
  // M10d: m_misc.c `gamemap` (extern in m_misc.h). Written by P_SetupLevel
  // (p_setup.c) and read by PIT_StompThing (p_map.c, M10d) and many other
  // files -> shared object S (§6, the rule's own example lists S.gamemap).
  // Default 0; P_SetupLevel sets it to the map number (1 for MAP01).
  gamemap: 0,
  // M10h: g_game.c / d_main.c game-flow globals. gamestate is written by
  // G_InitNew (M10i) and read by G_Ticker / D_Display (M10j); gametic is
  // incremented by the main loop (M10j) and read everywhere; gameaction is
  // written by G_Ticker (M10i) and read by D_Display (M10j) — written by more
  // than one file -> shared object S (§6). Defaults follow C zero-init:
  // gamestate = GS_FULL (0), gameaction = ga_nothing (0).
  gamestate: 0, // GS_FULL until G_InitNew (M10i) sets GS_LEVEL
  gametic: 0,
  gameaction: 0, // ga_nothing
  // M10i: g_game.c / m_misc.c game-flow globals. gamemode is set by G_InitGame
  // (d_main.c, M10j) from the WAD; DOOM2.WAD is commercial (Doom II rules), so
  // the default here is commercial (2). Read by G_DoLoadLevel / G_InitNew
  // (g_game.c) and P_PlayerThink (p_user.c). paused is written by G_Ticker
  // (BTS_PAUSE) / G_InitNew and read by P_Ticker (p_tick.c). Both are written
  // by more than one .c file -> shared object S (§6).
  gamemode: 2, // commercial
  paused: false,
  // M16i: d_main.c `advancedemo` (boolean, extern) — set true by D_AdvanceDemo
  // and consumed (cleared) by D_DoAdvanceDemo in the main loop (gameTic). Part
  // of the game-flow globals; kept in S (§6) so the title loop (d_main.js) and
  // the menu can read it. Default false (C zero-init).
  advancedemo: false,
  // M10h: m_misc.c config globals read by G_BuildTiccmd (g_game.c) and written
  // by M_ReadEvent (m_misc.c, M16) -> shared object S (§6), same treatment as
  // screenblocks/detailLevel above. Defaults are the m_misc.c defaulttable
  // values. ticdup = 1 (m_misc.c). Key codes are doomdef.h: KEY_UPARROW 0xad,
  // KEY_DOWNARROW 0xaf, KEY_LEFTARROW 0xac, KEY_RIGHTARROW 0xae, ',' 0x2c,
  // '.' 0x2e, KEY_RCTRL 0x80+0x1d, ' ' 0x20, KEY_RALT 0x80+0x38,
  // KEY_RSHIFT 0x80+0x36. Mouse button indices: fire=left 0, strafe=middle 1,
  // forward=right 2 (m_misc.c defaulttable mouseb_*).
  ticdup: 1,
  key_right: 0xae,
  key_left: 0xac,
  key_up: 0xad,
  key_down: 0xaf,
  key_strafeleft: 0x2c,
  key_straferight: 0x2e,
  key_fire: 0x9d, // KEY_RCTRL
  key_use: 0x20, // ' '
  key_strafe: 0xb8, // KEY_RALT
  key_speed: 0xb6, // KEY_RSHIFT
  mousebfire: 0,
  mousebstrafe: 1,
  mousebforward: 2,
  // M12i: hu_stuff.c `message_dontfuckwithme` (boolean, defined hu_stuff.c,
  // extern in hu_stuff.h). Written by m_menu.c M_ChangeMessages (m_menu.c:989,
  // M16 menu) and cleared by hu_stuff.c HU_Ticker; read by HU_Ticker ->
  // shared object S (§6). Default false (C global is zero-initialized).
  message_dontfuckwithme: false,
  // M12i: m_menu.c `showMessages` (int, defined m_menu.c:79, zero-initialized
  // in C but the m_misc.c defaulttable sets it to 1: {"show_messages",
  // &showMessages, 1}). Toggled by m_menu.c M_ChangeMessages (m_menu.c:982,
  // M16 menu); read by hu_stuff.c HU_Ticker (M12i) -> shared object S (§6).
  // Default 1 (messages on), the m_misc.c defaulttable value.
  showMessages: 1,
  // M13f: p_map.c `linetarget` (extern in p_local.h:219, "who got hit (or
  // NULL)"). Written by PTR_AimTraverse (p_map.c) via P_AimLineAttack, read
  // by P_AimLineAttack itself and by P_BulletSlope (p_pspr.c, M13n) -> shared
  // object S (§6). mobj_t* or null.
  linetarget: null,
  // M14b: p_mobj.c `totalkills` / `totalitems` (extern in p_local.h).
  // Incremented by P_SpawnMapThing (p_mobj.c 787-790) for every MF_COUNTKILL
  // / MF_COUNTITEM mobj spawned; C resets them in P_SetupLevel (p_setup.c:594)
  // — the port resets them in G_DoLoadLevel right before the spawn loop.
  // Read by the status bar -> shared object S (§6).
  totalkills: 0,
  totalitems: 0,
  // M15: s_sound.c `snd_SfxVolume` / `snd_MusicVolume` (extern in
  // doomstat.h:109-110). Written by S_SetSfxVolume / S_SetMusicVolume
  // (s_sound.c) and by m_menu.c M_SetSfxVolume / M_SetMusicVolume (m_menu.c
  // 821-830, M16 options menu); read by S_AdjustSoundParams / S_UpdateSounds
  // / i_sound.js gain -> shared object S (§6). Defaults are the s_sound.c
  // initializers (15 = max out of 0-15; the m_misc.c defaulttable would set
  // 8, but m_misc is not ported until M16).
  snd_SfxVolume: 15,
  snd_MusicVolume: 15,
  // M16: m_misc.c `mouseSensitivity` (extern in m_misc.h, defaulttable value
  // 5). Written by m_menu.c M_ChangeSensitivity (M16 options menu), read by
  // g_game.c G_Responder (ev_mouse scaling `data2*(mouseSensitivity+5)/10`)
  // and m_menu.c M_DrawOptions -> shared object S (§6). Default 5 = neutral
  // scaling ((5+5)/10 == 1). m_misc.c itself is not ported (01-PLAN M16 does
  // not list it); the global lives here.
  mouseSensitivity: 5,
  // M16b: d_player.h wbstartstruct_t `wminfo` — the intermission start struct
  // passed to WI_Start (filled by G_DoCompleted, M16c; read by wi_stuff.c).
  // wbplayerstruct_t plyr[MAXPLAYERS] holds each player's intermission stats.
  // C: a global (wbstartstruct_t wminfo); created once here (shared object S,
  // §6). MAXPLAYERS = 4 (tables.js).
  wminfo: {
    epsd: 0, // episode # (0-2)
    didsecret: false, // if true, splash the secret level
    last: 0, // previous level, origin 0
    next: 0, // next level, origin 0
    maxkills: 0,
    maxitems: 0,
    maxsecret: 0,
    maxfrags: 0,
    partime: 0, // the par time
    pnum: 0, // index of this player in game
    plyr: [
      // wbplayerstruct_t[MAXPLAYERS] (d_player.h 170-185)
      { in: false, skills: 0, sitems: 0, ssecret: 0, stime: 0, frags: [0, 0, 0, 0], score: 0 },
      { in: false, skills: 0, sitems: 0, ssecret: 0, stime: 0, frags: [0, 0, 0, 0], score: 0 },
      { in: false, skills: 0, sitems: 0, ssecret: 0, stime: 0, frags: [0, 0, 0, 0], score: 0 },
      { in: false, skills: 0, sitems: 0, ssecret: 0, stime: 0, frags: [0, 0, 0, 0], score: 0 },
    ],
  },
  // M16b: g_game.c `secretexit` (boolean). Set false by G_ExitLevel, true by
  // G_SecretExitLevel (when the MAP31 lump exists); read by G_DoCompleted (M16c)
  // to pick the next map -> shared object S (§6). Default false (C zero-init).
  secretexit: false,
};