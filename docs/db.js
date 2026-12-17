/* ชั้นข้อมูล: ใช้ Supabase ถ้าตั้งค่าไว้ ไม่งั้นใช้โหมดทดลอง (localStorage)
 * ทั้งสองแบบมีฟังก์ชันเหมือนกัน แอปจึงไม่ต้องรู้ว่าใช้แบบไหน */
(function () {
  'use strict';
  const nowISO = () => new Date().toISOString();

  // ---------------------------------------------------------------- Supabase
  function supabaseDB(url, key) {
    // PKCE: Google ส่งกลับมาเป็น ?code=... (ไม่ไปชนกับ #/หน้า ของแอป)
    const sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
    const appUrl = () => location.origin + location.pathname;
    let profile = null;
    const must = ({ data, error }) => { if (error) throw new Error(thaiError(error.message)); return data; };

    async function loadUser() {
      const { data } = await sb.auth.getSession();
      const u = data.session && data.session.user;
      if (!u) { profile = null; return null; }
      const p = await sb.from('profiles').select('*').eq('id', u.id).maybeSingle();
      profile = { id: u.id, email: u.email, name: (p.data && p.data.name) || u.email, school: (p.data && p.data.school) || '', logo: (p.data && p.data.logo) || null };
      return profile;
    }

    return {
      mode: 'supabase',
      init: loadUser,
      user: () => profile,
      async signUp({ email, password, name, school }) {
        const data = must(await sb.auth.signUp({ email, password, options: { data: { name, school } } }));
        if (!data.session) return { needsConfirm: true };
        await loadUser(); return { needsConfirm: false };
      },
      async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); return loadUser(); },
      async resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: appUrl() })); },
      canGoogle: true,
      async signInGoogle() {      // ไปหน้า Google แล้วกลับมาที่แอป
        must(await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: appUrl(), queryParams: { prompt: 'select_account' } } }));
      },
      async signOut() { await sb.auth.signOut(); profile = null; },
      async updateProfile(p) { must(await sb.from('profiles').update(p).eq('id', profile.id)); Object.assign(profile, p); },
      async deleteAccount() { must(await sb.rpc('delete_my_account')); await sb.auth.signOut(); profile = null; },

      async listExams() {
        const exams = must(await sb.from('exams').select('*').order('created_at', { ascending: false }));
        const subs = must(await sb.from('submissions').select('exam_id, needs_review, score'));
        return exams.map(e => withCounts(e, subs.filter(s => s.exam_id === e.id)));
      },
      async getExam(id) { return must(await sb.from('exams').select('*').eq('id', id).single()); },
      async createExam(o) { return must(await sb.from('exams').insert(o).select().single()); },
      async updateExam(id, patch) { return must(await sb.from('exams').update(patch).eq('id', id).select().single()); },
      async deleteExam(id) { must(await sb.from('exams').delete().eq('id', id)); },

      async listSubs(examId) { return must(await sb.from('submissions').select('*').eq('exam_id', examId).order('student_id')); },
      async getSub(id) { return must(await sb.from('submissions').select('*').eq('id', id).single()); },
      async findSub(examId, sid) {
        return must(await sb.from('submissions').select('*').eq('exam_id', examId).eq('student_id', sid).maybeSingle());
      },
      async insertSub(o) { return must(await sb.from('submissions').insert(o).select().single()); },
      async updateSub(id, patch) {
        return must(await sb.from('submissions').update({ ...patch, updated_at: nowISO() }).eq('id', id).select().single());
      },
      async deleteSub(id) { must(await sb.from('submissions').delete().eq('id', id)); },
    };
  }

  function thaiError(m) {
    if (/Invalid login credentials/i.test(m)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง';
    if (/already registered|already exists/i.test(m)) return 'อีเมลนี้สมัครไว้แล้ว';
    if (/Email not confirmed/i.test(m)) return 'ยังไม่ได้ยืนยันอีเมล — เปิดลิงก์ในอีเมลก่อน';
    if (/Password should be/i.test(m)) return 'รหัสผ่านสั้นเกินไป (อย่างน้อย 8 ตัว)';
    if (/duplicate key/i.test(m)) return 'รหัสนักเรียนนี้มีอยู่แล้วในการสอบนี้';
    if (/Failed to fetch|NetworkError/i.test(m)) return 'เชื่อมต่ออินเทอร์เน็ตไม่ได้';
    if (/rate limit/i.test(m)) return 'ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่';
    if (/provider is not enabled|Unsupported provider/i.test(m)) return 'ยังไม่ได้เปิดการเข้าด้วย Google ใน Supabase';
    return m;
  }

  function withCounts(e, subs) {
    return { ...e, scanned: subs.length, review: subs.filter(s => s.needs_review).length,
      avg: subs.length ? subs.reduce((a, s) => a + Number(s.score), 0) / subs.length : null };
  }

  // ---------------------------------------------------------------- โหมดทดลอง
  function localDB() {
    const LS = window.localStorage;
    const get = (k, d) => { try { return JSON.parse(LS.getItem(k)) ?? d; } catch (e) { return d; } };
    const set = (k, v) => LS.setItem(k, JSON.stringify(v));
    let profile = null;
    const store = () => get('omr_demo_data_' + profile.id, { exams: [], subs: [], seq: 1 });
    const save = s => set('omr_demo_data_' + profile.id, s);
    const hash = s => { let h = 5381; for (const c of s) h = (h * 33) ^ c.charCodeAt(0); return (h >>> 0).toString(36); };
    const tick = () => new Promise(r => setTimeout(r, 30));
    const notFound = () => { throw new Error('ไม่พบข้อมูล'); };

    return {
      mode: 'demo',
      async init() {
        const uid = get('omr_demo_session', null), users = get('omr_demo_users', {});
        const u = Object.values(users).find(x => x.id === uid);
        profile = u ? { id: u.id, email: u.email, name: u.name, school: u.school, logo: u.logo || null } : null;
        return profile;
      },
      user: () => profile,
      async signUp({ email, password, name, school }) {
        await tick(); email = email.trim().toLowerCase();
        const users = get('omr_demo_users', {});
        if (users[email]) throw new Error('อีเมลนี้สมัครไว้แล้ว');
        const id = 'demo-' + Date.now().toString(36);
        users[email] = { id, email, name, school, pw: hash(password) }; set('omr_demo_users', users);
        set('omr_demo_session', id); await this.init(); return { needsConfirm: false };
      },
      async signIn(email, password) {
        await tick(); const u = get('omr_demo_users', {})[email.trim().toLowerCase()];
        if (!u || u.pw !== hash(password)) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        set('omr_demo_session', u.id); return this.init();
      },
      async resetPassword() { throw new Error('โหมดทดลองรีเซ็ตรหัสผ่านไม่ได้'); },
      canGoogle: false,
      async signInGoogle() { throw new Error('โหมดทดลองเข้าด้วย Google ไม่ได้'); },
      async signOut() { LS.removeItem('omr_demo_session'); profile = null; },
      async updateProfile(p) {
        const users = get('omr_demo_users', {}); Object.assign(users[profile.email], p); set('omr_demo_users', users);
        Object.assign(profile, p);
      },
      async deleteAccount() {
        const users = get('omr_demo_users', {}); delete users[profile.email]; set('omr_demo_users', users);
        LS.removeItem('omr_demo_data_' + profile.id); return this.signOut();
      },
      async listExams() {
        await tick(); const s = store();
        return s.exams.slice().reverse().map(e => withCounts(e, s.subs.filter(x => x.exam_id === e.id)));
      },
      async getExam(id) { return store().exams.find(e => e.id === +id) || notFound(); },
      async createExam(o) {
        const s = store(); const e = { answer_key: {}, points: null, dropped: [], num_choices: 4, num_sets: 1,
          ...o, id: s.seq++, teacher_id: profile.id, created_at: nowISO() };
        s.exams.push(e); save(s); return e;
      },
      async updateExam(id, patch) {
        const s = store(), e = s.exams.find(x => x.id === +id) || notFound(); Object.assign(e, patch); save(s); return e;
      },
      async deleteExam(id) {
        const s = store(); s.exams = s.exams.filter(e => e.id !== +id); s.subs = s.subs.filter(x => x.exam_id !== +id); save(s);
      },
      async listSubs(examId) {
        return store().subs.filter(x => x.exam_id === +examId).sort((a, b) => a.student_id.localeCompare(b.student_id));
      },
      async getSub(id) { return store().subs.find(x => x.id === +id) || notFound(); },
      async findSub(examId, sid) { return store().subs.find(x => x.exam_id === +examId && x.student_id === sid) || null; },
      async insertSub(o) {
        const s = store();
        if (s.subs.some(x => x.exam_id === o.exam_id && x.student_id === o.student_id)) throw new Error('รหัสนักเรียนนี้มีอยู่แล้วในการสอบนี้');
        const row = { ...o, id: s.seq++, teacher_id: profile.id, created_at: nowISO(), updated_at: nowISO() };
        s.subs.push(row); save(s); return row;
      },
      async updateSub(id, patch) {
        const s = store(), r = s.subs.find(x => x.id === +id) || notFound();
        if (patch.student_id && s.subs.some(x => x.id !== r.id && x.exam_id === r.exam_id && x.student_id === patch.student_id))
          throw new Error('รหัสนักเรียนนี้มีอยู่แล้วในการสอบนี้');
        Object.assign(r, patch, { updated_at: nowISO() }); save(s); return r;
      },
      async deleteSub(id) { const s = store(); s.subs = s.subs.filter(x => x.id !== +id); save(s); },
    };
  }

  window.createDB = function () {
    const c = window.APP_CONFIG || {};
    if (c.SUPABASE_URL && c.SUPABASE_ANON_KEY && window.supabase) return supabaseDB(c.SUPABASE_URL, c.SUPABASE_ANON_KEY);
    return localDB();
  };
})();
