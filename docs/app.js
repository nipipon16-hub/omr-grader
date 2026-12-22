/* แอปตรวจข้อสอบ — หน้าจอทั้งหมด (vanilla JS, ไม่มีขั้นตอน build) */
(function () {
  'use strict';
  const OPENCV_URL = 'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js';
  const THAI = 'กขคงจฉ';
  const G = createOMR(null);            // grade / parseKey / stats ใช้ได้ทันทีโดยไม่ต้องโหลด OpenCV
  const db = createDB();
  const $app = document.getElementById('app');
  let teardown = null;                  // ฟังก์ชันเก็บกวาดของหน้าปัจจุบัน (เช่น ปิดกล้อง)

  // ------------------------------------------------------------------ utils
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const go = path => { if (location.hash === '#' + path) render(); else location.hash = path; };
  const $ = sel => $app.querySelector(sel);
  const fmt = n => (Math.round(n * 10) / 10).toLocaleString('th-TH');
  const initial = n => esc((String(n || '?').replace(/^ครู\s*/, '') || '?')[0]);
  const label = c => (c === null || c === undefined ? '–' : THAI[c]);
  function toast(msg, ms = 2600) {
    const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
  }
  function modal(html, wire) {
    return new Promise(resolve => {
      const bg = document.createElement('div'); bg.className = 'modal-bg';
      bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
      document.body.appendChild(bg);
      const done = v => { bg.remove(); resolve(v); };
      bg.addEventListener('click', e => { if (e.target === bg) done(null); const b = e.target.closest('[data-v]'); if (b) done(b.dataset.v); });
      if (wire) wire(bg.querySelector('.modal'), done);
    });
  }
  const confirmBox = (title, body, ok = 'ยืนยัน', danger = false) => modal(
    `<h2>${esc(title)}</h2><p class="muted">${esc(body)}</p>
     <button class="btn ${danger ? 'danger' : ''}" data-v="ok">${esc(ok)}</button>
     <button class="btn secondary" data-v="">ยกเลิก</button>`).then(v => v === 'ok');

  const I = {
    back: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    scan: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="4"/></svg>',
    check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    chev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6B7280" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    photo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
    book: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>',
    box: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4"/></svg>',
    shield: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    down: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  };
  const topbar = (title, back, right = '<span class="spacer"></span>', icon = I.back) =>
    `<div class="topbar"><button class="icon-btn" data-go="${back}" aria-label="กลับ">${icon}</button>
     <span class="title">${esc(title)}</span>${right}</div>`;
  const loading = (msg = '') => `<div class="center-load"><div class="spinner"></div><p class="muted">${esc(msg)}</p></div>`;

  // ------------------------------------------------------------------ OpenCV (โหลดเมื่อจำเป็น ~10MB ครั้งแรก)
  let cvReady = null;
  function loadCV() {
    if (cvReady) return cvReady;
    cvReady = new Promise((resolve, reject) => {
      const s = document.createElement('script'); s.src = OPENCV_URL; s.async = true;
      s.onerror = () => { cvReady = null; reject(new Error('โหลดตัวตรวจไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่')); };
      document.head.appendChild(s);
      const t0 = Date.now();
      (function poll() {                 // ไม่ใช้ await กับ Module ของ Emscripten (มี then แปลก ๆ)
        if (window.cv && window.cv.Mat) return resolve(createOMR(window.cv));
        if (Date.now() - t0 > 90000) { cvReady = null; return reject(new Error('โหลดตัวตรวจนานเกินไป')); }
        setTimeout(poll, 100);
      })();
    });
    return cvReady;
  }

  // ------------------------------------------------------------------ exam helpers
  const sheetCode = e => (e.sheet_code ?? (e.id & 0xFFFF));
  const currentTerm = () => { const d = new Date(), m = d.getMonth() + 1, y = d.getFullYear() + 543;
    return m >= 5 && m <= 10 ? `1/${y}` : m >= 11 ? `2/${y}` : `2/${y - 1}`; };
  const examLabel = e => [e.subject, e.class_name, e.name].filter(Boolean).join(' · ');
  const hasKey = e => e.answer_key && Object.keys(e.answer_key).length > 0;
  const setNames = e => (e.num_sets > 1 ? 'ABCD'.slice(0, e.num_sets).split('') : ['A']);
  const keyOf = e => ({ sets: e.answer_key, points: e.points, dropped: e.dropped || [] });

  /* ห้อง: "ม2/03", "2/3", "ม. 2 / 3" → "ม.2/3" (ข้อความอื่นคงไว้ตามเดิม) */
  function normRoom(v) {
    const t = String(v || '').trim(), m = t.match(/^(ม|ป)?\.?\s*(\d{1,2})\s*\/\s*(\d{1,2})$/);
    return m ? `${m[1] === 'ป' ? 'ป' : 'ม'}.${+m[2]}/${+m[3]}` : t;
  }
  /* ห้องของนักเรียน: ที่ฝนบนกระดาษ (หรือครูแก้) ก่อน ถ้าไม่มีใช้ห้องของการสอบ */
  /* ทะเบียนนักเรียน (แอดมินเพิ่ม): โหลดครั้งเดียวต่อนาที ใช้หาชื่อ/เลขที่/ห้องจากรหัส */
  let ROSTER = new Map(), rosterAt = 0;
  const sidKey = id => String(id ?? '').replace(/-.*$/, '').replace(/^0+(?=\d)/, '');
  async function loadRoster(force) {
    if (!db.user() || !db.listStudents) return;
    if (!force && Date.now() - rosterAt < 60000) return;
    try { ROSTER = new Map((await db.listStudents()).map(x => [sidKey(x.student_id), x])); rosterAt = Date.now(); }
    catch (err) { console.warn('roster', err); }
  }
  const stu = id => ROSTER.get(sidKey(id));
  const nameOf = id => (stu(id) || {}).name || '';
  const numOf = id => { const x = stu(id); return x && x.number != null ? x.number : null; };
  /* ห้อง: ที่ฝนบนกระดาษ (หรือครูแก้) → ทะเบียนนักเรียน → ห้องของการสอบ */
  const roomOf = (s, e) => normRoom(s.room || (stu(s.student_id) || {}).class_name || (e && e.class_name) || '');
  const bySeat = (a, b) => (numOf(a) ?? 1e4) - (numOf(b) ?? 1e4) || String(a).localeCompare(String(b), 'th', { numeric: true });
  function gradeFields(exam, read, overrides, studentId) {
    const r = { ...read, studentId, idOk: read.idOk || !String(studentId).includes('?') };
    const g = G.grade(r, keyOf(exam), overrides || {});
    const flags = [...(g.flags || [])];
    const room = read.room && read.roomOk !== false ? read.room : '';
    if (read.room && read.roomOk === false) flags.push(`ฝนชั้น/ห้องไม่ครบหรือไม่ชัด (${read.room})`);
    else if (room && stu(studentId) && stu(studentId).class_name && normRoom(stu(studentId).class_name) !== room)
      flags.push(`ฝนห้อง ${room} แต่ทะเบียนเป็น ${normRoom(stu(studentId).class_name)}`);
    else if (room && !stu(studentId) && exam.class_name && /\d+\/\d+$/.test(normRoom(exam.class_name)) && normRoom(exam.class_name) !== room)
      flags.push(`ฝนห้อง ${room} ไม่ตรงกับห้องของการสอบ (${exam.class_name})`);
    return { student_id: studentId, exam_set: g.examSet, score: g.score, max_score: g.maxScore, chosen: g.chosen,
      correct: g.correct, flags, needs_review: g.needsReview, room };
  }
  const reviewList = s => (s.read.answers || []).map((a, i) => i + 1)
    .filter(q => ['multiple', 'uncertain'].includes(s.read.answers[q - 1].status) && !(q in (s.overrides || {})));

  // ------------------------------------------------------------------ router
  const routes = [
    [/^\/login$/, viewLogin, false], [/^\/signup$/, viewSignup, false],
    [/^\/home$/, viewHome], [/^\/new$/, viewNewExam], [/^\/account$/, viewAccount],
    [/^\/exam\/(\d+)$/, viewExam], [/^\/exam\/(\d+)\/key$/, viewKey], [/^\/exam\/(\d+)\/sheet$/, viewSheet],
    [/^\/exam\/(\d+)\/scan$/, viewScan], [/^\/scan$/, viewScan], [/^\/exam\/(\d+)\/summary$/, viewSummary],
    [/^\/sub\/(\d+)$/, viewSub], [/^\/sub\/(\d+)\/review$/, viewReview],
    [/^\/classes$/, viewClasses], [/^\/class\/(.+)$/, viewClass], [/^\/data$/, viewData], [/^\/admin$/, viewAdmin], [/^\/students$/, viewStudents], [/^\/teaching$/, viewTeaching],
  ];
  async function render() {
    if (teardown) { try { teardown(); } catch (e) { /* ignore */ } teardown = null; }
    document.body.classList.remove('camera', 'wide');
    const path = location.hash.replace(/^#/, '') || (db.user() ? '/home' : '/login');
    const hit = routes.map(([re, fn, auth = true]) => [path.match(re), fn, auth]).find(([m]) => m);
    if (!hit) return go(db.user() ? '/home' : '/login');
    const [m, fn, auth] = hit;
    if (auth && !db.user()) return go('/login');
    if (!auth && db.user()) return go('/home');
    $app.innerHTML = loading(); window.scrollTo(0, 0);
    try { if (auth) await loadRoster(); await fn(...m.slice(1)); updateNetBar(); }
    catch (e) {
      console.error(e);
      $app.innerHTML = `${topbar('เกิดข้อผิดพลาด', '/home')}<div class="err">${esc(e.message)}</div>
        <button class="btn secondary" data-go="/home">กลับหน้าแรก</button>`;
    }
  }
  $app.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); go(a.dataset.go); } });
  window.addEventListener('hashchange', render);

  // ------------------------------------------------------------------ สมาชิก
  const demoBanner = () => (db.mode === 'demo'
    ? '<div class="demo-banner"><b>โหมดทดลอง</b> — ข้อมูลเก็บในเครื่องนี้เท่านั้น ตั้งค่า Supabase เพื่อใช้งานจริงและแยกครูข้ามเครื่อง</div>' : '');

  const GOOGLE_ICON = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const googleBlock = () => (db.canGoogle ? `
      <button class="btn secondary" id="google" type="button" style="font-size:17px">${GOOGLE_ICON} ดำเนินการต่อด้วย Google</button>
      <div class="row" style="gap:10px"><div class="grow" style="height:1px;background:var(--line)"></div><span class="muted small">หรือใช้อีเมล</span><div class="grow" style="height:1px;background:var(--line)"></div></div>` : '');
  function wireGoogle(err) {
    const b = $('#google'); if (!b) return;
    b.onclick = async () => {
      b.disabled = true;
      try { await db.signInGoogle(); }                     // เบราว์เซอร์จะไปหน้า Google
      catch (e) { err.textContent = e.message; err.classList.remove('hidden'); b.disabled = false; }
    };
  }

  async function viewLogin() {
    $app.innerHTML = `
      <div style="height:40px"></div>
      <div class="avatar" style="width:72px;height:72px;border-radius:20px;background:var(--blue);color:#fff">${I.check}</div>
      <div class="col"><h1>ตรวจข้อสอบ</h1><p class="muted">เข้าสู่ระบบเพื่อดูการสอบของคุณครูเอง ข้อมูลแต่ละคนแยกกัน</p></div>
      ${demoBanner()}
      ${googleBlock()}
      <form id="f" class="col" style="gap:14px" novalidate>
        <label class="f">อีเมล<input type="email" name="email" autocomplete="email" placeholder="teacher@school.ac.th" required></label>
        <label class="f">รหัสผ่าน<input type="password" name="password" autocomplete="current-password" required></label>
        <div id="err" class="err hidden"></div>
        <button class="btn" type="submit">เข้าสู่ระบบ</button>
      </form>
      <button class="link" id="forgot" type="button">ลืมรหัสผ่าน?</button>
      <div class="grow"></div>
      <p class="muted" style="text-align:center">ยังไม่มีบัญชี? <a href="#/signup"><b>สมัครสมาชิก</b></a></p>
      <p class="muted small" style="text-align:center"><a href="privacy.html">นโยบายความเป็นส่วนตัว</a> · <a href="terms.html">เงื่อนไขการใช้งาน</a></p>`;
    const f = $('#f'), err = $('#err');
    wireGoogle(err);
    f.onsubmit = async ev => {
      ev.preventDefault(); err.classList.add('hidden');
      const btn = f.querySelector('button'); btn.disabled = true;
      try { await db.signIn(f.email.value, f.password.value); go('/home'); }
      catch (e) { err.textContent = e.message; err.classList.remove('hidden'); btn.disabled = false; }
    };
    $('#forgot').onclick = async () => {
      if (!f.email.value) { err.textContent = 'กรอกอีเมลก่อน แล้วกดลืมรหัสผ่านอีกครั้ง'; err.classList.remove('hidden'); return; }
      try { await db.resetPassword(f.email.value); toast('ส่งลิงก์ตั้งรหัสใหม่ไปที่อีเมลแล้ว'); }
      catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
    };
  }

  async function viewSignup() {
    $app.innerHTML = `
      <button class="icon-btn" data-go="/login" aria-label="กลับ">${I.back}</button>
      <div class="col"><h1>สมัครสมาชิก</h1><p class="muted">กรอก 4 ช่อง ใช้เวลาไม่ถึงนาที</p></div>
      ${googleBlock()}
      <form id="f" class="col" style="gap:14px" novalidate>
        <label class="f">ชื่อที่ให้แสดง<input type="text" name="name" autocomplete="name" placeholder="ครูสมศรี" required></label>
        <label class="f">อีเมล<input type="email" name="email" autocomplete="email" placeholder="teacher@school.ac.th" required></label>
        <label class="f">รหัสผ่าน<input type="password" name="password" autocomplete="new-password" placeholder="อย่างน้อย 8 ตัว" required></label>
        <label class="row small" style="align-items:flex-start;color:#374151"><input type="checkbox" name="ok" style="width:22px;height:22px;margin:0;flex:none;accent-color:var(--blue)">
          ยอมรับ<a href="terms.html" target="_blank">เงื่อนไขการใช้งาน</a> และ<a href="privacy.html" target="_blank">นโยบายความเป็นส่วนตัว</a> จะใช้ข้อมูลนักเรียนเพื่อการตรวจข้อสอบเท่านั้น (PDPA)</label>
        <div id="err" class="err hidden"></div>
        <button class="btn" type="submit">สร้างบัญชี</button>
      </form>
      <p class="muted" style="text-align:center">มีบัญชีแล้ว? <a href="#/login"><b>เข้าสู่ระบบ</b></a></p>`;
    const f = $('#f'), err = $('#err');
    wireGoogle(err);
    f.onsubmit = async ev => {
      ev.preventDefault();
      const fail = m => { err.textContent = m; err.classList.remove('hidden'); };
      if (!f.name.value.trim()) return fail('กรอกชื่อที่ให้แสดง');
      if (!/^\S+@\S+\.\S+$/.test(f.email.value)) return fail('อีเมลไม่ถูกต้อง');
      if (f.password.value.length < 8) return fail('รหัสผ่านอย่างน้อย 8 ตัว');
      if (!f.ok.checked) return fail('กรุณายอมรับเงื่อนไขก่อน');
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const r = await db.signUp({ email: f.email.value.trim(), password: f.password.value, name: f.name.value.trim(), school: '' });
        if (r.needsConfirm) {
          $app.innerHTML = `<div class="center-load"><div class="avatar" style="width:72px;height:72px">✉</div>
            <h1>ตรวจอีเมลของคุณ</h1><p class="muted" style="text-align:center">กดลิงก์ยืนยันในอีเมล ${esc(f.email.value)} แล้วกลับมาเข้าสู่ระบบ</p>
            <button class="btn" data-go="/login">ไปหน้าเข้าสู่ระบบ</button></div>`;
        } else go('/home');
      } catch (e) { fail(e.message); btn.disabled = false; }
    };
  }

  /* ชื่อ/ตราโรงเรียน: ใช้ค่ากลางที่แอดมินตั้งเท่านั้น (ที่เดียว) */
  const schoolName = () => ((db.school && db.school()) || {}).name || '';
  const schoolLogo = () => ((db.school && db.school()) || {}).logo || null;
  /* ---- ออฟไลน์: แถบบอกจำนวนผลที่รอส่ง + ส่งเองเมื่อกลับมาออนไลน์ */
  function updateNetBar() {
    let bar = document.getElementById('netbar');
    const n = db.pending ? db.pending() : 0, off = navigator.onLine === false;
    if (!n && !off) { if (bar) bar.remove(); return; }
    if (!bar) { bar = document.createElement('div'); bar.id = 'netbar'; document.body.appendChild(bar); }
    bar.innerHTML = `${off ? 'ไม่มีอินเทอร์เน็ต — สแกนต่อได้ ผลจะเก็บไว้ในเครื่อง' : 'มีผลที่ยังไม่ได้ส่งขึ้นระบบ (เน็ตไม่เสถียร)'}${n ? ` · <b>รอส่ง ${n} แผ่น</b>` : ''}
      ${n && !off ? '<button id="netsync">ส่งตอนนี้</button>' : ''}`;
    const b = document.getElementById('netsync'); if (b) b.onclick = () => syncNow(true);
  }
  let syncing = false;
  async function syncNow(manual) {
    updateNetBar();
    if (syncing || !db.syncQueue || !db.pending || !db.pending() || navigator.onLine === false) return;
    syncing = true;
    try {
      const r = await db.syncQueue();
      if (r.sent) { toast(`ส่งผลที่เก็บไว้ในเครื่อง ${r.sent} แผ่นแล้ว${r.left ? ` · เหลือ ${r.left}` : ''}`, 4000); if (!document.body.classList.contains('camera')) render(); }
      else if (manual && r.left) toast('ยังส่งไม่ได้ ตรวจสอบอินเทอร์เน็ต');
    } catch (e) { toast('ส่งผลที่ค้างไม่สำเร็จ: ' + e.message, 5000); }
    finally { syncing = false; updateNetBar(); }
  }
  async function viewAccount() {
    const u = db.user();
    $app.innerHTML = `${topbar('บัญชีของฉัน', '/home')}
      <div class="card" style="flex-direction:row;align-items:center;gap:14px">
        <div class="avatar" style="width:64px;height:64px;border-radius:32px;font-size:26px">${initial(u.name)}</div>
        <div class="col" style="gap:0;min-width:0"><b style="font-size:19px">${esc(u.name)}</b>
          <span class="muted small">${esc(schoolName() || 'ยังไม่ได้ตั้งชื่อโรงเรียน')}</span><span class="muted small">${esc(u.email)}${u.role === 'admin' ? ' · แอดมิน' : ''}</span></div>
      </div>
      <div class="info">การสอบและคะแนนของคุณ ครูคนอื่นมองไม่เห็น ${db.mode === 'demo' ? '(โหมดทดลอง: เก็บในเครื่องนี้)' : ''}</div>
      <div class="card" style="flex-direction:row;align-items:center;gap:12px">
        <div style="width:56px;height:56px;border-radius:12px;background:#F3F4F6;display:flex;align-items:center;justify-content:center;flex:none;overflow:hidden">
          ${schoolLogo() ? `<img src="${schoolLogo()}" alt="ตราโรงเรียน" style="max-width:100%;max-height:100%">` : '<span class="muted small">ไม่มี</span>'}</div>
        <div class="col" style="gap:0"><b>${esc(schoolName() || 'ยังไม่ได้ตั้งชื่อโรงเรียน')}</b>
          <span class="muted small">ชื่อและตราโรงเรียนบนกระดาษคำตอบ/รายงาน ตั้งโดยแอดมิน${u.role === 'admin' ? ' — <a href="#/admin">แก้ที่หน้าแอดมิน</a>' : ''}</span></div>
      </div>
      <form id="f" class="card">
        <label class="f">ชื่อที่ให้แสดง<input type="text" name="name" value="${esc(u.name)}"></label>
        <button class="btn secondary" type="submit">บันทึกข้อมูล</button>
      </form>
      <div class="grow"></div>
      <button class="btn danger" id="out">ออกจากระบบ</button>
      <button class="link" id="del" style="color:var(--bad)">ลบบัญชีและข้อมูลทั้งหมด</button>`;
    $('#f').onsubmit = async ev => {
      ev.preventDefault();
      await db.updateProfile({ name: ev.target.name.value.trim() || u.name });
      toast('บันทึกแล้ว'); render();
    };
    $('#out').onclick = async () => { await db.signOut(); go('/login'); };
    $('#del').onclick = async () => {
      if (await confirmBox('ลบบัญชีถาวร?', 'การสอบและคะแนนทั้งหมดจะถูกลบ กู้คืนไม่ได้', 'ลบบัญชี', true)) {
        await db.deleteAccount(); toast('ลบบัญชีแล้ว'); go('/login');
      }
    };
  }

  // ------------------------------------------------------------------ หน้าแรก
  let homeFilter = { subject: null, q: '' };   // subject null = ทั้งหมด
  async function viewHome() {
    document.body.classList.add('wide');
    const u = db.user();
    if (u.active === false) {
      $app.innerHTML = `<div class="center-load"><div class="avatar" style="width:72px;height:72px">!</div><h1>บัญชีถูกระงับ</h1>
        <p class="muted" style="text-align:center">แอดมินของโรงเรียนปิดบัญชี ${esc(u.email)} ไว้ชั่วคราว ข้อมูลของคุณยังอยู่ครบ<br>ติดต่อแอดมินเพื่อเปิดใช้งาน</p>
        <button class="btn secondary" id="out" style="max-width:320px">ออกจากระบบ</button></div>`;
      $('#out').onclick = async () => { await db.signOut(); go('/login'); };
      return;
    }
    const exams = await db.listExams();
    const cur = exams[0];
    const subjects = [...new Set(exams.map(e => e.subject || ''))].sort((a, b) => (a || '~').localeCompare(b || '~', 'th'));
    if (homeFilter.subject !== null && !subjects.includes(homeFilter.subject)) homeFilter.subject = null;
    const item = e => {
      const badge = e.review ? `<div class="badge b-warn">${e.review}</div>`
        : e.scanned ? `<div class="badge b-ok">${I.check}</div>` : `<div class="badge b-blue">${e.num_questions}</div>`;
      const sub = e.review ? `<span style="color:var(--warn)">${esc(e.class_name ? e.class_name + ' · ' : '')}มี ${e.review} แผ่นรอครูตรวจ</span>`
        : `<span>${esc(e.class_name ? e.class_name + ' · ' : '')}ตรวจแล้ว ${e.scanned} คน${e.avg !== null ? ` · เฉลี่ย ${fmt(e.avg)}` : ''}${hasKey(e) ? '' : ' · ยังไม่มีเฉลย'}</span>`;
      return `<button class="item" data-go="/exam/${e.id}">${badge}<div class="t"><b>${esc(e.name)}</b>${sub}</div>${I.chev}</button>`;
    };
    const drawList = () => {
      const q = homeFilter.q.trim().toLowerCase();
      const shown = exams.filter(e => (homeFilter.subject === null || (e.subject || '') === homeFilter.subject)
        && (!q || [e.subject, e.class_name, e.name].join(' ').toLowerCase().includes(q)));
      const groups = subjects.map(s => [s, shown.filter(e => (e.subject || '') === s)]).filter(([, l]) => l.length);
      $('#list').innerHTML = shown.length ? groups.map(([s, l]) => `
        <div class="col" style="gap:10px"><div class="row between"><h2>${esc(s || 'ไม่ระบุวิชา')}</h2><span class="muted small">${l.length} การสอบ</span></div>
        <div class="list">${l.map(item).join('')}</div></div>`).join('') : '<p class="muted">ไม่พบการสอบที่ค้นหา</p>';
    };
    $app.innerHTML = `
      <div class="row between">
        <div class="col" style="gap:2px"><p class="muted small">สวัสดี ${esc(u.name)}</p><h1>ตรวจข้อสอบ</h1></div>
        <button class="avatar" data-go="/account" aria-label="บัญชีของฉัน">${initial(u.name)}</button>
      </div>
      ${demoBanner()}
      <div class="nav-row">
        <button class="nav-btn" data-go="/classes">${I.book} สมุดคะแนน</button>
        <button class="nav-btn" data-go="/data">${I.box} จัดการข้อมูล</button>
        ${u.role === 'admin' ? `<button class="nav-btn" data-go="/admin">${I.shield} แอดมิน</button>` : ''}
      </div>
      ${cur ? `
      <div class="hero">
        <div class="row between" style="align-items:flex-start">
          <div class="col" style="gap:2px;min-width:0"><span class="small" style="opacity:.9">ล่าสุด</span>
            <b style="font-size:21px">${esc(examLabel(cur))}</b><span class="small" style="opacity:.9">${cur.num_questions} ข้อ</span></div>
          <span class="pill">ตรวจแล้ว ${cur.scanned}</span>
        </div>
        <button class="btn" data-go="${hasKey(cur) ? `/exam/${cur.id}/scan` : `/exam/${cur.id}/key`}">${hasKey(cur) ? I.scan + 'สแกนต่อ' : 'ใส่เฉลยก่อนสแกน'}</button>
      </div>
      ${exams.length > 1 ? `<button class="btn secondary" data-go="/scan">${I.scan} สแกนรวมทุกวิชา (แอปแยกให้เอง)</button>` : ''}
      ${exams.length > 5 ? `<input type="text" id="q" placeholder="ค้นหาวิชา ห้อง หรือชื่อการสอบ" value="${esc(homeFilter.q)}" aria-label="ค้นหา">` : ''}
      ${subjects.length > 1 ? `<div class="chips" id="chips"><button class="chip ${homeFilter.subject === null ? 'on' : ''}" data-all="1">ทั้งหมด</button>${subjects.map(s =>
        `<button class="chip ${homeFilter.subject === s ? 'on' : ''}" data-s="${esc(s)}">${esc(s || 'ไม่ระบุวิชา')}</button>`).join('')}</div>` : ''}
      <div id="list" class="col" style="gap:18px"></div>` : `
      <div class="card" style="align-items:center;text-align:center;padding:28px 20px">
        <div class="avatar" style="width:64px;height:64px">${I.scan}</div>
        <h2>เริ่มจากสร้างการสอบ</h2>
        <p class="muted">ตั้งวิชา จำนวนข้อ ใส่เฉลย พิมพ์กระดาษคำตอบ แล้วสแกนได้เลย</p>
      </div>`}
      <div class="grow"></div>
      <button class="btn ${cur ? 'dashed' : ''}" data-go="/new">${I.plus} สร้างการสอบใหม่</button>`;
    if (!cur) return;
    drawList();
    const chips = $('#chips');
    if (chips) chips.onclick = ev => {
      const b = ev.target.closest('.chip'); if (!b) return;
      homeFilter.subject = b.dataset.all ? null : b.dataset.s;
      chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); drawList();
    };
    const qi = $('#q'); if (qi) qi.oninput = () => { homeFilter.q = qi.value; drawList(); };
  }

  // ------------------------------------------------------------------ สร้าง / แก้ไขการสอบ
  function examFields(st, subjects, classes) {
    return `
      <div class="row" style="align-items:flex-end">
        <label class="f grow">วิชา<input type="text" id="subject" list="dl-subj" value="${esc(st.subject || '')}" placeholder="เช่น คณิตศาสตร์" autocomplete="off"></label>
        <label class="f" style="width:38%">รหัสวิชา<input type="text" id="subject_code" value="${esc(st.subject_code || '')}" placeholder="เช่น ค22101" autocomplete="off"></label>
      </div>
      <datalist id="dl-subj">${subjects.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <div class="row" style="align-items:flex-end">
        <label class="f grow">ห้อง<input type="text" id="class_name" list="dl-class" value="${esc(st.class_name || '')}" placeholder="เช่น ม.2/3 · เว้นว่างได้ถ้าสอบหลายห้อง" autocomplete="off"></label>
        <label class="f" style="width:38%">ภาคเรียน<input type="text" id="term" value="${esc(st.term || '')}" placeholder="เช่น 2/2569" autocomplete="off"></label>
      </div>
      <datalist id="dl-class">${classes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <label class="f">ชื่อการสอบ<input type="text" id="name" value="${esc(st.name || '')}" placeholder="เช่น กลางภาค 1/2569"></label>`;
  }
  const readFields = st => ['subject', 'subject_code', 'class_name', 'term', 'name'].forEach(k => { const el = $('#' + k); if (el) el.oninput = () => (st[k] = el.value); });

  async function viewNewExam() {
    const all = await db.listExams();
    const subjects = [...new Set(all.map(e => e.subject).filter(Boolean))];
    const classes = [...new Set(all.map(e => e.class_name).filter(Boolean))];
    const st = { n: 40, c: 4, s: 1, subject: homeFilter.subject || '', subject_code: '', class_name: '', term: currentTerm(), name: '' };
    const T = await myTeaching(), admin = db.user().role === 'admin';
    let free = !T.length;                         // ไม่มีวิชากำหนดไว้ → กรอกเอง
    if (T.length) { const t = T.find(x => x.subject === st.subject) || T[0]; Object.assign(st, { subject: t.subject, subject_code: t.subject_code, class_name: t.rooms.length === 1 ? t.rooms[0] : '' }); }
    const picker = () => { const t = T.find(x => x.subject === st.subject && x.subject_code === st.subject_code) || T[0];
      return `<label class="f">วิชาที่สอน<select id="tpick">${T.map(x => `<option value="${esc(x.key)}" ${x === t ? 'selected' : ''}>${esc([x.subject_code, x.subject].filter(Boolean).join(' '))}</option>`).join('')}</select></label>
        <div class="row" style="align-items:flex-end">
          <label class="f grow">ห้อง<select id="troom">${t.rooms.length > 1 ? `<option value="" ${!st.class_name ? 'selected' : ''}>ทุกห้องที่สอน (${t.rooms.length} ห้อง)</option>` : ''}${t.rooms.map(c => `<option ${c === st.class_name ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
          <label class="f" style="width:38%">ภาคเรียน<input type="text" id="term" value="${esc(st.term || '')}" placeholder="เช่น 2/2569" autocomplete="off"></label></div>
        <label class="f">ชื่อการสอบ<input type="text" id="name" value="${esc(st.name || '')}" placeholder="เช่น กลางภาค 1/2569"></label>
        <p class="muted small" style="margin:0">วิชาและห้องกำหนดโดยแอดมิน${admin ? ' · <a href="#" id="tfree">กรอกเอง</a>' : ' · ถ้าไม่มีวิชาที่ต้องการ ติดต่อแอดมิน'}</p>`; };
    const draw = () => {
      $app.innerHTML = `${topbar('สร้างการสอบใหม่', '/home', undefined, I.close)}
        ${free ? examFields(st, subjects, classes) : picker()}
        <div class="col"><b style="font-size:15px">จำนวนข้อ (สูงสุด 100)</b>
          <div class="stepper"><button data-d="-5" aria-label="ลด 5 ข้อ">−</button><b>${st.n} <span class="muted small">ข้อ</span></b><button data-d="5" aria-label="เพิ่ม 5 ข้อ">+</button></div>
          <input type="number" id="n" min="1" max="100" value="${st.n}" aria-label="จำนวนข้อ"></div>
        <div class="col"><b style="font-size:15px">ตัวเลือกต่อข้อ</b>
          <div class="seg" id="c">${[4, 5].map(v => `<button data-v="${v}" class="${st.c === v ? 'on' : ''}">${v} ตัว (${THAI.slice(0, v).split('').join(' ')})</button>`).join('')}</div></div>
        <div class="col"><b style="font-size:15px">ข้อสอบมีกี่ชุด</b>
          <div class="seg" id="s">${[1, 2, 3, 4].map(v => `<button data-v="${v}" class="${st.s === v ? 'on' : ''}">${v === 1 ? 'ชุดเดียว' : v + ' ชุด'}</button>`).join('')}</div></div>
        <p class="muted small">สร้างแล้วเปลี่ยนจำนวนข้อ/ตัวเลือกไม่ได้ เพราะกระดาษคำตอบจะพิมพ์ตามนี้ (วิชา ห้อง ชื่อ แก้ได้ภายหลัง)</p>
        <div id="err" class="err hidden"></div>
        <div class="grow"></div>
        <button class="btn" id="ok">ถัดไป: ใส่เฉลย</button>`;
      readFields(st);
      if (!free) {
        $('#tpick').onchange = () => { const t = T.find(x => x.key === $('#tpick').value); Object.assign(st, { subject: t.subject, subject_code: t.subject_code, class_name: t.rooms.length === 1 ? t.rooms[0] : '' }); draw(); };
        $('#troom').onchange = () => { st.class_name = $('#troom').value; };
        const tf = $('#tfree'); if (tf) tf.onclick = ev => { ev.preventDefault(); free = true; draw(); };
      }
      $app.querySelectorAll('[data-d]').forEach(b => (b.onclick = () => { st.n = Math.min(100, Math.max(5, st.n + +b.dataset.d)); draw(); }));
      $('#n').onchange = e => { st.n = Math.min(100, Math.max(1, Math.round(+e.target.value || 1))); draw(); };
      $('#c').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.c = +b.dataset.v; draw(); } };
      $('#s').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.s = +b.dataset.v; draw(); } };
      $('#ok').onclick = async () => {
        const fail = m => { const er = $('#err'); er.textContent = m; er.classList.remove('hidden'); };
        const subject = st.subject.trim(), name = st.name.trim();
        if (!subject) return fail('ใส่ชื่อวิชาก่อน');
        if (!name) return fail('ตั้งชื่อการสอบก่อน');
        const bad = teachCheck(T, { subject, subject_code: st.subject_code.trim(), class_name: st.class_name.trim() }); if (bad) return fail(bad);
        $('#ok').disabled = true;
        try {
          const e = await db.createExam({ subject, subject_code: st.subject_code.trim(), class_name: st.class_name.trim(), term: st.term.trim(), name, num_questions: st.n,
            num_choices: st.c, num_sets: st.s, answer_key: {}, dropped: [] });
          go(`/exam/${e.id}/key`);
        } catch (err) { toast(err.message); $('#ok').disabled = false; }
      };
    };
    draw();
  }

  async function editExamInfo(e) {
    const all = await db.listExams();
    const subjects = [...new Set(all.map(x => x.subject).filter(Boolean))];
    const classes = [...new Set(all.map(x => x.class_name).filter(Boolean))];
    const st = { subject: e.subject || '', subject_code: e.subject_code || '', class_name: e.class_name || '', term: e.term || '', name: e.name };
    const v = await modal(`<h2>แก้ไขข้อมูลการสอบ</h2>
      <label class="f">วิชา<input type="text" id="m-subject" list="m-dl1" value="${esc(st.subject)}"></label>
      <datalist id="m-dl1">${subjects.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <label class="f">รหัสวิชา<input type="text" id="m-code" value="${esc(st.subject_code)}"></label>
      <label class="f">ห้อง<input type="text" id="m-class" list="m-dl2" value="${esc(st.class_name)}"></label>
      <datalist id="m-dl2">${classes.map(s => `<option value="${esc(s)}">`).join('')}</datalist>
      <label class="f">ภาคเรียน<input type="text" id="m-term" value="${esc(st.term)}" placeholder="เช่น 2/2569"></label>
      <label class="f">ชื่อการสอบ<input type="text" id="m-name" value="${esc(st.name)}"></label>
      <button class="btn" id="m-ok">บันทึก</button><button class="btn secondary" data-v="">ยกเลิก</button>`,
      (m, done) => (m.querySelector('#m-ok').onclick = () => done(JSON.stringify({
        subject: m.querySelector('#m-subject').value.trim(), subject_code: m.querySelector('#m-code').value.trim(), class_name: m.querySelector('#m-class').value.trim(), term: m.querySelector('#m-term').value.trim(),
        name: m.querySelector('#m-name').value.trim() }))));
    if (!v) return false;
    const p = JSON.parse(v);
    if (!p.subject || !p.name) { toast('ต้องมีวิชาและชื่อการสอบ'); return false; }
    const bad = teachCheck(await myTeaching(), p); if (bad) { toast(bad, 4000); return false; }
    await db.updateExam(e.id, p); toast('บันทึกแล้ว'); return true;
  }

  // ------------------------------------------------------------------ รายละเอียดการสอบ
  /* นักเรียนในทะเบียนของห้องนี้ที่ยังไม่มีผลตรวจ */
  function missingLine(room, list) {
    if (!room) return '';
    const have = new Set(list.map(s => sidKey(s.student_id)));
    const miss = [...ROSTER.values()].filter(x => normRoom(x.class_name) === room && !have.has(sidKey(x.student_id)))
      .sort((a, b) => bySeat(a.student_id, b.student_id));
    if (!miss.length) return '';
    return `<details class="missing"><summary class="small">ยังไม่ได้สแกน ${miss.length} คน (ตามทะเบียน ${esc(room)})</summary>
      <p class="small muted">${miss.map(x => esc((x.number != null ? x.number + '. ' : '') + (x.name || x.student_id))).join(' · ')}</p></details>`;
  }
  /* จัดกลุ่มผลตรวจตามห้อง → [[ห้อง, [subs]], ...] เรียงตามชื่อห้อง */
  function byRoom(subs, e) {
    const m = new Map();
    subs.forEach(s => { const k = roomOf(s, e); if (!m.has(k)) m.set(k, []); m.get(k).push(s); });
    return [...m.entries()].sort((a, b) => (a[0] || '\uffff').localeCompare(b[0] || '\uffff', 'th', { numeric: true }))
      .map(([k, l]) => [k, l.sort((a, b) => bySeat(a.student_id, b.student_id))]);
  }
  async function viewExam(id) {
    document.body.classList.add('wide');
    const [e, subs] = await Promise.all([db.getExam(id), db.listSubs(id)]);
    const review = subs.filter(s => s.needs_review).length;
    const pencil = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    $app.innerHTML = `${topbar(e.subject || e.name, '/home', `<button class="icon-btn" id="edit" aria-label="แก้ไขข้อมูลการสอบ">${pencil}</button>`)}
      <div class="hero">
        <div class="row between" style="align-items:flex-start">
          <div class="col" style="gap:2px;min-width:0"><b style="font-size:20px">${esc(e.name)}</b>
            <span class="small" style="opacity:.9">${esc(e.subject_code ? e.subject_code + ' · ' : '')}${esc(e.class_name ? e.class_name + ' · ' : '')}${esc(e.term ? 'ภาคเรียน ' + e.term + ' · ' : '')}${e.num_questions} ข้อ · ${e.num_choices} ตัวเลือก${e.num_sets > 1 ? ` · ${e.num_sets} ชุด` : ''}</span></div>
          <span class="pill">ตรวจแล้ว ${subs.length}</span></div>
        ${hasKey(e) ? `<button class="btn" data-go="/exam/${e.id}/scan">${I.scan} สแกนกระดาษคำตอบ</button>`
          : `<button class="btn" data-go="/exam/${e.id}/key">ใส่เฉลยก่อนสแกน</button>`}
      </div>
      ${review ? `<div class="review-banner"><div class="q">?</div><div class="col" style="gap:0"><b>มี ${review} แผ่นรอครูตรวจ</b><span class="small">แตะชื่อที่มีป้ายสีส้มด้านล่าง</span></div></div>` : ''}
      <div class="stats">
        <button class="stat" data-go="/exam/${e.id}/key" style="text-align:left"><span class="muted small">เฉลย</span><b style="font-size:17px;color:${hasKey(e) ? 'var(--ok)' : 'var(--warn)'}">${hasKey(e) ? 'ใส่แล้ว' : 'ยังไม่ใส่'}</b></button>
        <button class="stat" data-go="/exam/${e.id}/sheet" style="text-align:left"><span class="muted small">กระดาษคำตอบ</span><b style="font-size:17px">พิมพ์</b></button>
        <button class="stat" data-go="/exam/${e.id}/summary" style="text-align:left" ${subs.length ? '' : 'disabled'}><span class="muted small">ผลสรุป</span><b style="font-size:17px">ดู/ส่งออก</b></button>
      </div>
      <p class="muted small">รหัสการสอบบนกระดาษ: <b>${sheetCode(e)}</b> — แอปใช้รหัสนี้แยกว่ากระดาษเป็นของการสอบไหน</p>
      <h2>นักเรียน (${subs.length})</h2>
      ${subs.length ? byRoom(subs, e).map(([room, list], _, all) => `
        ${all.length > 1 ? `<div class="row between room-head"><b>${esc(room || 'ไม่ระบุห้อง')}</b><span class="muted small">${list.length} คน · เฉลี่ย ${fmt(list.reduce((a, s) => a + +s.score, 0) / list.length)}</span></div>` : ''}
        <div class="list">${list.map(s => `
        <button class="item" data-go="/sub/${s.id}">
          <div class="badge ${s.needs_review ? 'b-warn' : 'b-ok'}">${s.needs_review ? '?' : fmt(s.score)}</div>
          <div class="t"><b>${numOf(s.student_id) != null ? numOf(s.student_id) + '. ' : ''}${esc(nameOf(s.student_id) || s.student_id)}</b><span>${nameOf(s.student_id) ? 'รหัส ' + esc(s.student_id) + ' · ' : ''}${fmt(s.score)}/${fmt(s.max_score)} · ชุด ${esc(s.exam_set)}${all.length > 1 || !s.room ? '' : ' · ' + esc(s.room)}${s.needs_review ? ' · รอตรวจ' : ''}${(s.flags || []).some(f => f.includes('ห้อง')) ? ' · <span class="warn-txt">ตรวจห้อง</span>' : ''}</span></div>${I.chev}
        </button>`).join('')}</div>${missingLine(room, list)}`).join('') : '<p class="muted">ยังไม่ได้สแกน</p>'}
      <div class="grow"></div>
      <button class="link" id="del" style="color:var(--bad)">ย้ายการสอบนี้ไปถังขยะ</button>`;
    $('#edit').onclick = async () => { if (await editExamInfo(e)) render(); };
    $('#del').onclick = async () => {
      if (await confirmBox('ย้ายการสอบไปถังขยะ?', `"${examLabel(e)}" และผลตรวจ ${subs.length} คน กู้คืนได้ภายใน 30 วันที่หน้า "จัดการข้อมูล"`, 'ย้ายไปถังขยะ', true)) {
        await db.trashExam(e.id); toast('ย้ายไปถังขยะแล้ว'); go('/home');
      }
    };
  }

  // ------------------------------------------------------------------ เฉลย
  async function viewKey(id) {
    const e = await db.getExam(id);
    const names = setNames(e), n = e.num_questions, nc = e.num_choices;
    const key = {}; names.forEach(s => (key[s] = (e.answer_key[s] || Array(n).fill(null)).map(a => (a ? [...a] : []))));
    let cur = names[0], dropped = (e.dropped || []).join(', ');
    const filled = s => key[s].filter(a => a.length).length;

    const draw = () => {
      $app.innerHTML = `${topbar('เฉลย · ' + examLabel(e), `/exam/${e.id}`)}
        ${names.length > 1 ? `<div class="seg" id="sets">${names.map(s => `<button data-v="${s}" class="${s === cur ? 'on' : ''}">ชุด ${s} (${filled(s)}/${n})</button>`).join('')}</div>` : ''}
        <div class="card" style="gap:10px">
          <div class="row between"><b>แตะคำตอบที่ถูกของแต่ละข้อ</b><span class="muted small">${filled(cur)}/${n}</span></div>
          <p class="muted small">ข้อที่ถูกได้หลายตัวเลือก: แตะเพิ่มอีกตัว · แตะซ้ำเพื่อยกเลิก</p>
          <div class="col" id="rows" style="gap:8px">${key[cur].map((a, q) => `
            <div class="key-row" data-q="${q}"><span class="n">${q + 1}</span>
              ${Array.from({ length: nc }, (_, c) => `<button data-c="${c}" class="${a.includes(c) ? 'on' : ''}" aria-label="ข้อ ${q + 1} ตัวเลือก ${THAI[c]}">${THAI[c]}</button>`).join('')}
            </div>`).join('')}</div>
        </div>
        <details class="card"><summary><b>ทางลัด: วางเฉลยเป็นข้อความ / สแกนกระดาษเฉลย</b></summary>
          <label class="f">วางเฉลย เช่น กขคงกข... หรือ ABCD... (ข้อที่ถูกหลายตัวใช้ / เช่น ก/ค)
            <textarea id="paste" placeholder="กขคงกขคง..."></textarea></label>
          <button class="btn secondary" id="apply">ใช้ข้อความนี้</button>
          <label class="btn secondary" style="cursor:pointer">${I.photo} สแกนกระดาษเฉลย (ฝนเฉลยลงกระดาษคำตอบ)
            <input type="file" id="keyimg" accept="image/*" capture="environment" class="hidden"></label>
        </details>
        <label class="f">ข้อที่ให้คะแนนฟรีทุกคน (ถ้ามี) <input type="text" id="dropped" value="${esc(dropped)}" placeholder="เช่น 5, 12"></label>
        <div id="err" class="err hidden"></div>
        <button class="btn" id="save">บันทึกเฉลย</button>`;
      const sets = $('#sets'); if (sets) sets.onclick = ev => { const b = ev.target.closest('[data-v]'); if (b) { cur = b.dataset.v; draw(); } };
      $('#rows').onclick = ev => {
        const b = ev.target.closest('[data-c]'); if (!b) return;
        const q = +b.closest('[data-q]').dataset.q, c = +b.dataset.c, a = key[cur][q];
        const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); else a.push(c);
        b.classList.toggle('on', a.includes(c));
        const cnt = $app.querySelector('.card .muted.small'); if (cnt) cnt.textContent = `${filled(cur)}/${n}`;
        if (i < 0 && a.length === 1) {   // เลื่อนไปข้อถัดไปอัตโนมัติ
          const next = $app.querySelector(`[data-q="${q + 1}"]`); if (next) next.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      };
      $('#dropped').oninput = ev => (dropped = ev.target.value);
      $('#apply').onclick = () => {
        try {
          const parsed = G.parseKey($('#paste').value, nc);
          if (parsed.length !== n) throw new Error(`ได้ ${parsed.length} ข้อ แต่การสอบมี ${n} ข้อ`);
          key[cur] = parsed; draw(); toast('ใส่เฉลยชุด ' + cur + ' แล้ว');
        } catch (err) { showErr(err.message); }
      };
      $('#keyimg').onchange = async ev => {
        const f = ev.target.files[0]; if (!f) return;
        toast('กำลังอ่านกระดาษเฉลย…', 8000);
        try {
          const O = await loadCV(), r = await readImageFile(O, f, e);
          const bad = r.answers.map((a, q) => (a.status === 'ok' ? 0 : q + 1)).filter(Boolean);
          if (bad.length) throw new Error('อ่านไม่ชัดในข้อ ' + bad.join(', ') + ' — ฝนให้ชัดแล้วถ่ายใหม่');
          key[cur] = r.answers.map(a => [a.choice]); draw(); toast('อ่านเฉลยชุด ' + cur + ' ครบแล้ว ตรวจดูแล้วกดบันทึก');
        } catch (err) { showErr(err.message); }
      };
      $('#save').onclick = save;
    };
    const showErr = m => { const er = $('#err'); er.textContent = m; er.classList.remove('hidden'); er.scrollIntoView({ block: 'center' }); };

    async function save() {
      const answer_key = {};
      for (const s of names) {
        const done = filled(s);
        if (done === 0) continue;
        if (done < n) return showErr(`ชุด ${s} ยังใส่ไม่ครบ (${done}/${n}) — ข้อที่ยังว่าง: ${key[s].map((a, q) => (a.length ? 0 : q + 1)).filter(Boolean).slice(0, 10).join(', ')}`);
        answer_key[s] = key[s].map(a => [...a].sort());
      }
      if (!Object.keys(answer_key).length) return showErr('ยังไม่ได้ใส่เฉลย');
      const d = dropped.split(/[\s,]+/).filter(Boolean).map(Number);
      if (d.some(x => !Number.isInteger(x) || x < 1 || x > n)) return showErr('เลขข้อที่ให้คะแนนฟรีไม่ถูกต้อง');
      $('#save').disabled = true;
      const upd = await db.updateExam(e.id, { answer_key, dropped: [...new Set(d)].sort((a, b) => a - b) });
      const subs = await db.listSubs(e.id);              // คิดคะแนนทุกคนใหม่
      for (const s of subs) await db.updateSub(s.id, gradeFields(upd, s.read, s.overrides, s.student_id));
      toast(subs.length ? `บันทึกแล้ว · คิดคะแนนใหม่ ${subs.length} คน` : 'บันทึกเฉลยแล้ว');
      go(`/exam/${e.id}`);
    }
    draw();
  }

  // ------------------------------------------------------------------ กระดาษคำตอบ
  // ---- กระดาษคำตอบ: ฐาน OMR จาก OpenCV + หัวกระดาษภาษาไทย/ตราโรงเรียนวาดด้วย canvas
  const FONT_TH = "'IBM Plex Sans Thai', 'Sarabun', 'Noto Sans Thai', sans-serif";
  async function shrinkLogo(f) {
    const im = await loadImg(URL.createObjectURL(f));
    const k = Math.min(1, 320 / Math.max(im.width, im.height));
    const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(im.src);
    let data = c.toDataURL('image/png');
    if (data.length > 350000) data = c.toDataURL('image/jpeg', 0.85);
    return data;
  }
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const SHEET_GREEN = [24, 128, 70];   // สีเขียวกระดาษคำตอบ (#188046)
  /* วาดข้อความบน canvas โดยคำนวณกึ่งกลาง/ชิดขวาเอง — Safari บน iPhone ไม่สนค่า textAlign ในบางกรณี
     (ข้อความเลยไปเริ่มที่จุดกึ่งกลาง/ขอบขวาแทน) */
  function textW(g, s) {
    let w = g.measureText(s).width;
    if (w > 0 || !s) return w;
    const size = parseFloat((g.font.match(/(\d+(?:\.\d+)?)px/) || [])[1]) || 20;   // สำรอง: วัดจากพิกเซลจริง
    const c = document.createElement('canvas'); c.width = Math.ceil(size * (s.length + 2)); c.height = Math.ceil(size * 2);
    const x = c.getContext('2d'); x.font = g.font; x.textAlign = 'left'; x.fillText(s, 0, size * 1.4);
    const d = x.getImageData(0, 0, c.width, c.height).data; let mx = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) mx = Math.max(mx, ((i - 3) / 4) % c.width);
    return mx + 1;
  }
  function drawText(g, s, x, y, align = 'left') {
    s = String(s ?? ''); g.textAlign = 'left'; g.direction = 'ltr';
    const w = align === 'left' ? 0 : textW(g, s);
    g.fillText(s, align === 'center' ? x - w / 2 : align === 'right' ? x - w : x, y);
  }
  async function composeSheet(O, e, profile, theme = 'green') {
    const L = O.SheetLayout.auto(e.num_questions, e.num_choices, e.num_sets);
    const mat = O.renderSheet(L, '', sheetCode(e), { plain: true });
    const cvs = document.createElement('canvas'); window.cv.imshow(cvs, mat); mat.delete();
    const ink = theme === 'green' ? `rgb(${SHEET_GREEN.join(',')})` : '#000';
    if (theme === 'green') {           // ย้อมเส้น/วง/ตัวเลขเป็นสีเขียว ยกเว้นมุมดำ แถบทิศ และแถบรหัส
      const mk = O.renderSheet(L, '', sheetCode(e), { marksOnly: true }), keep = mk.data;
      const ctx0 = cvs.getContext('2d'), id = ctx0.getImageData(0, 0, cvs.width, cvs.height), px = id.data;
      for (let i = 0, j = 0; j < keep.length; i += 4, j++) {
        if (keep[j] < 128) continue;
        const t = (255 - px[i]) / 255;
        if (t <= 0) continue;
        px[i] = 255 - (255 - SHEET_GREEN[0]) * t; px[i + 1] = 255 - (255 - SHEET_GREEN[1]) * t; px[i + 2] = 255 - (255 - SHEET_GREEN[2]) * t;
      }
      ctx0.putImageData(id, 0, 0); mk.delete();
    }
    try { await Promise.all([document.fonts.load(`700 48px ${FONT_TH}`), document.fonts.load(`400 26px ${FONT_TH}`)]); } catch (err) { /* ใช้ฟอนต์สำรอง */ }
    const g = cvs.getContext('2d'), r = L.bubbleRadius;
    g.fillStyle = ink; g.strokeStyle = ink; g.textBaseline = 'alphabetic';
    const t = (s, x, y, size, bold, align = 'left') => { g.font = `${bold ? 700 : 400} ${size}px ${FONT_TH}`; drawText(g, s, x, y, align); };
    const line = (x1, x2, y) => { g.lineWidth = 1.5; g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); };
    const fieldAt = {};
    const field = (label, value, x, xEnd, y, size = 26) => {
      t(label, x, y, size, true);
      g.font = `700 ${size}px ${FONT_TH}`; const lx = x + textW(g, label) + 10;
      fieldAt[label] = [lx + 8, y - 2, xEnd - lx - 14];
      line(lx, xEnd, y + 6);
      if (value) t(value, lx + 8, y - 2, size, false);
    };
    // แถวบน (y 36-170): ตรา + ชื่อกระดาษ + ชื่อโรงเรียน / วิชา + รหัสวิชา
    //   ตราห่างมุมดำซ้ายบน ≥ 25px และชื่อกระดาษจบก่อนแถบดำกลาง (x 490) ไม่ให้กวนการหากระดาษ
    let tx = 120;
    profile = { ...(profile || {}), logo: schoolLogo(), school: schoolName() };
    if (profile && profile.logo) {
      try { const im = await loadImg(profile.logo); const S = 84, s = S / Math.max(im.width, im.height);
        g.drawImage(im, 118 + (S - im.width * s) / 2, 34 + (S - im.height * s) / 2, im.width * s, im.height * s); tx = 214; } catch (err) { /* ข้ามตรา */ }
    }
    const fit = (str, bold, size, maxW) => { g.font = `${bold ? 700 : 400} ${size}px ${FONT_TH}`;
      while (size > 14 && textW(g, str) > maxW) { size -= 1; g.font = `${bold ? 700 : 400} ${size}px ${FONT_TH}`; } return size; };
    t('กระดาษคำตอบ', tx, 104, fit('กระดาษคำตอบ', true, 44, 470 - tx), true);       // จบก่อนแถบดำ (x 490)
    if (profile && profile.school) {     // ชื่อโรงเรียน: อยู่ในกรอบ x 775–1120 เท่านั้น (ห่างแถบดำและมุมดำขวาบน) ยาวเกินขึ้น 2 บรรทัด
      const X0 = 775, X1 = 1120, W = X1 - X0, name = profile.school.trim();
      g.save(); g.beginPath(); g.rect(X0, 40, W, 90); g.clip();
      if (fit(name, false, 26, W) >= 18) t(name, X1, 104, fit(name, false, 26, W), false, 'right');
      else {
        const words = name.split(/\s+/); let a = name.slice(0, Math.ceil(name.length / 2)), b = name.slice(Math.ceil(name.length / 2));
        g.font = `400 22px ${FONT_TH}`; let best = Infinity;
        for (let k = 1; k < words.length; k++) {           // แบ่ง 2 บรรทัดตรงช่องว่างที่ทำให้บรรทัดยาวสุดสั้นที่สุด
          const x = words.slice(0, k).join(' '), y = words.slice(k).join(' '), m = Math.max(textW(g, x), textW(g, y));
          if (m < best) { best = m; a = x; b = y; }
        }
        const sz = Math.max(12, Math.min(fit(a, false, 22, W), fit(b, false, 22, W)));
        const cut = str => { g.font = `400 ${sz}px ${FONT_TH}`; while (str.length > 1 && textW(g, str) > W) str = str.slice(0, -2) + '…'; return str; };
        a = cut(a); b = cut(b);
        t(a, X1, 92, sz, false, 'right'); t(b, X1, 92 + sz + 4, sz, false, 'right');
      }
      g.restore();
    }
    field('วิชา', e.subject || '', tx, 820, 158, 26);
    field('รหัสวิชา', e.subject_code || '', 840, 1140, 158, 26);
    // รหัสนักเรียน: ป้าย + ช่องเขียนตัวเลขหลักละช่อง เหนือวงฝน
    const idb = L.idBubbles;
    if (idb.length) {
      t(L.rooms ? 'รหัสนักเรียน' : 'รหัสนักเรียน (เขียนแล้วฝน)', idb[0][0][0] - r, 192, 21, true);
      g.lineWidth = 2;
      idb.forEach(col => { const x = col[0][0]; g.strokeRect(x - 18, 202, 36, 36); });
    }
    if (L.rooms) {                    // ชั้น (ม.1-6) + ห้อง 2 หลัก
      const rb = L.roomBubbles;
      t('ชั้น ม.', rb[0][0][0], 192, 21, true, 'center');
      t('/', (rb[0][0][0] + rb[1][0][0]) / 2, 232, 30, true, 'center');      // ม.[ ] / [ ][ ]
      t('ห้อง', (rb[1][0][0] + rb[2][0][0]) / 2, 192, 21, true, 'center');
      g.lineWidth = 2; rb.forEach(col => g.strokeRect(col[0][0] - 18, 202, 36, 36));
    }
    if (L.examSets.length) { t('ชุด', L.setBubbles[0][0], 192, 21, true, 'center'); g.lineWidth = 2; g.strokeRect(L.setBubbles[0][0] - 18, 202, 36, 36); }
    const qb = L.questionBubbles;
    for (let col = 0; col < L.numColumns; col++) {
      const first = col * L.questionsPerColumn; if (first >= L.numQuestions) break;
      for (let c = 0; c < L.numChoices; c++) t(THAI[c], qb[first][c][0], qb[first][c][1] - 24, 24, true, 'center');
    }
    // ช่องเขียน: ชื่อ เลขที่ ชั้น + คำแนะนำ
    const X0 = 640, X1 = 1140;
    field('ชื่อ-สกุล', '', X0, X1, 395);
    field('เลขที่', '', X0, 860, 465); field('ชั้น', '', 885, X1, 465);
    g.lineWidth = 1.5; g.strokeRect(X0, 500, X1 - X0, 150);
    t('คำแนะนำ', X0 + 16, 530, 22, true);
    ['• ใช้ดินสอ 2B ฝนให้เต็มวงและเข้ม', '• ฝนรหัสนักเรียนให้ครบทุกหลัก',
      ...(L.rooms ? ['• ห้องหลักเดียวให้เติม 0 ข้างหน้า เช่น ม.2/1 → 2 / 01'] : []),
      '• ถ้าจะแก้ ให้ลบให้สะอาด ห้ามขีดฆ่า'].forEach((s, i, a) => t(s, X0 + 16, 560 + i * (a.length > 3 ? 26 : 28), 20, false));
    // เว้นขอบขาวรอบมุมดำ 4 มุมและแถบบอกทิศ แล้ววาดทับใหม่ — ข้อความ/ตราจะไม่มีทางติดเครื่องหมายที่ใช้หากระดาษ
    const ms = L.markerSize, q = 14;
    g.fillStyle = '#fff';
    L.markerCenters.forEach(([cx, cy]) => g.fillRect(cx - ms / 2 - q, cy - ms / 2 - q, ms + 2 * q, ms + 2 * q));
    const [bx, by, bw, bh] = L.orientationBar; g.fillRect(bx - q, by - q, bw + 2 * q, bh + 2 * q);
    g.fillStyle = '#000';
    L.markerCenters.forEach(([cx, cy]) => g.fillRect(cx - ms / 2, cy - ms / 2, ms + 1, ms + 1));
    g.fillRect(bx, by, bw + 1, bh + 1);
    cvs._fieldAt = fieldAt; cvs._layout = L;
    return cvs;
  }

  let sheetMode = (() => { try { return localStorage.getItem('omr_sheet_mode') || 'a5x2'; } catch (e) { return 'a5x2'; } })();
  let sheetTheme = (() => { try { return localStorage.getItem('omr_sheet_theme') || 'green'; } catch (e) { return 'green'; } })();
  /* กระดาษคำตอบรายคน: เขียนชื่อ/เลขที่/ชั้น/รหัส และฝนวงรหัส + ชั้น/ห้องให้ (สีดำเข้มเสมอ ให้กล้องอ่านแน่นอน) */
  function personalizeSheet(base, x) {
    const L = base._layout, F = base._fieldAt, r = L.bubbleRadius;
    const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
    const g = c.getContext('2d'); g.drawImage(base, 0, 0); g.textBaseline = 'alphabetic';
    const txt = (s, px, py, size, align = 'left', maxW = 0) => {
      let sz = size; g.font = `400 ${sz}px ${FONT_TH}`;
      while (maxW && sz > 14 && textW(g, s) > maxW) { sz--; g.font = `400 ${sz}px ${FONT_TH}`; }
      g.fillStyle = '#111'; drawText(g, s, px, py, align);
    };
    const dot = ([cx, cy]) => { g.fillStyle = '#000'; g.beginPath(); g.arc(cx, cy, r - 1, 0, Math.PI * 2); g.fill(); };
    let sid = String(x.student_id || '').replace(/\D/g, '');
    const idOk = sid.length > 0 && sid.length <= L.idDigits;
    if (idOk) sid = sid.padStart(L.idDigits, '0');
    if (idOk) L.idBubbles.forEach((col, d) => { dot(col[+sid[d]]); txt(sid[d], col[0][0], 231, 26, 'center'); });
    const m = normRoom(x.class_name).match(/^ม\.([1-6])\/(\d{1,2})$/);
    if (L.rooms && m && +m[2] > 0) {
      const rb = L.roomBubbles, rm = String(+m[2]).padStart(2, '0');
      dot(rb[0][+m[1] - 1]); dot(rb[1][+rm[0]]); dot(rb[2][+rm[1]]);
      txt(m[1], rb[0][0][0], 231, 26, 'center'); txt(rm[0], rb[1][0][0], 231, 26, 'center'); txt(rm[1], rb[2][0][0], 231, 26, 'center');
    }
    if (F['ชื่อ-สกุล']) txt(x.name || '', ...F['ชื่อ-สกุล'].slice(0, 2), 28, 'left', F['ชื่อ-สกุล'][2]);
    if (F['เลขที่'] && x.number != null) txt(String(x.number), ...F['เลขที่'].slice(0, 2), 28);
    if (F['ชั้น'] && x.class_name) txt(normRoom(x.class_name), ...F['ชั้น'].slice(0, 2), 28);
    return { canvas: c, idOk };
  }
  async function viewSheet(id) {
    const e = await db.getExam(id);
    $app.innerHTML = `${topbar('กระดาษคำตอบ', `/exam/${e.id}`)}${loading('กำลังสร้างกระดาษคำตอบ… (ครั้งแรกใช้เวลาสักครู่)')}`;
    const O = await loadCV();
    const sheet = await composeSheet(O, e, db.user(), sheetTheme);
    const url = sheet.toDataURL('image/png');
    // ภาพ A4 แนวนอน 300dpi ที่มี 2 ชุด (ไว้ดาวน์โหลด/ส่งร้านพิมพ์)
    const two = document.createElement('canvas'); two.width = 3508; two.height = 2480;
    const g2 = two.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, two.width, two.height);
    const w = Math.round(1240 * 2480 / 1754);
    g2.drawImage(sheet, 0, 0, w, 2480); g2.drawImage(sheet, two.width - w, 0, w, 2480);
    g2.setLineDash([24, 18]); g2.strokeStyle = '#9CA3AF'; g2.lineWidth = 3;
    g2.beginPath(); g2.moveTo(two.width / 2, 0); g2.lineTo(two.width / 2, two.height); g2.stroke();
    const url2 = two.toDataURL('image/png');
    // 2 ชุดหมุนเป็นแนวตั้ง → พิมพ์ได้แม้เบราว์เซอร์ไม่ยอมตั้งกระดาษแนวนอน
    let rotUrl = null;
    const rot2 = () => { if (rotUrl) return rotUrl; const r = document.createElement('canvas'); r.width = two.height; r.height = two.width;
      const gr = r.getContext('2d'); gr.translate(r.width, 0); gr.rotate(Math.PI / 2); gr.drawImage(two, 0, 0); rotUrl = r.toDataURL('image/png'); return rotUrl; };
    let rooms = [...new Set([...ROSTER.values()].map(x => normRoom(x.class_name)))].sort((a, b) => (a || '\uffff').localeCompare(b || '\uffff', 'th', { numeric: true }));
    const T = db.user().role === 'admin' ? [] : await myTeaching(), tt = T.length ? teachOf(T, e) : null;
    if (T.length) rooms = rooms.filter(c => tt && tt.rooms.includes(c));     // ครูพิมพ์ได้เฉพาะห้องที่สอนวิชานี้
    let pickRoom = rooms.includes(normRoom(e.class_name)) ? normRoom(e.class_name) : rooms[0];
    const draw = () => {
      const a5 = sheetMode === 'a5x2';
      $app.innerHTML = `${topbar('กระดาษคำตอบ', `/exam/${e.id}`)}
        <p class="muted small">${esc(examLabel(e))} · ${e.num_questions} ข้อ · รหัสการสอบ ${sheetCode(e)}</p>
        ${schoolLogo() && schoolName() ? '' : `<div class="demo-banner">ยังไม่ได้ตั้ง${schoolName() ? '' : 'ชื่อ'}${!schoolName() && !schoolLogo() ? '/' : ''}${schoolLogo() ? '' : 'ตรา'}โรงเรียน — ${db.user().role === 'admin' ? '<a href="#/admin"><b>ตั้งที่หน้าแอดมิน</b></a>' : 'ให้แอดมินตั้งที่หน้าแอดมิน'}</div>`}
        <div class="seg" id="mode"><button data-v="a5x2" class="${a5 ? 'on' : ''}">A4 ได้ 2 ชุด (ตัดครึ่ง)</button><button data-v="a4" class="${a5 ? '' : 'on'}">A4 ชุดเดียว</button></div>
        <div class="seg" id="theme"><button data-v="green" class="${sheetTheme === 'green' ? 'on' : ''}">สีเขียว</button><button data-v="bw" class="${sheetTheme === 'bw' ? 'on' : ''}">ขาวดำ</button></div>
        <div id="print-area" class="${a5 ? 'two-up' : 'one-up'}">${a5
          ? `<img src="${url}" alt="กระดาษคำตอบชุดที่ 1"><img src="${url}" alt="กระดาษคำตอบชุดที่ 2">`
          : `<img src="${url}" alt="กระดาษคำตอบ">`}</div>
        <div class="info">${a5
          ? (sheetTheme === 'green' ? 'แบบสีเขียวต้องพิมพ์ด้วยเครื่องพิมพ์สี (สี่เหลี่ยมดำ 4 มุมต้องเป็นสีดำเข้ม) · ' : '') + 'ตั้งเครื่องพิมพ์: กระดาษ <b>A4 แนวนอน</b> · ขนาด <b>100% / Actual size</b> (ห้ามเลือก Fit to page) · พิมพ์แล้วตัดตามเส้นประตรงกลาง <b>ต้องตัดแยกก่อนสแกน</b>'
          : (sheetTheme === 'green' ? 'แบบสีเขียวต้องพิมพ์ด้วยเครื่องพิมพ์สี · ' : '') + 'ตั้งเครื่องพิมพ์: กระดาษ <b>A4 แนวตั้ง</b> · ขนาด <b>100% / Actual size</b>'}
          <br>ชื่อและตราโรงเรียนตั้งโดยแอดมิน (หน้าแอดมิน → ตั้งค่ากลางของโรงเรียน)</div>
        <button class="btn" id="pdf">${I.down} ดาวน์โหลด PDF สำหรับพิมพ์ (แนะนำ)</button>
        <div class="row wrap"><button class="btn secondary" id="print" style="flex:1">พิมพ์จากหน้านี้</button>
        <button class="btn secondary" id="png" style="flex:1">${I.down} รูป PNG</button></div>
        <p class="muted small">บนมือถือ: กดดาวน์โหลด PDF แล้วเลือก "พิมพ์" หรือ "บันทึกไปยังไฟล์" จากเมนูแชร์ · ตอนพิมพ์ให้เห็นสี่เหลี่ยมดำครบทั้ง 4 มุม</p>
        <div class="card"><b>พิมพ์รายคนจากทะเบียนนักเรียน</b>
          ${rooms.length ? `<p class="muted small" style="margin:0">ทุกแผ่นพิมพ์ชื่อ เลขที่ ชั้น และฝนวงรหัสนักเรียนกับชั้น/ห้องให้แล้ว — นักเรียนฝนแค่คำตอบ · แจกให้ตรงชื่อ${a5 ? '<br><b>แบบ 2 ชุด:</b> ตัดทั้งปึกตรงกลางครั้งเดียว แล้ววางกองขวาต่อใต้กองซ้าย จะเรียงเลขที่ 1, 2, 3… พร้อมแจก' : ''}</p>
          <label class="f">ห้อง<select id="ros">${rooms.map(c => `<option value="${esc(c)}" ${c === pickRoom ? 'selected' : ''}>${esc(c || 'ไม่ระบุห้อง')} (${[...ROSTER.values()].filter(x => normRoom(x.class_name) === c).length} คน)</option>`).join('')}</select></label>
          <div class="row" style="align-items:center;gap:12px"><img id="pv" alt="ตัวอย่างแผ่นแรก" style="width:96px;border:1px solid var(--line,#E5E7EB);border-radius:6px">
          <button class="btn green" id="each" style="flex:1">${I.down} ดาวน์โหลด PDF รายคน</button></div><p id="eachp" class="small muted" style="margin:0"></p>`
          : T.length && ROSTER.size ? `<p class="muted small" style="margin:0">${tt ? `ห้องที่คุณสอนวิชานี้ (${esc(tt.rooms.join(', '))}) ยังไม่มีรายชื่อในทะเบียน` : 'วิชานี้ไม่อยู่ในรายวิชาที่แอดมินกำหนดให้คุณสอน'} — ติดต่อแอดมิน</p>`
          : `<p class="muted small" style="margin:0">ยังไม่มีทะเบียนนักเรียน — ${db.user().role === 'admin' ? '<a href="#/students">เพิ่มรายชื่อนักเรียน</a>' : 'ให้แอดมินเพิ่มรายชื่อที่หน้าทะเบียนนักเรียน'} แล้วพิมพ์กระดาษที่มีชื่อและฝนรหัสให้ทุกคนได้</p>`}</div>`;
      const roster = c => [...ROSTER.values()].filter(x => normRoom(x.class_name) === c).sort((a, b) => bySeat(a.student_id, b.student_id));
      const showPv = () => { const l = roster($('#ros').value); if (l.length) $('#pv').src = personalizeSheet(sheet, l[0]).canvas.toDataURL('image/jpeg', 0.6); };
      if (rooms.length) {
        showPv(); $('#ros').onchange = () => { pickRoom = $('#ros').value; showPv(); };
        $('#each').onclick = async () => {
          const b = $('#each'), list = roster($('#ros').value), p = $('#eachp'); b.disabled = true;
          try {
            const { jsPDF } = await loadLib(JSPDF_URL, () => window.jspdf, 'ตัวสร้าง PDF');
            const doc = new jsPDF({ orientation: a5 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
            let bad = 0;
            // 2 ชุด/แผ่น แบบ "ตัดแล้วซ้อน": ครึ่งซ้ายแผ่นที่ 1..P = คนที่ 1..P, ครึ่งขวา = คนที่ P+1..n
            // ตัดทั้งปึกครั้งเดียว วางกองขวาต่อใต้กองซ้าย → เรียงเลขที่ 1..n พร้อมแจก
            const P = a5 ? Math.ceil(list.length / 2) : list.length;
            for (let i = 0; i < P; i++) {
              p.textContent = `กำลังสร้างแผ่นที่ ${i + 1}/${P}…`;
              await new Promise(res => setTimeout(res, 0));
              if (i) doc.addPage('a4', a5 ? 'landscape' : 'portrait');
              if (a5) {
                const pg = document.createElement('canvas'); pg.width = 3508; pg.height = 2480;
                const gp = pg.getContext('2d'); gp.fillStyle = '#fff'; gp.fillRect(0, 0, pg.width, pg.height);
                [list[i], list[i + P]].forEach((x, k) => { if (!x) return; const o = personalizeSheet(sheet, x); if (!o.idOk) bad++; gp.drawImage(o.canvas, k ? pg.width - w : 0, 0, w, 2480); });
                gp.setLineDash([24, 18]); gp.strokeStyle = '#9CA3AF'; gp.lineWidth = 3; gp.beginPath(); gp.moveTo(pg.width / 2, 0); gp.lineTo(pg.width / 2, pg.height); gp.stroke();
                doc.addImage(pg.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 297, 210, undefined, 'FAST');
              } else {
                const o = personalizeSheet(sheet, list[i]); if (!o.idOk) bad++;
                doc.addImage(o.canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
              }
            }
            p.textContent = bad ? `${bad} คนมีรหัสยาวเกิน ${sheet._layout.idDigits} หลัก — แผ่นของคนนั้นไม่ได้ฝนรหัสให้ ต้องฝนเอง` : '';
            await deliverFile(doc.output('blob'), `กระดาษคำตอบรายคน_${safeName(examLabel(e))}_${safeName($('#ros').value || 'ไม่ระบุห้อง')}.pdf`);
          } catch (err) { toast(err.message); } finally { b.disabled = false; if (!p.textContent.includes('ยาวเกิน')) p.textContent = ''; }
        };
      }
      $('#mode').onclick = ev => {
        const b = ev.target.closest('[data-v]'); if (!b) return;
        sheetMode = b.dataset.v; try { localStorage.setItem('omr_sheet_mode', sheetMode); } catch (err) { /* ignore */ }
        draw();
      };
      $('#theme').onclick = ev => {
        const b = ev.target.closest('[data-v]'); if (!b || b.dataset.v === sheetTheme) return;
        sheetTheme = b.dataset.v; try { localStorage.setItem('omr_sheet_theme', sheetTheme); } catch (err) { /* ignore */ }
        render();
      };
      const base = `กระดาษคำตอบ_${safeName(examLabel(e))}${a5 ? '_2ชุด' : ''}`;
      $('#pdf').onclick = async () => {
        const b = $('#pdf'); b.disabled = true;
        try {
          const { jsPDF } = await loadLib(JSPDF_URL, () => window.jspdf, 'ตัวสร้าง PDF');
          const doc = new jsPDF({ orientation: a5 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
          if (a5) doc.addImage(two, 'PNG', 0, 0, 297, 210, undefined, 'FAST'); else doc.addImage(sheet, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
          await deliverFile(doc.output('blob'), base + '.pdf');
        } catch (err) { toast(err.message); } finally { b.disabled = false; }
      };
      $('#png').onclick = async () => deliverFile(await canvasBlob(a5 ? two : sheet), base + '.png');
      $('#print').onclick = () => {
        // พิมพ์ภาพแนวตั้งภาพเดียว ย่อให้พอดีพื้นที่พิมพ์เสมอ (Safari/มือถือไม่สนการตั้งขอบ 0 → ภาพเดิมล้นแล้วโดนตัด)
        let st = document.getElementById('page-style');
        if (!st) { st = document.createElement('style'); st.id = 'page-style'; document.head.appendChild(st); }
        st.textContent = '@page { size: A4 portrait; margin: 0; }';
        let pp = document.getElementById('print-page'); if (pp) pp.remove();
        pp = document.createElement('div'); pp.id = 'print-page';
        pp.innerHTML = `<img alt="" src="${a5 ? rot2() : url}">`; document.body.appendChild(pp);
        document.body.classList.add('printing');
        const done = () => { document.body.classList.remove('printing'); pp.remove(); window.removeEventListener('afterprint', done); };
        window.addEventListener('afterprint', done);
        const img = pp.querySelector('img');
        (img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; })).then(() => window.print());
      };
    };
    draw();
  }

  // ------------------------------------------------------------------ อ่านภาพ
  function cropRows(O, warped, L, qs) {
    const out = {}, cv = window.cv;
    for (const q of qs) {
      const [x0, y] = L.questionLabelPos(q - 1), xr = L.questionBubbles[q - 1].slice(-1)[0][0] + 24;
      const rect = new cv.Rect(Math.max(0, x0 - 6), Math.max(0, y - 22), Math.min(L.width, xr) - Math.max(0, x0 - 6), 44);
      const roi = warped.roi(rect), cvs = document.createElement('canvas');
      cv.imshow(cvs, roi); roi.delete(); out[q] = cvs.toDataURL('image/jpeg', 0.7);
    }
    return out;
  }
  function readWarped(O, warped, exam) {
    const L = O.SheetLayout.auto(exam.num_questions, exam.num_choices, exam.num_sets);
    const r = O.readSheet(warped, L);
    const qs = r.answers.map((a, i) => (['multiple', 'uncertain'].includes(a.status) ? i + 1 : 0)).filter(Boolean);
    return { studentId: r.studentId, idOk: r.idOk, examSet: r.examSet, setOk: r.setOk, room: r.room, roomOk: r.roomOk,
      answers: r.answers.map(a => ({ status: a.status, choice: a.choice })), crops: cropRows(O, warped, L, qs) };
  }
  // warp ใช้แค่มุม 4 จุด + แถบบอกทิศ ซึ่งเหมือนกันทุก layout → อ่านรหัสการสอบได้ก่อนรู้ว่าเป็นการสอบไหน
  const warpAny = (O, mat) => O.warpSheet(mat, O.SheetLayout.auto(1));
  async function fileToMat(file) {
    const img = await new Promise((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('เปิดไฟล์ภาพไม่ได้'));
      i.src = URL.createObjectURL(file);
    });
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const cvs = document.createElement('canvas'); cvs.width = Math.round(img.naturalWidth * s); cvs.height = Math.round(img.naturalHeight * s);
    cvs.getContext('2d').drawImage(img, 0, 0, cvs.width, cvs.height); URL.revokeObjectURL(img.src);
    return window.cv.imread(cvs);
  }
  async function readImageFile(O, file, exam) {          // ใช้ตอนสแกนกระดาษเฉลย (ไม่สนรหัส)
    const mat = await fileToMat(file);
    try { const w = warpAny(O, mat); try { return readWarped(O, w, exam); } finally { w.delete(); } }
    finally { mat.delete(); }
  }
  class UserError extends Error {}
  /* ตรวจ 1 แผ่น: อ่านรหัสการสอบ → เลือก/เตือนการสอบ → อ่านคำตอบ → บันทึก
     ctx = { exam: การสอบที่เปิดอยู่ (หรือ null = สแกนรวม), exams: การสอบทั้งหมดของครู } */
  async function scanMat(O, mat, ctx) {
    const warped = warpAny(O, mat);
    try {
      const code = O.readCode(warped);
      let target = ctx.exam;
      if (code !== null) {
        const owner = ctx.exams.find(e => sheetCode(e) === code);
        if (!owner) throw new UserError(`กระดาษนี้ (รหัส ${code}) ไม่ใช่ของการสอบใดในบัญชีคุณ`);
        if (!target) target = owner;
        else if (owner.id !== target.id && ctx.batch) target = owner;     // สแกนทีละปึก: แยกเข้าการสอบที่ถูกเอง
        else if (owner.id !== target.id) {
          const v = await modal(`<h2>กระดาษผิดการสอบ</h2>
            <p>แผ่นนี้เป็นของ <b>${esc(examLabel(owner))}</b></p><p class="muted">ไม่ใช่ ${esc(examLabel(target))} ที่เปิดอยู่</p>
            <button class="btn" data-v="move">ตรวจใน ${esc(owner.subject || owner.name)} แทน</button>
            <button class="btn secondary" data-v="">ข้ามแผ่นนี้</button>`);
          if (v !== 'move') return { skipped: true, mismatch: true };
          target = owner;
        }
      } else if (!target) throw new UserError('กระดาษรุ่นเก่าไม่มีรหัสการสอบ — เปิดการสอบนั้นแล้วกดสแกนจากในนั้น');
      if (!hasKey(target)) throw new UserError(`"${examLabel(target)}" ยังไม่ได้ใส่เฉลย`);
      const r = await saveRead(target, readWarped(O, warped, target), ctx);
      return { ...r, exam: target, moved: ctx.exam && target.id !== ctx.exam.id };
    } finally { warped.delete(); }
  }
  async function saveRead(exam, read, ctx = {}) {
    let sid = read.studentId;
    const existing = sid.includes('?') ? null : await db.findSub(exam.id, sid);
    if (sid.includes('?')) {                 // รหัสอ่านไม่ครบ: ตั้งรหัสชั่วคราวไม่ให้ชนกัน แล้วให้ครูแก้
      sid = sid + '-' + Date.now().toString(36).slice(-4);
    }
    const fields = { ...gradeFields(exam, read, {}, sid), read, overrides: {} };
    if (existing) {
      // สแกนทีละปึก: ถามครั้งเดียวแล้วใช้กับทุกแผ่นที่ซ้ำในปึกนั้น
      const v = ctx.dup || await modal(`<h2>รหัส ${esc(sid)} สแกนไปแล้ว</h2>
        <p class="muted">คะแนนเดิม ${fmt(existing.score)} · คะแนนใหม่ ${fmt(fields.score)}</p>
        <button class="btn" data-v="replace">ใช้ผลใหม่แทน</button><button class="btn secondary" data-v="">เก็บผลเดิม</button>
        ${ctx.batch ? '<label class="chk" style="justify-content:center;margin-top:4px"><input type="checkbox" id="dup-all" checked> ใช้คำตอบนี้กับทุกแผ่นที่ซ้ำในปึกนี้</label>' : ''}`,
        ctx.batch ? (m, done) => m.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => {
          if (m.querySelector('#dup-all').checked) ctx.dup = b.dataset.v || 'keep'; }, true)) : undefined);
      if (v !== 'replace') return { row: existing, skipped: true, dup: true };
      return { row: await db.updateSub(existing.id, fields), replaced: true };
    }
    return { row: await db.insertSub({ exam_id: exam.id, ...fields }) };
  }

  /* ---------------------------------------------------------------- สแกนทีละปึก (PDF จากเครื่องถ่ายเอกสาร)
     แต่ละหน้า: แนวตั้ง = 1 แผ่น · แนวนอน = 2 แผ่น (ซ้าย/ขวา) · แนวตั้งที่หาไม่เจอ = 2 แผ่นแบบหมุน (บน/ล่าง) */
  function matsOfPage(cv, page) {
    const land = page.cols > page.rows, out = [];
    const half = (r, rot) => { const roi = page.roi(r), m = roi.clone(); roi.delete(); if (rot) cv.rotate(m, m, cv.ROTATE_90_COUNTERCLOCKWISE); return m; };
    if (land) {
      const w = Math.floor(page.cols / 2);
      out.push(() => half(new cv.Rect(0, 0, w, page.rows)), () => half(new cv.Rect(w, 0, page.cols - w, page.rows)));
    } else {
      const h = Math.floor(page.rows / 2);
      out.push(() => half(new cv.Rect(0, 0, page.cols, h), true), () => half(new cv.Rect(0, h, page.cols, page.rows - h), true));
    }
    return { land, halves: out };
  }
  async function scanPdfBatch(O, file, ctx, onProgress) {
    const cv = window.cv, pdfjs = await loadLib(PDFJS_URL, () => window.pdfjsLib, 'ตัวอ่าน PDF');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const res = { ok: [], review: 0, dup: 0, moved: 0, fail: [], pages: doc.numPages };
    ctx = { ...ctx, batch: true };
    const one = async (mat, label) => {
      try { const r = await scanMat(O, mat, ctx); if (r.dup) res.dup++; else { res.ok.push(r); if (r.row.needs_review) res.review++; if (r.moved) res.moved++; } return true; }
      catch (e) { if (e instanceof O.SheetNotFoundError) return false; res.fail.push(`${label}: ${e.message}`); return true; }
    };
    for (let p = 1; p <= doc.numPages; p++) {
      onProgress(`หน้า ${p}/${doc.numPages} · ตรวจแล้ว ${res.ok.length} แผ่น`);
      const page = await doc.getPage(p), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 2400 / Math.max(vp0.width, vp0.height) });
      const cvs = document.createElement('canvas'); cvs.width = vp.width; cvs.height = vp.height;
      const g = cvs.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cvs.width, cvs.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      const mat = cv.imread(cvs);
      try {
        const { land, halves } = matsOfPage(cv, mat);
        let found = false;
        if (!land) found = await one(mat, `หน้า ${p}`);                 // แนวตั้ง: ลองทั้งหน้าก่อน
        if (!found) {                                                       // 2 แผ่นต่อหน้า
          let any = false;
          for (const [k, make] of halves.entries()) { const m = make(); try { if (await one(m, `หน้า ${p} ${land ? (k ? 'ขวา' : 'ซ้าย') : (k ? 'ล่าง' : 'บน')}`)) any = true; } finally { m.delete(); } }
          if (!any && land) { const m = mat.clone(); cv.rotate(m, m, cv.ROTATE_90_CLOCKWISE); try { any = await one(m, `หน้า ${p}`); } finally { m.delete(); } }
          if (!any) res.fail.push(`หน้า ${p}: หากระดาษไม่เจอ (เห็นสี่เหลี่ยมดำไม่ครบ 4 มุม)`);
        }
      } finally { mat.delete(); }
      await new Promise(r => setTimeout(r, 0));
    }
    return res;
  }

  // ------------------------------------------------------------------ สแกน
  async function viewScan(id) {
    const exams = await db.listExams();
    const exam = id ? exams.find(e => e.id === +id) || await db.getExam(id) : null;
    if (exam && !hasKey(exam)) return go(`/exam/${id}/key`);
    if (!id && !exams.length) return go('/new');
    const back = exam ? `/exam/${exam.id}` : '/home';
    let count = exam ? exam.scanned ?? (await db.listSubs(id)).length : 0;
    document.body.classList.add('camera');
    $app.innerHTML = `
      <div class="topbar"><button class="icon-btn dark-btn" data-go="${back}" aria-label="ปิด">${I.close}</button>
        <div class="col" style="gap:0;align-items:center;flex:1;min-width:0"><b class="small" style="font-size:15px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(exam ? examLabel(exam) : 'สแกนรวมทุกวิชา')}</b><span class="small" style="color:#D1D5DB" id="count">${exam ? `สแกนแล้ว ${count} แผ่น` : 'แอปแยกเข้าการสอบให้เองจากรหัสบนกระดาษ'}</span></div>
        <span class="spacer"></span></div>
      <div class="cam"><video playsinline muted autoplay></video><canvas class="overlay"></canvas>
        <div class="msg" id="msg">กำลังเปิดกล้อง…</div></div>
      <div id="last"></div>
      <div class="shutter-row">
        <label class="side" style="cursor:pointer">${I.photo}<br>รูป / PDF<input type="file" id="file" accept="image/*,application/pdf,.pdf" class="hidden" multiple></label>
        <button class="shutter" id="shot" aria-label="ถ่ายเอง"><span></span></button>
        <button class="side-btn" data-go="${back}">เสร็จ</button>
      </div>`;
    const ctx = { exam, exams };
    const bump = r => {
      if (r.skipped || r.replaced) return;
      if (!exam) { count++; $('#count').textContent = `สแกนแล้ว ${count} แผ่น (แยกตามรหัสบนกระดาษ)`; }
      else if (!r.moved) { count++; $('#count').textContent = `สแกนแล้ว ${count} แผ่น`; }
    };
    const video = $('video'), overlay = $('canvas.overlay'), msg = $('#msg');
    const setMsg = (t, good) => { msg.textContent = t; msg.classList.toggle('good', !!good); };
    let stream = null, timer = null, busy = false, stable = 0, armed = true, missing = 0, prev = null, alive = true;
    teardown = () => { alive = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); };

    setMsg('กำลังโหลดตัวตรวจ… (ครั้งแรกใช้เวลาสักครู่)');
    // ถ้าครูเลือกรูปก่อนตัวตรวจโหลดเสร็จ ให้จำไว้แล้วตรวจทันทีที่พร้อม
    let pendingFiles = null, fileHandler = null;
    $('#file').onchange = ev => { pendingFiles = [...ev.target.files]; ev.target.value = ''; if (fileHandler) fileHandler(); };
    const O = await loadCV(); if (!alive) return;
    const cv = window.cv;

    const showLast = (row, note, ex) => {
      const cls = row.needs_review ? 'b-warn' : 'b-ok';
      if (ex && (!exam || ex.id !== exam.id)) note = (note ? note + ' · ' : '') + (ex.subject || ex.name) + (ex.class_name ? ' ' + ex.class_name : '');
      if (row._queued) note = (note ? note + ' · ' : '') + 'เก็บในเครื่อง รอส่ง';
      updateNetBar();
      $('#last').innerHTML = `<button class="last" ${row._queued ? '' : `data-go="/sub/${row.id}"`}><div class="badge ${cls}">${fmt(row.score)}</div>
        <div class="col" style="gap:0;flex:1"><b>${nameOf(row.student_id) ? esc(nameOf(row.student_id)) + ' · ' : ''}รหัส ${esc(row.student_id)}${row.room ? ' · ' + esc(row.room) : ''}${note ? ' · ' + note : ''}</b>
        <span class="small" style="color:${row.needs_review ? '#FCD34D' : '#D1D5DB'}">${fmt(row.score)}/${fmt(row.max_score)}${row.needs_review ? ' · มีข้อให้ครูดู' : ''}</span></div>
        <b class="small">ดู ›</b></button>`;
    };
    async function handle(mat) {
      busy = true;
      try {
        const r = await scanMat(O, mat, ctx);
        if (r.mismatch) { setMsg('ข้ามแผ่นนี้แล้ว ยกออกแล้ววางแผ่นถัดไป'); return true; }
        bump(r);
        showLast(r.row, r.skipped ? 'เก็บผลเดิม' : r.replaced ? 'แทนที่แล้ว' : r.moved ? 'ย้ายไปการสอบที่ถูก' : '', r.exam);
        if (navigator.vibrate) navigator.vibrate(60);
        setMsg('บันทึกแล้ว ✓ วางแผ่นถัดไป', true);
        return true;
      } catch (e) {
        setMsg(e instanceof O.SheetNotFoundError ? 'หากระดาษไม่เจอ ลองใหม่' : e.message);
        if (!(e instanceof O.SheetNotFoundError)) toast(e.message);
        return false;
      } finally { busy = false; }
    }
    function grabFull() {
      const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0); return cv.imread(c);
    }

    fileHandler = async () => {
      const files = pendingFiles || []; pendingFiles = null;
      for (const f of files) {
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {          // ปึกจากเครื่องถ่ายเอกสาร
          busy = true;
          try {
            const r = await scanPdfBatch(O, f, ctx, t => setMsg(`${f.name} · ${t}`));
            r.ok.forEach(bump); if (r.ok.length) showLast(r.ok[r.ok.length - 1].row, 'แผ่นล่าสุดจาก PDF', r.ok[r.ok.length - 1].exam);
            await modal(`<h2>ตรวจ PDF เสร็จแล้ว</h2><p class="muted small">${esc(f.name)} · ${r.pages} หน้า</p>
              <div class="stats"><div class="stat"><span class="muted small">ตรวจแล้ว</span><b>${r.ok.length}</b></div>
              <div class="stat"><span class="muted small">มีข้อให้ครูดู</span><b>${r.review}</b></div>
              <div class="stat"><span class="muted small">ซ้ำ (เก็บผลเดิม)</span><b>${r.dup}</b></div></div>
              ${r.moved ? `<p class="small">${r.moved} แผ่นเป็นของการสอบอื่น — แยกเข้าการสอบที่ถูกให้แล้ว</p>` : ''}
              ${r.fail.length ? `<p class="small warn-txt"><b>ตรวจไม่ได้ ${r.fail.length} รายการ:</b><br>${r.fail.map(esc).join('<br>')}</p>` : ''}
              <button class="btn" data-v="ok">ตกลง</button>`);
          } catch (e) { toast(`${f.name}: ${e.message}`, 5000); } finally { busy = false; }
          continue;
        }
        setMsg('กำลังตรวจ ' + f.name);
        try {
          const mat = await fileToMat(f);
          let r; try { r = await scanMat(O, mat, ctx); } finally { mat.delete(); }
          if (r.mismatch) continue;
          bump(r); showLast(r.row, r.skipped ? 'เก็บผลเดิม' : r.replaced ? 'แทนที่แล้ว' : r.moved ? 'ย้ายไปการสอบที่ถูก' : '', r.exam);
        } catch (e) { toast(`${f.name}: ${e instanceof O.SheetNotFoundError ? 'หากระดาษไม่เจอ' : e.message}`, 4000); }
      }
      setMsg('ตรวจรูปที่เลือกเสร็จแล้ว', true);
    };
    if (pendingFiles) fileHandler();

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (!alive) return teardown();
      video.srcObject = stream; await video.play();
    } catch (e) {
      setMsg('เปิดกล้องไม่ได้ — กด "เลือกรูป" แทน');
      $('#shot').disabled = true; return;
    }
    $('#shot').onclick = async () => { if (busy || !video.videoWidth) return; const m = grabFull(); try { await handle(m); } finally { m.delete(); } armed = false; };
    setMsg('ส่องกล้องให้เห็นกระดาษทั้งแผ่น');

    const small = document.createElement('canvas'), sctx = small.getContext('2d', { willReadFrequently: true });
    const octx = overlay.getContext('2d');
    async function tick() {
      if (!alive) return;
      if (!busy && video.videoWidth) {
        const s = 640 / Math.max(video.videoWidth, video.videoHeight);
        small.width = overlay.width = Math.round(video.videoWidth * s); small.height = overlay.height = Math.round(video.videoHeight * s);
        overlay.style.objectFit = 'cover';
        sctx.drawImage(video, 0, 0, small.width, small.height);
        const m = cv.imread(small), g = new cv.Mat(); cv.cvtColor(m, g, cv.COLOR_RGBA2GRAY); m.delete();
        let quad = null; try { quad = O.findMarkers(g); } catch (e) { /* not found */ } g.delete();
        octx.clearRect(0, 0, overlay.width, overlay.height);
        if (quad) {
          missing = 0;
          octx.strokeStyle = '#22C55E'; octx.lineWidth = 4; octx.beginPath();
          quad.forEach(([x, y], i) => (i ? octx.lineTo(x, y) : octx.moveTo(x, y))); octx.closePath(); octx.stroke();
          const moved = prev ? Math.max(...quad.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))) : 99;
          stable = moved < 6 ? stable + 1 : 0; prev = quad;
          if (!armed) setMsg('บันทึกแล้ว ✓ ยกออกแล้ววางแผ่นถัดไป', true);
          else if (stable >= 3) {
            setMsg('กำลังตรวจ…', true);
            const full = grabFull(); const ok = await handle(full); full.delete();
            if (ok) armed = false; stable = 0;
          } else setMsg('เจอกระดาษแล้ว ถือนิ่ง ๆ…', true);
        } else {
          prev = null; stable = 0;
          if (++missing >= 2 && !armed) armed = true;          // กระดาษถูกยกออก → พร้อมแผ่นถัดไป
          if (armed) setMsg('ส่องให้เห็นสี่เหลี่ยมดำครบ 4 มุม');
        }
      }
      timer = setTimeout(tick, 200);
    }
    tick();
  }

  // ------------------------------------------------------------------ ผลตรวจรายคน
  async function viewSub(id) {
    const s = await db.getSub(id), e = await db.getExam(s.exam_id);
    const rq = reviewList(s);
    const ov = s.overrides || {};
    $app.innerHTML = `${topbar('ผลตรวจ', `/exam/${e.id}`)}
      <div class="card score">
        ${nameOf(s.student_id) ? `<b style="font-size:18px">${numOf(s.student_id) != null ? 'เลขที่ ' + numOf(s.student_id) + ' · ' : ''}${esc(nameOf(s.student_id))}</b>` : ''}
        <span class="muted">รหัส ${esc(s.student_id)} · ชุด ${esc(s.exam_set)} · ห้อง ${esc(roomOf(s, e) || 'ไม่ระบุ')}${!s.room && roomOf(s, e) ? ' (ตามการสอบ)' : ''}</span>
        <div class="row" style="gap:6px;align-items:baseline"><span class="big" style="color:${s.needs_review ? 'var(--warn)' : 'var(--ok)'}">${fmt(s.score)}</span>
          <span style="font-size:28px;font-weight:600;color:var(--muted)">/${fmt(s.max_score)}</span></div>
        <b style="color:var(--muted)">${s.max_score ? Math.round((100 * s.score) / s.max_score) : 0}%</b>
      </div>
      ${rq.length ? `<button class="review-banner" data-go="/sub/${s.id}/review"><div class="q">?</div>
        <div class="col" style="gap:0;flex:1"><b>มี ${rq.length} ข้อให้ครูช่วยดู</b><span class="small">ข้อ ${rq.join(', ')}</span></div><b>ดู ›</b></button>` : ''}
      ${s.student_id.includes('?') ? `<div class="err">รหัสนักเรียนอ่านไม่ครบ — กด "แก้รหัสนักเรียน" ด้านล่าง</div>` : ''}
      ${(s.flags || []).filter(f => f.includes('ห้อง')).map(f => `<div class="err">${esc(f)} — กด "แก้ห้อง" ด้านล่าง</div>`).join('')}
      <div class="card">
        <div class="legend"><span><i class="c-ok"></i>ถูก</span><span><i class="c-bad"></i>ผิด</span><span><i class="c-warn"></i>ต้องดู</span></div>
        <div class="grid">${s.correct.map((ok, q) => {
          const need = rq.includes(q + 1);
          return `<div class="cell ${need ? 'c-warn' : ok ? 'c-ok' : 'c-bad'}" title="ข้อ ${q + 1}: ตอบ ${label(s.chosen[q])}${(q + 1) in ov ? ' (ครูแก้)' : ''}">${q + 1}</div>`;
        }).join('')}</div>
      </div>
      <div class="grow"></div>
      <button class="btn" data-go="/exam/${e.id}/scan">สแกนคนถัดไป</button>
      <div class="row"><button class="btn secondary" id="sid">แก้รหัสนักเรียน</button><button class="btn secondary" id="room">แก้ห้อง</button><button class="btn danger" id="del">ลบ</button></div>`;
    $('#room').onclick = async () => {
      const v = await modal(`<h2>แก้ห้อง</h2><p class="muted small">เช่น ม.2/3 · เว้นว่าง = ใช้ห้องของการสอบ${e.class_name ? ' (' + esc(e.class_name) + ')' : ''}</p>
        <input type="text" id="v" value="${esc(s.room || '')}" placeholder="ม.2/3">
        <button class="btn" id="okb">บันทึก</button><button class="btn secondary" data-v="">ยกเลิก</button>`,
        (m, done) => { const i = m.querySelector('#v'); i.focus(); m.querySelector('#okb').onclick = () => done('=' + i.value); });
      if (!v) return;
      const room = normRoom(v.slice(1));
      if (room.length > 30) return toast('ชื่อห้องยาวเกินไป');
      const read = { ...s.read, room: room || null, roomOk: true };
      try { await db.updateSub(s.id, { read, ...gradeFields(e, read, s.overrides, s.student_id) }); toast('แก้ห้องแล้ว'); render(); }
      catch (err) { toast(err.message); }
    };
    $('#sid').onclick = async () => {
      const v = await modal(`<h2>แก้รหัสนักเรียน</h2><input type="text" inputmode="numeric" id="v" value="${esc(s.student_id.replace(/-.*$/, '').replace(/\?/g, ''))}">
        <button class="btn" id="okb">บันทึก</button><button class="btn secondary" data-v="">ยกเลิก</button>`,
        (m, done) => { const i = m.querySelector('#v'); i.focus(); m.querySelector('#okb').onclick = () => done('=' + i.value.trim()); });
      if (!v) return;
      const sid = v.slice(1);
      if (!/^\d{1,20}$/.test(sid)) return toast('รหัสต้องเป็นตัวเลข');
      try { await db.updateSub(s.id, gradeFields(e, s.read, s.overrides, sid)); toast('แก้รหัสแล้ว'); render(); }
      catch (err) { toast(err.message); }
    };
    $('#del').onclick = async () => {
      if (await confirmBox('ลบผลตรวจนี้?', `รหัส ${s.student_id}`, 'ลบ', true)) { await db.deleteSub(s.id); go(`/exam/${e.id}`); }
    };
  }

  // ------------------------------------------------------------------ ตรวจข้อที่ไม่แน่ใจ
  async function viewReview(id) {
    let s = await db.getSub(id); const e = await db.getExam(s.exam_id);
    const queue = reviewList(s), total = queue.length;
    if (!total) return go(`/sub/${id}`);
    let i = 0;
    const draw = () => {
      const q = queue[i], a = s.read.answers[q - 1];
      const ans = e.answer_key[s.exam_set] || Object.values(e.answer_key)[0];
      let pick = a.choice;
      const why = a.status === 'multiple' ? 'นักเรียนฝนมากกว่า 1 ช่อง' : a.choice === null ? 'มีรอยจาง ๆ ไม่แน่ใจว่าตั้งใจฝน' : 'มีรอยฝนอีกช่องที่จางกว่า (อาจลบไม่สะอาด)';
      $app.innerHTML = `${topbar(`ข้อ ${i + 1} จาก ${total}`, `/sub/${s.id}`)}
        <div class="dots">${queue.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
        <div class="col" style="gap:4px"><h1>ข้อ ${q}</h1><p class="muted">${why}</p></div>
        <div class="card"><span class="muted small">ภาพจากกระดาษจริง (รหัส ${esc(s.student_id)})</span>
          ${s.read.crops && s.read.crops[q] ? `<img class="crop" src="${s.read.crops[q]}" alt="ภาพข้อ ${q}">` : '<p class="muted">ไม่มีภาพ</p>'}
          <span class="small" style="color:var(--ok);font-weight:500">เฉลยข้อนี้: ${ans[q - 1].map(c => THAI[c]).join(' หรือ ')}</span></div>
        <b>ให้นับเป็นคำตอบไหน?</b>
        <div class="choices" id="ch" style="grid-template-columns:repeat(${e.num_choices},minmax(0,1fr))">
          ${Array.from({ length: e.num_choices }, (_, c) => `<button class="choice ${pick === c ? 'on' : ''}" data-c="${c}">${THAI[c]}</button>`).join('')}</div>
        <button class="choice none ${pick === null ? 'on' : ''}" data-c="none" style="height:52px;font-size:16px">ไม่ให้คะแนนข้อนี้</button>
        <div class="grow"></div>
        <button class="btn" id="ok">${i + 1 < total ? 'ยืนยัน · ไปข้อถัดไป' : 'ยืนยัน · เสร็จ'}</button>`;
      $app.querySelectorAll('[data-c]').forEach(b => (b.onclick = () => {
        pick = b.dataset.c === 'none' ? null : +b.dataset.c;
        $app.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b));
      }));
      $('#ok').onclick = async () => {
        $('#ok').disabled = true;
        const overrides = { ...(s.overrides || {}), [q]: pick };
        s = await db.updateSub(s.id, { overrides, ...gradeFields(e, s.read, overrides, s.student_id) });
        if (++i < total) draw(); else { toast(`เรียบร้อย · ${fmt(s.score)}/${fmt(s.max_score)}`); go(`/sub/${s.id}`); }
      };
    };
    draw();
  }

  // ------------------------------------------------------------------ สรุป + ส่งออก
  async function viewSummary(id) {
    document.body.classList.add('wide');
    const [e, subs] = await Promise.all([db.getExam(id), db.listSubs(id)]);
    if (!subs.length) return go(`/exam/${id}`);
    const res = subs.map(s => ({ score: +s.score, maxScore: +s.max_score, chosen: s.chosen, correct: s.correct }));
    const S = G.summarize(res), items = G.itemAnalysis(res, e.num_choices);
    const bins = 8, max = S.maxScore || 1, counts = Array(bins).fill(0);
    res.forEach(r => counts[Math.min(bins - 1, Math.floor((r.score / max) * bins))]++);
    const top = Math.max(...counts, 1);
    const hard = [...items].sort((a, b) => a.p - b.p).slice(0, 5);
    $app.innerHTML = `${topbar('สรุปผล · ' + examLabel(e), `/exam/${e.id}`)}
      <div class="stats">
        <div class="stat"><span class="muted small">เฉลี่ย</span><b>${fmt(S.mean)}</b></div>
        <div class="stat"><span class="muted small">สูงสุด</span><b style="color:var(--ok)">${fmt(S.max)}</b></div>
        <div class="stat"><span class="muted small">ต่ำสุด</span><b style="color:var(--bad)">${fmt(S.min)}</b></div>
      </div>
      <p class="muted small">${S.count} คน · คะแนนเต็ม ${fmt(S.maxScore)} · มัธยฐาน ${fmt(S.median)} · SD ${fmt(S.sd)}</p>
      ${(() => { const R = byRoom(subs, e); return R.length > 1 ? `<div class="card"><b>แยกตามห้อง</b>
        <table class="t"><tr><th>ห้อง</th><th>คน</th><th>เฉลี่ย</th><th>สูงสุด</th><th>ต่ำสุด</th><th>%</th></tr>
        ${R.map(([room, l]) => { const sc = l.map(s => +s.score), m = sc.reduce((a, b) => a + b, 0) / sc.length;
          return `<tr><td><b>${esc(room || 'ไม่ระบุห้อง')}</b></td><td>${l.length}</td><td>${fmt(m)}</td><td>${fmt(Math.max(...sc))}</td><td>${fmt(Math.min(...sc))}</td><td>${S.maxScore ? fmt((100 * m) / S.maxScore) : '–'}</td></tr>`; }).join('')}</table></div>` : ''; })()}
      <div class="card"><b>กระจายคะแนน</b>
        <div class="hist">${counts.map(c => `<div><span>${c}</span><i style="height:${Math.round((c / top) * 90)}px"></i></div>`).join('')}</div>
        <div class="row between small muted"><span>0</span><span>คะแนน</span><span>${fmt(max)}</span></div></div>
      <div class="card"><b>ข้อที่ควรสอนซ้ำ (คนตอบถูกน้อย)</b>
        ${hard.map(it => `<div class="row"><span style="width:56px;font-weight:600">ข้อ ${it.question}</span>
          <div class="hbar"><i style="width:${Math.round(it.p * 100)}%"></i></div><span class="small muted" style="width:70px;text-align:right">ถูก ${Math.round(it.p * 100)}%</span></div>`).join('')}
      </div>
      <details class="card"><summary><b>วิเคราะห์ข้อสอบรายข้อ</b></summary>
        <table class="t"><tr><th>ข้อ</th><th>p</th><th>r</th>${Array.from({ length: e.num_choices }, (_, c) => `<th>${THAI[c]}</th>`).join('')}<th>ผล</th></tr>
        ${items.map(it => `<tr><td>${it.question}</td><td>${it.p}</td><td>${it.r}</td>${it.counts.map(c => `<td>${c}</td>`).join('')}<td>${it.quality}</td></tr>`).join('')}</table>
        <p class="muted small">p = สัดส่วนคนตอบถูก (0.2–0.8 ดี) · r = อำนาจจำแนก (≥ 0.2 ใช้ได้)</p></details>
      <div class="grow"></div>
      <div class="row wrap"><button class="btn green" id="xlsx" style="flex:1">${I.down} ส่งออก Excel (.xlsx)</button>
        <button class="btn" id="pdf" style="flex:1">${I.down} ส่งออก PDF รายห้อง</button></div>`;
    const safe = examLabel(e).replace(/[^\p{L}\p{N}_-]+/gu, '_');
    $('#xlsx').onclick = async () => {
      const b = $('#xlsx'); b.disabled = true;
      try { await downloadXlsx(`${safe}.xlsx`, examSheets(e, subs)); toast('ดาวน์โหลดไฟล์ Excel แล้ว'); }
      catch (err) { toast(err.message); } finally { b.disabled = false; }
    };
    $('#pdf').onclick = async () => {
      const b = $('#pdf'); b.disabled = true; b.textContent = 'กำลังสร้าง PDF…';
      try { await examPdf(e, subs); toast('ดาวน์โหลด PDF แล้ว'); }
      catch (err) { toast(err.message); } finally { b.disabled = false; b.innerHTML = `${I.down} ส่งออก PDF รายห้อง`; }
    };
  }

  // ------------------------------------------------------------------ Excel (.xlsx) ด้วย SheetJS (โหลดเมื่อใช้)
  const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const loadXLSX = () => loadLib(XLSX_URL, () => window.XLSX, 'ตัวสร้างไฟล์ Excel');
  /* sheets = [{ name, rows: [[...], ...], widths?: [..] }] */
  async function downloadXlsx(filename, sheets) {
    const X = await loadXLSX(), wb = X.utils.book_new();
    for (const sh of sheets) {
      const ws = X.utils.aoa_to_sheet(sh.rows);
      ws['!cols'] = (sh.widths || sh.rows[0].map((_, i) => Math.min(40, Math.max(8, ...sh.rows.map(r => String(r[i] ?? '').length + 2))))).map(w => ({ wch: w }));
      if (sh.freeze !== false) ws['!freeze'] = { xSplit: 0, ySplit: 1 };
      X.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
    }
    await deliverFile(new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename);
  }
  /* ส่งไฟล์ให้ผู้ใช้: มือถือ (iPhone/Android) ใช้เมนูแชร์ของเครื่อง → บันทึกลงไฟล์/รูป, พิมพ์, ส่งต่อ
     คอมใช้ดาวน์โหลดปกติ (iPhone ไม่รองรับลิงก์ดาวน์โหลดแบบเดิม) */
  async function deliverFile(blob, name) {
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
    if (mobile && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
      // งานใช้เวลานานจนเบราว์เซอร์ไม่ยอมเปิดเมนูแชร์อัตโนมัติ → ให้กดอีกครั้ง
      await modal(`<h2>ไฟล์พร้อมแล้ว</h2><p class="muted small">${esc(name)}</p>
        <button class="btn" id="sh">บันทึก / พิมพ์ / ส่งต่อ</button><button class="btn secondary" data-v="">ปิด</button>`,
        (m, done) => { m.querySelector('#sh').onclick = async () => { try { await navigator.share({ files: [file], title: name }); } catch (err) { /* ยกเลิก */ } done(1); }; });
      return;
    }
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  const canvasBlob = (c, type = 'image/png', q) => new Promise(res => c.toBlob(res, type, q));
  const safeName = s => String(s).normalize('NFC').replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') || 'export';   // \p{M}: เก็บสระ/วรรณยุกต์ไทย
  function examSheets(e, subs) {
    const res = subs.map(s => ({ score: +s.score, maxScore: +s.max_score, chosen: s.chosen, correct: s.correct }));
    const S = G.summarize(res) || { count: 0, maxScore: '', mean: 0, sd: 0, median: '', min: '', max: '' };
    const items = G.itemAnalysis(res, e.num_choices);
    const R = byRoom(subs, e); subs = R.flatMap(([, l]) => l);
    const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);
    return [
      { name: 'คะแนน', rows: [['รหัสนักเรียน', 'ห้อง', 'เลขที่', 'ชื่อ-สกุล', 'ชุด', 'คะแนน', 'เต็ม', 'ร้อยละ', 'ต้องตรวจ'],
        ...subs.map(s => [s.student_id, roomOf(s, e), numOf(s.student_id) ?? '', nameOf(s.student_id), s.exam_set, +s.score, +s.max_score, s.max_score ? Math.round((1000 * s.score) / s.max_score) / 10 : 0, (s.flags || []).join('; ')])] },
      { name: 'คำตอบรายข้อ', rows: [['รหัสนักเรียน', 'ชื่อ-สกุล', ...Array.from({ length: e.num_questions }, (_, q) => `ข้อ ${q + 1}`)],
        ...subs.map(s => [s.student_id, nameOf(s.student_id), ...s.chosen.map((c, q) => label(c) + (s.correct[q] ? '' : ' ✗'))])] },
      { name: 'วิเคราะห์ข้อสอบ', rows: [['ข้อ', 'ความยาก p', 'อำนาจจำแนก r', ...Array.from({ length: e.num_choices }, (_, c) => 'เลือก ' + THAI[c]), 'ว่าง', 'ผลวิเคราะห์'],
        ...items.map(it => [it.question, it.p, it.r, ...it.counts, it.blank, it.quality])] },
      { name: 'สรุป', freeze: false, rows: [['รายการ', 'ค่า'], ['วิชา', e.subject || ''], ['รหัสวิชา', e.subject_code || ''], ['ห้อง', e.class_name || ''],
        ['ภาคเรียน', e.term || ''], ['การสอบ', e.name], ['จำนวนคน', S.count], ['คะแนนเต็ม', S.maxScore], ['ค่าเฉลี่ย', Math.round(S.mean * 100) / 100],
        ['ส่วนเบี่ยงเบนมาตรฐาน', Math.round(S.sd * 100) / 100], ['มัธยฐาน', S.median], ['ต่ำสุด', S.min], ['สูงสุด', S.max]] },
      ...(R.length > 1 ? [{ name: 'สรุปรายห้อง', rows: [['ห้อง', 'จำนวนคน', 'เฉลี่ย', 'สูงสุด', 'ต่ำสุด', 'ร้อยละเฉลี่ย'],
        ...R.map(([room, l]) => { const sc = l.map(s => +s.score), m = sc.reduce((a, b) => a + b, 0) / sc.length;
          return [room || 'ไม่ระบุห้อง', l.length, Math.round(m * 100) / 100, Math.max(...sc), Math.min(...sc), pct(m, +l[0].max_score)]; })] }] : []),
    ];
  }

  // ------------------------------------------------------------------ สมุดคะแนนรายห้อง
  const classKey = (c, t) => encodeURIComponent(JSON.stringify([c || '', t || '']));
  /* สมุดคะแนน: จัดกลุ่มตาม (ห้องของนักเรียน, ภาคเรียน) — การสอบเดียวที่มีหลายห้องจะไปอยู่ทุกห้องที่มีคนฝน */
  async function roomGroups() {
    const exams = await db.listExams();
    const subs = exams.length ? await db.listSubsFor(exams.map(e => e.id)) : [];
    const byExam = new Map(exams.map(e => [e.id, []])); subs.forEach(s => byExam.has(s.exam_id) && byExam.get(s.exam_id).push(s));
    const groups = {};
    const add = (room, e, s) => { const k = classKey(room, e.term);
      const g = groups[k] = groups[k] || { c: room, t: e.term || '', exams: new Map(), subs: [] };
      if (!g.exams.has(e.id)) g.exams.set(e.id, e); if (s) g.subs.push(s); };
    exams.forEach(e => { const l = byExam.get(e.id);
      if (!l.length) add(normRoom(e.class_name), e); else l.forEach(s => add(roomOf(s, e), e, s)); });
    exams.forEach(e => { e._n = byExam.get(e.id).length; });       // จำนวนผลตรวจทั้งหมดของการสอบ (ทุกห้อง)
    Object.values(groups).forEach(g => { g.exams = [...g.exams.values()]; });
    return groups;
  }
  async function viewClasses() {
    document.body.classList.add('wide');
    const groups = await roomGroups();
    const list = Object.entries(groups).sort((a, b) => (b[1].t || '').localeCompare(a[1].t || '') || (a[1].c || '\uffff').localeCompare(b[1].c || '\uffff', 'th', { numeric: true }));
    const terms = [...new Set(list.map(([, g]) => g.t))];
    $app.innerHTML = `${topbar('สมุดคะแนนรายห้อง', '/home')}
      <p class="muted">รวมคะแนนทุกการสอบของห้องเดียวกันเป็นตารางเดียว — แยกห้องจากที่นักเรียนฝน "ชั้น/ห้อง" บนกระดาษ (ถ้าไม่ได้ฝนใช้ห้องของการสอบ)</p>
      ${list.length ? terms.map(t => `<div class="row between" style="align-items:center"><h2>${t ? 'ภาคเรียน ' + esc(t) : 'ไม่ระบุภาคเรียน'}</h2>
        <button class="btn secondary sm" data-pdf="${esc(t)}" style="width:auto">${I.down} PDF ทุกห้อง</button></div>
        <div class="list grid2">${list.filter(([, g]) => g.t === t).map(([k, g]) => `
          <button class="item" data-go="/class/${k}">
            <div class="badge b-blue">${g.exams.length}</div>
            <div class="t"><b>${esc(g.c || 'ไม่ระบุห้อง')}</b><span>${new Set(g.subs.map(s => s.student_id)).size} คน · ${esc([...new Set(g.exams.map(e => e.subject || e.name))].join(', '))}</span></div>${I.chev}
          </button>`).join('')}</div>`).join('')
        : '<div class="card"><p class="muted">ยังไม่มีการสอบ — ใส่ "ภาคเรียน" ตอนสร้างการสอบ และให้นักเรียนฝนชั้น/ห้อง แล้วสมุดคะแนนจะรวมให้เอง</p></div>'}`;
    $app.querySelectorAll('[data-pdf]').forEach(b => (b.onclick = async () => {
      const t = b.dataset.pdf, gs = list.filter(([, g]) => g.t === t && g.subs.length).map(([, g]) => g);
      if (!gs.length) return toast('ยังไม่มีผลสอบในภาคเรียนนี้');
      b.disabled = true;
      try { await makePdfReport(`สมุดคะแนน_ทุกห้อง_${safeName(t || 'ไม่ระบุภาคเรียน')}.pdf`, gs.map(gradebookSection)); toast(`ดาวน์โหลด PDF ${gs.length} ห้องแล้ว`); }
      catch (err) { toast(err.message); } finally { b.disabled = false; }
    }));
  }

  async function viewClass(key) {
    document.body.classList.add('wide');
    const [c, t] = JSON.parse(decodeURIComponent(key));
    const g = (await roomGroups())[classKey(c, t)];
    if (!g) return go('/classes');
    const { exams, subs, ids, rows, maxOf, maxTotal } = gradebookData(g);
    const head = e => `${e.subject || e.name}${e.subject ? '<br><span class="muted small">' + esc(e.name) + '</span>' : ''}`;
    const title = `${c || 'ไม่ระบุห้อง'}${t ? ' · ' + t : ''}`;
    // ลบทั้งห้อง: ย้ายเฉพาะการสอบที่เป็นของห้องนี้ห้องเดียว (การสอบที่มีหลายห้องเก็บไว้)
    const own = exams.filter(e => e._n === subs.filter(x => x.exam_id === e.id).length);
    $app.innerHTML = `${topbar('สมุดคะแนน ' + title, '/classes')}
      <div class="stats">
        <div class="stat"><span class="muted small">นักเรียน</span><b>${ids.length}</b></div>
        <div class="stat"><span class="muted small">การสอบ</span><b>${exams.length}</b></div>
        <div class="stat"><span class="muted small">เฉลี่ยรวม</span><b>${rows.length ? fmt(rows.reduce((a, r) => a + r.pct, 0) / rows.length) + '%' : '–'}</b></div>
      </div>
      <div class="table-wrap"><table class="t gradebook">
        <thead><tr><th>เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th>${exams.map(e => `<th><a href="#/exam/${e.id}">${head(e)}</a></th>`).join('')}<th>รวม<br><span class="muted small">เต็ม ${fmt(maxTotal)}</span></th><th>%</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${numOf(r.sid) ?? ''}</td><td>${esc(r.sid)}</td><td class="nm"><b>${esc(nameOf(r.sid))}</b></td>${r.sc.map(s => s
          ? `<td><a href="#/sub/${s.id}" class="${s.needs_review ? 'warn-txt' : ''}">${fmt(s.score)}</a></td>` : '<td class="muted">–</td>').join('')}
          <td><b>${fmt(r.total)}</b></td><td>${fmt(r.pct)}</td></tr>`).join('') || `<tr><td colspan="${exams.length + 5}" class="muted">ยังไม่มีผลตรวจ</td></tr>`}</tbody>
      </table></div>
      <p class="muted small">– = ยังไม่ได้สแกน · ตัวเลขสีส้ม = มีข้อรอครูตรวจ · แตะคะแนนเพื่อดูกระดาษคำตอบ</p>
      <div class="row wrap">
        <button class="btn green" id="xlsx" style="flex:1">${I.down} ส่งออก Excel</button>
        <button class="btn" id="pdf" style="flex:1">${I.down} ส่งออก PDF</button>
        ${own.length ? '<button class="btn danger" id="del" style="flex:1">ย้ายทั้งห้องไปถังขยะ</button>' : ''}
      </div>
      <div id="grading"></div>`;
    renderGrading($('#grading'), g);
    $('#xlsx').onclick = async () => {
      const b = $('#xlsx'); b.disabled = true;
      try {
        await downloadXlsx(`สมุดคะแนน_${safeName(title)}.xlsx`, [
          { name: 'สมุดคะแนน', rows: [['เลขที่', 'รหัสนักเรียน', 'ชื่อ-สกุล', ...exams.map(e => [e.subject, e.name].filter(Boolean).join(' - ')), 'รวม', 'ร้อยละ'],
            ...rows.map(r => [numOf(r.sid) ?? '', r.sid, nameOf(r.sid), ...r.sc.map(s => (s ? +s.score : '')), r.total, r.pct]),
            ['', 'คะแนนเต็ม', '', ...exams.map(maxOf), maxTotal, 100]] },
          ...exams.map(e => ({ ...examSheets(e, subs.filter(s => s.exam_id === e.id))[0], name: safeName(e.subject || e.name).slice(0, 28) + '-' + (e.sheet_code ?? e.id) })),
        ]);
        toast('ดาวน์โหลดไฟล์ Excel แล้ว');
      } catch (err) { toast(err.message); } finally { b.disabled = false; }
    };
    $('#pdf').onclick = async () => {
      const b = $('#pdf'); b.disabled = true;
      try { await makePdfReport(`สมุดคะแนน_${safeName(title)}.pdf`, [gradebookSection(g)]); toast('ดาวน์โหลด PDF แล้ว'); }
      catch (err) { toast(err.message); } finally { b.disabled = false; }
    };
    if (own.length) $('#del').onclick = async () => {
      const mixed = exams.length - own.length;
      if (!(await confirmBox(`ย้ายห้อง ${title} ไปถังขยะ?`, `การสอบ ${own.length} รายการของห้องนี้และผลตรวจจะอยู่ในถังขยะ กู้คืนได้ภายใน 30 วัน${mixed ? ` (การสอบที่มีหลายห้อง ${mixed} รายการจะไม่ถูกย้าย)` : ''}`, 'ย้ายไปถังขยะ', true))) return;
      for (const e of own) await db.trashExam(e.id);
      toast(`ย้าย ${own.length} การสอบไปถังขยะแล้ว`); go('/classes');
    };
  }

  // ------------------------------------------------------------------ จัดการข้อมูล: แบ็กอัพ / กู้คืน / ถังขยะ / ลบเป็นชุด
  async function viewData() {
    document.body.classList.add('wide');
    const [exams, trash] = await Promise.all([db.listExams(), db.listTrash()]);
    const terms = [...new Set(exams.map(e => e.term || ''))].sort().reverse();
    const classes = [...new Set(exams.map(e => (e.class_name || '') + '|' + (e.term || '')))].sort();
    const daysLeft = e => Math.max(0, 30 - Math.floor((Date.now() - new Date(e.deleted_at).getTime()) / 864e5));
    $app.innerHTML = `${topbar('จัดการข้อมูล', '/home')}
      <div class="cols">
        <div class="card">
          <h2>สำรองข้อมูล</h2>
          <p class="muted small">ดาวน์โหลดการสอบ เฉลย และคะแนนทั้งหมด (${exams.length} การสอบ) เป็นไฟล์เดียว เก็บไว้ในเครื่องหรือ Google Drive</p>
          <button class="btn" id="backup">${I.down} ดาวน์โหลดไฟล์สำรอง</button>
          <label class="btn secondary" style="cursor:pointer">กู้คืนจากไฟล์สำรอง<input type="file" id="restore" accept=".json,application/json" class="hidden"></label>
          <p class="muted small">กู้คืนจะเพิ่มการสอบที่ยังไม่มีในบัญชี ส่วนที่มีอยู่แล้ว (รหัสบนกระดาษเดียวกัน) จะข้าม ไม่ทับของเดิม</p>
        </div>
        <div class="card">
          <h2>ลบเป็นชุด</h2>
          <label class="f">ทั้งภาคเรียน<select id="term">${terms.map(t => `<option value="${esc(t)}">${t ? esc(t) : 'ไม่ระบุภาคเรียน'} (${exams.filter(e => (e.term || '') === t).length} การสอบ)</option>`).join('')}</select></label>
          <button class="btn danger" id="del-term" ${terms.length ? '' : 'disabled'}>ย้ายทั้งภาคเรียนไปถังขยะ</button>
          <label class="f">ทั้งห้อง<select id="cls">${classes.map(k => { const [c, t] = k.split('|');
            return `<option value="${esc(k)}">${esc(c || 'ไม่ระบุห้อง')}${t ? ' · ' + esc(t) : ''} (${exams.filter(e => (e.class_name || '') + '|' + (e.term || '') === k).length})</option>`; }).join('')}</select></label>
          <button class="btn danger" id="del-cls" ${classes.length ? '' : 'disabled'}>ย้ายทั้งห้องไปถังขยะ</button>
        </div>
      </div>
      <div class="card">
        <div class="row between"><h2>ถังขยะ (${trash.length})</h2>${trash.length ? '<button class="link" id="empty" style="color:var(--bad)">ลบถาวรทั้งหมด</button>' : ''}</div>
        <p class="muted small">การสอบที่ลบจะอยู่ที่นี่ 30 วัน แล้วถูกลบถาวรอัตโนมัติ</p>
        <div class="list">${trash.map(e => `
          <div class="item"><div class="badge b-bad">${daysLeft(e)}<span style="font-size:10px">วัน</span></div>
            <div class="t"><b>${esc(examLabel(e))}</b><span>${e.term ? 'ภาคเรียน ' + esc(e.term) + ' · ' : ''}${e.num_questions} ข้อ</span></div>
            <button class="btn secondary" data-restore="${e.id}" style="width:auto;min-height:44px;font-size:15px">กู้คืน</button>
            <button class="icon-btn" data-purge="${e.id}" aria-label="ลบถาวร" style="color:var(--bad)">${I.close}</button>
          </div>`).join('') || '<p class="muted">ถังขยะว่าง</p>'}</div>
      </div>`;
    $('#backup').onclick = async () => {
      const data = await db.exportAll();
      await deliverFile(new Blob([JSON.stringify(data)], { type: 'application/json' }), `omr-backup-${new Date().toISOString().slice(0, 10)}.json`);
      toast(`ดาวน์โหลดไฟล์สำรองแล้ว (${data.exams.length} การสอบ)`);
    };
    $('#restore').onchange = async ev => {
      const f = ev.target.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!(await confirmBox('กู้คืนจากไฟล์สำรอง?', `ไฟล์นี้มี ${(data.exams || []).length} การสอบ (สำรองเมื่อ ${String(data.exported_at || '').slice(0, 10)})`, 'กู้คืน'))) return;
        const r = await db.importAll(data);
        toast(`กู้คืนแล้ว ${r.added} การสอบ (${r.subs} ผลตรวจ)${r.skipped ? ` · ข้าม ${r.skipped} ที่มีอยู่แล้ว` : ''}`, 5000); render();
      } catch (err) { toast(err instanceof SyntaxError ? 'อ่านไฟล์ไม่ได้ — ต้องเป็นไฟล์ .json ที่ดาวน์โหลดจากแอปนี้' : err.message, 5000); }
      ev.target.value = '';
    };
    const delTerm = $('#del-term');
    if (delTerm) delTerm.onclick = async () => {
      const t = $('#term').value, n = exams.filter(e => (e.term || '') === t).length;
      if (!(await confirmBox(`ย้ายภาคเรียน ${t || '(ไม่ระบุ)'} ไปถังขยะ?`, `${n} การสอบ และผลตรวจทั้งหมด กู้คืนได้ภายใน 30 วัน`, 'ย้ายไปถังขยะ', true))) return;
      toast(`ย้าย ${await db.trashWhere({ term: t })} การสอบไปถังขยะแล้ว`); render();
    };
    const delCls = $('#del-cls');
    if (delCls) delCls.onclick = async () => {
      const [c, t] = $('#cls').value.split('|');
      if (!(await confirmBox(`ย้ายห้อง ${c || '(ไม่ระบุ)'}${t ? ' · ' + t : ''} ไปถังขยะ?`, 'การสอบและผลตรวจทั้งหมดของห้องนี้ กู้คืนได้ภายใน 30 วัน', 'ย้ายไปถังขยะ', true))) return;
      toast(`ย้าย ${await db.trashWhere({ class_name: c, term: t })} การสอบไปถังขยะแล้ว`); render();
    };
    $app.querySelectorAll('[data-restore]').forEach(b => (b.onclick = async () => { await db.restoreExam(+b.dataset.restore); toast('กู้คืนแล้ว'); render(); }));
    $app.querySelectorAll('[data-purge]').forEach(b => (b.onclick = async () => {
      if (await confirmBox('ลบถาวร?', 'การสอบนี้และผลตรวจทั้งหมดจะหายไป กู้คืนไม่ได้', 'ลบถาวร', true)) { await db.purgeExam(+b.dataset.purge); toast('ลบถาวรแล้ว'); render(); }
    }));
    const empty = $('#empty');
    if (empty) empty.onclick = async () => {
      if (!(await confirmBox('ลบถาวรทั้งหมดในถังขยะ?', `${trash.length} การสอบจะหายไป กู้คืนไม่ได้`, 'ลบถาวรทั้งหมด', true))) return;
      for (const e of trash) await db.purgeExam(e.id);
      toast('ล้างถังขยะแล้ว'); render();
    };
  }

  // ------------------------------------------------------------------ แอดมิน
  // ------------------------------------------------------------------ PDF (โหลดเมื่อใช้)
  const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js';
  const PDFJS_URL = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const libs = {};
  function loadLib(url, get, what) {
    if (get()) return Promise.resolve(get());
    if (!libs[url]) libs[url] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = url;
      s.onload = () => res(get()); s.onerror = () => { delete libs[url]; rej(new Error(`โหลด${what}ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต`)); };
      document.head.appendChild(s);
    });
    return libs[url];
  }

  /* รายงาน PDF แบบทางการ: วาดแต่ละหน้าบน canvas (ฟอนต์ไทยถูกต้องเสมอ) แล้วรวมเป็น PDF A4
     sections = [{ title, info: [[หัวข้อ, ค่า]], columns: [{ h, w, align, bold }], rows: [{ cells, muted }],
                   summary: [[หัวข้อ, ค่า]], signers: [ตำแหน่ง], landscape, short }] */
  const FONT_PDF = "'Sarabun', 'TH Sarabun New', " + FONT_TH;
  const termText = t => { const m = String(t || '').match(/^\s*(\d)\s*\/\s*(\d{4})\s*$/); return m ? `ภาคเรียนที่ ${m[1]} ปีการศึกษา ${m[2]}` : t ? `ภาคเรียน ${t}` : ''; };
  async function makePdfReport(filename, sections) {
    const { jsPDF } = await loadLib(JSPDF_URL, () => window.jspdf, 'ตัวสร้าง PDF');
    try { await Promise.all([document.fonts.load(`700 34px Sarabun`), document.fonts.load(`400 26px Sarabun`)]); } catch (err) { /* ฟอนต์สำรอง */ }
    const me = db.user() || {};
    const school = schoolName(), logoSrc = schoolLogo();
    const teacher = me.name && !/@/.test(me.name) ? me.name : '';
    let logo = null; if (logoSrc) { try { logo = await loadImg(logoSrc); } catch (err) { /* ไม่มีตรา */ } }
    const today = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
    const ROW = 46, FOOT = 110;
    const pages = [];
    for (const sec of sections) {
      const land = !!sec.landscape, W = land ? 1754 : 1240, H = land ? 1240 : 1754, M = land ? 100 : 110;
      const headH = sec.columns.some(c => c.h.includes('\n')) ? 78 : 54;
      const infoRows = Math.ceil((sec.info || []).length / 2);
      const top1 = (logo ? 200 : 70) + 160 + infoRows * 44 + 24, topN = 150;
      const lastH = (sec.summary ? 70 + Math.ceil(sec.summary.length / 2) * 44 : 0) + (sec.signers ? 40 + Math.ceil(sec.signers.length / 2) * 175 : 0) + 20;
      const capOf = top => Math.floor((H - FOOT - top - headH) / ROW);
      const chunks = []; let i = 0, first = true;
      do { const cap = capOf(first ? top1 : topN); chunks.push({ rows: sec.rows.slice(i, i + cap), top: first ? top1 : topN }); i += cap; first = false; } while (i < sec.rows.length);
      const lc = chunks[chunks.length - 1];
      if (H - FOOT - (lc.top + headH + Math.max(lc.rows.length, 1) * ROW) < lastH) chunks.push({ rows: null, top: topN });
      chunks.forEach((c, pi) => pages.push({ sec, ...c, land, W, H, M, headH, last: pi === chunks.length - 1, pi, pn: chunks.length }));
    }
    let doc = null;
    pages.forEach((P, idx) => {
      const { sec, W, H, M, headH } = P, tw = W - 2 * M;
      const cvs = document.createElement('canvas'); cvs.width = W; cvs.height = H;
      const g = cvs.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
      const T = (s, x, y, size, bold, align = 'left', color = '#000', maxW = 0) => {
        s = String(s ?? ''); let sz = size; const f = () => { g.font = `${bold ? 700 : 400} ${sz}px ${FONT_PDF}`; }; f();
        if (maxW) { while (sz > size * 0.75 && textW(g, s) > maxW) { sz -= 1; f(); }
          while (s.length > 1 && textW(g, s) > maxW) s = s.slice(0, -2) + '…'; }
        g.fillStyle = color; drawText(g, s, x, y, align); return textW(g, s);
      };
      const hline = (x1, x2, y, w = 1, dash) => { g.save(); g.strokeStyle = '#000'; g.lineWidth = w; if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); g.restore(); };
      if (P.pi === 0) {                                  // หัวกระดาษเต็ม (หน้าแรกของแต่ละห้อง)
        let y = 70;
        if (logo) { const S = 120, k = S / Math.max(logo.width, logo.height); g.drawImage(logo, W / 2 - logo.width * k / 2, 55, logo.width * k, logo.height * k); y = 200; }
        T(sec.title, W / 2, y + 10, 40, true, 'center');
        if (school) T(school, W / 2, y + 60, 32, true, 'center');
        if (sec.term) T(termText(sec.term), W / 2, y + 104, 29, false, 'center');
        hline(M, W - M, y + 138, 2.2); hline(M, W - M, y + 144, 0.8);
        (sec.info || []).forEach(([k, v], i) => {               // ข้อมูลรายวิชา 2 คอลัมน์ แบบเส้นประให้กรอก
          const cx = M + (i % 2) * (tw / 2), cy = y + 182 + Math.floor(i / 2) * 44, colEnd = cx + tw / 2 - 30;
          const lw = T(k, cx, cy, 27, true);
          hline(cx + lw + 10, colEnd, cy + 16, 1, [2, 4]);
          T(v, cx + lw + 20, cy - 2, 27, false, 'left', '#000', colEnd - cx - lw - 24);
        });
      } else {
        T(`${sec.title} (ต่อ)`, M, 80, 27, true); T(sec.short || '', W - M, 80, 25, false, 'right', '#000', tw / 2);
        hline(M, W - M, 108, 1.2);
      }
      // ตาราง
      let y = P.top;
      if (P.rows) {
        const tot = sec.columns.reduce((a, c) => a + c.w, 0), xs = []; let x = M;
        sec.columns.forEach(c => { xs.push(x); x += (c.w / tot) * tw; }); xs.push(M + tw);
        const cx = (i, al) => (al === 'center' ? (xs[i] + xs[i + 1]) / 2 : al === 'right' ? xs[i + 1] - 12 : xs[i] + 12);
        g.fillStyle = '#EDEDED'; g.fillRect(M, y, tw, headH);
        sec.columns.forEach((c, i) => { const ls = c.h.split('\n');
          ls.forEach((l, k) => T(l, cx(i, 'center'), y + headH / 2 + (k - (ls.length - 1) / 2) * 30, k ? 22 : 26, !k, 'center', '#000', xs[i + 1] - xs[i] - 10)); });
        const y0 = y; y += headH;
        P.rows.forEach(r => {
          r.cells.forEach((v, i) => { const c = sec.columns[i], al = c.align || 'left';
            T(v, cx(i, al), y + ROW / 2, 26, c.bold && !r.muted, al, r.muted ? '#555' : '#000', xs[i + 1] - xs[i] - 18); });
          y += ROW; hline(M, M + tw, y, 0.8);
        });
        if (!P.rows.length) { T('— ไม่มีข้อมูล —', W / 2, y + ROW / 2, 26, false, 'center', '#555'); y += ROW; }
        g.strokeStyle = '#000'; g.lineWidth = 0.8; xs.slice(1, -1).forEach(xx => { g.beginPath(); g.moveTo(xx, y0); g.lineTo(xx, y); g.stroke(); });
        hline(M, M + tw, y0 + headH, 1.4); g.lineWidth = 1.8; g.strokeRect(M, y0, tw, y - y0);
      }
      if (P.last) {
        y += 34;
        if (sec.summary) {                                         // ตารางสรุปผล 4 ช่อง
          T(sec.summaryTitle || 'สรุปผล', M, y + 6, 28, true); y += 30;
          const n = Math.ceil(sec.summary.length / 2), y0 = y, cw = [0.3, 0.2, 0.3, 0.2].map(f => f * tw);
          sec.summary.forEach(([k, v], i) => {
            const col = Math.floor(i / n), row = i % n, bx = M + col * (cw[0] + cw[1]), by = y0 + row * 44;
            g.fillStyle = '#F4F4F4'; g.fillRect(bx, by, cw[0], 44);
            T(k, bx + 12, by + 22, 25, false, 'left', '#000', cw[0] - 20); T(v, bx + cw[0] + cw[1] / 2, by + 22, 25, true, 'center', '#000', cw[1] - 12);
          });
          g.strokeStyle = '#000'; g.lineWidth = 0.8;
          for (let r = 1; r < n; r++) hline(M, M + tw, y0 + r * 44, 0.8);
          let xx = M; cw.slice(0, 3).forEach(w => { xx += w; g.beginPath(); g.moveTo(xx, y0); g.lineTo(xx, y0 + n * 44); g.stroke(); });
          g.lineWidth = 1.6; g.strokeRect(M, y0, tw, n * 44);
          y = y0 + n * 44 + 30;
        }
        if (sec.signers) {                                          // ลงนาม: 2 ช่องต่อแถว ช่องสุดท้ายกึ่งกลาง
          sec.signers.forEach((role, i) => {
            const rowsN = Math.ceil(sec.signers.length / 2), row = Math.floor(i / 2), alone = i === sec.signers.length - 1 && sec.signers.length % 2;
            const bx = alone ? W / 2 : M + (i % 2 ? tw * 0.75 : tw * 0.25), by = y + 40 + row * 175;
            T('ลงชื่อ .............................................', bx, by, 27, false, 'center');
            T(`( ${i === 0 && teacher ? teacher : '.............................................'} )`, bx, by + 46, 27, false, 'center');
            T(role, bx, by + 90, 27, false, 'center');
          });
        }
      }
      hline(M, W - M, H - 78, 0.8);
      T(`ออกรายงานเมื่อวันที่ ${today}`, M, H - 52, 21, false, 'left', '#333');
      T(`หน้า ${idx + 1} / ${pages.length}`, W - M, H - 52, 21, false, 'right', '#333');
      const o = P.land ? 'landscape' : 'portrait';
      if (!doc) doc = new jsPDF({ orientation: o, unit: 'mm', format: 'a4', compress: true }); else doc.addPage('a4', o);
      doc.addImage(cvs.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, P.land ? 297 : 210, P.land ? 210 : 297, undefined, 'FAST');
    });
    await deliverFile(doc.output('blob'), filename);
  }
  const pctTxt = (a, b) => (b ? fmt(Math.round((1000 * a) / b) / 10) : '0');
  const stat = list => { const v = list.map(Number); if (!v.length) return null;
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    return { n: v.length, mean, max: Math.max(...v), min: Math.min(...v), sd: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) }; };
  const SIGNERS = ['ครูผู้สอน', 'หัวหน้ากลุ่มสาระการเรียนรู้', 'รองผู้อำนวยการกลุ่มบริหารวิชาการ'];
  const teacherName = () => { const n = (db.user() || {}).name || ''; return /@/.test(n) ? '' : n; };
  const PASS = 0.5;                                   // เกณฑ์ผ่านร้อยละ 50

  /* PDF ผลสอบ 1 การสอบ: หน้าละห้อง (รวมคนในทะเบียนที่ไม่มีคะแนน) + หน้าสรุปทุกห้อง */
  async function examPdf(e, subs) {
    const R = byRoom(subs, e), full = subs.length ? +subs[0].max_score : e.num_questions, sets = e.num_sets > 1;
    const cols = [{ h: 'เลขที่', w: 7, align: 'center' }, { h: 'เลขประจำตัว', w: 13, align: 'center' }, { h: 'ชื่อ - นามสกุล', w: sets ? 32 : 36 },
      ...(sets ? [{ h: 'ชุด', w: 6, align: 'center' }] : []), { h: `คะแนนที่ได้\n(เต็ม ${fmt(full)})`, w: 13, align: 'center', bold: true },
      { h: 'ร้อยละ', w: 10, align: 'center' }, { h: 'หมายเหตุ', w: 17, align: 'center' }];
    const base = [['รายวิชา', e.subject || e.name], ['รหัสวิชา', e.subject_code || '-'], ['การสอบ', e.name]];
    const passN = l => l.filter(s => +s.score >= full * PASS).length;
    const secs = R.map(([room, list]) => {
      const have = new Set(list.map(s => sidKey(s.student_id)));
      const miss = room ? [...ROSTER.values()].filter(x => normRoom(x.class_name) === room && !have.has(sidKey(x.student_id))) : [];
      const rows = [...list.map(s => ({ id: s.student_id, s })), ...miss.map(x => ({ id: x.student_id, s: null }))]
        .sort((a, b) => bySeat(a.id, b.id)).map(({ id, s }) => ({ muted: !s,
          cells: [numOf(id) ?? '', id, nameOf(id), ...(sets ? [s ? s.exam_set : ''] : []), s ? fmt(s.score) : '-', s ? pctTxt(s.score, s.max_score) : '-',
            !s ? 'ไม่มีคะแนน' : s.needs_review ? 'รอตรวจ' : ''] }));
      const st = stat(list.map(s => s.score)), p = passN(list);
      return { title: 'แบบรายงานผลการสอบ', term: e.term, short: `ชั้น ${room || '-'} · ${e.subject || ''} ${e.name}`,
        info: [...base, ['ชั้น', room || 'ไม่ระบุ'], ['คะแนนเต็ม', `${fmt(full)} คะแนน`], ['ครูผู้สอน', teacherName()]],
        columns: cols, rows, signers: SIGNERS, summaryTitle: 'สรุปผลการสอบ',
        summary: [['จำนวนนักเรียนทั้งหมด', `${list.length + miss.length} คน`], ['เข้าสอบ / มีคะแนน', `${list.length} คน`], ['ไม่มีคะแนน', `${miss.length} คน`],
          ['คะแนนเฉลี่ย', st ? fmt(st.mean) : '-'], ['ร้อยละเฉลี่ย', st ? pctTxt(st.mean, full) : '-'],
          ['ส่วนเบี่ยงเบนมาตรฐาน', st ? fmt(st.sd) : '-'], ['คะแนนสูงสุด', st ? fmt(st.max) : '-'], ['คะแนนต่ำสุด', st ? fmt(st.min) : '-'],
          [`ผ่านเกณฑ์ (ร้อยละ ${PASS * 100} ขึ้นไป)`, `${p} คน (${pctTxt(p, list.length)}%)`], ['ไม่ผ่านเกณฑ์', `${list.length - p} คน`]] };
    });
    if (R.length > 1) {
      const all = stat(subs.map(s => s.score)), p = passN(subs);
      secs.unshift({ title: 'สรุปผลการสอบรายห้อง', term: e.term, short: `${e.subject || ''} ${e.name}`,
        info: [...base, ['จำนวนห้อง', `${R.length} ห้อง`], ['คะแนนเต็ม', `${fmt(full)} คะแนน`], ['ครูผู้สอน', teacherName()]],
        columns: [{ h: 'ชั้น', w: 14, align: 'center' }, { h: 'เข้าสอบ\n(คน)', w: 11, align: 'center' }, { h: 'คะแนน\nเฉลี่ย', w: 11, align: 'center', bold: true },
          { h: 'ร้อยละ\nเฉลี่ย', w: 11, align: 'center' }, { h: 'S.D.', w: 10, align: 'center' }, { h: 'สูงสุด', w: 10, align: 'center' },
          { h: 'ต่ำสุด', w: 10, align: 'center' }, { h: `ผ่านเกณฑ์\n(คน / ร้อยละ)`, w: 16, align: 'center' }],
        rows: R.map(([room, l]) => { const st = stat(l.map(s => s.score)), q = passN(l);
          return { cells: [room || 'ไม่ระบุ', l.length, fmt(st.mean), pctTxt(st.mean, full), fmt(st.sd), fmt(st.max), fmt(st.min), `${q} / ${pctTxt(q, l.length)}`] }; }),
        signers: SIGNERS, summaryTitle: 'สรุปรวมทุกห้อง',
        summary: [['เข้าสอบรวม', `${all.n} คน`], ['คะแนนเฉลี่ยรวม', `${fmt(all.mean)} (${pctTxt(all.mean, full)}%)`],
          ['คะแนนสูงสุด', fmt(all.max)], ['คะแนนต่ำสุด', fmt(all.min)], [`ผ่านเกณฑ์ร้อยละ ${PASS * 100}`, `${p} คน (${pctTxt(p, all.n)}%)`], ['ส่วนเบี่ยงเบนมาตรฐาน', fmt(all.sd)]] });
    }
    await makePdfReport(`รายงานผลการสอบ_${safeName(examLabel(e))}.pdf`, secs);
  }

  /* ข้อมูลสมุดคะแนนของห้อง (ใช้ทั้งหน้าจอ / Excel / PDF) */
  function gradebookData(g) {
    const c = g.c;
    const exams = g.exams.sort((a, b) => (a.subject || '').localeCompare(b.subject || '', 'th') || a.created_at.localeCompare(b.created_at));
    const subs = g.subs;
    const inRoster = c ? [...ROSTER.values()].filter(x => normRoom(x.class_name) === c).map(x => x.student_id) : [];
    const known = new Set(subs.map(s => sidKey(s.student_id)));
    const ids = [...new Set([...subs.map(s => s.student_id), ...inRoster.filter(i => !known.has(sidKey(i)))])].sort(bySeat);
    const cell = {}; subs.forEach(s => { cell[sidKey(s.student_id) + '|' + s.exam_id] = s; });
    const maxOf = e => { const s = subs.find(x => x.exam_id === e.id); return s ? +s.max_score : e.num_questions; };
    const maxTotal = exams.reduce((a, e) => a + maxOf(e), 0);
    const rows = ids.map(sid => {
      const sc = exams.map(e => cell[sidKey(sid) + '|' + e.id]);
      const total = sc.reduce((a, s) => a + (s ? +s.score : 0), 0);
      return { sid, sc, total, pct: maxTotal ? Math.round((1000 * total) / maxTotal) / 10 : 0, missing: sc.filter(s => !s).length };
    });
    return { exams, subs, ids, rows, maxOf, maxTotal };
  }
  function gradebookSection(g) {
    const { exams, rows, maxOf, maxTotal } = gradebookData(g);
    const many = exams.length > 3, pcts = rows.filter(r => r.missing < exams.length).map(r => r.pct), st = stat(pcts);
    const p = pcts.filter(x => x >= PASS * 100).length;
    return { title: 'แบบบันทึกคะแนนรวมรายห้อง', term: g.t, short: `ชั้น ${g.c || '-'}`, landscape: many,
      info: [['ชั้น', g.c || 'ไม่ระบุ'], ['จำนวนนักเรียน', `${rows.length} คน`], ['จำนวนการสอบ', `${exams.length} ครั้ง`], ['คะแนนเต็มรวม', `${fmt(maxTotal)} คะแนน`],
        ['ครูผู้สอน', teacherName()], ['รายวิชา', [...new Set(exams.map(e => e.subject).filter(Boolean))].join(', ') || '-']],
      columns: [{ h: 'เลขที่', w: 6, align: 'center' }, { h: 'เลขประจำตัว', w: 10, align: 'center' }, { h: 'ชื่อ - นามสกุล', w: many ? 24 : 30 },
        ...exams.map(e => ({ h: `${e.subject || e.name}
${e.subject ? e.name + ' ' : ''}(${fmt(maxOf(e))})`, w: 10, align: 'center' })),
        { h: `รวม
(${fmt(maxTotal)})`, w: 9, align: 'center', bold: true }, { h: 'ร้อยละ', w: 8, align: 'center' }],
      rows: rows.map(r => ({ muted: r.missing === exams.length, cells: [numOf(r.sid) ?? '', r.sid, nameOf(r.sid), ...r.sc.map(s => (s ? fmt(s.score) : '-')), r.missing === exams.length ? '-' : fmt(r.total), r.missing === exams.length ? '-' : fmt(r.pct)] })),
      signers: SIGNERS, summaryTitle: 'สรุปผล',
      summary: [['จำนวนนักเรียน', `${rows.length} คน`], ['มีคะแนนอย่างน้อย 1 ครั้ง', `${pcts.length} คน`], ['ร้อยละเฉลี่ย', st ? fmt(st.mean) : '-'],
        ['ร้อยละสูงสุด / ต่ำสุด', st ? `${fmt(st.max)} / ${fmt(st.min)}` : '-'], [`ผ่านเกณฑ์ร้อยละ ${PASS * 100}`, `${p} คน`], ['ไม่ผ่านเกณฑ์', `${pcts.length - p} คน`]] };
  }

  // ------------------------------------------------------------------ ตัดเกรด (ต่อ วิชา × ห้อง × ภาคเรียน)
  const GRADE_DEFAULT = () => ({
    cats: [{ id: 'c', name: 'คะแนนเก็บ', weight: 70 }, { id: 'm', name: 'กลางภาค', weight: 10 }, { id: 'f', name: 'ปลายภาค', weight: 20 }],
    cuts: [[80, '4'], [75, '3.5'], [70, '3'], [65, '2.5'], [60, '2'], [55, '1.5'], [50, '1'], [0, '0']],
    missing: 'zero', round: true, exams: {} });
  const guessCat = e => (/ปลาย/.test(e.name) ? 'f' : /กลาง/.test(e.name) ? 'm' : 'c');
  const subjOf = e => e.subject || e.name;
  /* คะแนนหมวด = คะแนนรวมของการสอบในหมวด ÷ คะแนนเต็มรวม × น้ำหนัก · รวม = ผลรวมหมวด ÷ น้ำหนักรวม × 100 */
  function computeGrades(g, subject, cfg) {
    const sub = { ...g, exams: g.exams.filter(e => subjOf(e) === subject) };
    const { exams, rows, maxOf } = gradebookData(sub);
    const catOf = e => cfg.exams[e.id] || guessCat(e);
    const cats = cfg.cats.map(c => ({ ...c, exams: exams.filter(e => catOf(e) === c.id) })).filter(c => c.exams.length);
    const wsum = cats.reduce((a, c) => a + (+c.weight || 0), 0) || 1;
    const out = rows.map(r => {
      let missing = 0;
      const cs = cats.map(c => {
        let sc = 0, mx = 0;
        c.exams.forEach(e => { const s = r.sc[exams.indexOf(e)]; mx += maxOf(e); if (s) sc += +s.score; else missing++; });
        return mx ? (sc / mx) * (+c.weight || 0) : 0;
      });
      const total = (cs.reduce((a, b) => a + b, 0) / wsum) * 100;
      const t = cfg.round ? Math.round(total) : total;
      const grade = missing && cfg.missing === 'r' ? 'ร' : (cfg.cuts.slice().sort((a, b) => b[0] - a[0]).find(([c]) => t >= c) || [0, '0'])[1];
      return { sid: r.sid, cs, total, grade, missing, none: r.missing === exams.length };
    });
    const dist = {}; out.filter(r => !r.none).forEach(r => { dist[r.grade] = (dist[r.grade] || 0) + 1; });
    return { exams, cats, wsum, rows: out, dist, catOf };
  }
  async function renderGrading(box, g) {
    const subjects = [...new Set(g.exams.map(subjOf))].sort((a, b) => a.localeCompare(b, 'th'));
    if (!subjects.length) { box.innerHTML = ''; return; }
    let subject = box.dataset.subject && subjects.includes(box.dataset.subject) ? box.dataset.subject : subjects[0];
    const key = () => ({ subject, class_name: g.c || '', term: g.t || '' });
    let cfg = { ...GRADE_DEFAULT(), ...((await db.getGradeSettings(key()).catch(() => null)) || {}) };
    let rt = 0; const redraw = () => { clearTimeout(rt); rt = setTimeout(draw, 0); };   // เลื่อนวาดใหม่ ไม่ให้ชนกับ blur ของช่องที่กำลังแก้
    const draw = () => {
      const R = computeGrades(g, subject, cfg), gradesOrder = cfg.cuts.map(c => c[1]).concat(cfg.missing === 'r' ? ['ร'] : []);
      box.innerHTML = `<div class="card"><div class="row between" style="align-items:center"><b>ตัดเกรด</b>
          ${subjects.length > 1 ? `<select id="g-subj" style="width:auto">${subjects.map(x => `<option ${x === subject ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<span class="muted small">${esc(subject)}</span>`}</div>
        <details id="g-set"${box.dataset.open ? ' open' : ''}><summary class="small"><b>ตั้งค่าสัดส่วนคะแนนและเกณฑ์</b> — ${R.cats.map(c => `${esc(c.name)} ${c.weight}`).join(' : ')}${R.wsum !== 100 ? ` <span class="warn-txt">(รวม ${R.wsum} → ปรับเป็น 100)</span>` : ''}</summary>
          <div class="small muted" style="margin-top:8px">การสอบแต่ละครั้งนับเป็นหมวดไหน</div>
          ${R.exams.map(e => `<div class="row" style="align-items:center;gap:8px;margin:4px 0"><span style="flex:1">${esc(e.name)}</span>
            <select data-ex="${e.id}" style="width:auto">${cfg.cats.map(c => `<option value="${c.id}" ${R.catOf(e) === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>`).join('')}
          <div class="small muted" style="margin-top:8px">น้ำหนักแต่ละหมวด (รวมควรเป็น 100)</div>
          <div class="row wrap" style="gap:8px">${cfg.cats.map((c, i) => `<label class="f" style="width:110px">${esc(c.name)}<input type="number" min="0" max="100" data-w="${i}" value="${c.weight}"></label>`).join('')}</div>
          <div class="small muted" style="margin-top:8px">เกณฑ์ตัดเกรด (คะแนนรวมตั้งแต่ … ได้เกรด)</div>
          <div class="cut-grid">${cfg.cuts.map(([c, gr], i) => `<label class="chk"><input type="number" min="0" max="100" data-cut="${i}" value="${c}" style="width:78px"> → <b>${esc(gr)}</b></label>`).join('')}</div>
          <label class="chk"><input type="checkbox" id="g-round" ${cfg.round ? 'checked' : ''}> ปัดเศษคะแนนรวมเป็นจำนวนเต็มก่อนตัดเกรด (.5 ปัดขึ้น)</label>
          <label class="chk"><input type="checkbox" id="g-r" ${cfg.missing === 'r' ? 'checked' : ''}> ขาดสอบครั้งใดครั้งหนึ่ง → ให้ "ร" (ไม่ติ๊ก = นับครั้งที่ขาดเป็น 0)</label>
          <button class="btn sm" id="g-save" style="width:auto;margin-top:6px">บันทึกการตั้งค่า</button></details>
        <div class="table-wrap"><table class="t grades">
          <thead><tr><th>เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th>${R.cats.map(c => `<th>${esc(c.name)}<br><span class="muted small">(${c.weight})</span></th>`).join('')}<th>รวม<br><span class="muted small">(100)</span></th><th>เกรด</th></tr></thead>
          <tbody>${R.rows.map(r => `<tr class="${r.none ? 'muted' : ''}"><td>${numOf(r.sid) ?? ''}</td><td>${esc(r.sid)}</td><td class="nm">${esc(nameOf(r.sid))}</td>
            ${r.cs.map(v => `<td>${r.none ? '-' : fmt(Math.round(v * 100) / 100)}</td>`).join('')}<td><b>${r.none ? '-' : fmt(Math.round(r.total * 100) / 100)}</b></td>
            <td><b>${r.none ? '-' : esc(r.grade)}</b>${r.missing && !r.none ? `<br><span class="small warn-txt">ขาด ${r.missing}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <p class="small">${gradesOrder.filter(x => R.dist[x]).map(x => `เกรด ${esc(x)}: <b>${R.dist[x]}</b>`).join(' · ') || 'ยังไม่มีคะแนน'}</p>
        <div class="row wrap"><button class="btn green" id="g-xlsx" style="flex:1">${I.down} Excel สำหรับกรอก SGS</button><button class="btn" id="g-pdf" style="flex:1">${I.down} PDF แบบสรุปผลการเรียน</button></div></div>`;
      const s = box.querySelector('#g-subj'); if (s) s.onchange = async () => { box.dataset.subject = s.value; renderGrading(box, g); };
      box.querySelector('#g-set').ontoggle = ev => { box.dataset.open = ev.target.open ? '1' : ''; };
      box.querySelectorAll('[data-ex]').forEach(el => (el.onchange = () => { cfg.exams[el.dataset.ex] = el.value; redraw(); }));
      box.querySelectorAll('[data-w]').forEach(el => (el.onchange = () => { cfg.cats[+el.dataset.w].weight = Math.max(0, +el.value || 0); redraw(); }));
      box.querySelectorAll('[data-cut]').forEach(el => (el.onchange = () => { cfg.cuts[+el.dataset.cut][0] = Math.max(0, Math.min(100, +el.value || 0)); redraw(); }));
      box.querySelector('#g-round').onchange = ev => { cfg.round = ev.target.checked; redraw(); };
      box.querySelector('#g-r').onchange = ev => { cfg.missing = ev.target.checked ? 'r' : 'zero'; redraw(); };
      box.querySelector('#g-save').onclick = async () => { try { await db.saveGradeSettings(key(), cfg); toast('บันทึกการตั้งค่าเกรดแล้ว'); } catch (err) { toast(err.message, 5000); } };
      const title = `${subject}_${g.c || 'ไม่ระบุห้อง'}${g.t ? '_' + g.t : ''}`;
      box.querySelector('#g-xlsx').onclick = async () => {
        const head = ['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...R.cats.map(c => `${c.name} (${c.weight})`), 'รวม (100)', 'เกรด'];
        await downloadXlsx(`เกรด_${safeName(title)}.xlsx`, [
          { name: 'สำหรับกรอก SGS', rows: [head, ...R.rows.map(r => [numOf(r.sid) ?? '', r.sid, nameOf(r.sid), ...r.cs.map(v => (r.none ? '' : Math.round(v * 100) / 100)), r.none ? '' : Math.round(r.total * 100) / 100, r.none ? '' : r.grade])] },
          { name: 'รายละเอียด', rows: [['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', ...R.exams.map(e => `${e.name} [${cfg.cats.find(c => c.id === R.catOf(e)).name}]`)],
            ...R.rows.map(r => { const gr = gradebookData({ ...g, exams: R.exams }).rows.find(x => x.sid === r.sid); return [numOf(r.sid) ?? '', r.sid, nameOf(r.sid), ...gr.sc.map(s2 => (s2 ? +s2.score : ''))]; })] },
          { name: 'เกณฑ์', rows: [['หมวด', 'น้ำหนัก'], ...R.cats.map(c => [c.name, c.weight]), [], ['คะแนนรวมตั้งแต่', 'เกรด'], ...cfg.cuts, [], ['ปัดเศษก่อนตัดเกรด', cfg.round ? 'ใช่' : 'ไม่'], ['ขาดสอบ', cfg.missing === 'r' ? 'ให้ ร' : 'นับเป็น 0']] },
        ]);
      };
      box.querySelector('#g-pdf').onclick = async () => {
        const b = box.querySelector('#g-pdf'); b.disabled = true;
        try {
          await makePdfReport(`สรุปผลการเรียน_${safeName(title)}.pdf`, [{
            title: 'แบบสรุปผลการเรียน', term: g.t, short: `ชั้น ${g.c || '-'} · ${subject}`, landscape: R.cats.length > 3,
            info: [['รายวิชา', subject], ['ชั้น', g.c || 'ไม่ระบุ'], ['สัดส่วนคะแนน', R.cats.map(c => c.weight).join(' : ')], ['ครูผู้สอน', teacherName()]],
            columns: [{ h: 'เลขที่', w: 7, align: 'center' }, { h: 'เลขประจำตัว', w: 12, align: 'center' }, { h: 'ชื่อ - นามสกุล', w: 32 },
              ...R.cats.map(c => ({ h: `${c.name}\n(${c.weight})`, w: 11, align: 'center' })), { h: 'รวม\n(100)', w: 10, align: 'center', bold: true }, { h: 'เกรด', w: 8, align: 'center', bold: true }],
            rows: R.rows.map(r => ({ muted: r.none, cells: [numOf(r.sid) ?? '', r.sid, nameOf(r.sid), ...r.cs.map(v => (r.none ? '-' : fmt(Math.round(v * 100) / 100))), r.none ? '-' : fmt(Math.round(r.total * 100) / 100), r.none ? '-' : r.grade] })),
            summaryTitle: 'จำนวนนักเรียนแต่ละระดับผลการเรียน',
            summary: gradesOrder.map(x => [`เกรด ${x}`, `${R.dist[x] || 0} คน`]), signers: SIGNERS }]);
        } catch (err) { toast(err.message, 5000); } finally { b.disabled = false; }
      };
    };
    draw();
  }

  /* นำเข้ารายชื่อจาก PDF: มีตัวหนังสือ → อ่านตรง ๆ · เป็นภาพสแกน → แปลงหน้าเป็นภาพแล้ว OCR */
  async function pdfRoster(file, onProgress) {
    const pdfjs = await loadLib(PDFJS_URL, () => window.pdfjsLib, 'ตัวอ่าน PDF');
    pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    onProgress('กำลังเปิด PDF…');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const text = [];
    for (let p = 1; p <= doc.numPages; p++) text.push(...Roster.pdfItemsToRows((await (await doc.getPage(p)).getTextContent()).items));
    const rows = Roster.fromTable(text);
    if (rows.length >= 3 && rows.filter(r => r.name).length >= rows.length * 0.8) return { rows, imgs: null };
    const out = [], imgs = [];                                      // PDF ที่เป็นภาพสแกน
    for (let p = 1; p <= Math.min(doc.numPages, 20); p++) {
      onProgress(`หน้า ${p}/${doc.numPages}: แปลงเป็นภาพ…`);
      const page = await doc.getPage(p), vp0 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: 2200 / Math.max(vp0.width, vp0.height) });
      const cvs = document.createElement('canvas'); cvs.width = vp.width; cvs.height = vp.height;
      await page.render({ canvasContext: cvs.getContext('2d'), viewport: vp }).promise;
      const r = await ocrRoster(cvs, t => onProgress(`หน้า ${p}/${doc.numPages}: ${t}`), out.length ? out[out.length - 1].class_name : '');
      out.push(...r.rows); imgs.push(r.preview);
    }
    return { rows: out, imgs };
  }

  // ------------------------------------------------------------------ ทะเบียนนักเรียน (แอดมินแก้ได้ · ครูดูได้)
  let stuClass = null, importRows = null, importSrc = null, importRepl = false;
  async function viewStudents() {
    document.body.classList.add('wide');
    const admin = db.user().role === 'admin';
    await loadRoster(true);
    if (importRows) return viewImportPreview();
    const all = [...ROSTER.values()];
    const classes = [...new Set(all.map(x => normRoom(x.class_name)))].sort((a, b) => (a || '\uffff').localeCompare(b || '\uffff', 'th', { numeric: true }));
    if (stuClass === null || !classes.includes(stuClass)) stuClass = classes[0] ?? '';
    const list = all.filter(x => normRoom(x.class_name) === stuClass).sort((a, b) => bySeat(a.student_id, b.student_id));
    $app.innerHTML = `${topbar('ทะเบียนนักเรียน', admin ? '/admin' : '/home')}
      <div class="stats">
        <div class="stat"><span class="muted small">นักเรียน</span><b>${all.length}</b></div>
        <div class="stat"><span class="muted small">ห้อง</span><b>${classes.filter(Boolean).length}</b></div>
      </div>
      ${admin ? `<div class="card"><b>เพิ่มรายชื่อ</b>
        <p class="muted small">รหัสที่มีอยู่แล้วจะถูกอัปเดต (ชื่อ ห้อง เลขที่) ไม่ซ้ำซ้อน</p>
        <div class="row wrap">
          <label class="btn green" style="flex:1;cursor:pointer">${I.down} นำเข้าไฟล์ Excel / CSV / PDF<input type="file" id="xl" accept=".xlsx,.xls,.csv,.ods,.pdf,application/pdf" class="hidden"></label>
          <label class="btn" style="flex:1;cursor:pointer">${I.photo} ถ่าย/เลือกรูปใบรายชื่อ<input type="file" id="img" accept="image/*" multiple class="hidden"></label>
          <button class="btn secondary" id="add" style="flex:1">เพิ่มทีละคน</button>
        </div>
        <p class="muted small" style="margin:0">ไฟล์ Excel/PDF ควรมีหัวคอลัมน์ เช่น <b>เลขที่ · เลขประจำตัว · ชื่อ-นามสกุล · ชั้น/ห้อง</b> (หรือชื่อห้องอยู่บรรทัดหัวกระดาษ/ชื่อชีต) · รูปถ่ายแอปจะอ่านให้แล้วให้ตรวจแก้ก่อนบันทึก</p>
        <p id="prog" class="small" style="margin:0"></p></div>` : ''}
      ${classes.length ? `<div class="row wrap" style="align-items:flex-end">
        <label class="f grow">ห้อง<select id="cls">${classes.map(c => `<option value="${esc(c)}" ${c === stuClass ? 'selected' : ''}>${esc(c || 'ไม่ระบุห้อง')} (${all.filter(x => normRoom(x.class_name) === c).length})</option>`).join('')}</select></label>
        ${admin ? '<button class="btn danger sm" id="delcls" style="width:auto">ลบทั้งห้องนี้</button>' : ''}</div>
      <div class="table-wrap"><table class="t">
        <thead><tr><th>เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th>${admin ? '<th></th>' : ''}</tr></thead>
        <tbody>${list.map(x => `<tr><td>${x.number ?? ''}</td><td>${esc(x.student_id)}</td><td><b>${esc(x.name)}</b></td>
          ${admin ? `<td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn secondary sm" data-ed="${esc(x.student_id)}">แก้</button><button class="btn secondary sm" data-del="${esc(x.student_id)}">ลบ</button></div></td>` : ''}</tr>`).join('')}</tbody>
      </table></div>` : '<div class="card"><p class="muted">ยังไม่มีรายชื่อนักเรียน</p></div>'}
      ${admin ? `<div class="card"><b>สำรองข้อมูล</b>
        <p class="muted small" style="margin:0">ทะเบียนนักเรียน + วิชา/ห้องที่ครูสอน (ผลสอบของครูแต่ละคนสำรองที่หน้า "จัดการข้อมูล")</p>
        <div class="row wrap"><button class="btn secondary" id="bk" style="flex:1">${I.down} ดาวน์โหลดไฟล์สำรอง</button>
          <label class="btn secondary" style="flex:1;cursor:pointer">กู้คืนจากไฟล์สำรอง<input type="file" id="rs" accept=".json,application/json" class="hidden"></label>
          <button class="btn secondary" id="xlout" style="flex:1">${I.down} ทะเบียนเป็น Excel</button></div></div>
      <div class="card"><b>ขึ้นภาคเรียน/ปีการศึกษาใหม่</b>
        <p class="muted small" style="margin:0">ก่อนเปลี่ยนแปลง แอปจะดาวน์โหลดไฟล์สำรองให้อัตโนมัติ กู้คืนได้ถ้าผิดพลาด</p>
        <div class="row wrap"><button class="btn secondary" id="promote" style="flex:1">เลื่อนชั้นทั้งโรงเรียน</button>
          <button class="btn danger" id="wipe" style="flex:1">ลบทะเบียนทั้งหมด</button></div>
        <p class="muted small" style="margin:0">เปลี่ยนรายชื่อทั้งห้อง: นำเข้าไฟล์ใหม่ แล้วติ๊ก "แทนที่ทั้งห้อง" ในหน้าตรวจรายชื่อ · ล้างวิชาที่ครูสอน: หน้าแอดมิน → วิชา/ห้องที่ครูสอน</p></div>` : ''}`;
    const cls = $('#cls'); if (cls) cls.onchange = () => { stuClass = cls.value; render(); };
    if (!admin) return;
    const prog = t => { $('#prog').textContent = t; };
    $('#xl').onchange = async ev => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      try {
        prog('กำลังอ่านไฟล์…');
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
          const r = await pdfRoster(f, prog); prog('');
          if (!r.rows.length) throw new Error('ไม่พบรายชื่อใน PDF — ต้องมีเลขประจำตัวและชื่อ');
          importRows = r.rows; importSrc = r.imgs ? { kind: 'image', imgs: r.imgs } : { kind: 'file', name: f.name }; return render();
        }
        const X = await loadXLSX(), wb = X.read(await f.arrayBuffer(), { type: 'array' });
        const rows = wb.SheetNames.flatMap(n => Roster.fromTable(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' }), n));
        if (!rows.length) throw new Error('ไม่พบรายชื่อในไฟล์ — ต้องมีคอลัมน์รหัส/เลขประจำตัว และชื่อ');
        importRows = rows; importSrc = { kind: 'file', name: f.name }; render();
      } catch (err) { prog(''); toast(err.message, 5000); }
    };
    $('#img').onchange = async ev => {
      const files = [...ev.target.files]; ev.target.value = ''; if (!files.length) return;
      try {
        const rows = [], imgs = [];
        for (let i = 0; i < files.length; i++) {
          const r = await ocrRoster(files[i], t => prog(`รูป ${i + 1}/${files.length}: ${t}`));
          rows.push(...r.rows); imgs.push(r.preview);
        }
        if (!rows.length) throw new Error('อ่านรายชื่อจากรูปไม่ได้ — ถ่ายให้ตรง สว่าง เห็นทั้งตาราง แล้วลองใหม่');
        importRows = rows; importSrc = { kind: 'image', imgs }; render();
      } catch (err) { prog(''); toast(err.message, 5000); }
    };
    $('#bk').onclick = () => schoolBackup();
    $('#xlout').onclick = async () => {
      const rows = [...ROSTER.values()].sort((a, b) => normRoom(a.class_name).localeCompare(normRoom(b.class_name), 'th', { numeric: true }) || bySeat(a.student_id, b.student_id));
      await downloadXlsx(`ทะเบียนนักเรียน_${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: 'ทะเบียน', rows: [['เลขที่', 'เลขประจำตัว', 'ชื่อ-สกุล', 'ชั้น/ห้อง'], ...rows.map(x => [x.number ?? '', x.student_id, x.name, normRoom(x.class_name)])] }]);
    };
    $('#rs').onchange = async ev => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (d.kind !== 'omr-school-backup') throw new Error('ไม่ใช่ไฟล์สำรองทะเบียน (ไฟล์สำรองผลสอบให้กู้ที่หน้า "จัดการข้อมูล")');
        if (!(await confirmBox('กู้คืนทะเบียนและวิชาที่สอน?', `นักเรียน ${d.students.length} คน · วิชา/ห้อง ${d.teaching.length} รายการ (สำรองเมื่อ ${new Date(d.created_at).toLocaleString('th-TH')}) — รวมเข้ากับข้อมูลปัจจุบัน รหัสเดียวกันจะถูกแทนด้วยข้อมูลในไฟล์`, 'กู้คืน'))) return;
        await db.saveStudents(d.students);
        const T = await db.listTeachers(), byEmail = new Map(T.map(t => [t.email, t.id]));
        const tr = d.teaching.filter(r => byEmail.has(r.teacher_email)).map(r => ({ teacher_id: byEmail.get(r.teacher_email), subject_code: r.subject_code, subject: r.subject, class_name: r.class_name }));
        if (tr.length && db.addTeaching) await db.addTeaching(tr);
        const lost = d.teaching.length - tr.length;
        toast(`กู้คืนแล้ว: นักเรียน ${d.students.length} คน · วิชา/ห้อง ${tr.length} รายการ${lost ? ` (ข้าม ${lost} รายการของครูที่ไม่มีบัญชีแล้ว)` : ''}`, 5000); render();
      } catch (err) { toast(err.message, 5000); }
    };
    $('#promote').onclick = async () => {
      const all = [...ROSTER.values()], g = x => { const m = normRoom(x.class_name).match(/^([มป])\.(\d+)\/(\d+)$/); return m ? { p: m[1], g: +m[2], r: +m[3] } : null; };
      const grades = [...new Set(all.map(g).filter(Boolean).map(x => x.g))].sort((a, b) => a - b);
      if (!grades.length) return toast('ไม่มีห้องแบบ ม.x/y ในทะเบียน');
      const top = grades[grades.length - 1];
      const v = await modal(`<h2>เลื่อนชั้นทั้งโรงเรียน</h2>
        <p class="muted small">ทุกคนขึ้นชั้นถัดไปโดยใช้เลขห้องและเลขที่เดิม เช่น ม.1/3 → ม.2/3 · ชั้นที่เลือกเป็น "จบการศึกษา" จะถูกลบออกจากทะเบียน</p>
        <label class="f">ชั้นที่จบการศึกษา<select id="top">${grades.map(x => `<option value="${x}" ${x === top ? 'selected' : ''}>ม.${x}</option>`).join('')}</select></label>
        <p class="small" id="pv"></p>
        <button class="btn" id="okp">เลื่อนชั้น</button><button class="btn secondary" data-v="">ยกเลิก</button>`,
        (m, done) => {
          const upd = () => { const t = +m.querySelector('#top').value, grad = all.filter(x => g(x) && g(x).g >= t).length, up = all.filter(x => g(x) && g(x).g < t).length;
            m.querySelector('#pv').innerHTML = `เลื่อนชั้น <b>${up}</b> คน · จบการศึกษา (ลบ) <b>${grad}</b> คน · ห้องรูปแบบอื่นไม่เปลี่ยน ${all.length - up - grad} คน`; };
          m.querySelector('#top').onchange = upd; upd(); m.querySelector('#okp').onclick = () => done(m.querySelector('#top').value);
        });
      if (!v) return;
      const t = +v;
      try {
        await schoolBackup('ก่อนเลื่อนชั้น');
        const grad = all.filter(x => g(x) && g(x).g >= t).map(x => x.student_id);
        const up = all.filter(x => g(x) && g(x).g < t).map(x => { const k = g(x); return { ...x, class_name: `${k.p}.${k.g + 1}/${k.r}` }; });
        if (grad.length) await db.deleteStudents(grad);
        if (up.length) await db.saveStudents(up);
        stuClass = null; toast(`เลื่อนชั้น ${up.length} คน · จบการศึกษา ${grad.length} คน`, 5000); render();
      } catch (err) { toast(err.message, 5000); }
    };
    $('#wipe').onclick = async () => {
      if (!(await confirmBox('ลบทะเบียนนักเรียนทั้งหมด?', `${ROSTER.size} คน — แอปจะดาวน์โหลดไฟล์สำรองให้ก่อน (ผลสอบเดิมไม่หาย แค่จะไม่แสดงชื่อ)`, 'ลบทั้งหมด', true))) return;
      try { await schoolBackup('ก่อนลบทะเบียน'); await db.deleteStudents([...ROSTER.values()].map(x => x.student_id)); stuClass = null; toast('ลบทะเบียนแล้ว'); render(); }
      catch (err) { toast(err.message, 5000); }
    };
    const editOne = async x => {
      const v = await modal(`<h2>${x ? 'แก้ข้อมูลนักเรียน' : 'เพิ่มนักเรียน'}</h2>
        <label class="f">รหัสนักเรียน<input type="text" inputmode="numeric" id="m-id" value="${esc(x ? x.student_id : '')}" ${x ? 'disabled' : ''}></label>
        <label class="f">ชื่อ-สกุล<input type="text" id="m-name" value="${esc(x ? x.name : '')}"></label>
        <div class="row"><label class="f grow">ห้อง<input type="text" id="m-cls" value="${esc(x ? x.class_name : stuClass || '')}" placeholder="ม.2/3"></label>
        <label class="f" style="width:90px">เลขที่<input type="number" id="m-no" value="${x && x.number != null ? x.number : ''}"></label></div>
        <button class="btn" id="okb">บันทึก</button><button class="btn secondary" data-v="">ยกเลิก</button>`,
        (m, done) => { m.querySelector('#okb').onclick = () => done({ student_id: m.querySelector('#m-id').value.trim(), name: m.querySelector('#m-name').value.trim(),
          class_name: normRoom(m.querySelector('#m-cls').value), number: m.querySelector('#m-no').value === '' ? null : +m.querySelector('#m-no').value }); });
      if (!v) return;
      if (!/^\d{1,20}$/.test(v.student_id)) return toast('รหัสต้องเป็นตัวเลข');
      if (!v.name) return toast('ใส่ชื่อด้วย');
      try { await db.saveStudents([v]); stuClass = v.class_name; toast('บันทึกแล้ว'); render(); } catch (err) { toast(err.message); }
    };
    $('#add').onclick = () => editOne(null);
    $app.querySelectorAll('[data-ed]').forEach(b => (b.onclick = () => editOne(stu(b.dataset.ed))));
    $app.querySelectorAll('[data-del]').forEach(b => (b.onclick = async () => {
      const x = stu(b.dataset.del);
      if (!(await confirmBox(`ลบ ${x.name}?`, `รหัส ${x.student_id} ออกจากทะเบียน (ผลสอบเดิมไม่หาย แค่จะไม่แสดงชื่อ)`, 'ลบ', true))) return;
      try { await db.deleteStudents([x.student_id]); toast('ลบแล้ว'); render(); } catch (err) { toast(err.message); }
    }));
    const dc = $('#delcls'); if (dc) dc.onclick = async () => {
      if (!(await confirmBox(`ลบรายชื่อห้อง ${stuClass || 'ไม่ระบุห้อง'}?`, `${list.length} คน ออกจากทะเบียน (ผลสอบเดิมไม่หาย)`, 'ลบทั้งห้อง', true))) return;
      try { await db.deleteStudents(list.map(x => x.student_id)); toast(`ลบ ${list.length} คนแล้ว`); stuClass = null; render(); } catch (err) { toast(err.message); }
    };
  }

  /* ไฟล์สำรองของโรงเรียน: ทะเบียน + วิชา/ห้องที่ครูสอน (เก็บครูด้วยอีเมล เพื่อกู้ข้ามระบบได้) */
  async function schoolBackup(note = '') {
    const [students, teaching, teachers] = await Promise.all([db.listStudents(), db.listTeaching ? db.listTeaching().catch(() => []) : [], db.listTeachers()]);
    const email = new Map(teachers.map(t => [t.id, t.email]));
    const data = { kind: 'omr-school-backup', version: 1, created_at: new Date().toISOString(), note, school: schoolName(),
      students: students.map(x => ({ student_id: x.student_id, name: x.name, class_name: x.class_name, number: x.number })),
      teaching: teaching.map(r => ({ teacher_email: email.get(r.teacher_id) || '', subject_code: r.subject_code, subject: r.subject, class_name: r.class_name })) };
    await deliverFile(new Blob([JSON.stringify(data)], { type: 'application/json' }), `สำรองทะเบียน_${new Date().toISOString().slice(0, 10)}${note ? '_' + safeName(note) : ''}.json`);
  }
  /* ตรวจแก้ก่อนบันทึก */
  function viewImportPreview() {
    const rows = importRows;
    const draw = () => {
      const fresh = rows.filter(r => !stu(r.student_id)).length;
      $app.innerHTML = `${topbar('ตรวจรายชื่อก่อนบันทึก', '/students')}
        ${importSrc.kind === 'image' ? `<details class="card" open><summary><b>รูปต้นฉบับ</b> <span class="muted small">(เทียบกับตาราง แล้วแก้ช่องที่ผิด)</span></summary>
          <div style="max-height:45vh;overflow:auto;margin-top:8px">${importSrc.imgs.map(u => `<img src="${u}" alt="รูปใบรายชื่อ" style="width:100%;border-radius:8px">`).join('')}</div></details>`
          : `<p class="muted small">จากไฟล์ ${esc(importSrc.name)}</p>`}
        <div class="card"><div class="row wrap" style="align-items:flex-end">
          <label class="f grow">ห้องสำหรับแถวที่ไม่มีห้อง<input type="text" id="defcls" placeholder="เช่น ม.2/3" value="${esc(rows.find(r => r.class_name)?.class_name || '')}"></label>
          <button class="btn secondary sm" id="allcls" style="width:auto">ใช้ห้องนี้กับทุกแถว</button></div>
          <label class="chk" style="margin-top:6px"><input type="checkbox" id="repl" ${importRepl ? 'checked' : ''}> แทนที่ทั้งห้อง — ลบนักเรียนเดิมในห้องเหล่านี้ที่ไม่อยู่ในรายชื่อใหม่</label>
          <p class="small" style="margin:6px 0 0">${rows.length} คน · ใหม่ ${fresh} · อัปเดต ${rows.length - fresh}${rows.some(r => r.warn) ? ` · <span class="warn-txt">ควรตรวจ ${rows.filter(r => r.warn).length} แถว (สีส้ม)</span>` : ''}</p></div>
        <div class="table-wrap"><table class="t edit">
          <thead><tr><th></th><th>เลขที่</th><th>รหัส</th><th>ชื่อ-สกุล</th><th>ห้อง</th></tr></thead>
          <tbody>${rows.map((r, i) => `<tr class="${r.warn ? 'warn-row' : ''}" title="${esc(r.warn || '')}">
            <td><input type="checkbox" data-i="${i}" data-k="on" ${r.off ? '' : 'checked'} aria-label="นำเข้าแถวนี้"></td>
            <td><input type="number" data-i="${i}" data-k="number" value="${r.number ?? ''}" style="width:64px"></td>
            <td><input type="text" inputmode="numeric" data-i="${i}" data-k="student_id" value="${esc(r.student_id)}" style="width:100px"></td>
            <td><input type="text" data-i="${i}" data-k="name" value="${esc(r.name)}" style="min-width:220px">${r.warn ? `<div class="small warn-txt">${esc(r.warn)}</div>` : ''}</td>
            <td><input type="text" data-i="${i}" data-k="class_name" value="${esc(r.class_name)}" style="width:80px"></td></tr>`).join('')}</tbody>
        </table></div>
        <div class="row wrap">
          <button class="btn secondary" id="cancel" style="flex:1">ยกเลิก</button>
          <button class="btn" id="save" style="flex:2">บันทึก ${rows.filter(r => !r.off).length} คนลงทะเบียน</button></div>`;
      $app.querySelectorAll('[data-i]').forEach(inp => (inp.onchange = () => {
        const r = rows[+inp.dataset.i], k = inp.dataset.k;
        if (k === 'on') r.off = !inp.checked;
        else if (k === 'number') r.number = inp.value === '' ? null : +inp.value;
        else r[k] = inp.value.trim();
        if (k === 'on') $('#save').textContent = `บันทึก ${rows.filter(x => !x.off).length} คนลงทะเบียน`;
      }));
      $('#repl').onchange = () => { importRepl = $('#repl').checked; };
      $('#allcls').onclick = () => { const c = normRoom($('#defcls').value); rows.forEach(r => { r.class_name = c; }); draw(); };
      $('#cancel').onclick = () => { importRows = null; render(); };
      $('#save').onclick = async () => {
        const def = normRoom($('#defcls').value), seen = new Map();
        for (const r of rows.filter(x => !x.off)) {
          const id = Roster.toArabic(r.student_id).replace(/\D/g, '');
          if (!id) return toast(`แถวเลขที่ ${r.number ?? '?'}: ไม่มีรหัส`, 4000);
          if (!r.name) return toast(`รหัส ${id}: ไม่มีชื่อ`, 4000);
          seen.set(id, { student_id: id, name: r.name, class_name: normRoom(r.class_name || def), number: Number.isFinite(r.number) ? r.number : null });
        }
        if (!seen.size) return toast('ไม่ได้เลือกแถวไหนเลย');
        $('#save').disabled = true;
        try {
          let removed = 0;
          if (importRepl) {                        // แทนที่ทั้งห้อง: คนเดิมในห้องเดียวกันที่ไม่อยู่ในไฟล์ใหม่ → ลบ
            const rooms = new Set([...seen.values()].map(x => x.class_name).filter(Boolean));
            const gone = [...ROSTER.values()].filter(x => rooms.has(normRoom(x.class_name)) && !seen.has(x.student_id)).map(x => x.student_id);
            if (gone.length && !(await confirmBox(`แทนที่ทั้งห้อง ${[...rooms].join(', ')}?`, `จะลบนักเรียนเดิม ${gone.length} คนที่ไม่อยู่ในรายชื่อใหม่ออกจากทะเบียน`, 'แทนที่', true))) { $('#save').disabled = false; return; }
            if (gone.length) { await db.deleteStudents(gone); removed = gone.length; }
          }
          const n = await db.saveStudents([...seen.values()]);
          stuClass = [...seen.values()][0].class_name; importRows = null; importRepl = false; toast(`บันทึก ${n} คนแล้ว${removed ? ` · ลบคนเดิม ${removed} คน` : ''}`); render();
        } catch (err) { $('#save').disabled = false; toast(err.message, 5000); }
      };
    };
    draw();
  }

  /* อ่านรูปใบรายชื่อ: OpenCV ลบเส้นตาราง → Tesseract (ไทย+อังกฤษ) → แยกเป็นแถว */
  const TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js';
  const loadTess = () => loadLib(TESS_URL, () => window.Tesseract, 'ตัวอ่านตัวหนังสือ');
  async function ocrRoster(file, onProgress, cls = '') {
    onProgress('เตรียมรูป…');
    const [O, T] = await Promise.all([loadCV(), loadTess()]), cv = window.cv;
    const src = file instanceof HTMLCanvasElement ? cv.imread(file) : await fileToMat(file), g = new cv.Mat(), bw = new cv.Mat(), hor = new cv.Mat(), ver = new cv.Mat(), lines = new cv.Mat(), out = new cv.Mat();
    let canvas, preview;
    try {
      cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY);
      const s = 2000 / Math.max(g.cols, g.rows);
      if (s < 1 || s > 1.3) cv.resize(g, g, new cv.Size(Math.round(g.cols * s), Math.round(g.rows * s)), 0, 0, s < 1 ? cv.INTER_AREA : cv.INTER_CUBIC);
      cv.adaptiveThreshold(g, bw, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 31, 15);
      const kh = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(Math.floor(bw.cols / 25), 1));
      const kv = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(1, Math.floor(bw.rows / 25)));
      const k3 = cv.Mat.ones(3, 3, cv.CV_8U);
      cv.morphologyEx(bw, hor, cv.MORPH_OPEN, kh); cv.morphologyEx(bw, ver, cv.MORPH_OPEN, kv);
      cv.bitwise_or(hor, ver, lines); cv.dilate(lines, lines, k3);
      cv.bitwise_not(lines, lines); cv.bitwise_and(bw, lines, out); cv.bitwise_not(out, out);
      kh.delete(); kv.delete(); k3.delete();
      canvas = document.createElement('canvas'); cv.imshow(canvas, out);
      const pv = document.createElement('canvas'), ps = Math.min(1, 1000 / g.cols); pv.width = g.cols * ps; pv.height = g.rows * ps;
      const tmp = document.createElement('canvas'); cv.imshow(tmp, g); pv.getContext('2d').drawImage(tmp, 0, 0, pv.width, pv.height);
      preview = pv.toDataURL('image/jpeg', 0.7);
    } finally { [src, g, bw, hor, ver, lines, out].forEach(m => m.delete()); }
    onProgress('กำลังอ่านตัวหนังสือ… (ครั้งแรกโหลดข้อมูลภาษาไทยสักครู่)');
    const w = await T.createWorker('tha+eng', 1, { logger: m => { if (m.status === 'recognizing text') onProgress(`กำลังอ่านตัวหนังสือ ${Math.round(m.progress * 100)}%`); } });
    try {
      await w.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' });
      const { data } = await w.recognize(canvas);
      onProgress('');
      return { rows: Roster.fromLines(data.text.split('\n'), cls), preview };
    } finally { await w.terminate(); }
  }

  // ------------------------------------------------------------------ วิชา/ห้องที่ครูสอน
  /* "ม.2/1-5, ม.3/2" → ['ม.2/1', ..., 'ม.2/5', 'ม.3/2'] */
  function parseRooms(text) {
    const out = [];
    String(text || '').split(/[,，\s]+(?=[มป]?\.?\s*\d)/).forEach(part => {
      const m = part.trim().match(/^(ม|ป)?\.?\s*(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);
      if (!m) { const r = normRoom(part); if (r) out.push(r); return; }
      const a = +m[3], b = m[4] ? +m[4] : a;
      for (let k = Math.min(a, b); k <= Math.max(a, b) && k - a < 100; k++) out.push(`${m[1] === 'ป' ? 'ป' : 'ม'}.${+m[2]}/${k}`);
    });
    return [...new Set(out)];
  }
  const sortRooms = l => [...l].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
  /* วิชาที่ครูคนนี้สอน → [{ key, subject_code, subject, rooms: [...] }] */
  async function myTeaching() {
    const me = db.user(); if (!db.listTeaching) return [];
    let rows = []; try { rows = (await db.listTeaching()).filter(r => r.teacher_id === me.id); } catch (err) { console.warn(err); }
    const m = new Map();
    rows.forEach(r => { const k = r.subject_code + '|' + r.subject; if (!m.has(k)) m.set(k, { key: k, subject_code: r.subject_code, subject: r.subject, rooms: [] }); m.get(k).rooms.push(normRoom(r.class_name)); });
    return [...m.values()].map(x => ({ ...x, rooms: sortRooms(x.rooms) })).sort((a, b) => (a.subject_code + a.subject).localeCompare(b.subject_code + b.subject, 'th'));
  }
  const teachOf = (T, e) => T.find(t => (e.subject_code && t.subject_code === e.subject_code) || (!e.subject_code && t.subject === e.subject)) || T.find(t => t.subject === e.subject);
  /* ครู (ไม่ใช่แอดมิน) ที่มีรายวิชากำหนดไว้: ต้องเป็นวิชา/ห้องของตัวเอง */
  function teachCheck(T, p) {
    if (!T.length || db.user().role === 'admin') return '';
    const t = T.find(x => x.subject === p.subject && x.subject_code === (p.subject_code || ''));
    if (!t) return 'เลือกได้เฉพาะวิชาที่แอดมินกำหนดให้คุณสอน';
    if (p.class_name && !t.rooms.includes(normRoom(p.class_name))) return `วิชานี้คุณสอนเฉพาะห้อง ${t.rooms.join(', ')}`;
    return '';
  }

  let teachSel = null;
  async function viewTeaching() {
    document.body.classList.add('wide');
    if (db.user().role !== 'admin') return go('/home');
    let rows;
    try { rows = await db.listTeaching(); }
    catch (err) {                                  // ฐานข้อมูลยังไม่มีตาราง teaching (ยังไม่ได้รันคำสั่งตั้งค่า v6)
      $app.innerHTML = `${topbar('วิชา/ห้องที่ครูสอน', '/admin')}<div class="card"><b>ยังเปิดใช้ส่วนนี้ไม่ได้</b>
        <p class="muted small">ฐานข้อมูลยังไม่มีตารางสำหรับเก็บวิชา/ห้องของครู — ให้ผู้ดูแลรันคำสั่งตั้งค่าใน Supabase (SQL Editor) ก่อน แล้วเปิดหน้านี้ใหม่</p>
        <p class="small muted">${esc(err.message)}</p></div>`;
      return;
    }
    const teachers = await db.listTeachers();
    await loadRoster();
    const active = teachers.filter(t => t.active).sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || '', 'th'));
    if (!teachSel || !active.some(t => t.id === teachSel)) teachSel = active[0]?.id;
    const mine = rows.filter(r => r.teacher_id === teachSel);
    const groups = new Map(); mine.forEach(r => { const k = r.subject_code + '|' + r.subject; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    const rosterRooms = sortRooms([...new Set([...ROSTER.values()].map(x => normRoom(x.class_name)).filter(Boolean))]);
    const subjList = [...new Map(rows.map(r => [r.subject_code + '|' + r.subject, r])).values()];
    const label = t => esc(t.name || t.email) + (t.name && t.email ? ` <span class="muted small">${esc(t.email)}</span>` : '');
    $app.innerHTML = `${topbar('วิชา/ห้องที่ครูสอน', '/admin')}
      <p class="muted">กำหนดว่าครูแต่ละคนสอนวิชาอะไร ห้องไหน — ตอนสร้างการสอบ ครูจะเลือกได้เฉพาะวิชาและห้องของตัวเอง และพิมพ์กระดาษรายคนได้เฉพาะห้องที่สอน</p>
      <div class="cols"><div class="col">
        <div class="card"><b>ครูทั้งหมด</b><div class="list" style="margin-top:6px">${active.map(t => { const n = rows.filter(r => r.teacher_id === t.id);
          return `<button class="item ${t.id === teachSel ? 'sel' : ''}" data-t="${t.id}"><div class="badge ${n.length ? 'b-blue' : 'b-warn'}">${new Set(n.map(r => r.subject_code + r.subject)).size}</div>
            <div class="t"><b>${esc(t.name || t.email)}</b><span>${n.length ? `${new Set(n.map(r => r.subject_code + r.subject)).size} วิชา · ${n.length} ห้อง` : 'ยังไม่ได้กำหนด'}</span></div>${I.chev}</button>`; }).join('')}</div></div>
      </div><div class="col">
        ${teachSel ? `<div class="card"><b>วิชาที่ ${label(active.find(t => t.id === teachSel))} สอน</b>
          ${groups.size ? [...groups.entries()].map(([k, l]) => `<div class="teach-row">
            <div><b>${esc(l[0].subject_code)} ${esc(l[0].subject)}</b></div>
            <div class="row wrap" style="gap:6px">${sortRooms(l.map(r => r.class_name)).map(c => { const r = l.find(x => x.class_name === c);
              return `<span class="chip">${esc(c)} <button class="x" data-del="${r.id}" aria-label="เอาห้อง ${esc(c)} ออก">×</button></span>`; }).join('')}
              <button class="btn secondary sm" data-delg="${esc(k)}" style="width:auto">ลบวิชานี้</button></div></div>`).join('') : '<p class="muted small">ยังไม่มีวิชา — เพิ่มด้านล่าง</p>'}</div>
        <div class="card"><b>เพิ่มวิชา/ห้อง</b>
          <div class="row" style="align-items:flex-end">
            <label class="f" style="width:36%">รหัสวิชา<input type="text" id="tcode" list="dl-tsub" placeholder="ค22101" autocomplete="off"></label>
            <label class="f grow">ชื่อวิชา<input type="text" id="tsub" placeholder="คณิตศาสตร์" autocomplete="off"></label></div>
          <datalist id="dl-tsub">${subjList.map(r => `<option value="${esc(r.subject_code)}">${esc(r.subject)}</option>`).join('')}</datalist>
          ${rosterRooms.length ? `<div class="small muted">เลือกห้อง (จากทะเบียนนักเรียน)</div>
            <div class="room-grid">${rosterRooms.map(c => `<label class="chk"><input type="checkbox" value="${esc(c)}"> ${esc(c)}</label>`).join('')}</div>` : ''}
          <label class="f">ห้องอื่น ๆ<input type="text" id="trooms" placeholder="เช่น ม.2/1-5, ม.3/2" autocomplete="off"></label>
          <button class="btn" id="tadd">เพิ่มให้ครูคนนี้</button></div>` : '<div class="card"><p class="muted">ยังไม่มีบัญชีครู</p></div>'}
        ${rows.length ? `<div class="card"><b>เริ่มภาคเรียนใหม่</b><p class="muted small" style="margin:0">ล้างวิชา/ห้องของครูทุกคน (${rows.length} รายการ) แล้วกำหนดใหม่ — แอปจะดาวน์โหลดไฟล์สำรองให้ก่อน</p>
          <button class="btn danger" id="tclear">ล้างวิชาที่สอนทั้งหมด</button></div>` : ''}
      </div></div>`;
    $app.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { teachSel = b.dataset.t; render(); }));
    const tc = $('#tclear'); if (tc) tc.onclick = async () => {
      if (!(await confirmBox('ล้างวิชาที่สอนทั้งหมด?', `${rows.length} รายการของครูทุกคน (การสอบและคะแนนเดิมไม่หาย)`, 'ล้างทั้งหมด', true))) return;
      try { await schoolBackup('ก่อนล้างวิชาที่สอน'); await db.deleteTeaching(rows.map(r => r.id)); toast('ล้างแล้ว'); render(); } catch (err) { toast(err.message, 5000); }
    };
    if (!teachSel) return;
    $('#tcode').oninput = () => { const r = subjList.find(x => x.subject_code === $('#tcode').value.trim()); if (r && !$('#tsub').value) $('#tsub').value = r.subject; };
    $('#tadd').onclick = async () => {
      const code = $('#tcode').value.trim(), subject = $('#tsub').value.trim();
      const rooms = [...new Set([...[...$app.querySelectorAll('.room-grid input:checked')].map(i => i.value), ...parseRooms($('#trooms').value)])];
      if (!subject) return toast('ใส่ชื่อวิชา');
      if (!rooms.length) return toast('เลือกห้องอย่างน้อย 1 ห้อง');
      try { await db.addTeaching(rooms.map(c => ({ teacher_id: teachSel, subject_code: code, subject, class_name: c }))); toast(`เพิ่ม ${subject} ${rooms.length} ห้องแล้ว`); render(); }
      catch (err) { toast(err.message); }
    };
    $app.querySelectorAll('[data-del]').forEach(b => (b.onclick = async () => { try { await db.deleteTeaching([+b.dataset.del]); render(); } catch (err) { toast(err.message); } }));
    $app.querySelectorAll('[data-delg]').forEach(b => (b.onclick = async () => {
      const l = groups.get(b.dataset.delg);
      if (!(await confirmBox(`เอาวิชา ${l[0].subject} ออก?`, `${l.length} ห้องของครูคนนี้ (การสอบและคะแนนเดิมไม่หาย)`, 'เอาออก', true))) return;
      try { await db.deleteTeaching(l.map(r => r.id)); render(); } catch (err) { toast(err.message); }
    }));
  }

  async function viewAdmin() {
    document.body.classList.add('wide');
    const me = db.user();
    if (me.role !== 'admin') { $app.innerHTML = `${topbar('แอดมิน', '/home')}<div class="err">เฉพาะแอดมินเท่านั้น</div>`; return; }
    const [teachers, school] = [await db.listTeachers(), db.school()];
    $app.innerHTML = `${topbar('แอดมิน', '/home')}
      <div class="cols">
        <div class="card">
          <h2>ตั้งค่ากลางของโรงเรียน</h2>
          <p class="muted small">ใช้กับกระดาษคำตอบของครูทุกคน (ถ้าตั้งไว้ จะแทนตรา/ชื่อที่ครูตั้งเอง)</p>
          <div class="row">
            <div style="width:88px;height:88px;border-radius:16px;background:#F3F4F6;display:flex;align-items:center;justify-content:center;flex:none;overflow:hidden">
              ${school.logo ? `<img src="${school.logo}" alt="ตราโรงเรียนกลาง" style="max-width:100%;max-height:100%">` : '<span class="muted small">ยังไม่มี</span>'}</div>
            <div class="col grow">
              <label class="btn secondary" style="cursor:pointer;min-height:48px">${school.logo ? 'เปลี่ยนตรา' : 'เลือกรูปตรา'}<input type="file" id="s-logo" accept="image/*" class="hidden"></label>
              ${school.logo ? '<button class="link" id="s-logo-del" style="color:var(--bad);padding:0">ลบตรากลาง</button>' : ''}
            </div>
          </div>
          <label class="f">ชื่อโรงเรียน<input type="text" id="s-name" value="${esc(school.name || '')}" placeholder="เช่น โรงเรียนวารินชำราบ"></label>
          <button class="btn secondary" id="s-save">บันทึกชื่อโรงเรียน</button>
        </div>
        <div class="card">
          <h2>วิชา/ห้องที่ครูสอน</h2>
          <p class="muted small">กำหนดว่าครูแต่ละคนสอนวิชาอะไร ห้องไหน ครูจะสร้างการสอบและพิมพ์กระดาษได้เฉพาะวิชา/ห้องของตัวเอง</p>
          <button class="btn secondary" data-go="/teaching">กำหนดวิชา/ห้องให้ครู</button>
        </div>
        <div class="card">
          <h2>ทะเบียนนักเรียน</h2>
          <p class="muted small">ใส่ชื่อนักเรียนครั้งเดียว ครูทุกคนจะเห็นชื่อแทนรหัส และเรียงตามเลขที่ — นำเข้าจาก Excel/CSV หรือถ่ายรูปใบรายชื่อ</p>
          <button class="btn" data-go="/students">จัดการทะเบียนนักเรียน (${ROSTER.size} คน)</button>
        </div>
        <div class="card">
          <h2>ภาพรวม</h2>
          <div class="stats">
            <div class="stat"><span class="muted small">ครูทั้งหมด</span><b>${teachers.length}</b></div>
            <div class="stat"><span class="muted small">ใช้งานอยู่</span><b style="color:var(--ok)">${teachers.filter(t => t.active).length}</b></div>
            <div class="stat"><span class="muted small">แอดมิน</span><b>${teachers.filter(t => t.role === 'admin').length}</b></div>
          </div>
          <p class="muted small">แอดมินจัดการบัญชีได้ แต่มองไม่เห็นข้อสอบและคะแนนของครูคนอื่น บัญชีที่ปิดจะเข้าถึงข้อมูลของตัวเองไม่ได้จนกว่าจะเปิดใหม่</p>
        </div>
      </div>
      <div class="card">
        <h2>บัญชีครู (${teachers.length})</h2>
        <div class="table-wrap"><table class="t">
          <thead><tr><th>ชื่อ</th><th>อีเมล</th><th>การสอบ</th><th>สแกนแล้ว</th><th>บทบาท</th><th>สถานะ</th><th></th></tr></thead>
          <tbody>${teachers.map(t => `<tr class="${t.active ? '' : 'muted'}">
            <td><b>${esc(t.name)}</b>${t.id === me.id ? ' <span class="pill-s">คุณ</span>' : ''}</td>
            <td class="small">${esc(t.email)}</td><td>${t.exams}</td><td>${t.scanned}</td>
            <td>${t.role === 'admin' ? '<span class="pill-s b-blue">แอดมิน</span>' : 'ครู'}</td>
            <td>${t.active ? '<span class="pill-s b-ok">ใช้งาน</span>' : '<span class="pill-s b-bad">ปิดอยู่</span>'}</td>
            <td><div class="row" style="gap:6px;justify-content:flex-end">
              <button class="btn secondary sm" data-act="${t.id}" data-v="${t.active ? 'off' : 'on'}">${t.active ? 'ปิดบัญชี' : 'เปิดบัญชี'}</button>
              <button class="btn secondary sm" data-role="${t.id}" data-v="${t.role === 'admin' ? 'teacher' : 'admin'}">${t.role === 'admin' ? 'ถอดแอดมิน' : 'ตั้งเป็นแอดมิน'}</button>
            </div></td></tr>`).join('')}</tbody>
        </table></div>
      </div>`;
    const run = async (fn, okMsg) => { try { await fn(); toast(okMsg); render(); } catch (err) { toast(err.message, 4000); } };
    $app.querySelectorAll('[data-act]').forEach(b => (b.onclick = async () => {
      const t = teachers.find(x => x.id === b.dataset.act), on = b.dataset.v === 'on';
      if (!on && !(await confirmBox(`ปิดบัญชี ${t.name}?`, 'ครูคนนี้จะเข้าถึงการสอบและคะแนนของตัวเองไม่ได้จนกว่าจะเปิดใหม่ (ข้อมูลไม่ถูกลบ)', 'ปิดบัญชี', true))) return;
      run(() => db.setTeacher(t.id, { active: on }), on ? 'เปิดบัญชีแล้ว' : 'ปิดบัญชีแล้ว');
    }));
    $app.querySelectorAll('[data-role]').forEach(b => (b.onclick = async () => {
      const t = teachers.find(x => x.id === b.dataset.role), role = b.dataset.v;
      if (!(await confirmBox(role === 'admin' ? `ตั้ง ${t.name} เป็นแอดมิน?` : `ถอด ${t.name} จากแอดมิน?`,
        role === 'admin' ? 'แอดมินจัดการบัญชีครูและตั้งค่ากลางของโรงเรียนได้' : 'จะเหลือสิทธิ์ครูทั่วไป', 'ยืนยัน'))) return;
      run(() => db.setTeacher(t.id, { role }), 'เปลี่ยนบทบาทแล้ว');
    }));
    $('#s-save').onclick = () => run(() => db.saveSchool({ name: $('#s-name').value.trim() }), 'บันทึกชื่อโรงเรียนแล้ว');
    $('#s-logo').onchange = async ev => {
      const f = ev.target.files[0]; if (!f) return;
      try { const data = await shrinkLogo(f); run(() => db.saveSchool({ logo: data }), 'บันทึกตรากลางแล้ว'); }
      catch (err) { toast('ใช้รูปนี้ไม่ได้: ' + err.message); }
    };
    const sd = $('#s-logo-del'); if (sd) sd.onclick = () => run(() => db.saveSchool({ logo: null }), 'ลบตรากลางแล้ว');
  }

  // ------------------------------------------------------------------ start
  (async () => {
    try { await db.init(); } catch (e) { console.error(e); }
    window.addEventListener('online', () => syncNow());
    window.addEventListener('offline', updateNetBar);
    setTimeout(() => syncNow(), 1500);
    // ให้เปิดแอปและสแกนได้แม้ไม่มีเน็ต (เฉพาะเว็บจริง https)
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').then(() => {
        const warm = () => fetch(OPENCV_URL, { mode: 'no-cors' }).catch(() => {});      // เก็บตัวตรวจไว้ในเครื่องล่วงหน้า
        (window.requestIdleCallback || setTimeout)(warm, 4000);
      }).catch(e => console.warn('sw', e));
    }
    // กลับจากหน้า Google: ล้าง ?code= / ?error= ออกจากแถบที่อยู่
    const qs = new URLSearchParams(location.search);
    if (qs.has('code') || qs.has('error')) {
      const why = qs.get('error_description');
      history.replaceState(null, '', location.pathname + location.hash);
      if (why) setTimeout(() => toast('เข้าด้วย Google ไม่สำเร็จ: ' + why, 5000), 300);
    }
    render();
  })();
  window.__app = { db, loadCV, go };   // ใช้ในการทดสอบ
})();
