// port of w_wad.c
// NOTE: browser port. The WAD arrives as an ArrayBuffer (fetch from ../wad/),
// lumps are Uint8Array views into that buffer (no copy), z_zone.c is not ported
// (rule R12): the cache is a plain array of views.

let lumpinfo = []; // { position, size, name } per lump, like lumpinfo_t
let numlumps = 0;
let lumpcache = []; // like void** lumpcache
let wadBuffer = null;

// port of w_wad.c W_InitFile (single file; W_InitMultipleFiles / W_AddFile folded in)
export function W_InitFile(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  const ident =
    String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (ident !== 'IWAD' && ident !== 'PWAD') {
    throw new Error("Wad file doesn't have IWAD or PWAD id\n");
  }
  numlumps = dv.getInt32(4, true);
  const infotableofs = dv.getInt32(8, true);
  wadBuffer = arrayBuffer;
  lumpinfo = new Array(numlumps);
  lumpcache = new Array(numlumps).fill(null);
  const bytes = new Uint8Array(arrayBuffer);
  for (let i = 0; i < numlumps; i++) {
    const ofs = infotableofs + i * 16;
    const position = dv.getInt32(ofs, true);
    const size = dv.getInt32(ofs + 4, true);
    // char[8] name: stop at the first NUL, byte by byte (no TextDecoder)
    let name = '';
    for (let j = 0; j < 8; j++) {
      const c = bytes[ofs + 8 + j];
      if (c === 0) break;
      name += String.fromCharCode(c);
    }
    lumpinfo[i] = { position, size, name };
  }
}

// port of w_wad.c W_NumLumps
export function W_NumLumps() {
  return numlumps;
}

// port of w_wad.c W_CheckNumForName
// Returns -1 if name not found. Names compare uppercase, stop at the first NUL.
export function W_CheckNumForName(name) {
  const want = name.slice(0, 8).toUpperCase();
  // scan backwards so patch lump files take precedence
  for (let i = numlumps - 1; i >= 0; i--) {
    if (lumpinfo[i].name === want) {
      return i;
    }
  }
  return -1;
}

// port of w_wad.c W_GetNumForName
export function W_GetNumForName(name) {
  const i = W_CheckNumForName(name);
  if (i === -1) throw new Error(`W_GetNumForName: ${name} not found`);
  return i;
}

// port of w_wad.c W_LumpLength
export function W_LumpLength(lump) {
  if (lump >= numlumps) throw new Error(`W_LumpLength: ${lump} >= numlumps`);
  return lumpinfo[lump].size;
}

// port of w_wad.c W_CacheLumpNum
// Returns a Uint8Array view into the WAD buffer (no copy).
export function W_CacheLumpNum(lump) {
  if (lump >>> 0 >= numlumps) throw new Error(`W_CacheLumpNum: ${lump} >= numlumps`);
  if (!lumpcache[lump]) {
    lumpcache[lump] = new Uint8Array(wadBuffer, lumpinfo[lump].position, lumpinfo[lump].size);
  }
  return lumpcache[lump];
}

// port of w_wad.c W_CacheLumpName
export function W_CacheLumpName(name) {
  return W_CacheLumpNum(W_GetNumForName(name));
}

// port of w_wad.c: name of a lump (lumpinfo_t.name)
export function W_LumpName(lump) {
  return lumpinfo[lump].name;
}