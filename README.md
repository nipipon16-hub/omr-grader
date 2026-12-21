# OMR Grader — ตรวจข้อสอบจากกระดาษคำตอบ

## เวอร์ชันเว็บ (GitHub Pages + Supabase) ← ใช้อันนี้
```
docs/                 เว็บแอป (GitHub Pages เสิร์ฟโฟลเดอร์นี้)
  index.html app.js   หน้าจอทั้งหมด: สมาชิก, การสอบ, เฉลย, พิมพ์กระดาษ, สแกนด้วยกล้อง, ตรวจข้อไม่แน่ใจ, สรุป/ส่งออก
  omr.js              ตัวตรวจ OMR (OpenCV.js) — ทำงานในมือถือ ไม่ส่งรูปขึ้นเซิร์ฟเวอร์
  db.js               Supabase หรือโหมดทดลอง (localStorage) ถ้ายังไม่ตั้งค่า
  config.js           ใส่ SUPABASE_URL / SUPABASE_ANON_KEY
supabase/schema.sql   ตาราง + Row Level Security (ครูเห็นเฉพาะของตัวเอง)
supabase/test_rls.sql เทสต์ RLS
web-tests/            เทสต์ตัวตรวจ JS (100 ภาพ) + e2e บน Chrome
```

### ตั้งค่า (ครั้งเดียว)
1. GitHub repo → Settings → Pages → Source: Deploy from a branch → Branch `main` / folder `/docs` → Save
2. supabase.com → New project → SQL Editor → วาง `supabase/schema.sql` → Run
3. Supabase → Project Settings → API → คัดลอก Project URL + anon key ใส่ `docs/config.js`
4. Supabase → Authentication → URL Configuration → Site URL = ลิงก์ GitHub Pages
   (ถ้าไม่อยากให้ต้องยืนยันอีเมล: Authentication → Sign In / Providers → Email → ปิด Confirm email)

ถ้ายังไม่ทำข้อ 2-3 แอปจะเปิดใน "โหมดทดลอง" เก็บข้อมูลในเครื่องเท่านั้น

---

## ตัวตรวจ Python (ใช้ทดสอบเท่านั้น)
แอปจริงทำงานทั้งหมดในเบราว์เซอร์ (`docs/omr.js`) — โฟลเดอร์ `omr/` เป็นตัวตรวจรุ่น Python ที่ใช้รูปแบบกระดาษเดียวกัน
ไว้สร้างภาพถ่ายจำลองและเทียบความแม่นยำ

```
omr/            layout.py (พิกัดทุกวง, ต้องตรงกับ omr.js) · synthetic.py (จำลองภาพถ่าย) · reader/scanner/grader
tests/          เทสต์ตัวตรวจ Python
web-tests/      e2e บน Chrome: e2e.py, e2e_admin.py, e2e_roster.py, e2e_teaching.py, print_check.py
supabase/       schema.sql + เทสต์สิทธิ์ (test_rls, test_admin, test_students, test_teaching)
```

```bash
pip install -r requirements-dev.txt
python -m pytest -q        # เทสต์ตัวตรวจ Python
python bench.py            # วัดความแม่นยำกับภาพจำลอง
```
