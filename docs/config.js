// ใส่ค่าจาก Supabase → Project Settings → API (ค่า anon/publishable key เปิดเผยได้ ปลอดภัยเพราะมี RLS)
// ถ้าเว้นว่างไว้ แอปจะทำงานแบบ "โหมดทดลอง" เก็บข้อมูลในเครื่องนี้เท่านั้น
window.APP_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',
};
