/* OMR engine (JavaScript + OpenCV.js) — พอร์ตจากแพ็กเกจ Python `omr`
 * ใช้ได้ทั้งในเบราว์เซอร์ (window.OMR = createOMR(cv)) และ Node (module.exports)
 *
 *   layout   : SheetLayout.auto(n, choices, sets) — พิกัดทุกวง (ตัวเลขเดียวกับ Python)
 *   render   : renderSheet(layout, title) -> cv.Mat (กระดาษเปล่าสำหรับพิมพ์)
 *   scan     : warpSheet(mat, layout) -> cv.Mat (แก้มุมเอียง + หมุนถ้ากลับหัว)
 *   read     : readSheet(warped, layout) -> {studentId, idOk, examSet, setOk, answers[]}
 *   grade    : grade(read, key, overrides) -> {score, maxScore, chosen, correct, flags}
 *   stats    : summarize(results), itemAnalysis(results, nChoices)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.createOMR = factory;
})(typeof self !== 'undefined' ? self : this, function createOMR(cv) {
  'use strict';

  // ------------------------------------------------------------------ layout
  class SheetLayout {
    constructor(o = {}) {
      Object.assign(this, {
        numQuestions: 60, numChoices: 4, idDigits: 5, examSets: ['A', 'B', 'C', 'D'],
        questionsPerColumn: 20, width: 1240, height: 1754, markerSize: 50, markerMargin: 40,
        bubbleRadius: 13, choiceSpacing: 40, rowSpacing: 38, idTop: 260, idLeft: 130,
        idColSpacing: 42, idRowSpacing: 34, questionsTop: 700, rooms: false,
      }, o);
      if (this.numChoices < 2 || this.numChoices > 6) throw new Error('จำนวนตัวเลือกต้อง 2-6');
      this._cache = null;
    }
    /* rooms = วงฝน ชั้น (ม.1-6) + ห้อง 2 หลัก ระหว่างรหัสนักเรียนกับชุดข้อสอบ */
    static auto(n, choices = 4, sets = 1, idDigits = 5, rooms = true) {
      if (n < 1 || n > 100) throw new Error('จำนวนข้อต้องอยู่ระหว่าง 1-100');
      const cols = Math.ceil(n / 25);
      return new SheetLayout({
        numQuestions: n, numChoices: choices, idDigits,
        examSets: sets > 1 ? 'ABCD'.slice(0, sets).split('') : [], rooms,
        questionsPerColumn: Math.ceil(n / cols),
      });
    }
    get markerCenters() {
      const h = this.markerMargin + Math.floor(this.markerSize / 2);
      return [[h, h], [this.width - h, h], [this.width - h, this.height - h], [h, this.height - h]];
    }
    get orientationBar() { const w = 260, h = 22; return [Math.floor((this.width - w) / 2), 60, w, h]; }
    get numColumns() { return Math.ceil(this.numQuestions / this.questionsPerColumn); }
    get columnWidth() { return 60 + this.numChoices * this.choiceSpacing + 10; }
    _colX0(col) {
      const step = (this.width - 200) / this.numColumns;
      return Math.floor(100 + col * step + (step - this.columnWidth) / 2);
    }
    questionLabelPos(q) {
      const col = Math.floor(q / this.questionsPerColumn), row = q % this.questionsPerColumn;
      return [this._colX0(col), this.questionsTop + row * this.rowSpacing];
    }
    get questionBubbles() {
      const out = [];
      for (let q = 0; q < this.numQuestions; q++) {
        const [x0, y] = this.questionLabelPos(q);
        const row = [];
        for (let c = 0; c < this.numChoices; c++) row.push([x0 + 70 + c * this.choiceSpacing, y]);
        out.push(row);
      }
      return out;
    }
    get idBubbles() {
      const out = [];
      for (let d = 0; d < this.idDigits; d++) {
        const col = [];
        for (let n = 0; n < 10; n++) col.push([this.idLeft + d * this.idColSpacing, this.idTop + n * this.idRowSpacing]);
        out.push(col);
      }
      return out;
    }
    get setBubbles() {
      const x = this.idLeft + Math.max(this.idDigits, 1) * this.idColSpacing + (this.rooms ? 170 : 140);
      return this.examSets.map((_, i) => [x, Math.floor(this.idTop + i * this.idRowSpacing * 1.5)]);
    }
    /* ตำแหน่งวงชุดของกระดาษรุ่นก่อนมีช่องห้อง (ใช้อ่านกระดาษที่พิมพ์ไปแล้ว) */
    get legacySetBubbles() {
      if (!this.rooms) return [];
      const x = this.idLeft + Math.max(this.idDigits, 1) * this.idColSpacing + 140;
      return this.examSets.map((_, i) => [x, Math.floor(this.idTop + i * this.idRowSpacing * 1.5)]);
    }
    /** [[ชั้น 1-6], [ห้องหลักสิบ 0-9], [ห้องหลักหน่วย 0-9]] */
    get roomBubbles() {
      if (!this.rooms) return [];
      const x0 = this.idLeft + this.idDigits * this.idColSpacing + 10;
      const col = (x, n) => Array.from({ length: n }, (_, k) => [x, this.idTop + k * this.idRowSpacing]);
      const gap = this.idColSpacing + 14;          // ชั้นกับห้องเว้นห่างกว่าปกติ
      return [col(x0, 6), col(x0 + gap, 10), col(x0 + gap + this.idColSpacing, 10)];
    }
    allBubbles() {
      return [...this.questionBubbles.flat(), ...this.idBubbles.flat(), ...this.setBubbles, ...this.roomBubbles.flat(), ...this.legacySetBubbles];
    }
    key() {
      return [this.numQuestions, this.numChoices, this.idDigits, this.examSets.join(''), this.questionsPerColumn, this.rooms ? 'R' : ''].join('/');
    }
  }

  // ------------------------------------------------------------------ render
  // (ส่วน grade/parseKey/stats ใช้ได้โดยไม่ต้องโหลด OpenCV: createOMR(null))
  const PRINT = 'ABCDEF';
  function text(img, s, x, y, scale = 0.5, thick = 1, center = false) {
    if (center) { x = Math.round(x - (s.length * 20 * scale) / 2); y = Math.round(y + (22 * scale) / 2); }
    cv.putText(img, s, new cv.Point(x, y), cv.FONT_HERSHEY_SIMPLEX, scale, new cv.Scalar(0), thick, cv.LINE_AA);
  }
  // ---- รหัสการสอบบนกระดาษ: 22 ช่อง = [1] + เลข 16 บิต + checksum 4 บิต + [1]
  const CODE = { x0: 680, y: 300, step: 20, half: 7, n: 22 };
  const codeCells = () => Array.from({ length: CODE.n }, (_, i) => [CODE.x0 + i * CODE.step, CODE.y]);
  const checksum = v => ((v & 15) + ((v >> 4) & 15) + ((v >> 8) & 15) + ((v >> 12) & 15)) & 15;
  function encodeCode(id) {
    const v = id & 0xFFFF, ck = checksum(v), bits = [1];
    for (let i = 15; i >= 0; i--) bits.push((v >> i) & 1);
    for (let i = 3; i >= 0; i--) bits.push((ck >> i) & 1);
    bits.push(1); return bits;
  }
  const codeOf = id => id & 0xFFFF;

  /* plain = true: ไม่พิมพ์หัวกระดาษ/ป้ายภาษาอังกฤษ ให้แอปวาดหัวภาษาไทย + ตราโรงเรียนทับเอง (ตำแหน่งวงกลมเหมือนเดิมทุกจุด) */
  function renderSheet(L, title = 'ANSWER SHEET', examId = null, opts = {}) {
    const BLACK = new cv.Scalar(0), plain = !!opts.plain, marksOnly = !!opts.marksOnly;
    const img = new cv.Mat(L.height, L.width, cv.CV_8UC1, new cv.Scalar(255));
    const r = L.bubbleRadius, s = L.markerSize;
    if (examId !== null && examId !== undefined) {
      const bits = encodeCode(examId), h = CODE.half;
      if (!marksOnly) text(img, 'EXAM CODE ' + codeOf(examId), CODE.x0 - h, CODE.y - 20, 0.45);
      codeCells().forEach(([x, y], i) => cv.rectangle(img, new cv.Point(x - h, y - h), new cv.Point(x + h, y + h), BLACK, bits[i] ? -1 : 1));
    }
    for (const [cx, cy] of L.markerCenters)
      cv.rectangle(img, new cv.Point(cx - s / 2, cy - s / 2), new cv.Point(cx + s / 2, cy + s / 2), BLACK, -1);
    const [bx, by, bw, bh] = L.orientationBar;
    cv.rectangle(img, new cv.Point(bx, by), new cv.Point(bx + bw, by + bh), BLACK, -1);
    if (marksOnly) return img;          // ส่วนที่ต้องเป็นสีดำเสมอ (กล้องใช้หากระดาษ/อ่านรหัส)
    if (!plain) {
      text(img, title, L.width / 2, 125, 0.9, 2, true);
      text(img, 'Name ______________________________   Class ________   No. ______', 130, 185, 0.6);
      text(img, 'Fill bubbles completely with a dark pencil. Erase cleanly.', 130, 215, 0.45);
    }
    const circle = ([x, y]) => cv.circle(img, new cv.Point(x, y), r, BLACK, 1, cv.LINE_AA);
    if (L.idDigits) {
      const idb = L.idBubbles;
      if (!plain) text(img, 'STUDENT ID', idb[0][0][0] - r, L.idTop - 30);
      idb.forEach(col => col.forEach((p, n) => { circle(p); text(img, String(n), p[0], p[1], 0.38, 1, true); }));
    }
    if (L.rooms) {
      const rb = L.roomBubbles;
      if (!plain) { text(img, 'CLASS', rb[0][0][0] - 22, L.idTop - 30, 0.4); text(img, 'ROOM', rb[1][0][0] - 4, L.idTop - 30, 0.4); }
      rb[0].forEach((p, k) => { circle(p); text(img, String(k + 1), p[0], p[1], 0.38, 1, true); });
      rb.slice(1).forEach(col => col.forEach((p, k) => { circle(p); text(img, String(k), p[0], p[1], 0.38, 1, true); }));
    }
    if (L.examSets.length) {
      const sb = L.setBubbles;
      if (!plain) text(img, 'SET', sb[0][0] - 18, L.idTop - 30);
      sb.forEach((p, i) => { circle(p); text(img, L.examSets[i], p[0], p[1], 0.42, 1, true); });
    }
    const qb = L.questionBubbles;
    for (let col = 0; col < L.numColumns; col++) {
      const first = col * L.questionsPerColumn;
      if (first >= L.numQuestions) break;
      if (!plain) for (let c = 0; c < L.numChoices; c++) text(img, PRINT[c], qb[first][c][0], qb[first][c][1] - 30, 0.5, 1, true);
    }
    qb.forEach((row, q) => {
      const [lx, ly] = L.questionLabelPos(q);
      text(img, String(q + 1).padStart(3, ' '), lx, ly + 6);
      row.forEach(circle);
    });
    return img;
  }

  // ------------------------------------------------------------------ scanner
  class SheetNotFoundError extends Error {}

  function toGray(src) {
    const g = new cv.Mat();
    if (src.channels() === 4) cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
    else if (src.channels() === 3) cv.cvtColor(src, g, cv.COLOR_BGR2GRAY);
    else src.copyTo(g);
    return g;
  }

  function findMarkers(gray) {
    const h = gray.rows, w = gray.cols, area = h * w;
    const blur = new cv.Mat(), th = new cv.Mat(), contours = new cv.MatVector(), hier = new cv.Mat();
    const cands = [];
    try {
      cv.GaussianBlur(gray, blur, new cv.Size(5, 5), 0);
      const block = Math.max(31, Math.floor(Math.min(h, w) / 20) | 1);
      cv.adaptiveThreshold(blur, th, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, block, 10);
      cv.findContours(th, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        try {
          const a = cv.contourArea(c);
          if (a < area * 0.0002 || a > area * 0.02) continue;
          const approx = new cv.Mat();
          cv.approxPolyDP(c, approx, 0.06 * cv.arcLength(c, true), true);
          const ok = approx.rows === 4 && cv.isContourConvex(approx);
          approx.delete();
          if (!ok) continue;
          const rr = cv.minAreaRect(c), rw = rr.size.width, rh = rr.size.height;
          if (!rw || !rh || rw / rh <= 0.7 || rw / rh >= 1.4 || a / (rw * rh) < 0.85) continue;
          const br = cv.boundingRect(c);
          const roi = gray.roi(br), mask = cv.Mat.zeros(br.height, br.width, cv.CV_8UC1);
          const one = new cv.MatVector(); const shifted = c.clone();
          for (let k = 0; k < shifted.data32S.length; k += 2) { shifted.data32S[k] -= br.x; shifted.data32S[k + 1] -= br.y; }
          one.push_back(shifted);
          cv.drawContours(mask, one, 0, new cv.Scalar(255), -1);
          const inside = cv.mean(roi, mask)[0];
          roi.delete(); mask.delete(); one.delete(); shifted.delete();
          if (inside > 110) continue;
          const m = cv.moments(c);
          cands.push([a, m.m10 / m.m00, m.m01 / m.m00]);
        } finally { c.delete(); }
      }
    } finally { blur.delete(); th.delete(); contours.delete(); hier.delete(); }

    if (cands.length < 4) throw new SheetNotFoundError(`พบ marker ${cands.length} จุด (ต้องการ 4)`);
    cands.sort((a, b) => b[0] - a[0]);
    const top = cands[Math.min(3, cands.length - 1)][0];
    const pts = cands.filter(c => c[0] >= top * 0.5).map(c => [c[1], c[2]]);
    const pick = f => pts.reduce((best, p) => (f(p) > f(best) ? p : best));
    const quad = [pick(p => -(p[0] + p[1])), pick(p => p[0] - p[1]), pick(p => p[0] + p[1]), pick(p => p[1] - p[0])];
    if (new Set(quad.map(String)).size < 4) throw new SheetNotFoundError('marker ซ้อนกัน ตำแหน่งไม่ถูกต้อง');
    let s = 0;
    for (let i = 0; i < 4; i++) { const [x1, y1] = quad[i], [x2, y2] = quad[(i + 1) % 4]; s += x1 * y2 - x2 * y1; }
    if (Math.abs(s) / 2 < area * 0.08) throw new SheetNotFoundError('กระดาษเล็กเกินไปในภาพ ถ่ายใกล้ขึ้นอีก');
    return quad;
  }

  function barDarkness(g, L, flipped) {
    let [x, y, w, h] = L.orientationBar;
    if (flipped) { x = L.width - x - w; y = L.height - y - h; }
    let sum = 0, n = 0;
    for (let yy = y + 4; yy < y + h - 4; yy++) for (let xx = x + 10; xx < x + w - 10; xx++) { sum += g.data[yy * g.cols + xx]; n++; }
    return 1 - sum / n / 255;
  }

  function warpSheet(src, L) {
    const gray = toGray(src);
    try {
      const q = findMarkers(gray);
      const s = cv.matFromArray(4, 1, cv.CV_32FC2, q.flat());
      const d = cv.matFromArray(4, 1, cv.CV_32FC2, L.markerCenters.flat());
      const M = cv.getPerspectiveTransform(s, d), out = new cv.Mat();
      cv.warpPerspective(gray, out, M, new cv.Size(L.width, L.height), cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255));
      s.delete(); d.delete(); M.delete();
      const normal = barDarkness(out, L, false), flipped = barDarkness(out, L, true);
      if (flipped > normal + 0.2) cv.flip(out, out, -1);
      else if (Math.max(normal, flipped) < 0.3) { out.delete(); throw new SheetNotFoundError('ไม่พบแถบบอกทิศทาง อาจไม่ใช่กระดาษคำตอบแบบนี้'); }
      return out;
    } finally { gray.delete(); }
  }

  // ------------------------------------------------------------------ reader
  const T = { filled: 0.40, faint: 0.08, margin: 0.25, double: 0.55 };   // faint 0.08: จุดเล็ก/ฝนจางจะถูกส่งให้ครูดู ไม่ถูกนับเป็นว่างเงียบ ๆ

  function background(gray) {
    const small = new cv.Mat(), bg = new cv.Mat();
    cv.resize(gray, small, new cv.Size(0, 0), 0.25, 0.25, cv.INTER_AREA);
    const k = cv.Mat.ones(9, 9, cv.CV_8U);
    cv.morphologyEx(small, bg, cv.MORPH_CLOSE, k);
    cv.GaussianBlur(bg, bg, new cv.Size(0, 0), 3);
    cv.resize(bg, bg, new cv.Size(gray.cols, gray.rows), 0, 0, cv.INTER_LINEAR);
    small.delete(); k.delete();
    return bg;
  }

  function measure(gray, pts, radius, bg) {
    const r = Math.max(2, Math.floor(radius * 0.65)), W = gray.cols, g = gray.data, b = bg && bg.data;
    return pts.map(([x, y]) => {
      let sum = 0, n = 0;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy > r * r) continue;
        const i = (y + dy) * W + x + dx;
        let v = g[i];
        if (b) v = Math.min(255, Math.round((v * 255) / Math.max(b[i], 1)));
        sum += v; n++;
      }
      return 1 - sum / n / 255;
    });
  }

  const baselines = new Map();
  function baseline(L) {
    if (!baselines.has(L.key())) {
      const img = renderSheet(L);
      baselines.set(L.key(), measure(img, L.allBubbles(), L.bubbleRadius));
      img.delete();
    }
    return baselines.get(L.key());
  }

  function classify(d) {
    const order = d.map((v, i) => i).sort((a, b) => d[b] - d[a]);
    const best = order[0], second = d.length > 1 ? d[order[1]] : 0;
    const marked = d.filter(v => v >= T.filled).length, gap = d[best] - second;
    const darkness = d.map(v => Math.round(v * 1000) / 1000);
    if (marked === 0) return { status: d[best] >= T.faint ? 'uncertain' : 'blank', choice: null, darkness };
    if (marked === 1) return { status: second < T.faint || gap >= T.margin ? 'ok' : 'uncertain', choice: best, darkness };
    // ฝน 2 วงแต่ต่างกันชัด → มักเป็นลบไม่สะอาด: เดาตัวเข้มสุดให้ครูยืนยัน · แต่ถ้าวงที่ 2 เข้มจริง (≥ T.double) = ฝนหลายวง
    if (gap >= T.margin && second < T.double) return { status: 'uncertain', choice: best, darkness };
    return { status: 'multiple', choice: null, darkness };
  }

  function readSheet(warped, L) {
    const bg = background(warped);
    const raw = measure(warped, L.allBubbles(), L.bubbleRadius, bg);
    bg.delete();
    const base = baseline(L), dark = raw.map((v, i) => Math.min(1, Math.max(0, v - base[i])));
    const nq = L.numQuestions, nc = L.numChoices;
    const answers = [];
    for (let q = 0; q < nq; q++) answers.push(classify(dark.slice(q * nc, q * nc + nc)));
    let off = nq * nc, idOk = true, digits = '';
    for (let d = 0; d < L.idDigits; d++, off += 10) {
      const r = classify(dark.slice(off, off + 10));
      if (r.status === 'ok') digits += r.choice; else { digits += '?'; idOk = false; }
    }
    let examSet = null, setOk = true;
    if (L.examSets.length) {
      const r = classify(dark.slice(off, off + L.examSets.length));
      if (r.status === 'ok') examSet = L.examSets[r.choice]; else setOk = false;
      if (r.status === 'blank' && L.rooms) {          // กระดาษรุ่นเก่า: วงชุดอยู่ตำแหน่งเดิม
        const o = off + L.examSets.length + 26, r2 = classify(dark.slice(o, o + L.examSets.length));
        if (r2.status === 'ok') { examSet = L.examSets[r2.choice]; setOk = true; }
      }
    }
    off += L.examSets.length;
    // ชั้น/ห้อง: ไม่ฝนเลย = null (กระดาษรุ่นเก่า/ไม่ระบุ) · ฝนไม่ครบหรือไม่ชัด = roomOk false
    let room = null, roomOk = true;
    if (L.rooms) {
      const g = classify(dark.slice(off, off + 6)), t = classify(dark.slice(off + 6, off + 16)), u = classify(dark.slice(off + 16, off + 26));
      const st = [g, t, u].map(r => r.status);
      if (!st.every(x => x === 'blank')) {
        const tens = t.status === 'ok' ? t.choice : t.status === 'blank' ? 0 : null;
        if (g.status === 'ok' && u.status === 'ok' && tens !== null && tens * 10 + u.choice > 0) room = `ม.${g.choice + 1}/${tens * 10 + u.choice}`;
        else { roomOk = false; room = `ม.${g.status === 'ok' ? g.choice + 1 : '?'}/${tens === null ? '?' : tens || ''}${u.status === 'ok' ? u.choice : '?'}`; }
      }
    }
    return { studentId: digits, idOk, examSet, setOk, room, roomOk, answers };
  }

  /** อ่านรหัสการสอบจากภาพที่ warp แล้ว → เลข 0-65535 หรือ null (กระดาษรุ่นเก่า/อ่านไม่ได้) */
  function readCode(warped) {
    const bg = background(warped), W = warped.cols, g = warped.data, b = bg.data, k = 4;
    const bits = codeCells().map(([x, y]) => {
      let sum = 0, n = 0;
      for (let dy = -k; dy <= k; dy++) for (let dx = -k; dx <= k; dx++) {
        const i = (y + dy) * W + x + dx; sum += Math.min(255, (g[i] * 255) / Math.max(b[i], 1)); n++;
      }
      return 1 - sum / n / 255 > 0.5 ? 1 : 0;
    });
    bg.delete();
    if (!bits[0] || !bits[CODE.n - 1]) return null;
    let v = 0, ck = 0;
    for (let i = 1; i <= 16; i++) v = (v << 1) | bits[i];
    for (let i = 17; i <= 20; i++) ck = (ck << 1) | bits[i];
    return ck === checksum(v) ? v : null;
  }

  // ------------------------------------------------------------------ grader
  /* key = { sets: {A: [[0],[1,2],...]}, points: [..]|null, dropped: [1-based] } */
  function grade(read, key, overrides = {}) {
    const flags = [], names = Object.keys(key.sets);
    if (!names.length) throw new Error('ยังไม่มีเฉลย');
    let set = read.examSet;
    if (!names.includes(set)) {
      if (names.length > 1) flags.push('อ่านชุดข้อสอบไม่ได้ ใช้ชุดเริ่มต้น');
      set = names[0];
    }
    if (!read.idOk) flags.push(`รหัสนักเรียนอ่านไม่ครบ (${read.studentId})`);
    const ans = key.sets[set], n = ans.length, dropped = new Set(key.dropped || []);
    const pt = q => (key.points ? key.points[q] : 1);
    const chosen = [], correct = [], review = [];
    let score = 0, max = 0;
    for (let q = 0; q < n; q++) {
      const a = read.answers[q];
      let c;
      if (Object.prototype.hasOwnProperty.call(overrides, q + 1)) c = overrides[q + 1];
      else {
        c = a.status === 'ok' || a.status === 'uncertain' ? a.choice : null;
        if (a.status === 'multiple' || a.status === 'uncertain') review.push(q + 1);
      }
      const ok = dropped.has(q + 1) || (c !== null && c !== undefined && ans[q].includes(c));
      chosen.push(c ?? null); correct.push(ok);
      max += pt(q); if (ok) score += pt(q);
    }
    if (review.length) flags.push('ตรวจข้อ: ' + review.join(', '));
    return { studentId: read.studentId, examSet: set, score, maxScore: max, chosen, correct, flags, review, needsReview: flags.length > 0 };
  }

  const THAI = 'กขคงจฉ';
  function parseKey(text, numChoices) {
    let toks = text.replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (toks.length === 1 && !toks[0].includes('/')) toks = [...toks[0]];
    return toks.map((tok, i) => tok.split('/').map(ch => {
      ch = ch.trim().toUpperCase();
      let v = 'ABCDEF'.indexOf(ch); if (v < 0) v = THAI.indexOf(ch); if (v < 0 && /^\d$/.test(ch)) v = +ch - 1;
      if (v < 0 || v >= numChoices) throw new Error(`ข้อ ${i + 1}: ไม่รู้จักคำตอบ '${ch}'`);
      return v;
    }));
  }

  // ------------------------------------------------------------------ stats
  function summarize(results) {
    const s = results.map(r => r.score).sort((a, b) => a - b), n = s.length;
    if (!n) return null;
    const mean = s.reduce((a, b) => a + b, 0) / n;
    const sd = n > 1 ? Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / n) : 0;
    const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    return { count: n, mean, sd, median, min: s[0], max: s[n - 1], maxScore: results[0].maxScore };
  }

  function itemAnalysis(results, nChoices, ratio = 0.27) {
    const n = results.length; if (!n) return [];
    const ranked = [...results].sort((a, b) => b.score - a.score);
    const g = Math.max(1, Math.floor(n * ratio + 0.5)), up = ranked.slice(0, g), lo = ranked.slice(-g);
    const nq = results[0].correct.length, out = [];
    for (let q = 0; q < nq; q++) {
      const counts = Array(nChoices).fill(0); let blank = 0;
      for (const r of results) { const c = r.chosen[q]; if (c === null || c === undefined) blank++; else counts[c]++; }
      const frac = arr => arr.filter(r => r.correct[q]).length / arr.length;
      const p = frac(results), rr = frac(up) - frac(lo);
      const quality = rr < 0 ? 'ควรตรวจเฉลย' : p > 0.9 ? 'ง่ายมาก' : p < 0.2 ? 'ยากมาก' : rr < 0.2 ? 'จำแนกได้น้อย' : 'ดี';
      out.push({ question: q + 1, p: +p.toFixed(3), r: +rr.toFixed(3), counts, blank, quality });
    }
    return out;
  }

  return { SheetLayout, renderSheet, findMarkers, warpSheet, readSheet, readCode, codeOf, encodeCode, classify, grade, parseKey,
    summarize, itemAnalysis, SheetNotFoundError, THAI };
});
