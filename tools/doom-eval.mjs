#!/usr/bin/env node
// tools/doom-eval.mjs — one-shot browser check for the Doom port (task TLc).
//
// Usage:
//   node tools/doom-eval.mjs "<js expression>" [--shot path.png] [--tics N]
//
// Starts Chrome headless (--headless=new --remote-debugging-port=9333
// --user-data-dir=<tmp dir>), opens the game URL through the DevTools
// protocol (PUT /json/new?<url>, then the tab's webSocketDebuggerUrl),
// waits until window.__doom && window.__doom.ready (poll 200 ms, give up
// after 20 s), evaluates the expression with Runtime.evaluate
// (awaitPromise: true, returnByValue: true), prints the result as JSON,
// saves a screenshot with Page.captureScreenshot when --shot is given,
// and always kills Chrome and removes the tmp dir at the end.
// --tics N runs window.__doom.runTics(N) before the expression.
// Exit 1 with a message on any error (also when the game server is down).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const GAME_URL = 'http://localhost:8100/game/index.html';
const DEBUG_PORT = 9333;
const DEVTOOLS = `http://127.0.0.1:${DEBUG_PORT}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(msg) {
  throw new Error(msg);
}

// ---- minimal CDP client over the global WebSocket -----------------------
function connectCdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    let opened = false;
    const pending = new Map();
    const rejectAll = (why) => {
      for (const p of pending.values()) p.reject(new Error(why));
      pending.clear();
    };
    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(`${msg.error.message} (code ${msg.error.code})`));
      else p.resolve(msg.result);
    });
    ws.addEventListener('error', () => {
      if (!opened) {
        opened = true;
        reject(new Error('DevTools WebSocket error'));
      }
      rejectAll('DevTools WebSocket closed');
    });
    ws.addEventListener('close', () => rejectAll('DevTools WebSocket closed'));
    ws.addEventListener('open', () => {
      opened = true;
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = nextId++;
            pending.set(id, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id, method, params }));
          });
        },
        close() {
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        },
      });
    });
  });
}

async function main() {
  // ---- arguments ---------------------------------------------------------
  const argv = process.argv.slice(2);
  let expr = null;
  let shot = null;
  let tics = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--shot') {
      shot = argv[++i];
      if (!shot) fail('--shot needs a path');
    } else if (a === '--tics') {
      tics = Number(argv[++i]);
      if (!Number.isFinite(tics) || tics < 0) fail('--tics needs a non-negative number');
    } else if (expr === null) {
      expr = a;
    } else {
      fail(`unknown argument: ${a}`);
    }
  }
  if (!expr) {
    fail('usage: node tools/doom-eval.mjs "<js expression>" [--shot path.png] [--tics N]');
  }

  // ---- the game server must be up ---------------------------------------
  try {
    const r = await fetch(GAME_URL, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) fail(`game server responded HTTP ${r.status} for ${GAME_URL}`);
  } catch (e) {
    fail(
      `game server is down at ${GAME_URL} (${e.cause?.code || e.message}) — ` +
        'start it from the repo root: python3 -m http.server 8100 --bind 127.0.0.1',
    );
  }

  // ---- headless Chrome with a temporary profile --------------------------
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doom-eval-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${tmpDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=640,400',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp = null;
  try {
    // ---- wait for the DevTools HTTP endpoint -----------------------------
    let up = false;
    for (let i = 0; i < 50 && !up; i++) {
      try {
        const r = await fetch(`${DEVTOOLS}/json/version`, { signal: AbortSignal.timeout(2000) });
        up = r.ok;
      } catch {
        /* not up yet */
      }
      if (!up) await sleep(200);
    }
    if (!up) fail(`Chrome DevTools endpoint did not come up on port ${DEBUG_PORT} within 10 s`);

    // ---- open the game URL in a new tab ----------------------------------
    // M16n: ?warp=1&skill=3 makes main.js boot straight into MAP01 (the old
    // G_InitNew(3,1,1) default); without it the title loop would start. The
    // whole URL is percent-encoded because /json/new parses its query string:
    // a raw `&` would truncate the game URL (verified empirically).
    const tabRes = await fetch(
      `${DEVTOOLS}/json/new?${encodeURIComponent(`${GAME_URL}?warp=1&skill=3`)}`,
      { method: 'PUT' }
    );
    if (!tabRes.ok) fail(`PUT /json/new failed: HTTP ${tabRes.status}`);
    const tab = await tabRes.json();
    if (!tab.webSocketDebuggerUrl) fail('no webSocketDebuggerUrl in /json/new response');

    // ---- connect, wait for the game to be ready --------------------------
    cdp = await connectCdp(tab.webSocketDebuggerUrl);
    await cdp.send('Page.enable').catch(() => {});

    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      const r = await cdp.send('Runtime.evaluate', {
        expression: '!!(window.__doom && window.__doom.ready)',
        returnByValue: true,
      });
      if (r.result?.value === true) {
        ready = true;
        break;
      }
      await sleep(200);
    }
    if (!ready) fail('game did not become ready (window.__doom.ready) within 20 s');

    // ---- optional --tics N before the expression -------------------------
    if (tics !== null) {
      const t = await cdp.send('Runtime.evaluate', {
        expression: `window.__doom.runTics(${tics})`,
        awaitPromise: true,
        returnByValue: true,
      });
      if (t.exceptionDetails) {
        fail(`runTics(${tics}) failed: ${t.exceptionDetails.exception?.description || t.exceptionDetails.text}`);
      }
    }

    // ---- evaluate the expression -----------------------------------------
    const r = await cdp.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      fail(`page error: ${d.exception?.description || d.text}`);
    }
    const out = JSON.stringify(r.result?.value);
    console.log(out === undefined ? String(r.result?.value) : out);

    // ---- optional screenshot ----------------------------------------------
    if (shot) {
      const s = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(shot, Buffer.from(s.data, 'base64'));
      console.error(`doom-eval: screenshot saved to ${shot}`);
    }
  } finally {
    // ---- always kill Chrome and remove the tmp dir ------------------------
    if (cdp) cdp.close();
    const exited = new Promise((res) => chrome.once('exit', res));
    chrome.kill('SIGTERM');
    await Promise.race([exited, sleep(2000)]);
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill('SIGKILL');
    await Promise.race([exited, sleep(1000)]);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (e) {
      console.error(`doom-eval: warning: could not remove ${tmpDir}: ${e.message}`);
    }
  }
}

main().catch((e) => {
  console.error(`doom-eval: ${e.message}`);
  process.exit(1);
});