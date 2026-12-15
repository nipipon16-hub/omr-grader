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

## เวอร์ชันเซิร์ฟเวอร์ (Python, เก็บไว้เป็นทางเลือก)

```
omr/                ตัวตรวจ (ไม่ขึ้นกับเว็บ)
  layout.py         รูปแบบกระดาษ + พิกัดทุกวง, SheetLayout.auto(จำนวนข้อ, ตัวเลือก, ชุด)
  generator.py      สร้างกระดาษคำตอบ PNG/PDF
  scanner.py        หา marker 4 มุม → แก้มุมเอียง → หมุนถ้ากลับหัว
  reader.py         อ่านวงที่ฝน: OK / BLANK / MULTIPLE / UNCERTAIN
  answer_key.py     เฉลย หลายชุด คะแนนต่อข้อ ข้อตัดทิ้ง
  grader.py         คิดคะแนน + รายการที่ครูต้องตรวจ
  analytics.py      สถิติ + วิเคราะห์ข้อสอบ (p, r, ตัวลวง)
  exporter.py       Excel / CSV
  pipeline.py       รวมทุกขั้น
  synthetic.py      จำลองภาพถ่าย (ใช้ทดสอบ)
server/             หลังบ้าน (FastAPI)
  config.py         ตั้งค่าจาก env
  db.py, models.py  ฐานข้อมูล: teachers → exams → submissions
  security.py       bcrypt + JWT
  services.py       เชื่อม DB กับ omr
  routers/          auth, exams, submissions
tests/              เทสต์ omr (33) + API (20)
```

## รันในเครื่อง
```bash
pip install -r requirements-dev.txt
python -m pytest -q                      # 53 tests
uvicorn server.main:app --reload         # เปิด http://localhost:8000/docs
```

## API (ทุกอันยกเว้น auth ต้องส่ง `Authorization: Bearer <token>`)
| | |
|---|---|
| `POST /auth/signup` `POST /auth/login` | สมัคร / เข้าสู่ระบบ → token |
| `GET/PATCH/DELETE /auth/me` | ข้อมูลครู / แก้ไข / ลบบัญชี (PDPA) |
| `GET/POST /exams` | รายการ / สร้างการสอบ (`answer_key: {"A": "กขคง..."}`) |
| `GET/PATCH/DELETE /exams/{id}` | แก้เฉลย → คิดคะแนนทุกคนใหม่อัตโนมัติ |
| `GET /exams/{id}/sheet.pdf` | กระดาษคำตอบสำหรับพิมพ์ |
| `POST /exams/{id}/answer-key/scan` | สแกนกระดาษเฉลย |
| `POST /exams/{id}/scan` | **สแกนกระดาษนักเรียน** (multipart `file`) → คะแนน; รหัสซ้ำ = 409, `?replace=true` แทนที่ |
| `GET /exams/{id}/submissions?review_only=true` | รายการผลตรวจ / เฉพาะที่ต้องดู |
| `POST /submissions/{id}/override` | ครูยืนยันคำตอบ `{"question":6,"choice":"ข"}` |
| `POST /submissions/{id}/student-id` | แก้รหัสนักเรียน |
| `GET /submissions/{id}/image.jpg` | ภาพตรวจแล้ว (เขียว/แดง/ฟ้า) |
| `GET /exams/{id}/summary` `GET /exams/{id}/export.xlsx` | สถิติ + วิเคราะห์ข้อ / Excel |

ครูแต่ละคนเข้าถึงได้เฉพาะของตัวเอง — ของคนอื่นตอบ 404

## Deploy บน Render (ฟรี)
1. push โฟลเดอร์นี้ขึ้น GitHub
2. render.com → New → **Blueprint** → เลือก repo → Apply
   (`render.yaml` สร้าง web service + PostgreSQL + SECRET_KEY ให้เอง)
3. ได้ URL เช่น `https://omr-grader-api.onrender.com/docs`

ที่อื่นที่รัน Docker ได้ (Railway, Fly.io, Cloud Run): ใช้ `Dockerfile` แล้วตั้ง env
`DATABASE_URL` (Postgres) และ `SECRET_KEY` (สุ่มยาว ≥ 32 ตัว)

หมายเหตุ: Render แผนฟรีจะหลับเมื่อไม่มีคนใช้ 15 นาที ครั้งแรกที่เรียกจะช้า ~30 วินาที
และฐานข้อมูลฟรีมีอายุจำกัด — ใช้งานจริงควรอัปเกรดแผน
