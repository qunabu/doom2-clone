// s_sound.js — port of s_sound.c (M15, sound effects).
//
// The channel bookkeeping (channels[], numChannels, S_sfx lumpnum/usefulness)
// lives here exactly like C; the actual audio output is the Web Audio
// platform layer in i_sound.js (03-PORTING-RULES §7), which replaces
// i_sound.c / the Linux sound server.
//
// Music is milestone M17 (i_music.js): S_ChangeMusic / S_StopMusic /
// S_StartMusic load the D_<name> lump and drive the I_*Song player;
// S_PauseSound / S_ResumeSound pause / resume it. mus_playing is
// { num, handle } while a song plays, else null.
//
// Pointer decisions:
// - sfxinfo_t* is the S_sfx[] entry object from gen/sounds.js (M2); the
//   C-only fields lumpnum / usefulness / data are attached at runtime
//   (S_Init sets lumpnum = usefulness = -1).
// - void* origin is the mobj_t (or sector.soundorg degenmobj) object
//   reference; C's pointer identity becomes JS object identity.
// - S_AdjustSoundParams's int* vol/sep/pitch out-params become one object
//   {vol, sep, pitch} mutated in place; the return value is C's int 0/1.
// - snd_SfxVolume / snd_MusicVolume are extern in doomstat.h and written by
//   s_sound.c AND m_menu.c -> they live in S (03-PORTING-RULES §6).
import { W_CacheLumpNum, W_LumpName, W_CacheLumpName, W_CheckNumForName } from './w_wad.js';
import { S } from './doomstat.js';
import { players, consoleplayer, gameepisode } from './g_game.js';
import { M_Random } from './m_random.js';
import { R_PointToAngle2 } from './r_main.js';
import { finesine } from './gen/tables.js';
import { FixedMul, FRACBITS } from './m_fixed.js';
import { ANGLETOFINESHIFT } from './tables.js';
import {
  S_sfx,
  NUMSFX,
  NUMMUSIC,
  S_music,
  mus_None,
  mus_runnin,
  mus_e1m1,
  mus_e3m4,
  mus_e3m2,
  mus_e3m3,
  mus_e1m5,
  mus_e2m7,
  mus_e2m4,
  mus_e2m6,
  mus_e2m5,
  mus_e1m9,
  sfx_sawup,
  sfx_sawhit,
  sfx_itemup,
  sfx_tink,
} from './gen/sounds.js';
import {
  I_SetChannels,
  I_SetMusicVolume,
  I_GetSfxLumpNum,
  I_StartSound,
  I_StopSound,
  I_SoundIsPlaying,
  I_UpdateSoundParams,
} from './i_sound.js';
import {
  I_RegisterSong,
  I_PlaySong,
  I_StopSong,
  I_UnRegisterSong,
  I_PauseSong,
  I_ResumeSong,
} from './i_music.js';

// s_sound.c defines.
export const S_MAX_VOLUME = 127;
// when to clip out sounds. Does not fit the large outdoor areas.
export const S_CLIPPING_DIST = 1200 * 0x10000;
// Distance to origin when sounds should be maxed out. This should relate to
// movement clipping resolution (see BLOCKMAP handling). Originally:
// (200*0x10000).
export const S_CLOSE_DIST = 160 * 0x10000;
export const S_ATTENUATOR = (S_CLIPPING_DIST - S_CLOSE_DIST) >> FRACBITS;
// Adjustable by menu. C: #define NORM_VOLUME snd_SfxVolume — unused in this
// file (the volume norm is read straight from S.snd_SfxVolume).
export const NORM_PITCH = 128;
export const NORM_PRIORITY = 64;
export const NORM_SEP = 128;
// C: #define S_PITCH_PERTURB 1 — unused in this file (the perturbation
// amounts 8/16 are hardcoded in S_StartSoundAtVolume, as in C).
export const S_STEREO_SWING = 96 * 0x10000;
// C: #define S_IFRACVOL 30 / NA 0 / S_NUMCHANNELS 2 — unused in this file.

// port of s_sound.c channel_t typedef.
function new_channel_t() {
  return {
    sfxinfo: null, // sound information (if null, channel avail.)
    origin: null, // origin of sound
    handle: 0, // handle of the sound being played
  };
}

// the set of channels available
let channels = null;

// whether songs are mus_paused
let mus_paused = false;

// music currently being played (musicinfo_t*) — always null until M17 (music)
let mus_playing = null;

// number of channels available. C defines the global in s_sound.c (zero
// init) and m_misc.c's defaulttable sets 3; 03-PORTING-RULES §7 / 01-PLAN
// M15: numChannels = 8 (the DOS default.cfg value).
export let numChannels = 8;

let nextcleanup = 0;

// Test API (01-PLAN M15 T15a): the last 20 sfx lump names started
// (window.__doom.soundLog in testapi.js).
export const soundLog = [];

function soundLogPush(name) {
  soundLog.push(name);
  if (soundLog.length > 20) soundLog.shift();
}

//
// Internals.
//

// port of s_sound.c S_StopChannel (forward-declared in C; defined here).
export function S_StopChannel(cnum) {
  const c = channels[cnum];

  if (c.sfxinfo) {
    // stop the sound playing
    if (I_SoundIsPlaying(c.handle)) {
      // C: #ifdef SAWDEBUG fprintf(stderr, "stopped\n") — not ported.
      I_StopSound(c.handle);
    }

    // check to see if other channels are playing the sound
    // NOTE: ported bug-for-bug — C's loop result is unused (leftover from
    // code that skipped the usefulness degrade); the degrade always runs.
    for (let i = 0; i < numChannels; i++) {
      if (cnum !== i && c.sfxinfo === channels[i].sfxinfo) {
        break;
      }
    }

    // degrade usefulness of sound data
    c.sfxinfo.usefulness--;

    c.sfxinfo = null;
  }
}

//
// Initializes sound stuff, including volume. Sets channels, SFX and music
// volume, allocates channel buffer, sets S_sfx lookup.
//
// port of s_sound.c S_Init
export function S_Init(sfxVolume, musicVolume) {
  // C: fprintf(stderr, "S_Init: default sfx volume %d\n", sfxVolume); — skipped.

  // Whatever these did with DMX, these are rather dummies now.
  I_SetChannels();

  S_SetSfxVolume(sfxVolume);
  // No music with Linux - another dummy.
  S_SetMusicVolume(musicVolume);

  // Allocating the internal channels for mixing (the maximum number of sounds
  // rendered simultaneously) within zone memory.
  // NOTE: z_zone is not ported (R12): plain JS array of channel_t.
  channels = new Array(numChannels);

  // Free all channels for use
  for (let i = 0; i < numChannels; i++) {
    channels[i] = new_channel_t();
    channels[i].sfxinfo = null;
  }

  // no sounds are playing, and they are not mus_paused
  mus_paused = false;

  // Note that sounds have not been cached (yet).
  for (let i = 1; i < NUMSFX; i++) {
    S_sfx[i].lumpnum = -1;
    S_sfx[i].usefulness = -1;
  }
}

//
// Per level startup code. Kills playing sounds at start of level, determines
// music if any, changes music.
//
// port of s_sound.c S_Start
export function S_Start() {
  let cnum;
  let mnum;

  // kill all playing sounds at start of level (trust me - a good idea)
  for (cnum = 0; cnum < numChannels; cnum++) {
    if (channels[cnum].sfxinfo) {
      S_StopChannel(cnum);
    }
  }

  // start new music for the level
  mus_paused = false;

  if (S.gamemode === 2 /* commercial */) {
    mnum = mus_runnin + S.gamemap - 1;
  } else {
    const spmus = [
      // Song - Who? - Where?
      mus_e3m4, // American	e4m1
      mus_e3m2, // Romero	e4m2
      mus_e3m3, // Shawn	e4m3
      mus_e1m5, // American	e4m4
      mus_e2m7, // Tim 	e4m5
      mus_e2m4, // Romero	e4m6
      mus_e2m6, // J.Anderson	e4m7 CHIRON.WAD
      mus_e2m5, // Shawn	e4m8
      mus_e1m9, // Tim		e4m9
    ];

    if (gameepisode < 4) {
      mnum = mus_e1m1 + (gameepisode - 1) * 9 + S.gamemap - 1;
    } else {
      mnum = spmus[S.gamemap - 1];
    }
  }

  // HACK FOR COMMERCIAL
  //  if (commercial && mnum > mus_e3m9)
  //      mnum -= mus_e3m9;

  S_ChangeMusic(mnum, true);

  nextcleanup = 15;
}

//
// port of s_sound.c S_StartSoundAtVolume
export function S_StartSoundAtVolume(origin, sfx_id, volume) {
  let sep = 0;
  let pitch;
  let priority;
  const sfx = S_sfx[sfx_id];
  let cnum;

  // check for bogus sound #
  if (sfx_id < 1 || sfx_id > NUMSFX) {
    throw new Error(`Bad sfx #: ${sfx_id}`); // C: I_Error
  }

  // Initialize sound parameters
  if (sfx.link) {
    pitch = sfx.pitch;
    priority = sfx.priority;
    volume += sfx.volume;

    if (volume < 1) {
      return;
    }

    if (volume > S.snd_SfxVolume) {
      volume = S.snd_SfxVolume;
    }
  } else {
    pitch = NORM_PITCH;
    priority = NORM_PRIORITY;
  }

  // Check to see if it is audible, and if not, modify the params
  // NOTE: C reads players[consoleplayer].mo unconditionally; node tests call
  // the game logic without spawning players (players[0] === null), so the
  // listener lookup is guarded — a null listener skips the distance
  // adjustment (the sound plays centered at full volume). C always has one.
  const listenerMo = players[consoleplayer] ? players[consoleplayer].mo : null;
  if (origin && listenerMo && origin !== listenerMo) {
    const out = { vol: volume, sep: 0, pitch };
    const rc = S_AdjustSoundParams(listenerMo, origin, out);
    volume = out.vol;
    sep = out.sep;

    if (origin.x === listenerMo.x && origin.y === listenerMo.y) {
      sep = NORM_SEP;
    }

    if (!rc) {
      return;
    }
  } else {
    sep = NORM_SEP;
  }

  // hacks to vary the sfx pitches
  if (sfx_id >= sfx_sawup && sfx_id <= sfx_sawhit) {
    pitch += 8 - (M_Random() & 15);

    if (pitch < 0) {
      pitch = 0;
    } else if (pitch > 255) {
      pitch = 255;
    }
  } else if (sfx_id !== sfx_itemup && sfx_id !== sfx_tink) {
    pitch += 16 - (M_Random() & 31);

    if (pitch < 0) {
      pitch = 0;
    } else if (pitch > 255) {
      pitch = 255;
    }
  }

  // kill old sound
  S_StopSound(origin);

  // try to find a channel
  cnum = S_getChannel(origin, sfx);

  if (cnum < 0) {
    return;
  }

  // C: the `#ifndef SNDSRV` block only warns about uncached 16bit data (the
  // DOS 8bit path). The JS platform layer decodes + caches the DMX lump
  // inside I_StartSound (03-PORTING-RULES §7), so there is nothing to cache
  // here; the lump bytes are the §7 I_StartSound argument.
  // get lumpnum if necessary
  if (sfx.lumpnum < 0) {
    sfx.lumpnum = I_GetSfxLumpNum(sfx);
  }
  const lumpBytes = W_CacheLumpNum(sfx.lumpnum);

  // increase the usefulness
  if (sfx.usefulness++ < 0) {
    sfx.usefulness = 1;
  }

  // Assigns the handle to one of the channels in the mix/output buffer.
  // NOTE: C passes priority as a 5th argument; the §7 I_StartSound signature
  // is (sfxLumpBytes, vol, sep, pitch) — the extra argument is ignored.
  channels[cnum].handle = I_StartSound(lumpBytes, volume, sep, pitch, priority);

  // Test API (01-PLAN M15 T15a): record the started sfx lump name.
  soundLogPush(W_LumpName(sfx.lumpnum));
}

//
// port of s_sound.c S_StartSound
// NOTE: the #ifdef SAWDEBUG debug block is not ported (debug-only).
export function S_StartSound(origin, sfx_id) {
  S_StartSoundAtVolume(origin, sfx_id, S.snd_SfxVolume);
}

//
// port of s_sound.c S_StopSound
export function S_StopSound(origin) {
  for (let cnum = 0; cnum < numChannels; cnum++) {
    if (channels[cnum].sfxinfo && channels[cnum].origin === origin) {
      S_StopChannel(cnum);
      break;
    }
  }
}

//
// Stop and resume music, during game PAUSE.
//
// port of s_sound.c S_PauseSound (s_sound.c 497-504)
export function S_PauseSound() {
  if (mus_playing && !mus_paused) {
    I_PauseSong(mus_playing.handle); // C: I_PauseSong(mus_playing->handle);
    mus_paused = true;
  }
}

// port of s_sound.c S_ResumeSound (s_sound.c 506-513)
export function S_ResumeSound() {
  if (mus_playing && mus_paused) {
    I_ResumeSong(mus_playing.handle); // C: I_ResumeSong(mus_playing->handle);
    mus_paused = false;
  }
}

//
// Updates music & sounds
//
// port of s_sound.c S_UpdateSounds
export function S_UpdateSounds(listener) {
  let audible;
  let cnum;
  let volume;
  let sep;
  let pitch;
  let sfx;
  let c;

  // C: the DOS 8bit cleanup block (nextcleanup / usefulness / Z_ChangeTag) is
  // commented out in linuxdoom-1.10 too — not ported.

  for (cnum = 0; cnum < numChannels; cnum++) {
    c = channels[cnum];
    sfx = c.sfxinfo;

    if (c.sfxinfo) {
      if (I_SoundIsPlaying(c.handle)) {
        // initialize parameters
        volume = S.snd_SfxVolume;
        pitch = NORM_PITCH;
        sep = NORM_SEP;

        if (sfx.link) {
          pitch = sfx.pitch;
          volume += sfx.volume;
          if (volume < 1) {
            S_StopChannel(cnum);
            continue;
          } else if (volume > S.snd_SfxVolume) {
            volume = S.snd_SfxVolume;
          }
        }

        // check non-local sounds for distance clipping or modify their params
        if (c.origin && listener !== c.origin) {
          const out = { vol: volume, sep, pitch };
          audible = S_AdjustSoundParams(listener, c.origin, out);
          volume = out.vol;
          sep = out.sep;

          if (!audible) {
            S_StopChannel(cnum);
          } else {
            I_UpdateSoundParams(c.handle, volume, sep, pitch);
          }
        }
      } else {
        // if channel is allocated but sound has stopped, free it
        S_StopChannel(cnum);
      }
    }
  }
  // kill music if it is a single-play && finished — commented out in C, not ported.
}

//
// port of s_sound.c S_SetMusicVolume (s_sound.c 616-627)
export function S_SetMusicVolume(volume) {
  if (volume < 0 || volume > 127) {
    throw new Error(`Attempt to set music volume at ${volume}`); // C: I_Error
  }

  // C: I_SetMusicVolume(127); I_SetMusicVolume(volume); — the DMX reset-to-max
  // call is a no-op here. The menu slider and S_Init pass 0..15 (snd_MusicVolume
  // defaults to 15), and I_SetMusicVolume clamps to 0..15, so the player always
  // receives 0..15.
  I_SetMusicVolume(volume);
  S.snd_MusicVolume = volume;
}

//
// port of s_sound.c S_SetSfxVolume
export function S_SetSfxVolume(volume) {
  if (volume < 0 || volume > 127) {
    throw new Error(`Attempt to set sfx volume at ${volume}`); // C: I_Error
  }

  S.snd_SfxVolume = volume;
}

//
// Starts some music with the music id found in sounds.h.
//
// port of s_sound.c S_StartMusic
// NOTE: music is M17 (01-PLAN); stubbed.
export function S_StartMusic(m_id) {
  S_ChangeMusic(m_id, false);
}

//
// port of s_sound.c S_ChangeMusic (s_sound.c 649-686)
export function S_ChangeMusic(musicnum, looping) {
  if (musicnum <= mus_None || musicnum >= NUMMUSIC) {
    throw new Error(`Bad music number ${musicnum}`); // C: I_Error
  }

  // C: if (mus_playing == music) return; — the same song is already playing.
  if (mus_playing && mus_playing.num === musicnum) return;

  // shutdown old music
  S_StopMusic();

  // get lumpnum if necessary (C: W_GetNumForName("d_<name>")). A missing lump
  // means no music (C would I_Error; we return quietly, per the M17d brief).
  const name = 'D_' + S_music[musicnum].toUpperCase();
  if (W_CheckNumForName(name) < 0) return;
  const lump = W_CacheLumpName(name); // C: W_CacheLumpNum(music->lumpnum, PU_MUSIC)

  // load & register it, then play
  const handle = I_RegisterSong(lump); // C: I_RegisterSong(music->data)
  I_PlaySong(handle, looping);

  mus_playing = { num: musicnum, handle }; // C: mus_playing = music;
}

//
// port of s_sound.c S_StopMusic (s_sound.c 689-703)
export function S_StopMusic() {
  if (mus_playing) {
    if (mus_paused) {
      I_ResumeSong(mus_playing.handle); // C: I_ResumeSong(mus_playing->handle);
    }
    I_StopSong(mus_playing.handle); // C: I_StopSong(mus_playing->handle);
    I_UnRegisterSong(mus_playing.handle); // C: I_UnRegisterSong(mus_playing->handle);
    // C: Z_ChangeTag(mus_playing->data, PU_CACHE); — no zone memory in JS.
    mus_playing = null;
  }
}

// M17d: test getter — the music number currently playing, or null.
export function S_MusicPlaying() {
  return mus_playing?.num ?? null;
}

//
// Changes volume, stereo-separation, and pitch variables from the norm of a
// sound effect to be played. If the sound is not audible, returns false.
// Otherwise, modifies the params and returns true.
//
// port of s_sound.c S_AdjustSoundParams
// NOTE (pointers): C's int* vol/sep/pitch out-params are one object
// {vol, sep, pitch} mutated in place; the return value is C's int 0/1.
// (C never writes *pitch — the parameter is kept for the signature only.)
export function S_AdjustSoundParams(listener, source, out) {
  let approx_dist;
  let adx;
  let ady;
  let angle;

  // calculate the distance to sound origin and clip it if necessary
  adx = Math.abs((listener.x - source.x) | 0);
  ady = Math.abs((listener.y - source.y) | 0);

  // From _GG1_ p.428. Appox. eucledian distance fast.
  approx_dist = (adx + ady - ((adx < ady ? adx : ady) >> 1)) | 0;

  if (S.gamemap !== 8 && approx_dist > S_CLIPPING_DIST) {
    return false;
  }

  // angle of source to listener
  angle = R_PointToAngle2(listener.x, listener.y, source.x, source.y);

  if (angle > listener.angle) {
    angle = (angle - listener.angle) >>> 0;
  } else {
    angle = (angle + (0xffffffff - listener.angle)) >>> 0;
  }

  angle >>>= ANGLETOFINESHIFT;

  // stereo separation
  out.sep = 128 - ((FixedMul(S_STEREO_SWING, finesine[angle]) >> FRACBITS) | 0);

  // volume calculation
  if (approx_dist < S_CLOSE_DIST) {
    out.vol = S.snd_SfxVolume;
  } else if (S.gamemap === 8) {
    if (approx_dist > S_CLIPPING_DIST) {
      approx_dist = S_CLIPPING_DIST;
    }

    out.vol =
      (15 +
        (((S.snd_SfxVolume - 15) * ((S_CLIPPING_DIST - approx_dist) >> FRACBITS)) |
          0) /
          S_ATTENUATOR) |
      0;
  } else {
    // distance effect
    out.vol = ((S.snd_SfxVolume * ((S_CLIPPING_DIST - approx_dist) >> FRACBITS)) / S_ATTENUATOR) | 0;
  }

  return out.vol > 0;
}

//
// S_getChannel : If none available, return -1. Otherwise channel #.
//
// port of s_sound.c S_getChannel
export function S_getChannel(origin, sfxinfo) {
  // channel number to use
  let cnum;

  // Find an open channel
  for (cnum = 0; cnum < numChannels; cnum++) {
    if (!channels[cnum].sfxinfo) {
      break;
    } else if (origin && channels[cnum].origin === origin) {
      S_StopChannel(cnum);
      break;
    }
  }

  // None available
  if (cnum === numChannels) {
    // Look for lower priority
    for (cnum = 0; cnum < numChannels; cnum++) {
      if (channels[cnum].sfxinfo.priority >= sfxinfo.priority) {
        break;
      }
    }

    if (cnum === numChannels) {
      // FUCK!  No lower priority.  Sorry, Charlie.
      return -1;
    } else {
      // Otherwise, kick out lower priority.
      S_StopChannel(cnum);
    }
  }

  const c = channels[cnum];

  // channel is decided to be cnum.
  c.sfxinfo = sfxinfo;
  c.origin = origin;

  return cnum;
}

// NOTE (porting addition): C calls S_Init once from D_DoomMain (d_main.c:1107)
// before any P_SetupLevel. Node tests call P_SetupLevel / monster actions
// directly without D_DoomMain, so the module self-initializes here (S_Init is
// idempotent); main.js still calls S_Init explicitly (faithful to C).
S_Init(S.snd_SfxVolume, S.snd_MusicVolume);