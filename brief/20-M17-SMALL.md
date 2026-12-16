# 20 — M17 (music) split into small tasks

M17 is new code (no C file to port line by line): parse the music lumps and play them
with Web Audio oscillators. Do these five tasks, one per worker run, in order. Each one
has its own DONE marker. Do NOT write another split brief.

## Rules for every small task

- Read PROGRESS.md only with `grep -nE "^## M17|^BLOCKED|^- step" PROGRESS.md | tail -30`.
  Do not read the whole file.
- Do not read other brief files. The facts below are enough.
- Do not read whole JS files over 200 lines. Use grep_search to find what you need.
- Order of work: by your 6th tool call at the latest start writing the code, then add
  ONE test, then run the tests (command below).
- If you are about to repeat a tool call you already made (same file, same range, same
  grep), do not. Write what you have instead.
- First check whether your task's code already exists (grep the function names). Keep
  what exists and passes tests; write only what is missing.
- After each edit that works (file saved and tests pass), append a line
  `- step: <what changed>` under your task heading in PROGRESS.md at once.
- Log under a heading `## M17x — <title>` and finish with `## M17x DONE`.
- Test command, from the repo root:
  `for f in game/tests/*.test.mjs; do node $f >/dev/null 2>&1 || echo FAIL $f; done`
  No output = all pass. New tests go in game/tests/i_music.test.mjs.
- Node has no AudioContext. Every Web Audio call must be behind `if (ctx)`; the parsers
  and the song state must work in node so they can be tested.

## Facts already established (do not look them up again)

- **freedoom2.wad music lumps are standard MIDI files, not MUS.** All 35 `D_*` lumps
  start with `MThd`. D_RUNNIN (MAP01): 35297 bytes, MIDI format 1, 11 tracks, division
  96 ticks per quarter note. A real DOOM2.WAD (tried first by main.js) has MUS lumps
  (`MUS\x1a`). So the port needs BOTH parsers, chosen by the first 4 bytes.
- MUS format (06-ASSETS §5): header at 0: `MUS\x1a`, u16 scoreLen @4, u16 scoreStart @6,
  u16 primary channels @8, u16 secondary @10, u16 instrument count @12, u16 reserved
  @14, u16[count] instruments @16. Events from scoreStart: byte
  `last(bit7) | type(bits 6-4) | channel(bits 3-0)`. Types: 0 release note (note byte),
  1 play note (note byte; if bit7 set, a volume byte follows; otherwise reuse the last
  volume of that channel, initial 127), 2 pitch bend (1 byte), 3 system event (1 byte),
  4 controller change (controller byte, value byte; controller 0 = instrument change),
  5 end of measure (no data), 6 score end, 7 unused. If `last` is set, a variable-length
  delay follows (7 bits per byte, high bit = more), in tics of 140 Hz. MUS channel 15 =
  percussion (MIDI channel 9). Little-endian u16.
- MIDI SMF: chunk `MThd` (u32 BE length 6; u16 format, u16 ntracks, u16 division), then
  ntracks `MTrk` chunks (u32 BE length). Events: VLQ delta time, then status. Running
  status: a data byte (<0x80) reuses the previous channel status. 0x8n note off (2
  bytes), 0x9n note on (2 bytes; velocity 0 = note off), 0xAn (2), 0xBn controller (2),
  0xCn program change (1), 0xDn (1), 0xEn pitch bend (2). 0xFF meta: type byte, VLQ
  length, data; type 0x51 = tempo (3 bytes BE, microseconds per quarter, default
  500000), 0x2F = end of track. 0xF0 / 0xF7 sysex: VLQ length, data (skip).
  Time in seconds = ticks * tempo / (division * 1e6), with tempo changes applied in tick
  order across all tracks (merge all tracks, sort by tick, keep track order for equal
  ticks). MIDI channel 9 = percussion.
- Common event list (output of both parsers), sorted by time:
  `{ t: seconds, type: 'on'|'off'|'program'|'volume', ch: 0..15, note, vel: 0..127,
  program }`. Controller 7 (MIDI) / MUS controller 3 = channel volume -> type 'volume'.
  Ignore everything else. Plus `duration` = time of the last event.
- Synthesis (06-ASSETS §5, the only allowed way): per note one OscillatorNode, type by
  General MIDI program family: 0-7 piano: triangle; 24-31 guitar: sawtooth; 32-39 bass:
  triangle one octave down; 80-87 lead: square; everything else: sawtooth through a
  2 kHz lowpass BiquadFilterNode. GainNode envelope: attack 5 ms, decay 200 ms to 0.6,
  release 150 ms. Gain = vel/127 * channelVolume/127 * 0.15 (keep the mix quiet).
  Percussion (channel 9): kick (notes 35, 36): 60 Hz sine with a 100 ms pitch drop;
  everything else: noise burst 50 ms (hats 42, 44, 46) or 120 ms (snare 38, 40, others)
  from one shared noise AudioBuffer through a highpass. Frequency = 440 * 2^((note-69)/12).
- Master GainNode for music; volume from the menu music slider S.snd_MusicVolume 0..15:
  gain = volume / 15. Loop the song when looping is true.
- Existing code: game/src/i_sound.js owns the AudioContext through a local `getCtx()`
  (not exported) and exports a dummy `I_SetMusicVolume(volume)`. game/src/s_sound.js has
  stubs: S_ChangeMusic(musicnum, looping) (~477), S_StopMusic (~490), S_PauseSound /
  S_ResumeSound (~365-380, comments say `— M17`), S_SetMusicVolume (~443),
  `let mus_playing = null` (~97). Music names: `S_music[]` in game/src/gen/sounds.js
  (index = musicnum, entries are names like 'runnin'; lump name = 'D_' +
  name.toUpperCase()). Constants mus_runnin, mus_dm2ttl, mus_dm2int are exported there.
- C references (read only these): s_sound.c 497-513 (S_PauseSound, S_ResumeSound),
  616-627 (S_SetMusicVolume), 644-703 (S_StartMusic, S_ChangeMusic, S_StopMusic);
  i_sound.c 841-889 (the I_*Song signatures).

## Tasks

### M17a — MUS parser
1. i_sound.js: export `getAudioContext()` returning getCtx() (one context for sfx and
   music).
2. Create game/src/i_music.js with header `// M17: music (new code, 06-ASSETS §5)` and
   `export function parseMUS(bytes)` returning `{ events, duration }` per Facts.
3. Test (game/tests/i_music.test.mjs): build a tiny MUS buffer in the test (header with
   0 instruments; events: play note 60 vol 100 on ch 0 with last=1 and delay 140; release
   note 60 with last=0; score end). parseMUS gives an 'on' at t=0 and an 'off' at t=1.0.
DONE marker: M17a.

### M17b — MIDI parser
1. i_music.js: `export function parseMIDI(bytes)` per Facts, and
   `export function parseSong(bytes)` choosing by the first 4 bytes ('MUS\x1a' or
   'MThd'; anything else -> throw Error('unknown music format')).
2. Test: load wad/freedoom2.wad the way other tests do (grep `freedoom2.wad` in
   game/tests), parseSong(W_CacheLumpName('D_RUNNIN')): more than 500 events, events
   sorted by t, duration between 30 and 400 seconds, every 'on' has 0 <= note <= 127.
DONE marker: M17b.

### M17c — player: I_RegisterSong / I_PlaySong / I_StopSong / I_PauseSong / I_ResumeSong / I_SetMusicVolume
1. i_music.js: `I_RegisterSong(bytes)` -> handle `{ song: parseSong(bytes) }`;
   `I_PlaySong(handle, looping)`, `I_StopSong(handle)`, `I_PauseSong(handle)`,
   `I_ResumeSong(handle)`, `I_UnRegisterSong(handle)`, `I_SetMusicVolume(volume 0..15)`.
   Scheduler: a setInterval every 25 ms that schedules all events with t < now + 0.1 s
   relative to the song start (ctx.currentTime based); on loop restart from event 0 with
   the start time moved by duration. Per channel keep program and volume; per (ch, note)
   keep the active voice so 'off' releases it. Synthesis per Facts.
   Without an AudioContext (node) the functions only update state.
2. Export a test getter `I_MusicState()` -> `{ playing, paused, looping, eventIndex,
   notesScheduled, volume }`.
3. Move the dummy I_SetMusicVolume out of i_sound.js: i_sound.js re-exports the one from
   i_music.js (keep the name so s_sound.js imports stay valid).
4. Test: I_RegisterSong(D_RUNNIN bytes), I_PlaySong(h, true): I_MusicState().playing
   true; I_PauseSong: paused true; I_StopSong: playing false.
DONE marker: M17c.

### M17d — wire s_sound.js
1. Port S_ChangeMusic (s_sound.c 649-686): return if the same music is already playing;
   S_StopMusic(); lump = W_CacheLumpName('D_' + S_music[musicnum].toUpperCase()) (if
   W_CheckNumForName < 0, return without music); handle = I_RegisterSong(lump);
   I_PlaySong(handle, looping); mus_playing = { num: musicnum, handle }.
2. Port S_StopMusic, the music lines of S_PauseSound / S_ResumeSound, and
   S_SetMusicVolume -> I_SetMusicVolume(volume). Check where the menu music slider and
   S_Init call S_SetMusicVolume (grep) and make sure the value given to the player is
   0..15.
3. Export a getter `S_MusicPlaying()` returning mus_playing?.num ?? null.
4. Test: after loading the WAD, S_ChangeMusic(mus_runnin, true): S_MusicPlaying() ===
   mus_runnin and I_MusicState().playing === true; S_StopMusic(): playing false.
DONE marker: M17d.

### M17e — browser check + M17 DONE
1. testapi.js: add `window.__doom.music()` returning I_MusicState() plus
   S_MusicPlaying().
2. Server: python3 http.server on 127.0.0.1:8100 (start only if
   `curl -s -o /dev/null -w "%{http_code}" http://localhost:8100/game/index.html` is not
   200). Open game/index.html?warp=1&skill=3, click the canvas once (audio unlock),
   wait 3 s of real time: music().playing true, music() name/num is mus_runnin,
   notesScheduled > 0, no errors in the console. Open the menu, Options -> Sound, move
   the music slider to 0: music().volume === 0. Without ?warp the title page plays
   mus_dm2ttl.
3. Write `## M17e DONE`, then `## M17 DONE` in PROGRESS.md and set the status-table row
   "M17" to done.
DONE marker: M17e.
