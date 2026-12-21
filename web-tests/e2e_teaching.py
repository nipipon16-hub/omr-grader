"""ผูกครูกับวิชา/ห้อง: แอดมินกำหนด → ครูเลือกได้เฉพาะวิชา/ห้องตัวเอง → พิมพ์รายคนได้เฉพาะห้องที่สอน"""
import re, subprocess, sys, time
from openpyxl import Workbook
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
XLSX = "/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js"
wb = Workbook(); ws = wb.active
ws.append(["เลขที่", "เลขประจำตัว", "ชื่อ-สกุล", "ชั้น/ห้อง"])
for r in [(1, "20001", "นายเอ หนึ่ง", "ม.2/3"), (2, "20002", "นายบี สอง", "ม.2/3"), (1, "20101", "นางสาวซี สาม", "ม.2/4"), (1, "30001", "นายดี สี่", "ม.3/1")]: ws.append(list(r))
wb.save("/tmp/roster_rooms.xlsx")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8769", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8769/"
def signup(pg, name, email):
    pg.goto(URL + "#/signup"); pg.evaluate("localStorage.removeItem('omr_demo_session')"); pg.goto(URL + "?s=" + email + "#/signup"); pg.fill("input[name=name]", name); pg.fill("input[name=school]", "รร")
    pg.fill("input[name=email]", email); pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]")
    pg.get_by_role("button", name="สร้างบัญชี").click(); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
def become(pg, email):
    pg.evaluate("""e => { const u = Object.values(JSON.parse(localStorage.omr_demo_users)).find(x => x.email === e); localStorage.omr_demo_session = JSON.stringify(u.id); }""", email)
    pg.goto(URL + "?r=" + str(time.time()) + "#/home"); expect(pg.get_by_text("เริ่มจากสร้างการสอบ").or_(pg.locator(".item").first)).to_be_visible()
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path=XLSX, content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        shots = []; shot = lambda n: (pg.screenshot(path=f"/tmp/tch_{len(shots):02d}_{n}.png", full_page=True), shots.append(n))
        signup(pg, "แอดมิน", "admin@t.th")
        pg.goto(URL + "#/students"); pg.set_input_files("#xl", "/tmp/roster_rooms.xlsx")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(); pg.get_by_role("button", name=re.compile("บันทึก 4 คน")).click()
        expect(pg.locator("#cls option")).to_have_count(3)
        # ครูคนที่ 2 (ก่อนกำหนดวิชา: กรอกเองได้)
        signup(pg, "ครูสมศรี", "t2@t.th")
        pg.goto(URL + "#/new"); expect(pg.locator("#subject")).to_be_visible()
        become(pg, "admin@t.th")
        pg.goto(URL + "#/admin"); pg.get_by_role("button", name="กำหนดวิชา/ห้องให้ครู").click()
        pg.locator("[data-t]", has_text="ครูสมศรี").click()
        pg.fill("#tcode", "ค22101"); pg.fill("#tsub", "คณิตศาสตร์")
        pg.locator('.room-grid input[value="ม.2/3"]').check(); pg.locator('.room-grid input[value="ม.2/4"]').check()
        pg.locator("#tadd").click(); expect(pg.locator(".chip")).to_have_count(2)
        pg.fill("#tcode", "ว23101"); pg.fill("#tsub", "วิทยาศาสตร์"); pg.fill("#trooms", "ม.3/1-2"); pg.locator("#tadd").click()
        expect(pg.locator(".chip")).to_have_count(4); shot("admin_teaching")
        pg.locator(".chip", has_text="ม.3/2").locator(".x").click(); expect(pg.locator(".chip")).to_have_count(3)
        # ครูสร้างการสอบ: เลือกได้เฉพาะวิชา/ห้องตัวเอง
        become(pg, "t2@t.th"); pg.goto(URL + "#/new")
        expect(pg.locator("#tpick option")).to_have_count(2); expect(pg.locator("#subject")).to_have_count(0)
        pg.locator("#tpick").select_option(label="ค22101 คณิตศาสตร์")
        assert pg.locator("#troom option").all_inner_texts() == ["ทุกห้องที่สอน (2 ห้อง)", "ม.2/3", "ม.2/4"], pg.locator("#troom option").all_inner_texts()
        pg.locator("#troom").select_option("ม.2/4"); pg.fill("#name", "กลางภาค"); pg.fill("#n", "20"); pg.locator("#n").dispatch_event("change")
        shot("teacher_new")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 5)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); e1 = pg.url
        expect(pg.get_by_text("ค22101")).to_be_visible()
        # หน้ากระดาษ: เฉพาะห้องที่สอนวิชานี้
        pg.goto(e1 + "/sheet"); expect(pg.locator("#ros")).to_be_visible(timeout=90000)
        opts = pg.locator("#ros option").all_inner_texts(); assert len(opts) == 2 and all("ม.2/" in o for o in opts), opts
        expect(pg.locator("#ros")).to_have_value("ม.2/4"); shot("teacher_sheet")
        # แก้การสอบเป็นห้องที่ไม่ได้สอน → ไม่ยอม
        pg.goto(e1); pg.get_by_role("button", name=re.compile("แก้ไข")).first.click()
        pg.fill("#m-class", "ม.3/1"); pg.locator("#m-ok").click()
        expect(pg.get_by_text(re.compile("วิชานี้คุณสอนเฉพาะห้อง"))).to_be_visible()
        assert not errs, errs
        print("E2E TEACHING PASSED;", len(shots), "screenshots")
        b.close()
finally:
    srv.terminate()
