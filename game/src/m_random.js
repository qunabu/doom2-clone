// port of m_random.c
import { rndtable } from './gen/rndtable.js';

export let rndindex = 0;
export let prndindex = 0;

// port of m_random.c P_Random
// Returns a 0-255 number; the deterministic one (used by the game logic).
export function P_Random() {
  prndindex = (prndindex + 1) & 0xff;
  return rndtable[prndindex];
}

// port of m_random.c M_Random
// Returns a 0-255 number.
export function M_Random() {
  rndindex = (rndindex + 1) & 0xff;
  return rndtable[rndindex];
}

// port of m_random.c M_ClearRandom
export function M_ClearRandom() {
  rndindex = prndindex = 0;
}