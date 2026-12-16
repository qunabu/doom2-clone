// M17a: parseMUS on a tiny hand-built MUS buffer.
// M17b: parseSong on the real D_RUNNIN MIDI lump from the WAD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseMUS, parseSong,
  I_RegisterSong, I_PlaySong, I_StopSong, I_PauseSong, I_ResumeSong,
  I_UnRegisterSong, I_MusicState,
} from '../src/i_music.js';
// M17c: the dummy moved out of i_sound.js — it must re-export the real one.
import { I_SetMusicVolume } from '../src/i_sound.js';
import { W_InitFile, W_CacheLumpName } from '../src/w_wad.js';
// M17d: wiring s_sound.js to the music player.
import { S_ChangeMusic, S_StopMusic, S_MusicPlaying } from '../src/s_sound.js';
import { mus_runnin } from '../src/gen/sounds.js';

// Build a MUS buffer: header with `numInstruments` instruments, then the
// given score bytes at scoreStart.
function buildMus(score, numInstruments = 0) {
  const scoreStart = 16 + numInstruments * 2;
  const buf = new Uint8Array(scoreStart + score.length);
  const dv = new DataView(buf.buffer);
  buf[0] = 0x4d; buf[1] = 0x55; buf[2] = 0x53; buf[3] = 0x1a; // 'MUS\x1a'
  dv.setUint16(4, score.length, true); // scoreLen
  dv.setUint16(6, scoreStart, true);
  dv.setUint16(8, 4, true); // primary channels
  dv.setUint16(10, 0, true); // secondary channels
  dv.setUint16(12, numInstruments, true);
  dv.setUint16(14, 0, true); // reserved
  buf.set(score, scoreStart);
  return buf;
}

test('M17a: parseMUS gives on at t=0 and off at t=1.0', () => {
  // In MUS the delay follows the event's data bytes and applies to the next
  // event: play note 60 vol 100 ch 0 with last bit + delay 140 -> on at t=0;
  // release note 60 ch 0 -> off at t=1.0; score end.
  const score = [
    0x90, 0xbc, 100, 0x81, 0x0c, // play note: last bit, ch 0, type 1, note 60 + vol flag, volume 100, delay 140 ticks
    0x00, 60,                    // release note: ch 0, type 0, note 60
    0x60                         // score end
  ];
  const { events, duration } = parseMUS(buildMus(score));
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { t: 0, type: 'on', ch: 0, note: 60, vel: 100 });
  assert.deepEqual(events[1], { t: 1.0, type: 'off', ch: 0, note: 60 });
  assert.equal(duration, 1.0);
});

// M17b: parseSong picks parseMIDI for the real D_RUNNIN lump and returns a
// sane common event list.
test('M17b: parseSong(D_RUNNIN) yields sorted events, sane duration and notes', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  const lump = W_CacheLumpName('D_RUNNIN');
  const { events, duration } = parseSong(lump);

  assert.ok(events.length > 500, `expected >500 events, got ${events.length}`);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].t >= events[i - 1].t,
      `events not sorted by t at index ${i}: ${events[i - 1].t} > ${events[i].t}`);
  }
  assert.ok(duration >= 30 && duration <= 400,
    `duration ${duration} not in [30, 400] seconds`);
  for (const ev of events) {
    if (ev.type === 'on') {
      assert.ok(ev.note >= 0 && ev.note <= 127, `bad note ${ev.note}`);
    }
  }
});

// M17c: the song player state machine. Node has no AudioContext, so every
// function only updates state (no scheduler runs).
test('M17c: I_RegisterSong / I_PlaySong / I_PauseSong / I_StopSong state', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  const lump = W_CacheLumpName('D_RUNNIN');
  const h = I_RegisterSong(lump);
  I_PlaySong(h, true);
  let st = I_MusicState();
  assert.equal(st.playing, true);
  assert.equal(st.looping, true);
  assert.equal(st.paused, false);

  I_PauseSong(h);
  assert.equal(I_MusicState().paused, true);

  I_ResumeSong(h);
  st = I_MusicState();
  assert.equal(st.paused, false);
  assert.equal(st.playing, true);

  I_StopSong(h);
  st = I_MusicState();
  assert.equal(st.playing, false);
  assert.equal(st.paused, false);

  // i_sound.js re-exports the real I_SetMusicVolume (M17c step 3).
  I_SetMusicVolume(5);
  assert.equal(I_MusicState().volume, 5);
  I_SetMusicVolume(99); // clamped to 0..15
  assert.equal(I_MusicState().volume, 15);
  I_SetMusicVolume(8); // restore the DOOM default

  I_UnRegisterSong(h);
  assert.equal(I_MusicState().playing, false);
});

// M17d: s_sound.js wiring — S_ChangeMusic loads D_RUNNIN and starts the
// player; S_MusicPlaying reports the number; S_StopMusic stops it.
test('M17d: S_ChangeMusic(mus_runnin) plays, S_MusicPlaying, S_StopMusic stops', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const wadPath = ['wad/DOOM2.WAD', 'wad/doom2.wad', 'wad/freedoom2.wad']
    .map((p) => path.join(root, p))
    .find((p) => existsSync(p));
  assert.ok(wadPath, 'no WAD found in wad/');
  const buf = readFileSync(wadPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  W_InitFile(arrayBuffer);

  S_ChangeMusic(mus_runnin, true);
  assert.equal(S_MusicPlaying(), mus_runnin);
  assert.equal(I_MusicState().playing, true);

  S_StopMusic();
  assert.equal(S_MusicPlaying(), null);
  assert.equal(I_MusicState().playing, false);
});