// port of dstrings.h (d_englsh.h) — the message strings hu_stuff.c uses.
// M12i: only the Doom II map names are needed (hu_stuff.c mapnames2[],
// HUSTR_1..HUSTR_32). The Doom 1 names (HUSTR_E1M1.., mapnames[]), the
// Plutonia (PHUSTR_*) and TNT (THUSTR_*) name tables, and the chat macro /
// player name strings are not ported: this port is Doom II only and chat is
// a TODO (hu_stuff.c HU_Responder / chat queue skipped).

// port of hu_stuff.c mapnames2[] — DOOM 2 map names (d_englsh.h HUSTR_1..32).
// Used by HU_TITLE2 (hu_stuff.c:53) = mapnames2[gamemap-1], the map title
// shown at the top of the screen while the automap is up.
export const mapnames2 = [
  'level 1: entryway',
  'level 2: underhalls',
  'level 3: the gantlet',
  'level 4: the focus',
  'level 5: the waste tunnels',
  'level 6: the crusher',
  'level 7: dead simple',
  'level 8: tricks and traps',
  'level 9: the pit',
  'level 10: refueling base',
  "level 11: 'o' of destruction!",
  'level 12: the factory',
  'level 13: downtown',
  'level 14: the inmost dens',
  'level 15: industrial zone',
  'level 16: suburbs',
  'level 17: tenements',
  'level 18: the courtyard',
  'level 19: the citadel',
  'level 20: gotcha!',
  'level 21: nirvana',
  'level 22: the catacombs',
  "level 23: barrels o' fun",
  'level 24: the chasm',
  'level 25: bloodfalls',
  'level 26: the abandoned mines',
  'level 27: monster condo',
  'level 28: the spirit world',
  'level 29: the living end',
  'level 30: icon of sin',
  'level 31: wolfenstein',
  'level 32: grosse',
];

// port of dstrings.h NUM_QUITMESSAGES (dstrings.h:56).
export const NUM_QUITMESSAGES = 22;

// port of d_englsh.h message strings used by the M16 menus (m_menu.c).
// PRESSKEY / PRESSYN are the "press a key." / "press y or n." suffixes;
// NIGHTMARE is the M_ChooseSkill confirmation for the nightmare skill.
export const PRESSKEY = 'press a key.'; // d_englsh.h:39
export const PRESSYN = 'press y or n.'; // d_englsh.h:40
export const NIGHTMARE =
  'are you sure? this skill level\n' +
  "isn't even remotely fair.\n\n" +
  PRESSYN; // d_englsh.h:53-55

// port of dstrings.c endmsg[NUM_QUITMESSAGES+1] (dstrings.c:35-71) — the
// "quit DOOM" farewell messages M_QuitDOOM (m_menu.c) picks from. M16.
export const endmsg = [
  // DOOM1
  'are you sure you want to\nquit this great game?', // QUITMSG (d_englsh.h)
  "please don't leave, there's more\ndemons to toast!",
  "let's beat it -- this is turning\ninto a bloodbath!",
  'i wouldn\'t leave if i were you.\ndos is much worse.',
  "you're trying to say you like dos\nbetter than me, right?",
  "don't leave yet -- there's a\ndemon around that corner!",
  "ya know, next time you come in here\ni'm gonna toast ya.",
  'go ahead and leave. see if i care.',

  // QuitDOOM II messages
  'you want to quit?\nthen, thou hast lost an eighth!',
  "don't go now, there's a \ndimensional shambler waiting\nat the dos prompt!",
  'get outta here and go back\nto your boring programs.',
  "if i were your boss, i'd \n deathmatch ya in a minute!",
  'look, bud. you leave now\nand you forfeit your body count!',
  "just leave. when you come\nback, i'll be waiting with a bat.",
  "you're lucky i don't smack\nyou for thinking about leaving.",

  // FinalDOOM?
  'fuck you, pussy!\nget the fuck out!',
  "you quit and i'll jizz\nin your cystholes!",
  "if you leave, i'll make\nthe lord drink my jizz.",
  "hey, ron! can we say\n'fuck' in the game?",
  "i'd leave: this is just\nmore monsters and levels.\nwhat a load.",
  'suck it down, asshole!\nyou\'re a fucking wimp!',
  "don't quit now! we're \nstill spending your money!",

  // Internal debug. Different style, too.
  'THIS IS NO MESSAGE!\nPage intentionally left blank.',
];