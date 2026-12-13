// Work away from the screen. Making a level plays practice games to check its difficulty, which
// can take a few hundred milliseconds on a phone, and so can a hint on a big pond: here that never
// holds up a frame. The game sends a level number (or a daily pond) or a position for a hint, and
// gets plain data back.

import { generateLevel, generateDaily } from './levels.js';
import { Game } from './game.js';
import { findHint } from './solver.js';

self.onmessage = (e) => {
  const { key, n, day, wd, state } = e.data;
  try {
    if (state) {
      // a position sent as plain data becomes a game again, to find its hint
      const g = Object.assign(Object.create(Game.prototype), state);
      self.postMessage({ key, hint: findHint(g, 30000) });
      return;
    }
    const lvl = day ? generateDaily(day, wd) : generateLevel(n);
    self.postMessage({ key, lvl });
  } catch (err) {
    self.postMessage({ key, err: String(err?.message || err) });
  }
};
