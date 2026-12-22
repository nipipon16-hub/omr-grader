/* Supabase ปลอมในหน่วยความจำ (ใช้ทดสอบโหมดออฟไลน์): window.__offline = true → ทุกคำขอตอบ "Failed to fetch" */
(function () {
  const S = window.__mockDB = JSON.parse(localStorage.getItem('__mockdb') || 'null') || {
    seq: 1, profiles: [{ id: 'u1', name: 'ครูออฟไลน์', email: 'off@t.th', role: 'admin', active: true }],
    school_settings: [{ id: 1, name: 'โรงเรียนทดสอบ', logo: null }], exams: [], submissions: [], students: [], teaching: [], grade_settings: [] };
  const persist = () => localStorage.setItem('__mockdb', JSON.stringify(S));
  const net = () => window.__offline ? { data: null, error: { message: 'TypeError: Failed to fetch' } } : null;
  function Q(table) {
    let rows = () => S[table] || (S[table] = []), filters = [], op = 'select', payload = null, one = false, maybe = false, order = null, range = null, upOpts = {};
    const match = r => filters.every(f => f(r));
    const api = {
      select() { return api; }, order(k, o = {}) { order = order || [k, o.ascending !== false]; return api; },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return api; },
      is(k, v) { filters.push(r => (r[k] ?? null) === v); return api; },
      not(k, _o, v) { filters.push(r => (r[k] ?? null) !== v); return api; },
      in(k, vs) { filters.push(r => vs.map(String).includes(String(r[k]))); return api; },
      range(a, b) { range = [a, b]; return api; },
      single() { one = true; return api; }, maybeSingle() { maybe = true; return api; },
      insert(o) { op = 'insert'; payload = o; return api; }, update(o) { op = 'update'; payload = o; return api; },
      upsert(o, opts) { op = 'upsert'; payload = o; upOpts = opts || {}; return api; }, delete() { op = 'delete'; return api; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    function run() {
      const n = net(); if (n) return n;
      let out;
      if (op === 'select') {
        out = rows().filter(match);
        if (order) out = [...out].sort((a, b) => (a[order[0]] > b[order[0]] ? 1 : -1) * (order[1] ? 1 : -1));
        if (range) out = out.slice(range[0], range[1] + 1);
      } else if (op === 'insert') {
        const list = (Array.isArray(payload) ? payload : [payload]).map(o => {
          const r = { id: S.seq++, created_at: new Date().toISOString(), deleted_at: null, ...o };
          if (table === 'exams') { r.teacher_id = 'u1'; r.sheet_code = r.sheet_code ?? r.id; }
          rows().push(r); return r; });
        out = list;
      } else if (op === 'update') { out = rows().filter(match); out.forEach(r => Object.assign(r, payload)); }
      else if (op === 'delete') { const keep = rows().filter(r => !match(r)); out = rows().filter(match); S[table] = keep; }
      else if (op === 'upsert') { out = (Array.isArray(payload) ? payload : [payload]).map(o => { rows().push({ ...o }); return o; }); }
      persist();
      if (one) return out.length ? { data: out[0], error: null } : { data: null, error: { message: 'not found' } };
      if (maybe) return { data: out[0] || null, error: null };
      return { data: out, error: null };
    }
    return api;
  }
  window.supabase = { createClient: () => ({
    from: Q,
    rpc: () => Promise.resolve(net() || { data: [], error: null }),
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1', email: 'off@t.th' } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: () => Promise.resolve({}) },
  }) };
})();
