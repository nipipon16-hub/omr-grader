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
  const hasKey = e => e.answer_key && Object.keys(e.answer_key).length > 0;
  const setNames = e => (e.num_sets > 1 ? 'ABCD'.slice(0, e.num_sets).split('') : ['A']);
  const keyOf = e => ({ sets: e.answer_key, points: e.points, dropped: e.dropped || [] });

  function gradeFields(exam, read, overrides, studentId) {
    const r = { ...read, studentId, idOk: read.idOk || !String(studentId).includes('?') };
    const g = G.grade(r, keyOf(exam), overrides || {});
    return { student_id: studentId, exam_set: g.examSet, score: g.score, max_score: g.maxScore, chosen: g.chosen,
      correct: g.correct, flags: g.flags, needs_review: g.needsReview };
  }
  const reviewList = s => (s.read.answers || []).map((a, i) => i + 1)
    .filter(q => ['multiple', 'uncertain'].includes(s.read.answers[q - 1].status) && !(q in (s.overrides || {})));

  // ------------------------------------------------------------------ router
  const routes = [
    [/^\/login$/, viewLogin, false], [/^\/signup$/, viewSignup, false],
    [/^\/home$/, viewHome], [/^\/new$/, viewNewExam], [/^\/account$/, viewAccount],
    [/^\/exam\/(\d+)$/, viewExam], [/^\/exam\/(\d+)\/key$/, viewKey], [/^\/exam\/(\d+)\/sheet$/, viewSheet],
    [/^\/exam\/(\d+)\/scan$/, viewScan], [/^\/exam\/(\d+)\/summary$/, viewSummary],
    [/^\/sub\/(\d+)$/, viewSub], [/^\/sub\/(\d+)\/review$/, viewReview],
  ];
  async function render() {
    if (teardown) { try { teardown(); } catch (e) { /* ignore */ } teardown = null; }
    document.body.classList.remove('camera');
    const path = location.hash.replace(/^#/, '') || (db.user() ? '/home' : '/login');
    const hit = routes.map(([re, fn, auth = true]) => [path.match(re), fn, auth]).find(([m]) => m);
    if (!hit) return go(db.user() ? '/home' : '/login');
    const [m, fn, auth] = hit;
    if (auth && !db.user()) return go('/login');
    if (!auth && db.user()) return go('/home');
    $app.innerHTML = loading(); window.scrollTo(0, 0);
    try { await fn(...m.slice(1)); }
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

  async function viewLogin() {
    $app.innerHTML = `
      <div style="height:40px"></div>
      <div class="avatar" style="width:72px;height:72px;border-radius:20px;background:var(--blue);color:#fff">${I.check}</div>
      <div class="col"><h1>ตรวจข้อสอบ</h1><p class="muted">เข้าสู่ระบบเพื่อดูการสอบของคุณครูเอง ข้อมูลแต่ละคนแยกกัน</p></div>
      ${demoBanner()}
      <form id="f" class="col" style="gap:14px" novalidate>
        <label class="f">อีเมล<input type="email" name="email" autocomplete="email" placeholder="teacher@school.ac.th" required></label>
        <label class="f">รหัสผ่าน<input type="password" name="password" autocomplete="current-password" required></label>
        <div id="err" class="err hidden"></div>
        <button class="btn" type="submit">เข้าสู่ระบบ</button>
      </form>
      <button class="link" id="forgot" type="button">ลืมรหัสผ่าน?</button>
      <div class="grow"></div>
      <p class="muted" style="text-align:center">ยังไม่มีบัญชี? <a href="#/signup"><b>สมัครสมาชิก</b></a></p>`;
    const f = $('#f'), err = $('#err');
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
      <form id="f" class="col" style="gap:14px" novalidate>
        <label class="f">ชื่อที่ให้แสดง<input type="text" name="name" autocomplete="name" placeholder="ครูสมศรี" required></label>
        <label class="f">โรงเรียน<input type="text" name="school" autocomplete="organization" placeholder="พิมพ์ชื่อโรงเรียน"></label>
        <label class="f">อีเมล<input type="email" name="email" autocomplete="email" placeholder="teacher@school.ac.th" required></label>
        <label class="f">รหัสผ่าน<input type="password" name="password" autocomplete="new-password" placeholder="อย่างน้อย 8 ตัว" required></label>
        <label class="row small" style="align-items:flex-start;color:#374151"><input type="checkbox" name="ok" style="width:22px;height:22px;margin:0;flex:none;accent-color:var(--blue)">
          ยอมรับเงื่อนไขการใช้งาน และจะใช้ข้อมูลนักเรียนเพื่อการตรวจข้อสอบเท่านั้น (PDPA)</label>
        <div id="err" class="err hidden"></div>
        <button class="btn" type="submit">สร้างบัญชี</button>
      </form>
      <p class="muted" style="text-align:center">มีบัญชีแล้ว? <a href="#/login"><b>เข้าสู่ระบบ</b></a></p>`;
    const f = $('#f'), err = $('#err');
    f.onsubmit = async ev => {
      ev.preventDefault();
      const fail = m => { err.textContent = m; err.classList.remove('hidden'); };
      if (!f.name.value.trim()) return fail('กรอกชื่อที่ให้แสดง');
      if (!/^\S+@\S+\.\S+$/.test(f.email.value)) return fail('อีเมลไม่ถูกต้อง');
      if (f.password.value.length < 8) return fail('รหัสผ่านอย่างน้อย 8 ตัว');
      if (!f.ok.checked) return fail('กรุณายอมรับเงื่อนไขก่อน');
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const r = await db.signUp({ email: f.email.value.trim(), password: f.password.value, name: f.name.value.trim(), school: f.school.value.trim() });
        if (r.needsConfirm) {
          $app.innerHTML = `<div class="center-load"><div class="avatar" style="width:72px;height:72px">✉</div>
            <h1>ตรวจอีเมลของคุณ</h1><p class="muted" style="text-align:center">กดลิงก์ยืนยันในอีเมล ${esc(f.email.value)} แล้วกลับมาเข้าสู่ระบบ</p>
            <button class="btn" data-go="/login">ไปหน้าเข้าสู่ระบบ</button></div>`;
        } else go('/home');
      } catch (e) { fail(e.message); btn.disabled = false; }
    };
  }

  async function viewAccount() {
    const u = db.user();
    $app.innerHTML = `${topbar('บัญชีของฉัน', '/home')}
      <div class="card" style="flex-direction:row;align-items:center;gap:14px">
        <div class="avatar" style="width:64px;height:64px;border-radius:32px;font-size:26px">${initial(u.name)}</div>
        <div class="col" style="gap:0;min-width:0"><b style="font-size:19px">${esc(u.name)}</b>
          <span class="muted small">${esc(u.school || 'ยังไม่ได้ใส่โรงเรียน')}</span><span class="muted small">${esc(u.email)}</span></div>
      </div>
      <div class="info">การสอบและคะแนนของคุณ ครูคนอื่นมองไม่เห็น ${db.mode === 'demo' ? '(โหมดทดลอง: เก็บในเครื่องนี้)' : ''}</div>
      <form id="f" class="card">
        <label class="f">ชื่อที่ให้แสดง<input type="text" name="name" value="${esc(u.name)}"></label>
        <label class="f">โรงเรียน<input type="text" name="school" value="${esc(u.school)}"></label>
        <button class="btn secondary" type="submit">บันทึกข้อมูล</button>
      </form>
      <div class="grow"></div>
      <button class="btn danger" id="out">ออกจากระบบ</button>
      <button class="link" id="del" style="color:var(--bad)">ลบบัญชีและข้อมูลทั้งหมด</button>`;
    $('#f').onsubmit = async ev => {
      ev.preventDefault();
      await db.updateProfile({ name: ev.target.name.value.trim() || u.name, school: ev.target.school.value.trim() });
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
  async function viewHome() {
    const u = db.user(), exams = await db.listExams();
    const cur = exams[0];
    const item = e => {
      const badge = e.review ? `<div class="badge b-warn">${e.review}</div>`
        : e.scanned ? `<div class="badge b-ok">${I.check}</div>` : `<div class="badge b-blue">${e.num_questions}</div>`;
      const sub = e.review ? `<span style="color:var(--warn)">มี ${e.review} แผ่นรอครูตรวจ</span>`
        : `<span>ตรวจแล้ว ${e.scanned} คน${e.avg !== null ? ` · เฉลี่ย ${fmt(e.avg)}` : ''}${hasKey(e) ? '' : ' · ยังไม่มีเฉลย'}</span>`;
      return `<button class="item" data-go="/exam/${e.id}">${badge}<div class="t"><b>${esc(e.name)}</b>${sub}</div>${I.chev}</button>`;
    };
    $app.innerHTML = `
      <div class="row between">
        <div class="col" style="gap:2px"><p class="muted small">สวัสดี ${esc(u.name)}</p><h1>ตรวจข้อสอบ</h1></div>
        <button class="avatar" data-go="/account" aria-label="บัญชีของฉัน">${initial(u.name)}</button>
      </div>
      ${demoBanner()}
      ${cur ? `
      <div class="hero">
        <div class="row between" style="align-items:flex-start">
          <div class="col" style="gap:2px;min-width:0"><span class="small" style="opacity:.9">ล่าสุด</span>
            <b style="font-size:21px">${esc(cur.name)}</b><span class="small" style="opacity:.9">${cur.num_questions} ข้อ</span></div>
          <span class="pill">ตรวจแล้ว ${cur.scanned}</span>
        </div>
        <button class="btn" data-go="${hasKey(cur) ? `/exam/${cur.id}/scan` : `/exam/${cur.id}/key`}">${hasKey(cur) ? I.scan + 'สแกนต่อ' : 'ใส่เฉลยก่อนสแกน'}</button>
      </div>
      <div class="row between"><h2>การสอบทั้งหมด</h2></div>
      <div class="list">${exams.map(item).join('')}</div>` : `
      <div class="card" style="align-items:center;text-align:center;padding:28px 20px">
        <div class="avatar" style="width:64px;height:64px">${I.scan}</div>
        <h2>เริ่มจากสร้างการสอบ</h2>
        <p class="muted">ตั้งจำนวนข้อ ใส่เฉลย พิมพ์กระดาษคำตอบ แล้วสแกนได้เลย</p>
      </div>`}
      <div class="grow"></div>
      <button class="btn ${cur ? 'dashed' : ''}" data-go="/new">${I.plus} สร้างการสอบใหม่</button>`;
  }

  // ------------------------------------------------------------------ สร้างการสอบ
  async function viewNewExam() {
    const st = { n: 40, c: 4, s: 1 };
    const draw = () => {
      $app.innerHTML = `${topbar('สร้างการสอบใหม่', '/home', undefined, I.close)}
        <label class="f">1. ชื่อการสอบ<input type="text" id="name" value="${esc(st.name || '')}" placeholder="เช่น คณิต ม.2/3 กลางภาค"></label>
        <div class="col"><b style="font-size:15px">2. จำนวนข้อ (สูงสุด 100)</b>
          <div class="stepper"><button data-d="-5" aria-label="ลด 5 ข้อ">−</button><b>${st.n} <span class="muted small">ข้อ</span></b><button data-d="5" aria-label="เพิ่ม 5 ข้อ">+</button></div>
          <input type="number" id="n" min="1" max="100" value="${st.n}" aria-label="จำนวนข้อ"></div>
        <div class="col"><b style="font-size:15px">3. ตัวเลือกต่อข้อ</b>
          <div class="seg" id="c">${[4, 5].map(v => `<button data-v="${v}" class="${st.c === v ? 'on' : ''}">${v} ตัว (${THAI.slice(0, v).split('').join(' ')})</button>`).join('')}</div></div>
        <div class="col"><b style="font-size:15px">4. ข้อสอบมีกี่ชุด</b>
          <div class="seg" id="s">${[1, 2, 3, 4].map(v => `<button data-v="${v}" class="${st.s === v ? 'on' : ''}">${v === 1 ? 'ชุดเดียว' : v + ' ชุด'}</button>`).join('')}</div></div>
        <p class="muted small">สร้างแล้วเปลี่ยนจำนวนข้อ/ตัวเลือกไม่ได้ เพราะกระดาษคำตอบจะพิมพ์ตามนี้</p>
        <div id="err" class="err hidden"></div>
        <div class="grow"></div>
        <button class="btn" id="ok">ถัดไป: ใส่เฉลย</button>`;
      $('#name').oninput = e => (st.name = e.target.value);
      $app.querySelectorAll('[data-d]').forEach(b => (b.onclick = () => { st.n = Math.min(100, Math.max(5, st.n + +b.dataset.d)); draw(); }));
      $('#n').onchange = e => { st.n = Math.min(100, Math.max(1, Math.round(+e.target.value || 1))); draw(); };
      $('#c').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.c = +b.dataset.v; draw(); } };
      $('#s').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { st.s = +b.dataset.v; draw(); } };
      $('#ok').onclick = async () => {
        const name = (st.name || '').trim();
        if (!name) { const er = $('#err'); er.textContent = 'ตั้งชื่อการสอบก่อน'; er.classList.remove('hidden'); return; }
        $('#ok').disabled = true;
        try {
          const e = await db.createExam({ name, num_questions: st.n, num_choices: st.c, num_sets: st.s, answer_key: {}, dropped: [] });
          go(`/exam/${e.id}/key`);
        } catch (err) { toast(err.message); $('#ok').disabled = false; }
      };
    };
    draw();
  }

  // ------------------------------------------------------------------ รายละเอียดการสอบ
  async function viewExam(id) {
    const [e, subs] = await Promise.all([db.getExam(id), db.listSubs(id)]);
    const review = subs.filter(s => s.needs_review).length;
    $app.innerHTML = `${topbar(e.name, '/home')}
      <div class="hero">
        <div class="row between"><span>${e.num_questions} ข้อ · ${e.num_choices} ตัวเลือก${e.num_sets > 1 ? ` · ${e.num_sets} ชุด` : ''}</span>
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
      <h2>นักเรียน (${subs.length})</h2>
      <div class="list">${subs.length ? subs.map(s => `
        <button class="item" data-go="/sub/${s.id}">
          <div class="badge ${s.needs_review ? 'b-warn' : 'b-ok'}">${s.needs_review ? '?' : fmt(s.score)}</div>
          <div class="t"><b>${esc(s.student_id)}</b><span>${fmt(s.score)}/${fmt(s.max_score)} · ชุด ${esc(s.exam_set)}${s.needs_review ? ' · รอตรวจ' : ''}</span></div>${I.chev}
        </button>`).join('') : '<p class="muted">ยังไม่ได้สแกน</p>'}</div>
      <div class="grow"></div>
      <button class="link" id="del" style="color:var(--bad)">ลบการสอบนี้</button>`;
    $('#del').onclick = async () => {
      if (await confirmBox('ลบการสอบ?', `"${e.name}" และผลตรวจ ${subs.length} คนจะถูกลบ`, 'ลบ', true)) {
        await db.deleteExam(e.id); toast('ลบแล้ว'); go('/home');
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
      $app.innerHTML = `${topbar('เฉลย · ' + e.name, `/exam/${e.id}`)}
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
  async function viewSheet(id) {
    const e = await db.getExam(id);
    $app.innerHTML = `${topbar('กระดาษคำตอบ', `/exam/${e.id}`)}${loading('กำลังโหลดตัวสร้างกระดาษ… (ครั้งแรกใช้เวลาสักครู่)')}`;
    const O = await loadCV();
    const L = O.SheetLayout.auto(e.num_questions, e.num_choices, e.num_sets);
    const mat = O.renderSheet(L, 'ANSWER SHEET  #' + e.id);
    const cvs = document.createElement('canvas'); window.cv.imshow(cvs, mat); mat.delete();
    const url = cvs.toDataURL('image/png');
    $app.innerHTML = `${topbar('กระดาษคำตอบ', `/exam/${e.id}`)}
      <p class="muted">${esc(e.name)} · ${e.num_questions} ข้อ — พิมพ์ขนาด A4 เต็มหน้า ห้ามย่อ/ขยาย และให้เห็นสี่เหลี่ยมดำครบ 4 มุม</p>
      <div id="print-area"><img class="sheet-preview" src="${url}" alt="ตัวอย่างกระดาษคำตอบ"></div>
      <button class="btn" id="print">พิมพ์</button>
      <a class="btn secondary" href="${url}" download="answer-sheet-${e.id}.png">${I.down} ดาวน์โหลดรูป (PNG)</a>`;
    $('#print').onclick = () => window.print();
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
  function processMat(O, mat, exam) {
    const L = O.SheetLayout.auto(exam.num_questions, exam.num_choices, exam.num_sets);
    const warped = O.warpSheet(mat, L);                 // throws SheetNotFoundError
    try {
      const r = O.readSheet(warped, L);
      const qs = r.answers.map((a, i) => (['multiple', 'uncertain'].includes(a.status) ? i + 1 : 0)).filter(Boolean);
      return { studentId: r.studentId, idOk: r.idOk, examSet: r.examSet, setOk: r.setOk,
        answers: r.answers.map(a => ({ status: a.status, choice: a.choice })), crops: cropRows(O, warped, L, qs) };
    } finally { warped.delete(); }
  }
  async function readImageFile(O, file, exam) {
    const img = await new Promise((res, rej) => {
      const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('เปิดไฟล์ภาพไม่ได้'));
      i.src = URL.createObjectURL(file);
    });
    const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const cvs = document.createElement('canvas'); cvs.width = Math.round(img.naturalWidth * s); cvs.height = Math.round(img.naturalHeight * s);
    cvs.getContext('2d').drawImage(img, 0, 0, cvs.width, cvs.height); URL.revokeObjectURL(img.src);
    const mat = window.cv.imread(cvs);
    try { return processMat(O, mat, exam); } finally { mat.delete(); }
  }
  async function saveRead(exam, read) {
    let sid = read.studentId;
    const existing = sid.includes('?') ? null : await db.findSub(exam.id, sid);
    if (sid.includes('?')) {                 // รหัสอ่านไม่ครบ: ตั้งรหัสชั่วคราวไม่ให้ชนกัน แล้วให้ครูแก้
      sid = sid + '-' + Date.now().toString(36).slice(-4);
    }
    const fields = { ...gradeFields(exam, read, {}, sid), read, overrides: {} };
    if (existing) {
      const v = await modal(`<h2>รหัส ${esc(sid)} สแกนไปแล้ว</h2>
        <p class="muted">คะแนนเดิม ${fmt(existing.score)} · คะแนนใหม่ ${fmt(fields.score)}</p>
        <button class="btn" data-v="replace">ใช้ผลใหม่แทน</button><button class="btn secondary" data-v="">เก็บผลเดิม</button>`);
      if (v !== 'replace') return { row: existing, skipped: true };
      return { row: await db.updateSub(existing.id, fields), replaced: true };
    }
    return { row: await db.insertSub({ exam_id: exam.id, ...fields }) };
  }

  // ------------------------------------------------------------------ สแกน
  async function viewScan(id) {
    const exam = await db.getExam(id);
    if (!hasKey(exam)) return go(`/exam/${id}/key`);
    let count = (await db.listSubs(id)).length;
    document.body.classList.add('camera');
    $app.innerHTML = `
      <div class="topbar"><button class="icon-btn dark-btn" data-go="/exam/${id}" aria-label="ปิด">${I.close}</button>
        <div class="col" style="gap:0;align-items:center;flex:1;min-width:0"><b class="small" style="font-size:15px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(exam.name)}</b><span class="small" style="color:#D1D5DB" id="count">สแกนแล้ว ${count} แผ่น</span></div>
        <span class="spacer"></span></div>
      <div class="cam"><video playsinline muted autoplay></video><canvas class="overlay"></canvas>
        <div class="msg" id="msg">กำลังเปิดกล้อง…</div></div>
      <div id="last"></div>
      <div class="shutter-row">
        <label class="side" style="cursor:pointer">${I.photo}<br>เลือกรูป<input type="file" id="file" accept="image/*" class="hidden" multiple></label>
        <button class="shutter" id="shot" aria-label="ถ่ายเอง"><span></span></button>
        <button class="side-btn" data-go="/exam/${id}">เสร็จ</button>
      </div>`;
    const video = $('video'), overlay = $('canvas.overlay'), msg = $('#msg');
    const setMsg = (t, good) => { msg.textContent = t; msg.classList.toggle('good', !!good); };
    let stream = null, timer = null, busy = false, stable = 0, armed = true, missing = 0, prev = null, alive = true;
    teardown = () => { alive = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); };

    setMsg('กำลังโหลดตัวตรวจ… (ครั้งแรกใช้เวลาสักครู่)');
    const O = await loadCV(); if (!alive) return;
    const cv = window.cv;

    const showLast = (row, note) => {
      const cls = row.needs_review ? 'b-warn' : 'b-ok';
      $('#last').innerHTML = `<button class="last" data-go="/sub/${row.id}"><div class="badge ${cls}">${fmt(row.score)}</div>
        <div class="col" style="gap:0;flex:1"><b>รหัส ${esc(row.student_id)}${note ? ' · ' + note : ''}</b>
        <span class="small" style="color:${row.needs_review ? '#FCD34D' : '#D1D5DB'}">${fmt(row.score)}/${fmt(row.max_score)}${row.needs_review ? ' · มีข้อให้ครูดู' : ''}</span></div>
        <b class="small">ดู ›</b></button>`;
    };
    async function handle(mat) {
      busy = true;
      try {
        const read = processMat(O, mat, exam);
        const r = await saveRead(exam, read);
        if (!r.skipped && !r.replaced) count++;
        $('#count').textContent = `สแกนแล้ว ${count} แผ่น`;
        showLast(r.row, r.skipped ? 'เก็บผลเดิม' : r.replaced ? 'แทนที่แล้ว' : '');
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

    $('#file').onchange = async ev => {
      for (const f of ev.target.files) {
        setMsg('กำลังตรวจ ' + f.name);
        try {
          const read = await readImageFile(O, f, exam);
          const r = await saveRead(exam, read);
          if (!r.skipped && !r.replaced) count++;
          $('#count').textContent = `สแกนแล้ว ${count} แผ่น`; showLast(r.row);
        } catch (e) { toast(`${f.name}: ${e.message}`, 4000); }
      }
      setMsg('ตรวจรูปที่เลือกเสร็จแล้ว', true); ev.target.value = '';
    };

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
        <span class="muted">รหัส ${esc(s.student_id)} · ชุด ${esc(s.exam_set)}</span>
        <div class="row" style="gap:6px;align-items:baseline"><span class="big" style="color:${s.needs_review ? 'var(--warn)' : 'var(--ok)'}">${fmt(s.score)}</span>
          <span style="font-size:28px;font-weight:600;color:var(--muted)">/${fmt(s.max_score)}</span></div>
        <b style="color:var(--muted)">${s.max_score ? Math.round((100 * s.score) / s.max_score) : 0}%</b>
      </div>
      ${rq.length ? `<button class="review-banner" data-go="/sub/${s.id}/review"><div class="q">?</div>
        <div class="col" style="gap:0;flex:1"><b>มี ${rq.length} ข้อให้ครูช่วยดู</b><span class="small">ข้อ ${rq.join(', ')}</span></div><b>ดู ›</b></button>` : ''}
      ${s.student_id.includes('?') ? `<div class="err">รหัสนักเรียนอ่านไม่ครบ — กด "แก้รหัสนักเรียน" ด้านล่าง</div>` : ''}
      <div class="card">
        <div class="legend"><span><i class="c-ok"></i>ถูก</span><span><i class="c-bad"></i>ผิด</span><span><i class="c-warn"></i>ต้องดู</span></div>
        <div class="grid">${s.correct.map((ok, q) => {
          const need = rq.includes(q + 1);
          return `<div class="cell ${need ? 'c-warn' : ok ? 'c-ok' : 'c-bad'}" title="ข้อ ${q + 1}: ตอบ ${label(s.chosen[q])}${(q + 1) in ov ? ' (ครูแก้)' : ''}">${q + 1}</div>`;
        }).join('')}</div>
      </div>
      <div class="grow"></div>
      <button class="btn" data-go="/exam/${e.id}/scan">สแกนคนถัดไป</button>
      <div class="row"><button class="btn secondary" id="sid">แก้รหัสนักเรียน</button><button class="btn danger" id="del">ลบ</button></div>`;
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
    const [e, subs] = await Promise.all([db.getExam(id), db.listSubs(id)]);
    if (!subs.length) return go(`/exam/${id}`);
    const res = subs.map(s => ({ score: +s.score, maxScore: +s.max_score, chosen: s.chosen, correct: s.correct }));
    const S = G.summarize(res), items = G.itemAnalysis(res, e.num_choices);
    const bins = 8, max = S.maxScore || 1, counts = Array(bins).fill(0);
    res.forEach(r => counts[Math.min(bins - 1, Math.floor((r.score / max) * bins))]++);
    const top = Math.max(...counts, 1);
    const hard = [...items].sort((a, b) => a.p - b.p).slice(0, 5);
    $app.innerHTML = `${topbar('สรุปผล · ' + e.name, `/exam/${e.id}`)}
      <div class="stats">
        <div class="stat"><span class="muted small">เฉลี่ย</span><b>${fmt(S.mean)}</b></div>
        <div class="stat"><span class="muted small">สูงสุด</span><b style="color:var(--ok)">${fmt(S.max)}</b></div>
        <div class="stat"><span class="muted small">ต่ำสุด</span><b style="color:var(--bad)">${fmt(S.min)}</b></div>
      </div>
      <p class="muted small">${S.count} คน · คะแนนเต็ม ${fmt(S.maxScore)} · มัธยฐาน ${fmt(S.median)} · SD ${fmt(S.sd)}</p>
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
      <button class="btn green" id="csv">${I.down} ส่งออกคะแนน (Excel/CSV)</button>
      <button class="btn secondary" id="csv2">ส่งออกวิเคราะห์รายข้อ</button>`;
    const dl = (name, rows) => {
      const csv = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    const safe = e.name.replace(/[^\p{L}\p{N}_-]+/gu, '_');
    $('#csv').onclick = () => dl(`${safe}_คะแนน.csv`, [
      ['รหัสนักเรียน', 'ชุด', 'คะแนน', 'เต็ม', 'ร้อยละ', 'หมายเหตุ', ...Array.from({ length: e.num_questions }, (_, q) => `ข้อ${q + 1}`)],
      ...subs.map(s => [s.student_id, s.exam_set, s.score, s.max_score, s.max_score ? Math.round((1000 * s.score) / s.max_score) / 10 : 0,
        (s.flags || []).join('; '), ...s.chosen.map((c, q) => label(c) + (s.correct[q] ? '' : ' ✗'))])]);
    $('#csv2').onclick = () => dl(`${safe}_วิเคราะห์ข้อสอบ.csv`, [
      ['ข้อ', 'p', 'r', ...Array.from({ length: e.num_choices }, (_, c) => 'เลือก ' + THAI[c]), 'ว่าง', 'ผล'],
      ...items.map(it => [it.question, it.p, it.r, ...it.counts, it.blank, it.quality])]);
  }

  // ------------------------------------------------------------------ start
  (async () => {
    try { await db.init(); } catch (e) { console.error(e); }
    render();
  })();
  window.__app = { db, loadCV, go };   // ใช้ในการทดสอบ
})();
