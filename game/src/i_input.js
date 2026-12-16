// i_input.js — browser input driver: DOM events -> Doom event_t (port of the
// i_* input layer + the SDL event conversion, per brief/03-PORTING-RULES.md §7).
//
// C: the OS/SDL driver converts key/mouse events into event_t and calls
// D_PostEvent (d_main.c), which queues them in eventqueue[MAXEVENTS]; the game
// reads them only through D_ProcessEvents -> G_Responder (g_game.c). Here the
// browser is the OS: window/canvas listeners convert to event_t and push onto
// `eventq` (the C eventqueue — d_main.js/M10j's D_PostEvent/D_ProcessEvents
// consume it; the queue lives here until M10j wires D_ProcessEvents).
//
// Node safety: I_InitInput() is a no-op without a window, so unit tests can
// import this module and drive postEvent() directly.

// port of d_event.h evtype_t (the enum starts at ev_keydown = 0).
export const ev_keydown = 0;
export const ev_keyup = 1;
export const ev_mouse = 2;
export const ev_joystick = 3;

// port of doomdef.h key codes (the subset the key map uses).
export const KEY_ESCAPE = 27;
export const KEY_ENTER = 13;
export const KEY_BACKSPACE = 127; // doomdef.h: KEY_BACKSPACE 127
export const KEY_EQUALS = 0x3d; // '='
export const KEY_MINUS = 0x2d; // '-'
export const KEY_RSHIFT = 0x80 + 0x36; // 0xb6
export const KEY_RCTRL = 0x80 + 0x1d; // 0x9d
export const KEY_RALT = 0x80 + 0x38; // 0xb8
export const KEY_RIGHTARROW = 0xae;
export const KEY_LEFTARROW = 0xac;
export const KEY_UPARROW = 0xad;
export const KEY_DOWNARROW = 0xaf;
// character keys used as bindings (m_misc.c defaulttable):
export const KEY_COMMA = 0x2c; // ','  key_strafeleft
export const KEY_DOT = 0x2e; // '.'  key_straferight
export const KEY_SPACE = 0x20; // ' '  key_use
export const KEY_Y = 0x79; // 'y'
export const KEY_N = 0x6e; // 'n'
export const KEY_1 = 0x31; // '1' .. '7' weapons
export const KEY_2 = 0x32;
export const KEY_3 = 0x33;
export const KEY_4 = 0x34;
export const KEY_5 = 0x35;
export const KEY_6 = 0x36;
export const KEY_7 = 0x37;

// port of d_main.h MAXEVENTS (d_event.h:108).
export const MAXEVENTS = 64;

// port of d_main.c `event_t eventqueue[MAXEVENTS]` — the event queue.
// postEvent() pushes; D_ProcessEvents (M10j, d_main.js) drains it into
// G_Responder, exactly like C.
export const eventq = [];

// port of d_main.c D_PostEvent (d_main.c:150-160): queue one event, dropping
// it when the queue is full (C overwrites the oldest; dropping is equivalent
// for our purposes and simpler — the queue only overflows if the game stalls).
export function postEvent(ev) {
  if (eventq.length >= MAXEVENTS) eventq.shift();
  eventq.push(ev);
}

// event.code -> Doom key constant (03-PORTING-RULES §7 table).
// Every code in this table gets event.preventDefault() (arrows/space scroll
// the page otherwise). Codes not in the table are ignored.
export const KEYMAP = {
  ArrowUp: KEY_UPARROW,
  KeyW: KEY_UPARROW,
  ArrowDown: KEY_DOWNARROW,
  KeyS: KEY_DOWNARROW,
  ArrowLeft: KEY_LEFTARROW,
  ArrowRight: KEY_RIGHTARROW,
  KeyA: KEY_COMMA, // strafe left
  KeyD: KEY_DOT, // strafe right
  ControlLeft: KEY_RCTRL,
  ControlRight: KEY_RCTRL,
  Space: KEY_SPACE,
  KeyE: KEY_SPACE, // use
  ShiftLeft: KEY_RSHIFT,
  ShiftRight: KEY_RSHIFT,
  AltLeft: KEY_RALT,
  AltRight: KEY_RALT,
  Digit1: KEY_1,
  Digit2: KEY_2,
  Digit3: KEY_3,
  Digit4: KEY_4,
  Digit5: KEY_5,
  Digit6: KEY_6,
  Digit7: KEY_7,
  Escape: KEY_ESCAPE,
  Enter: KEY_ENTER,
  Backspace: KEY_BACKSPACE,
  KeyY: KEY_Y,
  KeyN: KEY_N,
  Minus: KEY_MINUS,
  Equal: KEY_EQUALS,
};

// DOM MouseEvent.buttons bitmask -> Doom ev_mouse data1 button bitmask.
// DOM: bit0 = left, bit1 = middle, bit2 = right.
// Doom data1 (03-PORTING-RULES §7): bit0 = left (fire), bit1 = right
// (forward, vanilla mouseb_forward), bit2 = middle (strafe).
function domButtonsToDoom(b) {
  return (b & 1 ? 1 : 0) | (b & 4 ? 2 : 0) | (b & 2 ? 4 : 0);
}

// Current button state, re-sent with every ev_mouse (C's driver keeps
// mousebuttons[] updated the same way).
let currentButtons = 0;

// Attach the DOM listeners. canvas is the game canvas (pointer lock target).
// No-op under node (unit tests drive postEvent() directly).
export function I_InitInput(canvas) {
  if (typeof window === 'undefined') return;

  window.addEventListener('keydown', (e) => {
    const key = KEYMAP[e.code];
    if (key === undefined) return;
    e.preventDefault();
    postEvent({ type: ev_keydown, data1: key, data2: 0, data3: 0 });
  });

  window.addEventListener('keyup', (e) => {
    const key = KEYMAP[e.code];
    if (key === undefined) return;
    e.preventDefault();
    postEvent({ type: ev_keyup, data1: key, data2: 0, data3: 0 });
  });

  if (!canvas) return;

  // click on the canvas grabs the pointer (03-PORTING-RULES §7).
  canvas.addEventListener('mousedown', (e) => {
    if (canvas.requestPointerLock) canvas.requestPointerLock();
    currentButtons = domButtonsToDoom(e.buttons);
    postEvent({ type: ev_mouse, data1: currentButtons, data2: 0, data3: 0 });
  });

  canvas.addEventListener('mouseup', (e) => {
    currentButtons = domButtonsToDoom(e.buttons);
    postEvent({ type: ev_mouse, data1: currentButtons, data2: 0, data3: 0 });
  });

  window.addEventListener('mousemove', (e) => {
    if (typeof document !== 'undefined' &&
        document.pointerLockElement !== canvas) {
      return; // only while pointer-locked
    }
    currentButtons = domButtonsToDoom(e.buttons);
    // novert = 1: vertical mouse movement is ignored by gameplay -> data3 = 0.
    postEvent({
      type: ev_mouse,
      data1: currentButtons,
      data2: e.movementX * 4,
      data3: 0,
    });
  });
}