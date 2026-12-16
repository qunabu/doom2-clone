// i_system.js — main loop timing (port of i_main.c / i_system.c frame pacing,
// per brief/03-PORTING-RULES.md §7).
//
// C: I_StartTic / TryRunTics (d_net.c) run game tics at 35 Hz and render once
// per frame. Here requestAnimationFrame drives an accumulator: every TIC_MS
// elapsed runs one tic (runOneTic), at most 8 tics per frame (a hidden tab
// drops the backlog instead of fast-forwarding), then display() renders once.
//
// runOneTic (wired by M10j, d_main.js/main.js) =
//   D_ProcessEvents() -> G_BuildTiccmd(players[0].cmd) -> M_Ticker() ->
//   G_Ticker() -> S.gametic++
// display = D_Display() (M10j).

// port of the 35 Hz tic rate (comprate in C; TIC_MS here).
export const TIC_MS = 1000 / 35;

let accumulator = 0;
let last = 0;

// port of i_main.c I_StartTic + d_net.c TryRunTics frame pacing.
export function I_StartLoop(runOneTic, display) {
  last = performance.now();
  function frame(now) {
    accumulator += now - last;
    last = now;
    let n = 0;
    while (accumulator >= TIC_MS && n < 8) {
      runOneTic();
      accumulator -= TIC_MS;
      n++;
    }
    if (n === 8) accumulator = 0; // tab was hidden: drop the backlog
    display();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}