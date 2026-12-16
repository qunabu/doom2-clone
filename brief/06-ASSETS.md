# 06 — Assets: what is used, from where, and the rules

## 1. Rule

Every image and sound comes from the WAD at runtime (00-BRIEF R1, R2, R5). There are no image files, no 3D models and no generated textures in `game/`.
The renderer draws WAD pixels (patches, textures, flats, sprites) into the 320x200 palette framebuffer. That is NOT procedural graphics: it is the original sprite/texture art. Procedural means inventing pixels with code. That is forbidden.

## 2. Asset source

| priority | file in `wad/` | license | where to get it |
|---|---|---|---|
| 1 | `DOOM2.WAD` | commercial, the user's own copy | the user copies it from their Steam/GOG install (`steamapps/common/Doom 2/base/DOOM2.WAD` or the GOG folder). Never downloaded by you. |
| 2 | `freedoom2.wad` | BSD (Freedoom project) | https://freedoom.github.io/download.html -> "Freedoom: Phase 2" zip -> `freedoom2.wad`. Downloaded only by the user or after the user says yes. |

## 3. Lumps per feature (names are fixed by the engine code; listed so you know what to expect)

| feature | lumps | ported from |
|---|---|---|
| palette / light | PLAYPAL, COLORMAP | r_data.c, st_stuff.c |
| walls | PNAMES, TEXTURE1 (+TEXTURE2 if present), patches between P_START/P_END | r_data.c |
| floors/ceilings | flats between F_START/F_END | r_data.c |
| sky | texture SKY1 | r_sky.c, g_game.c |
| monsters, items, decorations, projectiles | sprites between S_START/S_END, names from `sprnames[]` (info.c) | r_things.c |
| weapons in hand | sprites PUNG, PISG, PISF, SHTG, SHTF, SHT2, CHGG, CHGF, MISG, MISF, SAWG, PLSG, PLSF, BFGG, BFGF | p_pspr.c, info.c |
| status bar | STBAR, STARMS, STTNUM0-9, STTPRCNT, STTMINUS, STYSNUM0-9, STGNUM0-9, STKEYS0-5, STF* (faces), STFB0-3 (face background) | st_stuff.c |
| HUD font | STCFN033 .. STCFN095 | hu_stuff.c |
| menu | M_DOOM, M_NGAME, M_OPTION, M_LOADG, M_SAVEG, M_QUITG, M_SKILL, M_NEWG, M_JKILL, M_ROUGH, M_HURT, M_ULTRA, M_NMARE, M_SKULL1, M_SKULL2, M_THERML, M_THERMM, M_THERMR, M_THERMO, M_SFXVOL, M_MUSVOL, M_OPTTTL, M_MSENS, M_SVOL | m_menu.c |
| title loop | TITLEPIC, CREDIT | d_main.c |
| intermission | INTERPIC, WIF, WIENTER, WIOSTK, WIOSTI, WISCRT2, WIMSTT, WIPAR, WITIME, WISUCKS, WIPCNT, WIMINUS, WINUM0-9, WICOLON, CWILV00..CWILV31 | wi_stuff.c |
| sound effects | DS* (DMX) | s_sound.c, sounds.c |
| music | D_* (MUS) | s_sound.c, M17 |

If a lump is missing in freedoom2.wad, W_GetNumForName throws. Do not paper over it with a drawn placeholder: report the lump name in PROGRESS.md.

## 4. Sound effects implementation (M15)

- Lump number for sfx `i`: `W_GetNumForName('DS' + S_sfx[i].name.toUpperCase())`. If `S_sfx[i].link` is set, use the linked sfx (s_sound.c S_StartSoundAtVolume).
- Decode DMX once per lump: `AudioBuffer` with 1 channel, `sampleRate` from the header (Web Audio accepts 3000..768000; 11025 is fine), samples = `(byte - 128) / 128`, skip 16 padding bytes at each end.
- Volume and separation from s_sound.c S_AdjustSoundParams (`S_CLOSE_DIST 160`, `S_CLIPPING_DIST 1200`, `S_STEREO_SWING 96`). Commercial (Doom II): MAP08 special-case for distance does not apply to MAP01; port it anyway.

## 5. Music implementation (M17, optional)

MUS lump header:

| ofs | type | field |
|---|---|---|
| 0 | char[4] | `MUS` + 0x1A |
| 4 | uint16 | scoreLen |
| 6 | uint16 | scoreStart |
| 8 | uint16 | primary channels |
| 10 | uint16 | secondary channels |
| 12 | uint16 | instrument count |
| 14 | uint16 | reserved |
| 16 | uint16[count] | instrument numbers |

Events from `scoreStart`: one byte `last(1 bit) | type(3 bits) | channel(4 bits)`; types: 0 release note, 1 play note (note byte; if bit 7 set, a volume byte follows), 2 pitch bend, 3 system event, 4 controller change (controller, value; controller 0 = instrument), 5 end of measure, 6 score end, 7 unused. If `last` is set, a variable-length delay in tics (140 Hz) follows (7 bits per byte, high bit = more). MUS channel 15 = percussion (MIDI channel 10).

Synthesis (the only allowed way in this project): Web Audio oscillators. Per note: `OscillatorNode` type by General MIDI instrument family (0-7 piano: triangle, 24-31 guitar: sawtooth, 32-39 bass: triangle one octave down, 80-87 lead: square, everything else: sawtooth through a 2 kHz lowpass), `GainNode` envelope attack 5 ms, decay 200 ms to 0.6, release 150 ms. Percussion: `AudioBufferSourceNode` with a short noise buffer (kick: 60 Hz sine with 100 ms pitch drop; snare/hats: noise burst 50-120 ms through a highpass). This is audio, not graphics, so R2 does not apply.
Loop the score. Music volume from the menu slider (0..15) scales a master GainNode.
