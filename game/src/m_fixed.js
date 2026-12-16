// port of m_fixed.h / m_fixed.c
export const FRACBITS = 16;
export const FRACUNIT = 65536;
export const MAXINT = 0x7fffffff;
export const MININT = -0x80000000;

// Exact 64-bit (a*b)>>16 without BigInt: split a into high and low 16 bits.
export function FixedMul(a, b) {
  const ah = a >> 16;          // signed high part
  const al = a & 0xffff;       // unsigned low part
  return (ah * b + Math.floor((al * b) / 65536)) | 0;
}

export function FixedDiv(a, b) {
  if ((Math.abs(a) >> 14) >= Math.abs(b)) return (a ^ b) < 0 ? MININT : MAXINT;
  return FixedDiv2(a, b);
}

export function FixedDiv2(a, b) {
  const c = (a / b) * FRACUNIT;
  return Math.trunc(c) | 0;
}