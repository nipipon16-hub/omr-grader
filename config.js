// ใส่ค่าจาก Supabase → Project Settings → API (ค่า anon/publishable key เปิดเผยได้ ปลอดภัยเพราะมี RLS)
// ถ้าเว้นว่างไว้ แอปจะทำงานแบบ "โหมดทดลอง" เก็บข้อมูลในเครื่องนี้เท่านั้น
window.APP_CONFIG = {
  SUPABASE_URL: 'https://mummgcloswzgzveplxkk.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable__WH3GKsborUb5IB5kxGl0w_3bo3BCxX',
};
