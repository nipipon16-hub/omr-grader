// node render_cli.js -> data/sheet_<n>_<c>_<s>.pgm + data/layout_<...>.json
const cv = require('@techstark/opencv-js'); const P = require('./pgm'); const fs = require('fs');
(async () => {
  await P.ready(cv); const O = require('../docs/omr')(cv);
  for (const [n, c, s] of [[40, 4, 1], [60, 4, 4], [100, 5, 1], [15, 4, 2]]) {
    const L = O.SheetLayout.auto(n, c, s); const img = O.renderSheet(L);
    P.write(`data/sheet_${n}_${c}_${s}.pgm`, img); img.delete();
    fs.writeFileSync(`data/layout_${n}_${c}_${s}.json`, JSON.stringify({ q: L.questionBubbles, id: L.idBubbles, set: L.setBubbles, markers: L.markerCenters }));
  }
  console.log('rendered');
})();
