/* Service worker: เปิดแอปและสแกนได้แม้ไม่มีอินเทอร์เน็ต
   - หน้าแอป (index.html): ใช้จากเน็ตก่อน ถ้าไม่มีเน็ตใช้ฉบับที่เก็บไว้
   - ไฟล์ที่มีเวอร์ชัน (?v=) และไลบรารีจาก CDN: ใช้ฉบับที่เก็บไว้ก่อน (ไม่เปลี่ยนตามเวลา)
   - ข้อมูล Supabase / การเข้าสู่ระบบ: ไม่แคชเด็ดขาด (แอปมีคิวออฟไลน์ของตัวเอง) */
const CACHE = 'omr-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const NO_CACHE = /supabase\.co$|accounts\.google|googleapis\.com\/oauth|gstatic\.com\/recaptcha/;

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (NO_CACHE.test(u.hostname) || !/^https?:$/.test(u.protocol)) return;
  const same = u.origin === self.location.origin;
  const page = req.mode === 'navigate' || (same && (u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')));
  if (page) {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(new URL('./', self.location).href, c)); }
      return r;
    }).catch(() => caches.match(new URL('./', self.location).href)));
    return;
  }
  // ไฟล์ของแอปที่ไม่มีเวอร์ชัน (เช่น manifest, icon) → เน็ตก่อน
  const versioned = !same || u.searchParams.has('v');
  if (!versioned) {
    e.respondWith(fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })
      .catch(() => caches.match(req)));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
    return r;
  })));
});
