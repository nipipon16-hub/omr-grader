// ทดสอบตัวตรวจ JS กับภาพถ่ายจำลอง 100 ภาพ + unit tests ของ grade/parseKey/stats
const cv = require('@techstark/opencv-js'); const P = require('./pgm'); const fs = require('fs');
const assert = require('assert');
(async () => {
  await P.ready(cv); const O = require('../docs/omr')(cv);
  const cases = JSON.parse(fs.readFileSync('data/cases.json'));
  let wrong = 0, notFound = 0, t = 0, errs = [];
  for (const k of cases) {
    const L = O.SheetLayout.auto(k.n, k.c, k.s), img = P.read(cv, k.file);
    const t0 = Date.now();
    let r;
    try { const w = O.warpSheet(img, O.SheetLayout.auto(1)); r = O.readSheet(w, L); r.code = O.readCode(w); w.delete(); }
    catch (e) { notFound++; errs.push(k.file + ': ' + e.message); img.delete(); continue; }
    t += Date.now() - t0; img.delete();
    k.answers.forEach((a, q) => {
      const got = r.answers[q];
      const ok = a === null ? got.status === 'blank' : a === -1 ? got.status === 'multiple'
               : got.status === 'ok' && got.choice === a;
      if (!ok) { wrong++; errs.push(`${k.file} q${q + 1}: want ${a} got ${got.status}/${got.choice} ${got.darkness}`); }
    });
    if (r.studentId !== k.sid) { wrong++; errs.push(`${k.file} id ${r.studentId} != ${k.sid}`); }
    if (r.room !== k.room || !r.roomOk) { wrong++; errs.push(`${k.file} room ${r.room} != ${k.room}`); }
    if (r.code !== k.code) { wrong++; errs.push(`${k.file} code ${r.code} != ${k.code}`); }
    if (k.set && r.examSet !== k.set) { wrong++; errs.push(`${k.file} set ${r.examSet} != ${k.set}`); }
  }
  console.log(`photos=${cases.length} not_found=${notFound} wrong=${wrong} avg=${(t / (cases.length - notFound)).toFixed(0)}ms`);
  errs.slice(0, 8).forEach(e => console.log('  ', e));

  // ไม่ใช่กระดาษ → ต้อง throw
  const noise = new cv.Mat(900, 700, cv.CV_8UC1); for (let i = 0; i < noise.data.length; i++) noise.data[i] = (i * 2654435761 >>> 24);
  assert.throws(() => O.warpSheet(noise, O.SheetLayout.auto(40)), O.SheetNotFoundError); noise.delete();

  for (const id of [0, 1, 777, 65535, 65536 + 5]) { const b = O.encodeCode(id); assert.equal(b.length, 22); }
  assert.equal(O.codeOf(65536 + 5), 5);
  // classify
  assert.equal(O.classify([0.9, 0, 0, 0]).status, 'ok');
  assert.equal(O.classify([0, 0, 0, 0]).status, 'blank');
  assert.equal(O.classify([0.8, 0.85, 0, 0]).status, 'multiple');
  assert.equal(O.classify([0.25, 0, 0, 0]).status, 'uncertain');
  assert.equal(O.classify([0.5, 0.35, 0, 0]).status, 'uncertain');
  // parseKey
  assert.deepEqual(O.parseKey('กขคง', 4), [[0], [1], [2], [3]]);
  assert.deepEqual(O.parseKey('A, A/C 3', 4), [[0], [0, 2], [2]]);
  assert.throws(() => O.parseKey('กจ', 4));
  // grade: sets, points, dropped, overrides
  const rd = ch => ({ studentId: '1', idOk: true, examSet: 'B', setOk: true,
    answers: ch.map(c => ({ status: c === null ? 'blank' : c === -1 ? 'multiple' : 'ok', choice: c === -1 ? null : c })) });
  const key = { sets: { A: [[0], [1], [2], [3]], B: [[3], [2], [1], [0, 1]] }, points: [1, 2, 3, 4], dropped: [3] };
  let g = O.grade(rd([3, 2, 0, 1]), key);
  assert.equal(g.score, 10); assert.equal(g.maxScore, 10); assert.equal(g.examSet, 'B');
  g = O.grade(rd([3, -1, 0, 1]), key);
  assert.equal(g.score, 8); assert.deepEqual(g.review, [2]); assert.ok(g.needsReview);
  g = O.grade(rd([3, -1, 0, 1]), key, { 2: 2 });
  assert.equal(g.score, 10); assert.ok(!g.needsReview);
  // stats (same numbers as Python test)
  const mk = (s, ch, co) => ({ score: s, maxScore: 3, chosen: ch, correct: co });
  const res = [mk(3, [0, 1, 2], [1, 1, 1]), mk(2, [0, 1, 0], [1, 1, 0]), mk(1, [0, 0, null], [1, 0, 0]), mk(0, [1, 0, 0], [0, 0, 0])];
  const s = O.summarize(res); assert.equal(s.mean, 1.5); assert.equal(s.median, 1.5);
  const it = O.itemAnalysis(res, 4); assert.equal(it[0].p, 0.75); assert.deepEqual(it[0].counts, [3, 1, 0, 0]);
  assert.equal(it[2].blank, 1); assert.equal(it[2].r, 1);
  console.log('unit tests OK');
  process.exit(wrong || notFound ? 1 : 0);
})();
