const fs = require('fs');
exports.write = (path, mat) => {
  fs.writeFileSync(path, Buffer.concat([Buffer.from(`P5\n${mat.cols} ${mat.rows}\n255\n`), Buffer.from(mat.data)]));
};
exports.read = (cv, path) => {
  const b = fs.readFileSync(path); let pos = 0, fields = [];
  while (fields.length < 4) { let s = ''; while (/\s/.test(String.fromCharCode(b[pos]))) pos++; while (!/\s/.test(String.fromCharCode(b[pos]))) s += String.fromCharCode(b[pos++]); fields.push(s); }
  pos++; const [, w, h] = fields.map(Number);
  const m = new cv.Mat(h, w, cv.CV_8UC1); m.data.set(b.subarray(pos, pos + w * h)); return m;
};
exports.ready = cv => new Promise(r => { if (cv.Mat) r(); else cv.onRuntimeInitialized = r; });
