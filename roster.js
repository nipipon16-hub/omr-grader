/* อ่านรายชื่อนักเรียนจากตาราง (Excel/CSV) หรือข้อความที่ OCR ได้จากรูป
   ผลลัพธ์: [{ student_id, name, class_name, number, warn? }] */
(function (root) {
  const TH_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
  /* ฟอนต์ไทยใน PDF จาก Word (เช่น TH Sarabun) มักใช้รหัสพิเศษ U+F700–F71A แทนสระ/วรรณยุกต์ */
  const PUA = 'ฐิีึื่้๊๋์่้๊๋์ญัํ็่้๊๋์ฺุู';
  const toArabic = s => String(s ?? '').replace(/[\uF700-\uF71A]/g, c => PUA[c.charCodeAt(0) - 0xF700]).replace(/[๐-๙]/g, d => TH_DIGITS.indexOf(d));
  // ํา (นิคหิต+สระอา) → ำ, ลบวรรณยุกต์ซ้ำ
  const clean = s => toArabic(s).normalize('NFC').replace(/\u0E4D\u0E32/g, '\u0E33').replace(/([\u0E48-\u0E4B])\1+/g, '$1').replace(/\s+/g, ' ').trim();

  /* "ม.2/3", "มัธยมศึกษาปีที่ 2/3", "ชั้น ม.2 ห้อง 3", "2/3" → "ม.2/3" */
  function classFrom(text, loose = false) {
    const t = clean(text);
    let m = t.match(/(มัธยมศึกษาปีที่|ประถมศึกษาปีที่|ม\.?|ป\.?)\s*(\d{1,2})\s*(?:\/|ห้อง(?:ที่)?)\s*(\d{1,2})/);
    if (m) return `${m[1][0] === 'ป' ? 'ป' : 'ม'}.${+m[2]}/${+m[3]}`;
    if (loose && (m = t.match(/^(\d)\s*\/\s*(\d{1,2})$/))) return `ม.${+m[1]}/${+m[2]}`;
    // OCR อ่าน "/" เพี้ยนเป็น 7 1 l | เช่น "ปีที่ 2710" = 2/10
    if ((m = t.match(/(มัธยมศึกษาปีที่|ประถมศึกษาปีที่)\s*([1-6])\s*[7|lI1]\s*(\d{1,2})(?!\d)/))) return `${m[1][0] === 'ป' ? 'ป' : 'ม'}.${+m[2]}/${+m[3]}`;
    return '';
  }
  const isThai = s => /[ก-๛]/.test(s);
  const TITLE = /^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นางสาว|นาย|นาง|น\.ส\.)\s*/;
  /* คำนำหน้าที่ OCR อ่านเพี้ยน (นวงสาว, นางสวว, นนาย) → แก้ให้ถูก */
  const TITLES = ['นางสาว', 'เด็กหญิง', 'เด็กชาย', 'นาย', 'นาง'];
  function lev(a, b) { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length]; }
  function fixTitle(name) {
    if (name.startsWith('นาง') && !name.startsWith('นางสาว') && lev(name.slice(0, 6), 'นางสาว') <= 1 && !/^นาง\s/.test(name)) return 'นางสาว' + name.slice(6);
    for (const t of TITLES) if (name.startsWith(t) && !(t === 'นาง' && name.startsWith('นางสาว'))) {
      if (t === 'นาย' && name.startsWith('นายนาย')) return name.slice(3);
      return name;
    }
    let best = null;
    for (const t of TITLES) for (let L = t.length - 1; L <= t.length + 1; L++) {
      const d = lev(name.slice(0, L), t), max = t.length >= 6 ? 2 : 1;
      if (d <= max && (!best || d < best.d)) best = { t, L, d };
    }
    return best ? best.t + name.slice(best.L) : name;
  }
  const tidyName = s => clean(s).replace(/[|_\[\]{}<>"“”]/g, ' ').replace(/^[\s.,:;\-]+|[\s.,:;\-]+$/g, '').replace(/\s+/g, ' ');

  // ---------------------------------------------------------------- ตาราง
  const H = {
    id: /รหัส|เลขประจำตัว|เลขประจําตัว|student.?id|^id$/i,
    number: /^(เลขที่|ที่|no\.?|เลขที)$/i,
    title: /คำนำหน้า|คํานําหน้า/,
    full: /ชื่อ\s*[-–]?\s*(นาม)?สกุล|ชื่อ-สกุล|^name$/i,
    first: /^ชื่อ$|^ชื่อจริง$|first/i,
    last: /^(นาม)?สกุล$|last/i,
    cls: /^(ชั้น|ห้อง|ชั้น\/ห้อง|class|ระดับชั้น)$/i,
    grade: /^(ชั้น|ระดับชั้น)$/, room: /^ห้อง$/,
  };
  function headerOf(row) {
    const c = row.map(x => clean(x));
    const find = re => c.findIndex(x => re.test(x));
    const id = find(H.id);
    if (id < 0) return null;
    const full = find(H.full), first = find(H.first), last = find(H.last);
    if (full < 0 && first < 0) return null;
    const grade = find(H.grade), room = find(H.room);
    return { id, number: find(H.number), title: find(H.title), full, first, last,
      cls: grade >= 0 && room >= 0 ? -1 : find(H.cls), grade, room };
  }
  /* rows = [[cell, ...], ...] จากชีตเดียว; sheetName ใช้เดาห้อง */
  function fromTable(rows, sheetName = '') {
    rows = rows.map(r => (r || []).map(x => (x === null || x === undefined ? '' : String(x))));
    let cls = classFrom(sheetName) || '', hi = -1, h = null;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      if ((h = headerOf(rows[i]))) { hi = i; break; }
      cls = classFrom(rows[i].join(' ')) || cls;
    }
    if (!h) return fromLines(rows.map(r => r.filter(x => clean(x)).join('  ')), cls);
    const out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i], g = k => (h[k] >= 0 ? clean(r[h[k]]) : '');
      const sid = g('id').replace(/\D/g, '');
      if (!sid) { const c = classFrom(r.join(' ')); if (c) cls = c; continue; }   // แถวหัวห้องกลางตาราง
      let name = h.full >= 0 ? g('full') : [g('first'), g('last')].filter(Boolean).join(' ');
      if (h.title >= 0 && g('title') && !name.startsWith(g('title'))) name = g('title') + name;
      let c = cls;
      if (h.cls >= 0 && g('cls')) c = classFrom(g('cls'), true) || classFrom('ม.' + g('cls')) || g('cls');
      else if (h.grade >= 0 && h.room >= 0 && g('grade')) {
        const gd = g('grade').match(/(\d{1,2})/), rm = g('room').match(/(\d{1,2})/);
        if (gd && rm) c = `${/ป/.test(g('grade')) ? 'ป' : 'ม'}.${+gd[1]}/${+rm[1]}`;
      }
      const num = parseInt(g('number'), 10);
      out.push({ student_id: sid, name: tidyName(name), class_name: c, number: Number.isFinite(num) ? num : null });
    }
    return mark(out);
  }

  // ---------------------------------------------------------------- บรรทัดข้อความ (OCR / ตารางไม่มีหัว)
  function fromLines(lines, cls = '') {
    const out = [];
    for (const raw of lines) {
      const line = clean(raw).replace(/[|]/g, ' ');
      if (!line) continue;
      const ids = [...line.matchAll(/(?<![\d])(\d{4,12})(?![\d])/g)];
      if (!ids.length) { cls = classFrom(line) || cls; continue; }
      if (/ปีการศึกษา|ภาคเรียนที่|รายชื่อนักเรียน|ศึกษาปีที่/.test(line)) { cls = classFrom(line) || cls; continue; }   // บรรทัดหัวกระดาษ
      const idm = ids[0], before = line.slice(0, idm.index), after = line.slice(idm.index + idm[0].length);
      const nm = before.match(/(\d{1,3})\s*[.)]?\s*$/) || before.match(/^\s*(\d{1,3})\b/);
      let name = after.replace(/\d+/g, ' ');
      const thaiStart = name.search(/[ก-๛]/);
      name = thaiStart >= 0 ? name.slice(thaiStart) : '';
      name = fixTitle(tidyName(name.replace(/[^ก-๛.\s]/g, ' ')));
      if (!name && isThai(before)) name = tidyName(before.replace(/\d+/g, ' '));
      out.push({ student_id: idm[1], name, class_name: cls, number: nm ? +nm[1] : null });
    }
    return mark(out);
  }

  /* ทำเครื่องหมายแถวที่น่าสงสัยให้ครูตรวจ */
  function mark(rows) {
    const lens = {}; rows.forEach(r => { lens[r.student_id.length] = (lens[r.student_id.length] || 0) + 1; });
    const common = +Object.entries(lens).sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
    const seen = {}; rows.forEach(r => { seen[r.student_id] = (seen[r.student_id] || 0) + 1; });
    rows.forEach((r, i) => {
      const w = [];
      if (common && r.student_id.length !== common) w.push('จำนวนหลักรหัสไม่เท่าคนอื่น');
      if (seen[r.student_id] > 1) w.push('รหัสซ้ำ');
      if (!r.name || r.name.replace(TITLE, '').length < 2) w.push('ไม่มีชื่อ');
      if (r.number === null) w.push('ไม่มีเลขที่');
      else if (i > 0 && rows[i - 1].number !== null && r.class_name === rows[i - 1].class_name && r.number !== rows[i - 1].number + 1) w.push('เลขที่ไม่ต่อเนื่อง');
      if (w.length) r.warn = w.join(', ');
    });
    return rows;
  }

  /* ข้อความจาก pdf.js (getTextContent().items) → แถว/ช่อง ตามตำแหน่งบนหน้า */
  function pdfItemsToRows(items) {
    const its = items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || 10 }));
    const lines = [];
    for (const it of its.sort((a, b) => b.y - a.y)) {
      const L = lines.find(l => Math.abs(l.y - it.y) < Math.max(l.h, it.h) * 0.45);
      if (L) L.items.push(it); else lines.push({ y: it.y, h: it.h, items: [it] });
    }
    return lines.sort((a, b) => b.y - a.y).map(l => {
      const cells = []; let cur = null;
      for (const it of l.items.sort((a, b) => a.x - b.x)) {
        const gap = cur ? it.x - (cur.x + cur.w) : Infinity;
        if (gap < it.h * 0.9) { cur.s += (gap > it.h * 0.15 ? ' ' : '') + it.s; cur.w = it.x + it.w - cur.x; }
        else { cur = { ...it }; cells.push(cur); }
      }
      return cells.map(c => c.s.trim());
    });
  }
  const api = { classFrom, fromTable, fromLines, toArabic, TITLE, pdfItemsToRows };
  if (typeof module !== 'undefined') module.exports = api; else root.Roster = api;
})(typeof window !== 'undefined' ? window : globalThis);
