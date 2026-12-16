// TLa: tools/c-func.mjs — C function lookup.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';

function cfunc(...args) {
  return execFileSync('node', ['tools/c-func.mjs', ...args], { encoding: 'utf8' });
}

test('c-func: P_UseLines is found in p_map.c and its body references PTR_UseTraverse', () => {
  const out = cfunc('P_UseLines', 'p_map.c');
  assert.match(out, /^p_map\.c:\d+:/m);        // every line is prefixed file.c:LINE:
  assert.ok(out.includes('P_UseLines ('));      // the definition itself is present
  assert.ok(out.includes('PTR_UseTraverse'));   // its body passes the callback to P_PathTraverse
});

test('c-func: --list p_doors.c contains EV_DoDoor', () => {
  const out = cfunc('--list', 'p_doors.c');
  assert.match(out, /^EV_DoDoor \d+-\d+$/m);
});

test('c-func: PTR_UseTraverse is found (return type boolean, same or previous line)', () => {
  const out = cfunc('PTR_UseTraverse', 'p_map.c');
  assert.ok(out.includes('PTR_UseTraverse (intercept_t* in)'));
  assert.ok(out.includes('boolean'));
});

test('c-func: searching all .c files (no file arg) finds P_UseLines too', () => {
  const out = cfunc('P_UseLines');
  assert.ok(out.includes('P_UseLines ('));
  assert.ok(out.includes('PTR_UseTraverse'));
});

test('c-func: unknown name prints "not found" and exits 1', () => {
  assert.throws(
    () => cfunc('Zzz_No_Such_Function'),
    (err) => {
      assert.strictEqual(err.status, 1);
      assert.ok(String(err.stdout).includes('not found: Zzz_No_Such_Function'));
      return true;
    }
  );
});