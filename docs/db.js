/* ชั้นข้อมูล: ใช้ Supabase ถ้าตั้งค่าไว้ ไม่งั้นใช้โหมดทดลอง (localStorage)
 * ทั้งสองแบบมีฟังก์ชันเหมือนกัน แอปจึงไม่ต้องรู้ว่าใช้แบบไหน */
(function () {
  'use strict';
  const nowISO = () => new Date().toISOString();
  const TRASH_DAYS = 30;
  const EXAM_FIELDS = ['name', 'subject', 'subject_code', 'class_name', 'term', 'num_questions', 'num_choices', 'num_sets',
    'answer_key', 'points', 'dropped', 'sheet_code', 'created_at'];
  const SUB_FIELDS = ['student_id', 'room', 'exam_set', 'score', 'max_score', 'chosen', 'correct', 'read', 'overrides', 'flags',
    'needs_review', 'created_at', 'updated_at'];
  const STU_FIELDS = ['student_id', 'name', 'class_name', 'number'];
  const TEACH_FIELDS = ['teacher_id', 'subject_code', 'subject', 'class_name'];
  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
  const oldTrash = e => e.deleted_at && Date.now() - new Date(e.deleted_at).getTime() > TRASH_DAYS * 864e5;
  const matches = (e, f) => (f.class_name === undefined || (e.class_name || '') === f.class_name)
    && (f.term === undefined || (e.term || '') === f.term);

  function withCounts(e, subs) {
    return { ...e, scanned: subs.length, review: subs.filter(s => s.needs_review).length,
      avg: subs.length ? subs.reduce((a, s) => a + Number(s.score), 0) / subs.length : null };
  }

  function makeBackup(profile, exams, subs) {
    return { app: 'omr-grader', version: 1, exported_at: nowISO(),
      teacher: { name: profile.name, school: profile.school, email: profile.email },
      exams: exams.map(e => ({ ...pick(e, EXAM_FIELDS), sheet_code: e.sheet_code ?? (e.id & 0xFFFF),
        submissions: subs.filter(s => s.exam_id === e.id).map(s => pick(s, SUB_FIELDS)) })) };
  }
  function checkBackup(data) {
    if (!data || data.app !== 'omr-grader' || !Array.isArray(data.exams)) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอปตรวจข้อสอบ');
    return data;
  }

  // ---------------------------------------------------------------- Supabase
  function supabaseDB(url, key) {
    // PKCE: Google ส่งกลับมาเป็น ?code=... (ไม่ไปชนกับ #/หน้า ของแอป)
    const sb = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } });
    const appUrl = () => location.origin + location.pathname;
    let profile = null, school = { name: '', logo: null };
    // ---- ออฟไลน์: เน็ตหลุด → ใช้ข้อมูลที่จำไว้ในเครื่อง · บันทึกผลตรวจเข้าคิว แล้วส่งเองเมื่อกลับมาออนไลน์
    class NetError extends Error {}
    const isNet = m => /Failed to fetch|NetworkError|Load failed|fetch failed|Network request failed|ERR_INTERNET/i.test(m || '') || navigator.onLine === false;
    const must = ({ data, error }) => {
      if (error) { if (isNet(error.message)) throw new NetError('ไม่มีอินเทอร์เน็ต'); throw new Error(thaiError(error.message)); }
      return data;
    };
    const LS = window.localStorage;
    const ck = (k, uid) => `omr_cache_${uid || (profile && profile.id) || 'x'}_${k}`;
    const cacheSet = (k, v, uid) => { try { LS.setItem(ck(k, uid), JSON.stringify(v)); } catch (e) { /* เต็ม */ } };
    const cacheGet = (k, uid) => { try { return JSON.parse(LS.getItem(ck(k, uid))); } catch (e) { return null; } };
    async function cached(k, fn) {
      try { const v = await fn(); cacheSet(k, v); return v; }
      catch (e) { const c = (e instanceof NetError || isNet(e.message)) ? cacheGet(k) : null; if (c) return c; throw e; }
    }
    const qKey = () => `omr_queue_${profile && profile.id}`;
    const queue = () => { try { return JSON.parse(LS.getItem(qKey())) || []; } catch (e) { return []; } };
    const saveQueue = q => LS.setItem(qKey(), JSON.stringify(q));
    const qRow = it => ({ ...it.row, id: 'q' + it.qid, _queued: true });

    async function loadUser() {
      const { data } = await sb.auth.getSession();
      const u = data.session && data.session.user;
      if (!u) { profile = null; return null; }
      const [p, s] = await Promise.all([sb.from('profiles').select('*').eq('id', u.id).maybeSingle(),
        sb.from('school_settings').select('name, logo').eq('id', 1).maybeSingle()]);
      if (p.error && isNet(p.error.message)) {            // ออฟไลน์: ใช้ข้อมูลบัญชีที่จำไว้
        const c = cacheGet('me', u.id);
        if (c) { profile = c.profile; school = c.school; return profile; }
      }
      const d = p.data || {};
      profile = { id: u.id, email: u.email, name: d.name || u.email, school: d.school || '', logo: d.logo || null,
        role: d.role || 'teacher', active: d.active !== false };
      school = (s && s.data) || { name: '', logo: null };
      if (!p.error) cacheSet('me', { profile, school }, u.id);
      return profile;
    }
    async function allSubs(examIds) {
      if (!examIds.length) return [];
      const out = [];
      for (let i = 0; i < examIds.length; i += 50)
        out.push(...must(await sb.from('submissions').select('*').in('exam_id', examIds.slice(i, i + 50))));
      return out;
    }

    return {
      mode: 'supabase',
      init: loadUser,
      user: () => profile,
      school: () => school,
      async signUp({ email, password, name, school: sc }) {
        const data = must(await sb.auth.signUp({ email, password, options: { data: { name, school: sc } } }));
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
        return cached('exams', async () => {
          const exams = must(await sb.from('exams').select('*').is('deleted_at', null).order('created_at', { ascending: false }));
          const subs = must(await sb.from('submissions').select('exam_id, needs_review, score'));
          return exams.map(e => withCounts(e, subs.filter(s => s.exam_id === e.id)));
        });
      },
      async getExam(id) {
        try { return must(await sb.from('exams').select('*').eq('id', id).single()); }
        catch (e) { const c = e instanceof NetError && (cacheGet('exams') || []).find(x => x.id === +id); if (c) return c; throw e; }
      },
      async createExam(o) { return must(await sb.from('exams').insert(o).select().single()); },
      async updateExam(id, patch) { return must(await sb.from('exams').update(patch).eq('id', id).select().single()); },
      // ถังขยะ
      async trashExam(id) { must(await sb.from('exams').update({ deleted_at: nowISO() }).eq('id', id)); },
      async restoreExam(id) { must(await sb.from('exams').update({ deleted_at: null }).eq('id', id)); },
      async purgeExam(id) { must(await sb.from('exams').delete().eq('id', id)); },
      async listTrash() {
        const rows = must(await sb.from('exams').select('*').not('deleted_at', 'is', null).order('deleted_at', { ascending: false }));
        const old = rows.filter(oldTrash);
        if (old.length) must(await sb.from('exams').delete().in('id', old.map(e => e.id)));   // เกิน 30 วัน ลบถาวร
        return rows.filter(e => !oldTrash(e));
      },
      async trashWhere(f) {
        const rows = (await this.listExams()).filter(e => matches(e, f));
        if (rows.length) must(await sb.from('exams').update({ deleted_at: nowISO() }).in('id', rows.map(e => e.id)));
        return rows.length;
      },

      async listSubs(examId) {
        const rows = await cached('subs_' + examId, async () => must(await sb.from('submissions').select('*').eq('exam_id', examId).order('student_id')));
        const q = queue().filter(it => it.row.exam_id === +examId).map(qRow);
        return [...rows.filter(r => !q.some(x => x.student_id === r.student_id)), ...q];
      },
      listSubsFor: allSubs,
      async getSub(id) {
        if (String(id).startsWith('q')) { const it = queue().find(x => 'q' + x.qid === String(id)); if (it) return qRow(it); }
        return must(await sb.from('submissions').select('*').eq('id', id).single());
      },
      async findSub(examId, sid) {
        const it = queue().find(x => x.row.exam_id === +examId && x.row.student_id === sid);
        if (it) return qRow(it);
        try { return must(await sb.from('submissions').select('*').eq('exam_id', examId).eq('student_id', sid).maybeSingle()); }
        catch (e) { if (e instanceof NetError) return null; throw e; }   // ออฟไลน์: เช็กซ้ำตอนส่ง
      },
      async insertSub(o) {
        try { return must(await sb.from('submissions').insert(o).select().single()); }
        catch (e) {
          if (!(e instanceof NetError)) throw e;
          const q = queue(), it = { qid: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), row: { ...o, created_at: nowISO(), updated_at: nowISO() } };
          q.push(it); saveQueue(q); return qRow(it);
        }
      },
      async updateSub(id, patch) {
        if (String(id).startsWith('q')) {              // แก้ผลที่ยังรอส่ง
          const q = queue(), it = q.find(x => 'q' + x.qid === String(id));
          if (it) { Object.assign(it.row, patch, { updated_at: nowISO() }); saveQueue(q); return qRow(it); }
        }
        return must(await sb.from('submissions').update({ ...patch, updated_at: nowISO() }).eq('id', id).select().single());
      },
      pending() { return profile ? queue().length : 0; },
      /* ส่งผลที่ค้างในเครื่อง: ถ้ารหัสนี้มีในระบบแล้ว ใช้ผลที่สแกนทีหลัง (ในเครื่อง) แทน */
      async syncQueue() {
        let sent = 0;
        for (const it of queue()) {
          try {
            const ex = must(await sb.from('submissions').select('id').eq('exam_id', it.row.exam_id).eq('student_id', it.row.student_id).maybeSingle());
            const fields = pick(it.row, SUB_FIELDS);
            if (ex) must(await sb.from('submissions').update(fields).eq('id', ex.id));
            else must(await sb.from('submissions').insert({ ...fields, exam_id: it.row.exam_id }));
            saveQueue(queue().filter(x => x.qid !== it.qid)); sent++;
          } catch (e) { if (e instanceof NetError) break; throw e; }
        }
        return { sent, left: queue().length };
      },
      async deleteSub(id) { must(await sb.from('submissions').delete().eq('id', id)); },

      // สำรอง / กู้คืน
      async exportAll() {
        const exams = must(await sb.from('exams').select('*').is('deleted_at', null).order('created_at'));
        return makeBackup(profile, exams, await allSubs(exams.map(e => e.id)));
      },
      async importAll(data) {
        checkBackup(data);
        const have = new Set(must(await sb.from('exams').select('sheet_code').is('deleted_at', null)).map(e => e.sheet_code));
        let added = 0, skipped = 0, subs = 0;
        for (const x of data.exams) {
          if (have.has(x.sheet_code)) { skipped++; continue; }
          const e = must(await sb.from('exams').insert(pick(x, EXAM_FIELDS)).select().single());
          const rows = (x.submissions || []).map(s => ({ ...pick(s, SUB_FIELDS), exam_id: e.id }));
          for (let i = 0; i < rows.length; i += 200) must(await sb.from('submissions').insert(rows.slice(i, i + 200)));
          added++; subs += rows.length; have.add(e.sheet_code);
        }
        return { added, skipped, subs };
      },

      // แอดมิน
      async listTeachers() {
        const [ps, st] = await Promise.all([sb.from('profiles').select('id, name, school, email, role, active, created_at').order('created_at'),
          sb.rpc('admin_teacher_stats')]);
        const stats = Object.fromEntries((must(st) || []).map(r => [r.teacher_id, r]));
        return must(ps).map(p => ({ ...p, exams: Number((stats[p.id] || {}).exams || 0), scanned: Number((stats[p.id] || {}).scanned || 0) }));
      },
      async setTeacher(id, patch) { must(await sb.from('profiles').update(pick(patch, ['role', 'active'])).eq('id', id)); },
      async saveSchool(p) { must(await sb.from('school_settings').update({ ...p, updated_at: nowISO() }).eq('id', 1)); Object.assign(school, p); },

      // ทะเบียนนักเรียน
      async listStudents() { return cached('students', () => this.listStudentsLive()); },
      async listStudentsLive() {
        const out = [];
        for (let from = 0; ; from += 1000) {
          const rows = must(await sb.from('students').select('student_id, name, class_name, number').order('student_id').range(from, from + 999));
          out.push(...rows); if (rows.length < 1000) break;
        }
        return out;
      },
      async saveStudents(rows) {
        const clean = rows.map(r => ({ ...pick(r, STU_FIELDS), updated_at: nowISO() }));
        for (let i = 0; i < clean.length; i += 500) must(await sb.from('students').upsert(clean.slice(i, i + 500), { onConflict: 'student_id' }));
        return clean.length;
      },
      async deleteStudents(ids) { for (let i = 0; i < ids.length; i += 200) must(await sb.from('students').delete().in('student_id', ids.slice(i, i + 200))); },

      // วิชา/ห้องที่ครูสอน (แอดมินเห็นทั้งหมด · ครูเห็นของตัวเอง)
      async listTeaching() { return cached('teaching', async () => must(await sb.from('teaching').select('id, teacher_id, subject_code, subject, class_name').order('subject').order('class_name'))); },
      async addTeaching(rows) { must(await sb.from('teaching').upsert(rows.map(r => pick(r, TEACH_FIELDS)), { onConflict: 'teacher_id,subject_code,subject,class_name', ignoreDuplicates: true })); },
      // การตัดเกรดของครูคนนี้
      async getGradeSettings(k) {
        const r = must(await sb.from('grade_settings').select('config').eq('teacher_id', profile.id).eq('subject', k.subject).eq('class_name', k.class_name).eq('term', k.term).maybeSingle());
        return r ? r.config : null;
      },
      async saveGradeSettings(k, config) { must(await sb.from('grade_settings').upsert({ teacher_id: profile.id, subject: k.subject, class_name: k.class_name, term: k.term, config, updated_at: nowISO() })); },
      async deleteTeaching(ids) { for (let i = 0; i < ids.length; i += 200) must(await sb.from('teaching').delete().in('id', ids.slice(i, i + 200))); },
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
    if (/row-level security/i.test(m)) return 'ไม่มีสิทธิ์ทำรายการนี้ (บัญชีอาจถูกระงับ)';
    return m;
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
    const users = () => get('omr_demo_users', {});
    const school = () => get('omr_demo_school', { name: '', logo: null });
    const isAdmin = () => profile && profile.role === 'admin' && profile.active;
    const needAdmin = () => { if (!isAdmin()) throw new Error('ไม่มีสิทธิ์ทำรายการนี้'); };

    return {
      mode: 'demo',
      async init() {
        const uid = get('omr_demo_session', null);
        const u = Object.values(users()).find(x => x.id === uid);
        profile = u ? { id: u.id, email: u.email, name: u.name, school: u.school, logo: u.logo || null,
          role: u.role || 'teacher', active: u.active !== false } : null;
        return profile;
      },
      user: () => profile,
      school,
      async signUp({ email, password, name, school: sc }) {
        await tick(); email = email.trim().toLowerCase();
        const us = users();
        if (us[email]) throw new Error('อีเมลนี้สมัครไว้แล้ว');
        const id = 'demo-' + Date.now().toString(36);
        const role = Object.values(us).some(x => x.role === 'admin') ? 'teacher' : 'admin';
        us[email] = { id, email, name, school: sc, pw: hash(password), role, active: true, created_at: nowISO() }; set('omr_demo_users', us);
        set('omr_demo_session', id); await this.init(); return { needsConfirm: false };
      },
      async signIn(email, password) {
        await tick(); const u = users()[email.trim().toLowerCase()];
        if (!u || u.pw !== hash(password)) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
        set('omr_demo_session', u.id); return this.init();
      },
      async resetPassword() { throw new Error('โหมดทดลองรีเซ็ตรหัสผ่านไม่ได้'); },
      canGoogle: false,
      async signInGoogle() { throw new Error('โหมดทดลองเข้าด้วย Google ไม่ได้'); },
      async signOut() { LS.removeItem('omr_demo_session'); profile = null; },
      async updateProfile(p) {
        const us = users(); Object.assign(us[profile.email], p); set('omr_demo_users', us); Object.assign(profile, p);
      },
      async deleteAccount() {
        const us = users(); delete us[profile.email]; set('omr_demo_users', us);
        LS.removeItem('omr_demo_data_' + profile.id); return this.signOut();
      },
      async listExams() {
        await tick(); const s = store();
        return s.exams.filter(e => !e.deleted_at).reverse().map(e => withCounts(e, s.subs.filter(x => x.exam_id === e.id)));
      },
      async getExam(id) { return store().exams.find(e => e.id === +id) || notFound(); },
      async createExam(o) {
        const s = store(); const id = s.seq++;
        const e = { answer_key: {}, points: null, dropped: [], num_choices: 4, num_sets: 1, subject: '', subject_code: '', class_name: '', term: '',
          created_at: nowISO(), ...o, id, sheet_code: o.sheet_code ?? (id & 0xFFFF), teacher_id: profile.id, deleted_at: null };
        s.exams.push(e); save(s); return e;
      },
      async updateExam(id, patch) {
        const s = store(), e = s.exams.find(x => x.id === +id) || notFound(); Object.assign(e, patch); save(s); return e;
      },
      async trashExam(id) { return this.updateExam(id, { deleted_at: nowISO() }); },
      async restoreExam(id) { return this.updateExam(id, { deleted_at: null }); },
      async purgeExam(id) {
        const s = store(); s.exams = s.exams.filter(e => e.id !== +id); s.subs = s.subs.filter(x => x.exam_id !== +id); save(s);
      },
      async listTrash() {
        const s = store(), old = s.exams.filter(oldTrash).map(e => e.id);
        if (old.length) { s.exams = s.exams.filter(e => !old.includes(e.id)); s.subs = s.subs.filter(x => !old.includes(x.exam_id)); save(s); }
        return s.exams.filter(e => e.deleted_at).sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
      },
      async trashWhere(f) {
        const s = store(); let n = 0;
        s.exams.forEach(e => { if (!e.deleted_at && matches(e, f)) { e.deleted_at = nowISO(); n++; } }); save(s); return n;
      },
      async listSubs(examId) {
        return store().subs.filter(x => x.exam_id === +examId).sort((a, b) => a.student_id.localeCompare(b.student_id));
      },
      async listSubsFor(ids) { const set_ = new Set(ids.map(Number)); return store().subs.filter(x => set_.has(x.exam_id)); },
      async getSub(id) { return store().subs.find(x => x.id === +id) || notFound(); },
      async findSub(examId, sid) { return store().subs.find(x => x.exam_id === +examId && x.student_id === sid) || null; },
      async insertSub(o) {
        const s = store();
        if (s.subs.some(x => x.exam_id === o.exam_id && x.student_id === o.student_id)) throw new Error('รหัสนักเรียนนี้มีอยู่แล้วในการสอบนี้');
        const row = { created_at: nowISO(), updated_at: nowISO(), ...o, id: s.seq++, teacher_id: profile.id };
        s.subs.push(row); save(s); return row;
      },
      async updateSub(id, patch) {
        const s = store(), r = s.subs.find(x => x.id === +id) || notFound();
        if (patch.student_id && s.subs.some(x => x.id !== r.id && x.exam_id === r.exam_id && x.student_id === patch.student_id))
          throw new Error('รหัสนักเรียนนี้มีอยู่แล้วในการสอบนี้');
        Object.assign(r, patch, { updated_at: nowISO() }); save(s); return r;
      },
      async deleteSub(id) { const s = store(); s.subs = s.subs.filter(x => x.id !== +id); save(s); },
      async exportAll() { const s = store(); return makeBackup(profile, s.exams.filter(e => !e.deleted_at), s.subs); },
      async importAll(data) {
        checkBackup(data);
        const have = new Set(store().exams.filter(e => !e.deleted_at).map(e => e.sheet_code));
        let added = 0, skipped = 0, subs = 0;
        for (const x of data.exams) {
          if (have.has(x.sheet_code)) { skipped++; continue; }
          const e = await this.createExam(pick(x, EXAM_FIELDS));
          for (const r of x.submissions || []) { await this.insertSub({ ...pick(r, SUB_FIELDS), exam_id: e.id }); subs++; }
          added++; have.add(e.sheet_code);
        }
        return { added, skipped, subs };
      },
      async listTeachers() {
        needAdmin();
        return Object.values(users()).map(u => {
          const d = get('omr_demo_data_' + u.id, { exams: [], subs: [] });
          return { id: u.id, name: u.name, school: u.school || '', email: u.email, role: u.role || 'teacher', active: u.active !== false,
            created_at: u.created_at, exams: d.exams.filter(e => !e.deleted_at).length, scanned: d.subs.length };
        });
      },
      async setTeacher(id, patch) {
        needAdmin(); const us = users(), u = Object.values(us).find(x => x.id === id) || notFound();
        const next = { ...u, ...patch };
        const admins = Object.values(us).filter(x => x.id !== id && x.role === 'admin' && x.active !== false);
        if (u.role === 'admin' && (next.role !== 'admin' || next.active === false) && !admins.length) throw new Error('ต้องมีแอดมินที่ใช้งานอยู่อย่างน้อย 1 คน');
        Object.assign(u, patch); set('omr_demo_users', us);
        if (id === profile.id) Object.assign(profile, patch);
      },
      async saveSchool(p) { needAdmin(); set('omr_demo_school', { ...school(), ...p }); },
      async listStudents() { await tick(); return Object.values(get('omr_demo_students', {})); },
      pending() { return 0; },
      async syncQueue() { return { sent: 0, left: 0 }; },
      async saveStudents(rows) {
        needAdmin(); const all = get('omr_demo_students', {});
        rows.forEach(r => { if (!/^\d{1,20}$/.test(r.student_id)) throw new Error('รหัสนักเรียนต้องเป็นตัวเลข'); all[r.student_id] = pick(r, STU_FIELDS); });
        set('omr_demo_students', all); return rows.length;
      },
      async deleteStudents(ids) { needAdmin(); const all = get('omr_demo_students', {}); ids.forEach(i => delete all[i]); set('omr_demo_students', all); },
      async listTeaching() { await tick(); const all = get('omr_demo_teaching', []); return isAdmin() ? all : all.filter(r => profile && r.teacher_id === profile.id); },
      async addTeaching(rows) {
        needAdmin(); const all = get('omr_demo_teaching', []); let id = all.reduce((m, r) => Math.max(m, r.id), 0);
        rows.forEach(r => { const k = TEACH_FIELDS.map(f => r[f]).join('|');
          if (!all.some(x => TEACH_FIELDS.map(f => x[f]).join('|') === k)) all.push({ id: ++id, ...pick(r, TEACH_FIELDS) }); });
        set('omr_demo_teaching', all);
      },
      async getGradeSettings(k) { await tick(); return get('omr_demo_grades', {})[[profile.id, k.subject, k.class_name, k.term].join('|')] || null; },
      async saveGradeSettings(k, config) { const all = get('omr_demo_grades', {}); all[[profile.id, k.subject, k.class_name, k.term].join('|')] = config; set('omr_demo_grades', all); },
      async deleteTeaching(ids) { needAdmin(); set('omr_demo_teaching', get('omr_demo_teaching', []).filter(r => !ids.includes(r.id))); },
    };
  }

  window.createDB = function () {
    const c = window.APP_CONFIG || {};
    if (c.SUPABASE_URL && c.SUPABASE_ANON_KEY && window.supabase) return supabaseDB(c.SUPABASE_URL, c.SUPABASE_ANON_KEY);
    return localDB();
  };
})();
