"""เรนเดอร์กระดาษแบบใหม่ในเบราว์เซอร์ (มีตรา + หัวไทย) → บันทึก PNG + ภาพหน้าจอ"""
import os, base64, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"
OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
LOGO = sys.argv[1]
SCHOOL = os.environ.get("SCHOOL", "โรงเรียนวารินชำราบ")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8766", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1100, "height": 900})
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*(supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://localhost:8766/#/signup")
        pg.fill("input[name=name]", "ครูทดสอบ")
        pg.fill("input[name=email]", "t@test.th"); pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]")
        pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        # ชื่อ/ตราโรงเรียนตั้งที่ค่ากลาง (แอดมิน = ผู้ใช้คนแรก)
        pg.goto("http://localhost:8766/#/admin"); pg.set_input_files("#s-logo", LOGO)
        expect(pg.get_by_alt_text("ตราโรงเรียนกลาง")).to_be_visible()
        pg.fill("#s-name", SCHOOL); pg.fill("#s-name-en", "Warinchamrap School"); pg.locator("#s-save").click(); expect(pg.locator("#toast")).to_contain_text("บันทึกชื่อโรงเรียนแล้ว")
        pg.goto("http://localhost:8766/#/account"); expect(pg.get_by_text(SCHOOL).first).to_be_visible()
        pg.goto("http://localhost:8766/#/new")
        pg.fill("#subject", "คณิตศาสตร์"); pg.fill("#subject_code", "ค22101"); pg.fill("#class_name", "ม.2/3"); pg.fill("#name", "กลางภาค 2/2569")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click()
        pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_text("ค22101 · ม.2/3")).to_be_visible()
        pg.get_by_role("button", name="กระดาษ พิมพ์").click()
        expect(pg.locator("#print-area img").first).to_be_visible(timeout=90000)
        # หัวกระดาษ: ผู้สอน ระดับ วันสอบ เวลา → บันทึก → วาดใหม่
        pg.locator("#hdr summary").click()
        pg.fill("#h-teacher", "ครูขจรยศ ครูนิธิกร"); pg.fill("#h-level", "ม.1/1 - ม.1/7")
        pg.fill("#h-date", "2027-01-05"); pg.fill("#h-t1", "13:00"); pg.fill("#h-t2", "13:30")
        pg.locator("#h-save").click(); expect(pg.locator("#toast")).to_contain_text("บันทึกหัวกระดาษแล้ว")
        expect(pg.locator("#print-area img").first).to_be_visible(timeout=90000)
        expect(pg.locator("#h-teacher")).to_have_value("ครูขจรยศ ครูนิธิกร")
        expect(pg.locator("#h-t2")).to_have_value("13:30")
        pg.screenshot(path="/tmp/sheet_2up_page.png", full_page=True)
        src = pg.locator("#print-area img").first.get_attribute("src")
        open("/tmp/sheet_new.png", "wb").write(base64.b64decode(src.split(",", 1)[1]))
        pg.get_by_role("button", name="A4 ชุดเดียว").click()
        expect(pg.locator("#print-area.one-up")).to_be_visible()
        pg.get_by_role("button", name="A4 ได้ 2 ชุด (ตัดครึ่ง)").click()
        pg.add_style_tag(content="@page { size: A4 landscape; margin: 0; }")
        pg.pdf(path="/tmp/sheet_2up.pdf", print_background=True, prefer_css_page_size=True)
        assert not errs, errs
        print("OK sheet rendered")
        b.close()
finally:
    srv.terminate()
