// node render_cli.js -> data/sheet_<n>_<c>_<s>.pgm + data/layout_<...>.json
const cv = require('@techstark/opencv-js'); const P = require('./pgm'); const fs = require('fs');
(async () => {
  await P.ready(cv); const O = require('../docs/omr')(cv);
  for (const [n, c, s, code] of [[40, 4, 1, 1], [60, 4, 4, 4660], [100, 5, 1, 65535], [15, 4, 2, null]]) {
    const L = O.SheetLayout.auto(n, c, s); const img = O.renderSheet(L, 'ANSWER SHEET', code);
    P.write(`data/sheet_${n}_${c}_${s}.pgm`, img); img.delete();
    fs.writeFileSync(`data/layout_${n}_${c}_${s}.json`, JSON.stringify({ q: L.questionBubbles, id: L.idBubbles, set: L.setBubbles, room: L.roomBubbles, markers: L.markerCenters, code }));
  }
  console.log('rendered');
})();
