// วัดผลตัวตรวจ JS (ไฟล์เดียวกับที่ใช้บนเว็บ) แยกตามหมวด
const cv = require('/home/claude/jsomr/node_modules/@techstark/opencv-js');
const P = require('/home/claude/omr-grader/web-tests/pgm');
const fs = require('fs');
(async () => {
  await P.ready(cv); const O = require('/home/claude/omr-grader/docs/omr.js')(cv);
  const cases = JSON.parse(fs.readFileSync('cases.json')); const L = O.SheetLayout.auto(40, 4, 1);
  const G = {}; const bad = [];
  for (const k of cases) {
    const g = G[k.group] = G[k.group] || { sheets: 0, notFound: 0, q: 0, correct: 0, flagged: 0, silent: 0, idOk: 0, idFlag: 0, idSilent: 0, ms: 0 };
    g.sheets++;
    const img = P.read(cv, k.file); const t0 = Date.now(); let r, code;
    try { const w = O.warpSheet(img, O.SheetLayout.auto(1)); code = O.readCode(w); r = O.readSheet(w, L); w.delete(); }
    catch (e) { g.notFound++; img.delete(); continue; }
    g.ms += Date.now() - t0; img.delete();
    k.truth.forEach((t, q) => {
      const a = r.answers[q]; g.q++;
      let res;
      if (t.t === 'single') res = a.status === 'ok' ? (a.choice === t.c ? 'correct' : 'silent') : a.status === 'blank' ? 'silent' : 'flagged';
      else if (t.t === 'blank') res = a.status === 'blank' ? 'correct' : a.status === 'ok' ? 'silent' : 'flagged';
      else res = a.status === 'multiple' ? 'correct' : a.status === 'ok' ? 'silent' : 'flagged';
      // ว่าง/ฝนพลาดที่ไม่ได้เตือน = นับเป็น silent (แอปจะให้ 0 คะแนนโดยไม่บอก)
      g[res]++;
      if (res === 'silent' && bad.length < 12) bad.push(`${k.group} ${k.file} q${q + 1}: truth=${JSON.stringify(t)} got=${a.status}/${a.choice} d=${a.darkness}`);
    });
    if (r.studentId === k.sid) g.idOk++; else if (!r.idOk) g.idFlag++; else { g.idSilent++; bad.push(`ID ${k.file} ${r.studentId} != ${k.sid}`); }
    if (code !== 1) bad.push(`CODE ${k.file} ${code}`);
  }
  const pct = (a, b) => (b ? (100 * a / b).toFixed(2) : '-');
  const rows = []; let T = { sheets: 0, notFound: 0, q: 0, correct: 0, flagged: 0, silent: 0, idOk: 0, idFlag: 0, idSilent: 0 };
  for (const [name, g] of Object.entries(G)) {
    for (const k of Object.keys(T)) T[k] += g[k];
    rows.push({ name, ...g, avg: Math.round(g.ms / Math.max(1, g.sheets - g.notFound)) });
  }
  fs.writeFileSync('result.json', JSON.stringify({ rows, T, bad }, null, 1));
  for (const r of [...rows, { name: 'รวม', ...T }])
    console.log(`${r.name.padEnd(28)} แผ่น ${r.sheets} หาไม่เจอ ${r.notFound} | ข้อ ${r.q} ถูก ${pct(r.correct, r.q)}% ให้ครูดู ${pct(r.flagged, r.q)}% ผิดโดยไม่เตือน ${r.silent} | รหัสถูก ${r.idOk} เตือน ${r.idFlag} ผิดเงียบ ${r.idSilent}`);
  bad.forEach(b => console.log('  ', b));
})();
