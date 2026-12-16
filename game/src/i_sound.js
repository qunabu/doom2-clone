// i_sound.js — Web Audio platform layer, the replacement for i_sound.c
// (03-PORTING-RULES §7). Owns the AudioContext, the DMX decode + cache and
// the per-sound node graph. s_sound.js (the port of s_sound.c) drives it
// through I_StartSound / I_StopSound / I_SoundIsPlaying /
// I_UpdateSoundParams; the channel bookkeeping (channels[], numChannels)
// lives in s_sound.js, where C defines the globals.
//
// One AudioContext, created lazily on first use. Browsers block audio until
// the first user click/key (§7): the one-shot window listeners at the bottom
// of this file resume the context on the first pointerdown/keydown. In node
// (tests) there is no AudioContext: getCtx() returns null and I_StartSound
// only does handle bookkeeping — the module stays importable and side-effect
// free there.
//
// I_StartSound(sfxLumpBytes, vol 0..127, sep 0..255, pitch): decode DMX
// (02-WAD-FORMAT §5) into an AudioBuffer once per sfx (cache keyed by the
// W_CacheLumpNum view — one stable view object per lump, so this is the
// cache-by-lump-number §7 asks for), play with AudioBufferSourceNode ->
// GainNode (gain = vol/127 * sfxVolume/15, sfxVolume = S.snd_SfxVolume) ->
// StereoPannerNode (pan = (sep - 128) / 128, clamp -1..1). Return a handle.

import { W_GetNumForName } from './w_wad.js';
import { S } from './doomstat.js';

let audioCtx = null;
let nextHandle = 1;
// handle -> { source, gain, panner, playing } for every started sound.
const active = new Map();
// Decoded DMX AudioBuffers, keyed by the W_CacheLumpNum Uint8Array view.
const bufferCache = new Map();
// Test hook (01-PLAN M15 T15a): how many AudioBufferSourceNodes were created.
let sourceNodesCreated = 0;

function getCtx() {
  if (audioCtx) return audioCtx;
  const AC = globalThis.AudioContext;
  if (!AC) return null; // node / no Web Audio
  audioCtx = new AC();
  return audioCtx;
}

// M17a: one AudioContext shared by sfx and music (i_music.js).
export function getAudioContext() {
  return getCtx();
}

// Browsers block audio until the first user gesture: create/resume the
// context on the first click or key press (03-PORTING-RULES §7).
export function I_UnlockAudio() {
  const ctx = getCtx();
  if (ctx && ctx.state === 'suspended') {
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }
}

// One-shot unlock listeners (skipped in node: no window).
if (typeof window !== 'undefined') {
  const unlock = () => {
    I_UnlockAudio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

// DMX decode (02-WAD-FORMAT §5): uint16 format (=3), uint16 sampleRate,
// uint32 numSamples — the sample region starting at ofs 8 includes 16
// padding bytes at the start and 16 at the end; samples are unsigned 8-bit,
// 128 = silence. Play [8+16, 8+numSamples-16), convert (byte-128)/128.
// Verified against freedoom2.wad: lump size == 8 + numSamples (DSPISTOL
// 11034 = 8+11026 @ 22050 Hz, DSSHOTGN 11199 = 8+11191 @ 11025 Hz).
function decodeDMX(bytes, ctx) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = dv.getUint16(2, true);
  const numSamples = dv.getUint32(4, true);
  const start = 8 + 16;
  const end = 8 + numSamples - 16;
  const count = end - start;
  if (count <= 0) return null; // degenerate lump: nothing to play
  const buf = ctx.createBuffer(1, count, sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < count; i++) {
    data[i] = (bytes[start + i] - 128) / 128;
  }
  return buf;
}

// port of i_sound.c I_GetSfxLumpNum: sprintf(namebuf, "ds%s", sfx->name);
// W_GetNumForName compares uppercase, so 'dspistol' finds the DSPISTOL lump.
export function I_GetSfxLumpNum(sfx) {
  return W_GetNumForName(`ds${sfx.name}`);
}

// port of i_sound.c I_SetChannels — a dummy in linuxdoom-1.10 (it only builds
// mixing lookup tables the sound server does not use); the channel count
// (numChannels = 8) lives in s_sound.js, where C defines the global.
export function I_SetChannels() {}

// port of i_sound.c I_SetMusicVolume — M17c: the real implementation lives
// in i_music.js (stores the volume, applies it to the music master gain);
// re-exported here so the s_sound.js import stays valid.
export { I_SetMusicVolume } from './i_music.js';

export function I_StartSound(lumpBytes, vol, sep, pitch) {
  const handle = nextHandle++;
  const ctx = getCtx();
  if (!ctx) return handle; // node tests: bookkeeping only, no audio

  // decode + cache once per sfx (§7)
  let buf = bufferCache.get(lumpBytes);
  if (!buf) {
    buf = decodeDMX(lumpBytes, ctx);
    if (!buf) return handle;
    bufferCache.set(lumpBytes, buf);
  }

  const source = ctx.createBufferSource();
  source.buffer = buf;
  source.playbackRate.value = pitch / 128;

  const gain = ctx.createGain();
  gain.gain.value = (vol / 127) * (S.snd_SfxVolume / 15);

  const panner = ctx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, (sep - 128) / 128));

  source.connect(gain);
  gain.connect(panner);
  panner.connect(ctx.destination);

  const entry = { source, gain, panner, playing: true };
  source.onended = () => {
    entry.playing = false;
    if (active.get(handle) === entry) active.delete(handle);
  };
  active.set(handle, entry);
  sourceNodesCreated++;
  source.start(0);
  return handle;
}

export function I_StopSound(handle) {
  const entry = active.get(handle);
  if (!entry) return;
  entry.playing = false;
  active.delete(handle);
  try {
    entry.source.stop();
  } catch {
    // already stopped / never started (node mock): ignore
  }
}

export function I_SoundIsPlaying(handle) {
  const entry = active.get(handle);
  return !!entry && entry.playing;
}

// NOTE: C (s_sound.c S_UpdateSounds) passes a 4th argument (pitch); the §7
// platform signature is (handle, vol, sep) — pitch is fixed at start time.
export function I_UpdateSoundParams(handle, vol, sep) {
  const entry = active.get(handle);
  if (!entry) return;
  entry.gain.gain.value = (vol / 127) * (S.snd_SfxVolume / 15);
  entry.panner.pan.value = Math.max(-1, Math.min(1, (sep - 128) / 128));
}

// Test hook (01-PLAN M15 T15a): number of AudioBufferSourceNodes created so
// far (window.__doom.soundStats in testapi.js).
export function getSourceNodesCreated() {
  return sourceNodesCreated;
}

// Test hook (01-PLAN M15 T15b): the StereoPannerNode pan value (-1..1) of
// every currently active sound, in start order (window.__doom.soundPans in
// testapi.js).
export function getActivePans() {
  const out = [];
  for (const entry of active.values()) {
    if (entry.playing) out.push(entry.panner.pan.value);
  }
  return out;
}