"""ทดสอบฟีเจอร์ใหม่: สมุดคะแนน, Excel, ถังขยะ, ลบเป็นชุด, แบ็กอัพ/กู้คืน, แอดมิน, จอกว้าง"""
import json, re, subprocess, sys, time
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"
OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
XLSX = "/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js"
truth = json.load(open("/tmp/truth.json"))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8767", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8767/"; shots = []
def signup(pg, name, email):
    pg.goto(URL + "#/signup"); pg.fill("input[name=name]", name); pg.fill("input[name=email]", email)
    pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]"); pg.get_by_role("button", name="สร้างบัญชี").click()
def login(pg, email):
    pg.goto(URL + "#/login"); pg.fill("input[name=email]", email); pg.fill("input[name=password]", "password123")
    pg.get_by_role("button", name="เข้าสู่ระบบ").click()
def logout(pg):
    pg.goto(URL + "#/account"); pg.get_by_role("button", name="ออกจากระบบ").click(); expect(pg.get_by_text("เข้าสู่ระบบเพื่อดู")).to_be_visible()
def new_exam(pg, subject, cls, term, key):
    pg.goto(URL + "#/new"); pg.fill("#subject", subject); pg.fill("#class_name", cls); pg.fill("#term", term); pg.fill("#name", "กลางภาค")
    pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", key)
    pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
    expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); return pg.url
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path=XLSX, content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        shot = lambda n: (pg.screenshot(path=f"/tmp/adm_{len(shots):02d}_{n}.png", full_page=True), shots.append(n))

        signup(pg, "ครูแอดมิน", "admin@test.th")
        expect(pg.get_by_role("button", name=re.compile("แอดมิน"))).to_be_visible()          # คนแรก = แอดมิน
        new_exam(pg, "คณิตศาสตร์", "ม.2/3", "2/2569", "กขคง" * 10)
        e1 = pg.url
        pg.goto(e1 + "/scan"); pg.set_input_files("#file", "/tmp/photo2.jpg")
        try: expect(pg.locator("#count")).to_have_text("สแกนแล้ว 1 แผ่น", timeout=90000)
        except AssertionError:
            print("DEBUG count:", pg.locator("#count").inner_text(), "| last:", pg.locator("#last").inner_text(), "| toast:", pg.locator("#toast").inner_text(), "| msg:", pg.locator("#msg").inner_text(), "| errs:", errs); raise
        e2 = new_exam(pg, "วิทยาศาสตร์", "ม.2/3", "2/2569", "งคขก" * 10)
        new_exam(pg, "ภาษาไทย", "ม.1/1", "1/2569", "กกกก" * 10)
        pg.goto(URL + "#/home"); expect(pg.locator("#list h2")).to_have_count(3); shot("home_wide")
        # สมุดคะแนน
        pg.get_by_role("button", name=re.compile("สมุดคะแนน")).click()
        expect(pg.get_by_text("ภาคเรียน 2/2569")).to_be_visible(); shot("classes")
        # นักเรียนในรูปฝนห้อง ม.2/12 → แยกไปอยู่ห้อง ม.2/12 (ไม่ใช่ ม.2/3 ของการสอบ)
        expect(pg.locator("button.item", has_text="ม.2/3")).to_contain_text("0 คน")
        pg.locator("button.item", has_text="ม.2/12").click()
        expect(pg.locator("table.gradebook tbody tr")).to_have_count(1)
        expect(pg.locator("table.gradebook tbody")).to_contain_text("51234"); shot("gradebook")
        with pg.expect_download() as d: pg.get_by_role("button", name=re.compile("ส่งออก Excel")).click()
        d.value.save_as('/tmp/gb.xlsx'); assert d.value.suggested_filename.endswith('.xlsx'); wb = load_workbook('/tmp/gb.xlsx'); ws = wb["สมุดคะแนน"]
        assert ws.cell(1, 4).value.startswith("คณิตศาสตร์") and ws.cell(2, 2).value == "51234", [c.value for c in ws[1]]
        assert ws.cell(2, 4).value == truth["s2"] and len(wb.sheetnames) == 2, (ws.cell(2, 4).value, wb.sheetnames)
        assert wb.worksheets[1].cell(1, 2).value == "ห้อง" and wb.worksheets[1].cell(2, 2).value == "ม.2/12"
        # Excel รายการสอบ
        pg.goto(e1 + "/summary")
        with pg.expect_download() as d: pg.get_by_role("button", name=re.compile("ส่งออก Excel")).click()
        d.value.save_as('/tmp/ex.xlsx'); wb = load_workbook('/tmp/ex.xlsx'); assert wb.sheetnames == ["คะแนน", "คำตอบรายข้อ", "วิเคราะห์ข้อสอบ", "สรุป"], wb.sheetnames
        assert wb["สรุป"]["B4"].value == "ม.2/3"
        # แบ็กอัพ
        pg.goto(URL + "#/data"); shot("data")
        with pg.expect_download() as d: pg.get_by_role("button", name=re.compile("ดาวน์โหลดไฟล์สำรอง")).click()
        backup = d.value.path(); data = json.load(open(backup)); assert len(data["exams"]) == 3 and sum(len(x["submissions"]) for x in data["exams"]) == 1
        # ลบทั้งห้อง → ถังขยะ
        pg.select_option("#cls", value="ม.2/3|2/2569")
        pg.get_by_role("button", name="ย้ายทั้งห้องไปถังขยะ").click(); pg.get_by_role("button", name="ย้ายไปถังขยะ").click()
        expect(pg.get_by_role("heading", name="ถังขยะ (2)")).to_be_visible()
        pg.goto(URL + "#/home"); expect(pg.locator("#list h2")).to_have_count(1)
        # กู้คืน 1 จากถังขยะ, ลบถาวร 1
        pg.goto(URL + "#/data"); pg.locator("[data-restore]").first.click(); expect(pg.get_by_role("heading", name="ถังขยะ (1)")).to_be_visible()
        pg.locator("[data-purge]").first.click(); pg.locator(".modal [data-v=ok]").click()
        expect(pg.get_by_role("heading", name="ถังขยะ (0)")).to_be_visible(); shot("trash_empty")
        # กู้คืนจากไฟล์สำรอง: เพิ่มเฉพาะที่หายไป (1 การสอบ + ผลตรวจ 1) ข้ามที่มีอยู่แล้ว
        pg.set_input_files("#restore", backup); pg.get_by_role("button", name="กู้คืน", exact=True).click()
        expect(pg.locator("#toast")).to_contain_text("กู้คืนแล้ว 1 การสอบ")
        pg.goto(URL + "#/home"); expect(pg.locator("#list h2")).to_have_count(3)
        # สแกนกระดาษเดิมยังเข้าการสอบที่กู้คืน (รหัสบนกระดาษคงเดิม)
        pg.goto(URL + "#/scan"); pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.get_by_text("สแกนไปแล้ว")).to_be_visible(timeout=90000); pg.get_by_role("button", name="เก็บผลเดิม").click()
        expect(pg.locator("#last")).to_contain_text("คณิตศาสตร์")
        # แอดมิน
        logout(pg); signup(pg, "ครูสมชาย", "t2@test.th")
        expect(pg.get_by_role("button", name=re.compile("สมุดคะแนน"))).to_be_visible()
        expect(pg.get_by_role("button", name=re.compile("แอดมิน"))).to_have_count(0)
        pg.goto(URL + "#/admin"); expect(pg.get_by_text("เฉพาะแอดมินเท่านั้น")).to_be_visible()
        logout(pg); login(pg, "admin@test.th"); pg.get_by_role("button", name=re.compile("แอดมิน")).click()
        expect(pg.locator("table tbody tr")).to_have_count(2)
        pg.fill("#s-name", "โรงเรียนทดสอบกลาง"); pg.get_by_role("button", name="บันทึกชื่อโรงเรียน").click()
        expect(pg.locator("#toast")).to_contain_text("บันทึกชื่อโรงเรียนแล้ว")
        pg.locator("tr", has_text="t2@test.th").get_by_role("button", name="ปิดบัญชี").click()
        pg.get_by_role("button", name="ปิดบัญชี", exact=True).last.click()
        expect(pg.locator("tr", has_text="t2@test.th")).to_contain_text("ปิดอยู่")
        pg.locator("tr", has_text="admin@test.th").get_by_role("button", name="ถอดแอดมิน").click(); pg.get_by_role("button", name="ยืนยัน").click()
        expect(pg.locator("#toast")).to_contain_text("ต้องมีแอดมิน"); shot("admin")
        logout(pg); login(pg, "t2@test.th"); expect(pg.get_by_text("บัญชีถูกระงับ")).to_be_visible(); shot("suspended")
        # มือถือ: หน้าแรกยังเป็นคอลัมน์เดียว
        pg.set_viewport_size({"width": 390, "height": 844}); pg.get_by_role("button", name="ออกจากระบบ").click(); login(pg, "admin@test.th")
        expect(pg.get_by_text("ตรวจข้อสอบ").first).to_be_visible(); shot("home_phone")
        assert not errs, errs
        print("E2E ADMIN PASSED;", len(shots), "screenshots"); b.close()
finally:
    srv.terminate()
