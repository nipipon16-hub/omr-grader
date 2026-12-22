"""ออฟไลน์: สแกนตอนเน็ตหลุด → เก็บในเครื่อง → กลับมาออนไลน์ → ส่งเอง (รวมกรณีรหัสที่มีอยู่แล้ว)"""
import json, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
MOCK = "/home/claude/omr-grader/web-tests/supabase_mock.js"; truth = json.load(open("/tmp/truth.json"))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8772", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8772/"
CFG = "window.APP_CONFIG = { SUPABASE_URL: 'https://mock.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_mock' };"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1100, "height": 900})
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*supabase-js.*"), lambda r: r.fulfill(path=MOCK, content_type="application/javascript"))
        ctx.route(re.compile(r".*/config\.js.*"), lambda r: r.fulfill(body=CFG, content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL + "#/home"); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible(timeout=15000)
        pg.goto(URL + "#/new"); pg.fill("#subject", "คณิต"); pg.fill("#name", "ออฟไลน์"); pg.fill("#n", "40"); pg.locator("#n").dispatch_event("change")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); e1 = pg.url
        # ออนไลน์: มีผลเก่าของ 40213 อยู่แล้ว (คะแนน 1)
        pg.evaluate("""() => { const S = window.__mockDB; S.submissions.push({ id: S.seq++, exam_id: S.exams[0].id, student_id: '40213', score: 1, max_score: 40, needs_review: false, flags: [], read: {}, overrides: {}, chosen: [], correct: [], room: '' });
          localStorage.setItem('__mockdb', JSON.stringify(S)); }""")
        pg.goto(URL + "#/home"); expect(pg.get_by_role("button", name=re.compile("ออฟไลน์"))).to_be_visible()   # จำรายการการสอบไว้
        pg.goto(e1 + "/scan"); expect(pg.locator("#msg")).not_to_contain_text("กำลังโหลดตัวตรวจ", timeout=90000)
        # เน็ตหลุด
        pg.evaluate("window.__offline = true; window.dispatchEvent(new Event('offline'))")
        pg.set_input_files("#file", ["/tmp/photo1.jpg", "/tmp/photo2.jpg"])
        expect(pg.locator("#msg")).to_contain_text("ตรวจรูปที่เลือกเสร็จแล้ว", timeout=90000)
        expect(pg.locator("#last")).to_contain_text("เก็บในเครื่อง รอส่ง"); expect(pg.locator("#netbar")).to_contain_text("รอส่ง 2 แผ่น")
        pg.screenshot(path="/tmp/offline_scan.png")
        # ออฟไลน์ยังเปิดหน้าการสอบได้ (ใช้ข้อมูลที่จำไว้ + ผลที่รอส่ง)
        pg.goto(e1); expect(pg.get_by_text("51234")).to_be_visible(timeout=15000)
        assert pg.evaluate("window.__mockDB.submissions.length") == 1
        # กลับมาออนไลน์ → ส่งเอง
        pg.evaluate("window.__offline = false; window.dispatchEvent(new Event('online'))")
        expect(pg.locator("#toast")).to_contain_text("ส่งผลที่เก็บไว้ในเครื่อง 2 แผ่นแล้ว", timeout=15000)
        expect(pg.locator("#netbar")).to_have_count(0)
        subs = pg.evaluate("window.__mockDB.submissions.map(s => [s.student_id, s.score])"); print(subs)
        assert sorted(s[0] for s in subs) == ["40213", "51234"], subs                       # ไม่ซ้ำ
        assert dict(subs)["40213"] == truth["s1"] and dict(subs)["51234"] == truth["s2"], (subs, truth)   # 40213 อัปเดตเป็นผลใหม่
        assert not errs, errs
        print("E2E OFFLINE PASSED")
        b.close()
finally:
    srv.terminate()
