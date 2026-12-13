// Paints pond floors away from the screen. A floor is a few hundred thousand pixels of gradients,
// light and stones; painted on the game's own thread it held up the frame that first showed it by
// a tenth of a second on a fast phone (on Android a canvas off the page is painted by the processor
// when it is first drawn, whenever it was "painted"). Here it never holds up a frame: the game
// sends plain data and gets back the finished picture.

import { paintFloor } from './water.js';

self.onmessage = (e) => {
  const { id, o } = e.data;
  try {
    const f = paintFloor(o);
    const bmp = f.canvas.transferToImageBitmap();
    self.postMessage({ id, bmp, x: f.x, y: f.y, w: f.w, h: f.h }, [bmp]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
