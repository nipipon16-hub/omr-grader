"""ทดสอบเว็บแอปทั้ง flow บน Chrome (โหมดทดลอง + กล้องปลอม)"""
import json, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect

DOCS = "/home/claude/omr-grader/docs"
OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
truth = json.load(open("/tmp/truth.json"))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8765", "-d", DOCS],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
URL = "http://localhost:8765/"
shots = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
            "--use-file-for-fake-video-capture=/tmp/cam.y4m"])
        ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                            permissions=["camera"], accept_downloads=True)
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path="/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js", content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        def shot(name):
            path = f"/tmp/shot_{len(shots):02d}_{name}.png"; pg.screenshot(path=path); shots.append(path)

        pg.goto(URL); expect(pg.get_by_text("เข้าสู่ระบบเพื่อดูการสอบ")).to_be_visible(); shot("login")
        # สมัคร
        pg.get_by_role("link", name="สมัครสมาชิก").click()
        pg.fill("input[name=name]", "ครูสมศรี")
        pg.fill("input[name=email]", "somsri@test.th"); pg.fill("input[name=password]", "password123")
        pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("กรุณายอมรับเงื่อนไขก่อน")).to_be_visible()
        pg.check("input[name=ok]"); shot("signup")
        pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible(); shot("home_empty")
        # สร้างการสอบ
        pg.get_by_role("button", name="สร้างการสอบใหม่").click()
        pg.fill("#name", "กลางภาค")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click()
        expect(pg.locator("#err")).to_contain_text("ใส่ชื่อวิชาก่อน")
        pg.fill("#subject", "คณิตศาสตร์"); pg.fill("#class_name", "ม.2/3")
        for _ in range(4): pg.get_by_role("button", name="ลด 5 ข้อ").click()
        pg.get_by_role("button", name="เพิ่ม 5 ข้อ").click(); pg.get_by_role("button", name="เพิ่ม 5 ข้อ").click()
        expect(pg.locator(".stepper b")).to_contain_text("30")
        pg.fill("#n", "40"); pg.locator("#n").dispatch_event("change")
        expect(pg.locator(".stepper b")).to_contain_text("40"); shot("new_exam")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click()
        # เฉลย: แตะข้อ 1-2 แล้ววางข้อความทั้งหมด
        pg.get_by_role("button", name="ข้อ 1 ตัวเลือก ก").click()
        expect(pg.get_by_role("button", name="ข้อ 1 ตัวเลือก ก")).to_have_class(re.compile("on"))
        pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.locator("#err")).to_contain_text("ยังใส่ไม่ครบ"); shot("key_incomplete")
        pg.locator("details summary").click()
        pg.fill("#paste", "กขคง" * 10); pg.get_by_role("button", name="ใช้ข้อความนี้").click()
        expect(pg.get_by_role("button", name="ข้อ 40 ตัวเลือก ง")).to_have_class(re.compile("on"))
        pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); shot("exam")
        exam_url = pg.url
        # กระดาษคำตอบ
        pg.get_by_role("button", name="กระดาษคำตอบ พิมพ์").click()
        expect(pg.locator("#print-area img").first).to_be_visible(timeout=90000); shot("sheet")
        w = pg.evaluate("document.querySelector('#print-area img').naturalWidth"); assert w == 1240, w
        pg.goto(exam_url)
        # สแกนด้วยกล้อง (ถ่ายอัตโนมัติ)
        pg.get_by_role("button", name="สแกนกระดาษคำตอบ").click()
        expect(pg.locator("#last .last")).to_be_visible(timeout=90000); shot("scan_auto")
        expect(pg.locator("#last")).to_contain_text("40213"); expect(pg.locator("#last")).to_contain_text("ม.2/3")
        got1 = pg.locator("#last .badge").inner_text(); assert int(got1) == truth["s1"], (got1, truth)
        # ภาพเดิมยังอยู่หน้ากล้อง → ต้องไม่บันทึกซ้ำ
        time.sleep(3); expect(pg.locator("#count")).to_have_text("สแกนแล้ว 1 แผ่น")
        # เลือกรูปจากเครื่อง (มีข้อ 6 ฝน 2 ช่อง)
        pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.locator("#last")).to_contain_text("51234", timeout=30000); expect(pg.locator("#last")).to_contain_text("ม.2/12")
        expect(pg.locator("#count")).to_have_text("สแกนแล้ว 2 แผ่น"); shot("scan_file")
        # อัปโหลดรูปเดิมซ้ำ → ถามแทนที่
        pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.get_by_text("สแกนไปแล้ว")).to_be_visible(timeout=30000); shot("duplicate")
        pg.get_by_role("button", name="เก็บผลเดิม").click()
        expect(pg.locator("#count")).to_have_text("สแกนแล้ว 2 แผ่น")
        # ผลตรวจ + ตรวจข้อ 6
        pg.locator("#last .last").click()
        expect(pg.get_by_text("มี 1 ข้อให้ครูช่วยดู")).to_be_visible()
        assert pg.locator(".score .big").inner_text() == str(truth["s2"]); shot("result")
        pg.get_by_text("มี 1 ข้อให้ครูช่วยดู").click()
        expect(pg.locator("img.crop")).to_be_visible(); shot("review")
        pg.locator(f'.choice[data-c="{truth["q6_key"]}"]').click()
        pg.get_by_role("button", name="ยืนยัน · เสร็จ").click()
        expect(pg.locator(".score .big")).to_have_text(str(truth["s2"] + 1))
        expect(pg.get_by_text("ให้ครูช่วยดู")).to_have_count(0)
        # แก้เฉลย → คิดคะแนนใหม่ (ให้ข้อ 1 ฟรี)
        pg.goto(exam_url.replace("#/exam/", "#/exam/") + "/key")
        pg.fill("#dropped", "1"); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_text("คิดคะแนนใหม่ 2 คน")).to_be_visible()
        # สรุป + ส่งออก
        pg.goto(exam_url + "/summary")
        expect(pg.get_by_text("กระจายคะแนน")).to_be_visible(); expect(pg.get_by_text("แยกตามห้อง")).to_be_visible(); shot("summary")
        expect(pg.get_by_role("button", name=re.compile("CSV"))).to_have_count(0)
        with pg.expect_download() as d: pg.get_by_role("button", name=re.compile("ส่งออก Excel")).click()
        d.value.save_as("/tmp/e2e_scores.xlsx")
        from openpyxl import load_workbook
        ws = load_workbook("/tmp/e2e_scores.xlsx")["คะแนน"]; rows = [[c.value for c in r] for r in ws.iter_rows()]
        assert rows[0][:2] == ["รหัสนักเรียน", "ห้อง"] and len(rows) == 3, rows[:2]
        assert {r[1] for r in rows[1:]} == {"ม.2/12", "ม.2/3"}, rows
        # หน้าการสอบแยกกลุ่มตามห้อง · สมุดคะแนนมี 2 ห้อง
        pg.goto(exam_url); expect(pg.locator(".room-head")).to_have_count(2); shot("exam_rooms")
        pg.goto(URL + "#/classes"); expect(pg.locator(".item b", has_text="ม.2/12")).to_be_visible(timeout=15000)
        expect(pg.locator(".item b", has_text="ม.2/3")).to_be_visible(); shot("classes_rooms")
        # การสอบที่ 2 (คนละวิชา) → สแกนกระดาษคณิตในวิชาวิทย์ ต้องเตือน
        pg.goto(URL + "#/new")
        pg.fill("#subject", "วิทยาศาสตร์"); pg.fill("#class_name", "ม.2/1"); pg.fill("#name", "กลางภาค")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click()
        pg.locator("details summary").click(); pg.fill("#paste", "งคขก" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_text(re.compile(r"รหัสการสอบบนกระดาษ: \d+"))).to_be_visible()
        pg.get_by_role("button", name="สแกนกระดาษคำตอบ").click()
        expect(pg.locator("#msg")).not_to_contain_text("กำลังโหลด", timeout=60000)
        expect(pg.get_by_text("กระดาษผิดการสอบ")).to_be_visible(timeout=60000)   # กล้องปลอมส่องกระดาษคณิตอยู่
        expect(pg.get_by_text("คณิตศาสตร์ · ม.2/3 · กลางภาค").first).to_be_visible(); shot("wrong_exam")
        pg.get_by_role("button", name="ข้ามแผ่นนี้").click()
        expect(pg.locator("#count")).to_have_text("สแกนแล้ว 0 แผ่น")
        pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.get_by_text("กระดาษผิดการสอบ")).to_be_visible(timeout=30000)
        pg.get_by_role("button", name=re.compile("ตรวจใน คณิตศาสตร์")).click()
        expect(pg.get_by_text("สแกนไปแล้ว")).to_be_visible(timeout=30000)        # ย้ายไปคณิต → เจอรหัสซ้ำ
        pg.get_by_role("button", name="เก็บผลเดิม").click()
        expect(pg.locator("#last")).to_contain_text("คณิตศาสตร์")
        expect(pg.locator("#count")).to_have_text("สแกนแล้ว 0 แผ่น")
        # สแกนรวมจากหน้าแรก: แอปแยกเข้าการสอบเอง
        pg.goto(URL + "#/home"); pg.get_by_role("button", name=re.compile("สแกนรวมทุกวิชา")).click()
        pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.get_by_text("สแกนไปแล้ว")).to_be_visible(timeout=60000)
        pg.get_by_role("button", name="เก็บผลเดิม").click()
        expect(pg.locator("#last")).to_contain_text("คณิตศาสตร์"); shot("scan_all")
        # หน้าแรก: จัดกลุ่มตามวิชา + ตัวกรอง
        pg.goto(URL + "#/home")
        expect(pg.locator("#list h2")).to_have_count(2); shot("home")
        pg.locator(".chip", has_text="วิทยาศาสตร์").click()
        expect(pg.locator("#list h2")).to_have_count(1); expect(pg.locator("#list h2")).to_have_text("วิทยาศาสตร์")
        # แก้ไขข้อมูลการสอบ
        pg.goto(exam_url); pg.get_by_role("button", name="แก้ไขข้อมูลการสอบ").click()
        pg.fill("#m-class", "ม.2/4"); pg.locator("#m-ok").click()
        expect(pg.get_by_text(re.compile(r"ม\.2/4 · ภาคเรียน .* · 40 ข้อ"))).to_be_visible()
        # แยกข้อมูลครู: ออก → สมัครครูอีกคน → ต้องไม่เห็นการสอบ
        pg.goto(URL + "#/account"); shot("account"); pg.get_by_role("button", name="ออกจากระบบ").click()
        pg.get_by_role("link", name="สมัครสมาชิก").click()
        pg.fill("input[name=name]", "ครูวิชัย"); pg.fill("input[name=email]", "wichai@test.th")
        pg.fill("input[name=password]", "password456"); pg.check("input[name=ok]")
        pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto(exam_url); expect(pg.get_by_text("ไม่พบข้อมูล")).to_be_visible()
        # ล็อกอินกลับ: ข้อมูลครูคนแรกยังอยู่ / รหัสผิดเข้าไม่ได้
        pg.goto(URL + "#/account"); pg.get_by_role("button", name="ออกจากระบบ").click()
        pg.fill("input[name=email]", "somsri@test.th"); pg.fill("input[name=password]", "wrong-pass")
        pg.get_by_role("button", name="เข้าสู่ระบบ").click(); expect(pg.locator("#err")).to_contain_text("ไม่ถูกต้อง")
        pg.fill("input[name=password]", "password123"); pg.get_by_role("button", name="เข้าสู่ระบบ").click()
        expect(pg.get_by_text("คณิตศาสตร์").first).to_be_visible()
        assert not errors, errors
        print("E2E PASSED;", len(shots), "screenshots")
        b.close()
finally:
    srv.terminate()
