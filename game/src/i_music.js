// M17: music (new code, 06-ASSETS §5)

// One AudioContext shared with sfx (i_sound.js owns it; M17a).
import { getAudioContext } from './i_sound.js';

// MUS parser (06-ASSETS §5). No C counterpart: linuxdoom plays MUS through
// the platform sound library, so this is new code, not a port.
// Header at 0: 'MUS\x1a', u16 scoreLen @4, u16 scoreStart @6, u16 primary
// channels @8, u16 secondary @10, u16 instrument count @12, u16 reserved @14,
// u16[count] instruments @16 (not needed for playback). Events from
// scoreStart: byte last(bit7) | type(bits 6-4) | channel(bits 3-0), then the
// event's data bytes; if last is set a variable-length delay follows the data
// (7 bits per byte, high bit = more), in tics of 140 Hz, before the next
// event. Types: 0 release note (note byte), 1 play note (note
// byte; if bit7 set, a volume byte follows, otherwise reuse the last volume
// of that channel, initial 127), 2 pitch bend (1 byte), 3 system event
// (1 byte), 4 controller
// change (controller 0 = instrument change, controller 3 = channel volume),
// 5 end of measure, 6 score end, 7 unused. MUS channel 15 = percussion
// (MIDI channel 9). Little-endian u16.
// Output: common event list sorted by time
// { t: seconds, type: 'on'|'off'|'program'|'volume', ch, note, vel, program }
// plus duration = time of the last event.
export function parseMUS(bytes) {
  if (bytes.length < 16 ||
      bytes[0] !== 0x4d || bytes[1] !== 0x55 || bytes[2] !== 0x53 || bytes[3] !== 0x1a) {
    throw new Error('not a MUS lump');
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scoreLen = dv.getUint16(4, true);
  const scoreStart = dv.getUint16(6, true);

  const events = [];
  const chanVol = new Uint8Array(16).fill(127);
  let p = scoreStart;
  const end = Math.min(scoreStart + scoreLen, bytes.length);
  let ticks = 0;

  while (p < end) {
    const hdr = bytes[p++];
    const type = (hdr >> 4) & 7;
    let ch = hdr & 0x0f;
    if (type === 6) break; // score end
    if (ch === 15) ch = 9; // MUS percussion -> MIDI percussion channel
    const t = ticks / 140;
    if (type === 1) {
      // play note
      let note = bytes[p++];
      let vel;
      if (note & 0x80) {
        vel = bytes[p++];
        note &= 0x7f;
        chanVol[ch] = vel;
      } else {
        vel = chanVol[ch];
      }
      events.push({ t, type: 'on', ch, note, vel });
    } else if (type === 0) {
      // release note
      const note = bytes[p++];
      events.push({ t, type: 'off', ch, note });
    } else if (type === 4) {
      // controller change
      const ctrl = bytes[p++];
      const val = bytes[p++];
      if (ctrl === 0) {
        events.push({ t, type: 'program', ch, program: val });
      } else if (ctrl === 3) {
        chanVol[ch] = val;
        events.push({ t, type: 'volume', ch, vel: val });
      }
    } else if (type === 2 || type === 3) {
      p++; // pitch bend / system event: one data byte, ignored
    }
    // types 5 (end of measure), 7: no data, ignored
    if (hdr & 0x80) {
      // The delay follows the event's data bytes and applies to the NEXT
      // event: variable-length, 7 bits per byte, high bit = more bytes.
      let delay = 0;
      let b;
      do {
        b = bytes[p++];
        delay = (delay << 7) | (b & 0x7f);
      } while (b & 0x80);
      ticks += delay;
    }
  }

  const duration = events.length > 0 ? events[events.length - 1].t : 0;
  return { events, duration };
}

// MIDI Standard MIDI File parser (06-ASSETS §5). The freedoom2.wad D_* music
// lumps are standard MIDI files (all start with 'MThd'), not MUS. Chunk
// 'MThd' (u32 BE length 6; u16 format, u16 ntracks, u16 division), then
// ntracks 'MTrk' chunks (u32 BE length). Events: VLQ delta time, then status.
// Running status: a data byte (<0x80) reuses the previous channel status.
// 0x8n note off (2 bytes), 0x9n note on (2 bytes; velocity 0 = note off),
// 0xAn (2), 0xBn controller (2), 0xCn program change (1), 0xDn (1), 0xEn
// pitch bend (2). 0xFF meta: type byte, VLQ length, data; type 0x51 = tempo
// (3 bytes BE, microseconds per quarter, default 500000), 0x2F = end of
// track. 0xF0 / 0xF7 sysex: VLQ length, data (skip). Time in seconds =
// ticks * tempo / (division * 1e6), with tempo changes applied in tick order
// across all tracks. MIDI channel 9 = percussion. Controller 7 = channel
// volume -> type 'volume'. Ignore everything else.
// Output: common event list sorted by time
// { t: seconds, type: 'on'|'off'|'program'|'volume', ch, note, vel, program }
// plus duration = time of the last event.
export function parseMIDI(bytes) {
  if (bytes.length < 14 ||
      bytes[0] !== 0x4d || bytes[1] !== 0x54 || bytes[2] !== 0x68 || bytes[3] !== 0x64) {
    throw new Error('not a MIDI lump');
  }
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerLen = dv.getUint32(4, false); // big-endian
  if (headerLen < 6) throw new Error('bad MThd length');
  const ntracks = dv.getUint16(10, false);
  const division = dv.getUint16(12, false);
  if (division <= 0) throw new Error('bad MIDI division');

  // Collect raw events (absolute tick) and tempo changes across all tracks.
  const raw = []; // { tick, type, ch, note, vel, program }
  const tempos = [{ tick: 0, tempo: 500000 }];

  let p = 8 + headerLen;
  for (let trk = 0; trk < ntracks && p + 8 <= bytes.length; trk++) {
    // 'MTrk' + u32 BE length
    if (bytes[p] !== 0x4d || bytes[p + 1] !== 0x54 ||
        bytes[p + 2] !== 0x72 || bytes[p + 3] !== 0x6b) {
      break; // not a track chunk; stop
    }
    const trackLen = dv.getUint32(p + 4, false);
    const trackEnd = Math.min(p + 8 + trackLen, bytes.length);
    p += 8;
    parseTrack(bytes, p, trackEnd, raw, tempos);
    p = trackEnd;
  }

  // Stable sort by tick: Array#sort is stable and `raw` is in track order
  // (track 0's events pushed first, then track 1's, ...), so equal ticks
  // keep track order — the required merge semantics.
  raw.sort((a, b) => a.tick - b.tick);

  // Convert ticks to seconds, applying tempo changes in tick order.
  tempos.sort((a, b) => a.tick - b.tick);
  let ti = 0;
  let curTick = 0;
  let curTime = 0;
  let curTempo = tempos[0].tempo;
  const events = [];
  for (const ev of raw) {
    while (ti + 1 < tempos.length && tempos[ti + 1].tick <= ev.tick) {
      curTime += (tempos[ti + 1].tick - curTick) * curTempo / (division * 1e6);
      curTick = tempos[ti + 1].tick;
      curTempo = tempos[ti + 1].tempo;
      ti++;
    }
    const t = curTime + (ev.tick - curTick) * curTempo / (division * 1e6);
    const out = { t, type: ev.type, ch: ev.ch };
    if (ev.type === 'on') { out.note = ev.note; out.vel = ev.vel; }
    else if (ev.type === 'off') { out.note = ev.note; }
    else if (ev.type === 'program') { out.program = ev.program; }
    else if (ev.type === 'volume') { out.vel = ev.vel; }
    events.push(out);
  }

  const duration = events.length > 0 ? events[events.length - 1].t : 0;
  return { events, duration };
}

// Walk one MTrk chunk from [start, end), appending raw events and tempo
// changes. Bounds-safe: any read past `end` stops the track.
function parseTrack(bytes, start, end, raw, tempos) {
  let p = start;
  let tick = 0;
  let runningStatus = 0;
  while (p < end) {
    // VLQ delta time
    let delta = 0;
    let b;
    do {
      if (p >= end) return;
      b = bytes[p++];
      delta = (delta << 7) | (b & 0x7f);
    } while (b & 0x80);
    tick += delta;

    if (p >= end) return;
    let status = bytes[p];
    if (status < 0x80) {
      status = runningStatus; // running status: reuse previous channel status
      if (status === 0) return; // no running status yet; malformed
    } else {
      p++;
      // only channel messages (0x80-0xEF) set running status
      if (status >= 0x80 && status <= 0xef) runningStatus = status;
    }

    if (status === 0xff) {
      // meta event: type byte, VLQ length, data
      if (p >= end) return;
      const type = bytes[p++];
      let len = 0;
      do {
        if (p >= end) return;
        b = bytes[p++];
        len = (len << 7) | (b & 0x7f);
      } while (b & 0x80);
      if (type === 0x51 && len === 3) {
        if (p + 3 > end) return;
        const tempo = (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2];
        tempos.push({ tick, tempo });
        p += 3;
      } else if (type === 0x2f) {
        return; // end of track
      } else {
        p += len; // skip other meta
      }
    } else if (status === 0xf0 || status === 0xf7) {
      // sysex: VLQ length, skip data
      let len = 0;
      do {
        if (p >= end) return;
        b = bytes[p++];
        len = (len << 7) | (b & 0x7f);
      } while (b & 0x80);
      p += len;
    } else {
      const hi = status & 0xf0;
      const ch = status & 0x0f;
      if (hi === 0x80 || hi === 0x90 || hi === 0xa0 || hi === 0xb0 || hi === 0xe0) {
        if (p + 2 > end) return;
        const d1 = bytes[p++];
        const d2 = bytes[p++];
        if (hi === 0x80) {
          raw.push({ tick, type: 'off', ch, note: d1 });
        } else if (hi === 0x90) {
          if (d2 === 0) raw.push({ tick, type: 'off', ch, note: d1 });
          else raw.push({ tick, type: 'on', ch, note: d1, vel: d2 });
        } else if (hi === 0xb0) {
          if (d1 === 7) raw.push({ tick, type: 'volume', ch, vel: d2 });
        }
        // 0xa0 (modulation), 0xe0 (pitch bend): ignored
      } else if (hi === 0xc0 || hi === 0xd0) {
        if (p + 1 > end) return;
        const d1 = bytes[p++];
        if (hi === 0xc0) raw.push({ tick, type: 'program', ch, program: d1 });
        // 0xd0 (channel pressure): ignored
      } else {
        return; // unknown status; stop this track
      }
    }
  }
}

// Choose a parser by the first 4 bytes: 'MUS\x1a' -> parseMUS, 'MThd' ->
// parseMIDI, anything else -> throw.
export function parseSong(bytes) {
  if (bytes.length >= 4 &&
      bytes[0] === 0x4d && bytes[1] === 0x55 && bytes[2] === 0x53 && bytes[3] === 0x1a) {
    return parseMUS(bytes);
  }
  if (bytes.length >= 4 &&
      bytes[0] === 0x4d && bytes[1] === 0x54 && bytes[2] === 0x68 && bytes[3] === 0x64) {
    return parseMIDI(bytes);
  }
  throw new Error('unknown music format');
}

// ---------------------------------------------------------------------------
// M17c: song player (new code, 06-ASSETS §5). The C I_*Song functions in
// i_sound.c 841-889 are stubs (the platform sound library does the work), so
// these are new code with the same names and signatures. Without an
// AudioContext (node tests) every function only updates state; all Web Audio
// calls are behind `if (ctx)`.
// ---------------------------------------------------------------------------

let nextSongHandle = 1;
// handle -> song state (see I_RegisterSong).
const songs = new Map();
// Last handle given to I_PlaySong; I_MusicState reports on it.
let currentHandle = 0;
// Music volume 0..15 (DOOM default 8, s_sound.c S_Init); master gain = /15.
let musicVolume = 8;
// Master GainNode every music voice connects to (created with the first ctx).
let masterGain = null;
// Shared white-noise AudioBuffer for percussion (deterministic LCG fill —
// the JS random API is forbidden in game/src).
let noiseBuffer = null;

function ensureMaster(ctx) {
  if (!masterGain) {
    masterGain = ctx.createGain();
    masterGain.gain.value = musicVolume / 15;
    masterGain.connect(ctx.destination);
  }
  return masterGain;
}

function ensureNoise(ctx) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 48271) % 0x7fffffff; // Lehmer LCG, stays < 2^53
      data[i] = (seed / 0x3fffffff) - 1; // -1..1
    }
  }
  return noiseBuffer;
}

function voiceKey(ch, note) {
  return ch * 128 + note;
}

// Release an active voice: 150 ms release ramp, then stop the source.
function releaseVoice(ctx, st, key) {
  const v = st.voices.get(key);
  if (!v) return;
  st.voices.delete(key);
  const t = ctx.currentTime;
  v.gain.gain.cancelScheduledValues(t);
  v.gain.gain.setValueAtTime(v.gain.gain.value, t);
  v.gain.gain.linearRampToValueAtTime(0, t + 0.15);
  v.source.stop(t + 0.2);
}

// Start one note (06-ASSETS §5 synthesis). `when` is the ctx time.
function startNote(ctx, st, ev, when) {
  const master = ensureMaster(ctx);
  const ch = ev.ch;
  const peak = (ev.vel / 127) * (st.chVolume[ch] / 127) * 0.15;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, when);
  gain.gain.linearRampToValueAtTime(peak, when + 0.005);        // attack 5 ms
  gain.gain.linearRampToValueAtTime(peak * 0.6, when + 0.205);  // decay 200 ms to 0.6
  gain.connect(master);

  if (ch === 9) {
    // Percussion channel.
    if (ev.note === 35 || ev.note === 36) {
      // Kick: 60 Hz sine with a 100 ms pitch drop.
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(60, when);
      osc.frequency.exponentialRampToValueAtTime(30, when + 0.1);
      osc.connect(gain);
      osc.start(when);
      osc.stop(when + 0.3);
      st.voices.set(voiceKey(ch, ev.note), { source: osc, gain });
    } else {
      // Noise burst through a highpass: hats (42, 44, 46) 50 ms,
      // snare (38, 40) and everything else 120 ms.
      const dur = (ev.note === 42 || ev.note === 44 || ev.note === 46) ? 0.05 : 0.12;
      const src = ctx.createBufferSource();
      src.buffer = ensureNoise(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1000;
      src.connect(hp);
      hp.connect(gain);
      src.start(when);
      src.stop(when + dur + 0.05);
      st.voices.set(voiceKey(ch, ev.note), { source: src, gain });
    }
    st.notesScheduled++;
    return;
  }

  // Melodic voice: one OscillatorNode, type by General MIDI program family.
  const program = st.chProgram[ch];
  let freq = 440 * Math.pow(2, (ev.note - 69) / 12);
  const osc = ctx.createOscillator();
  let tail = osc;
  if (program >= 0 && program <= 7) {
    osc.type = 'triangle'; // piano
  } else if (program >= 24 && program <= 31) {
    osc.type = 'sawtooth'; // guitar
  } else if (program >= 32 && program <= 39) {
    osc.type = 'triangle'; // bass, one octave down
    freq /= 2;
  } else if (program >= 80 && program <= 87) {
    osc.type = 'square'; // lead
  } else {
    // Everything else: sawtooth through a 2 kHz lowpass.
    osc.type = 'sawtooth';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2000;
    osc.connect(lp);
    tail = lp;
  }
  osc.frequency.setValueAtTime(freq, when);
  tail.connect(gain);
  osc.start(when);
  st.voices.set(voiceKey(ch, ev.note), { source: osc, gain });
  st.notesScheduled++;
}

function applyEvent(ctx, st, ev, when) {
  switch (ev.type) {
    case 'on': {
      const key = voiceKey(ev.ch, ev.note);
      if (st.voices.has(key)) releaseVoice(ctx, st, key); // retrigger
      startNote(ctx, st, ev, when);
      break;
    }
    case 'off':
      releaseVoice(ctx, st, voiceKey(ev.ch, ev.note));
      break;
    case 'program':
      st.chProgram[ev.ch] = ev.program;
      break;
    case 'volume':
      st.chVolume[ev.ch] = ev.vel;
      break;
  }
}

// Scheduler tick: schedule every event with t < now + 0.1 s (ctx time).
function scheduleTick(st) {
  const ctx = getAudioContext();
  if (!ctx || !st.playing || st.paused) return;
  const now = ctx.currentTime;
  const horizon = now + 0.1;
  const events = st.song.events;
  while (st.eventIndex < events.length) {
    const ev = events[st.eventIndex];
    const when = st.startCtxTime + ev.t;
    if (when >= horizon) break;
    applyEvent(ctx, st, ev, when);
    st.eventIndex++;
  }
  if (st.eventIndex >= events.length) {
    if (st.looping) {
      // Loop: restart from event 0 with the start time moved by duration.
      st.startCtxTime += st.song.duration;
      st.eventIndex = 0;
    } else {
      stopSongState(st); // song finished
    }
  }
}

// Stop bookkeeping + release all voices (does not touch `playing` flags).
function stopSongState(st) {
  if (st.timer) {
    clearInterval(st.timer);
    st.timer = null;
  }
  const ctx = getAudioContext();
  if (ctx) {
    for (const key of [...st.voices.keys()]) releaseVoice(ctx, st, key);
  }
}

// port of i_sound.c I_RegisterSong (i_sound.c 875: a stub returning 1) —
// new code: parse the lump now, return a handle.
export function I_RegisterSong(bytes) {
  const handle = nextSongHandle++;
  songs.set(handle, {
    handle,
    song: parseSong(bytes),
    looping: false,
    playing: false,
    paused: false,
    eventIndex: 0,
    startCtxTime: 0, // ctx time at which event t=0 plays
    pauseCtxTime: 0,
    timer: null,
    voices: new Map(), // voiceKey(ch, note) -> { source, gain }
    notesScheduled: 0,
    chProgram: new Array(16).fill(0),
    chVolume: new Array(16).fill(127),
  });
  return handle;
}

// port of i_sound.c I_PlaySong (i_sound.c 841: a stub) — new code: start the
// scheduler; without a ctx (node) only the state flags are set.
export function I_PlaySong(handle, looping) {
  const st = songs.get(handle);
  if (!st) return;
  stopSongState(st);
  st.looping = !!looping;
  st.playing = true;
  st.paused = false;
  st.eventIndex = 0;
  st.notesScheduled = 0;
  st.chProgram.fill(0);
  st.chVolume.fill(127);
  currentHandle = handle;
  const ctx = getAudioContext();
  if (ctx) {
    ensureMaster(ctx);
    st.startCtxTime = ctx.currentTime + 0.05; // small lead, first events not in the past
    st.timer = setInterval(() => scheduleTick(st), 25);
  }
}

// port of i_sound.c I_StopSong — new code.
export function I_StopSong(handle) {
  const st = songs.get(handle);
  if (!st) return;
  st.playing = false;
  st.paused = false;
  st.eventIndex = 0;
  stopSongState(st);
}

// port of i_sound.c I_UnRegisterSong — new code.
export function I_UnRegisterSong(handle) {
  const st = songs.get(handle);
  if (!st) return;
  st.playing = false;
  st.paused = false;
  stopSongState(st);
  songs.delete(handle);
  if (currentHandle === handle) currentHandle = 0;
}

// port of i_sound.c I_PauseSong (i_sound.c 497-513) — new code: remember the
// pause time; the scheduler skips while paused.
export function I_PauseSong(handle) {
  const st = songs.get(handle);
  if (!st || !st.playing || st.paused) return;
  st.paused = true;
  const ctx = getAudioContext();
  st.pauseCtxTime = ctx ? ctx.currentTime : 0;
}

// port of i_sound.c I_ResumeSong (i_sound.c 497-513) — new code: shift the
// song start by the paused duration so event times stay aligned.
export function I_ResumeSong(handle) {
  const st = songs.get(handle);
  if (!st || !st.playing || !st.paused) return;
  const ctx = getAudioContext();
  if (ctx) st.startCtxTime += ctx.currentTime - st.pauseCtxTime;
  st.paused = false;
}

// port of i_sound.c I_SetMusicVolume (i_sound.c 438-444) — new code: store
// the volume (0..15) and apply it to the music master gain (volume / 15).
export function I_SetMusicVolume(volume) {
  musicVolume = Math.max(0, Math.min(15, volume | 0));
  const ctx = getAudioContext();
  if (ctx && masterGain) masterGain.gain.value = musicVolume / 15;
}

// Test getter (M17c): state of the last-played song.
export function I_MusicState() {
  const st = currentHandle ? songs.get(currentHandle) : null;
  return {
    playing: st ? st.playing : false,
    paused: st ? st.paused : false,
    looping: st ? st.looping : false,
    eventIndex: st ? st.eventIndex : 0,
    notesScheduled: st ? st.notesScheduled : 0,
    volume: musicVolume,
  };
}