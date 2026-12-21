"""ทะเบียนนักเรียน: นำเข้า Excel + รูปใบรายชื่อ (OCR) → ชื่อขึ้นในผลตรวจ/สมุดคะแนน เรียงตามเลขที่"""
import json, re, subprocess, sys, time
from openpyxl import Workbook, load_workbook
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"
OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
XLSX = "/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js"
TN = "/home/claude/tess/node_modules"
PL = "/home/claude/pdflibs/node_modules"
rtp = json.load(open("/tmp/roster_truth_pdf.json"))
truth = json.load(open("/tmp/truth.json")); rt = json.load(open("/tmp/roster_truth.json"))
# ไฟล์ Excel แบบโรงเรียน: หัวกระดาษมีห้อง, คอลัมน์ คำนำหน้า/ชื่อ/นามสกุล แยกกัน
wb = Workbook(); ws = wb.active; ws.title = "Sheet1"
ws.append(["รายชื่อนักเรียนชั้นมัธยมศึกษาปีที่ 2/3 ปีการศึกษา 2569"]); ws.append([])
ws.append(["เลขที่", "เลขประจำตัว", "คำนำหน้า", "ชื่อ", "นามสกุล"])
people = [(1, "40213", "นาย", "กล้า", "หาญ"), (2, "30001", "นางสาว", "ขวัญ", "ดี"), (3, "51234", "นาย", "สมปอง", "ตั้งใจ"), (4, "30002", "นาย", "เก่ง", "มาก")]
for p in people: ws.append(list(p))
wb.save("/tmp/roster.xlsx")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8767", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8767/"
def local(pattern, base, ctype=None):
    def h(route):
        m = re.match(pattern, route.request.url); path = base + "/" + m.group(1)
        ct = "application/wasm" if path.endswith(".wasm") else "application/javascript" if path.endswith(".js") else "application/octet-stream"
        route.fulfill(path=path, content_type=ct, headers={"Access-Control-Allow-Origin": "*"})
    return h
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path=XLSX, content_type="application/javascript"))
        for pat, base in [(r".*tesseract\.js@v?7\.0\.0/dist/([^?]*)", TN + "/tesseract.js/dist"),
                          (r".*tesseract\.js-core@v?7\.0\.0/([^?]*)", TN + "/tesseract.js-core"),
                          (r".*@tesseract\.js-data/(tha/4\.0\.0_best_int/[^?]*)", TN + "/@tesseract.js-data"),
                          (r".*@tesseract\.js-data/(eng/4\.0\.0_best_int/[^?]*)", TN + "/@tesseract.js-data")]:
            ctx.route(re.compile(pat), local(pat, base))
        for pat, base in [(r".*jspdf@4\.2\.1/dist/([^?]*)", PL + "/jspdf/dist"), (r".*pdfjs-dist@3\.11\.174/build/([^?]*)", PL + "/pdfjs-dist/build")]:
            ctx.route(re.compile(pat), local(pat, base))
        FS = "/home/claude/pdflibs/node_modules/@fontsource"
        css = "".join(f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(https://fonts.gstatic.com/x/{d}-{sub}-{w}-normal.woff2) format('woff2')}}"
                      for fam, d in [("Sarabun", "sarabun"), ("IBM Plex Sans Thai", "ibm-plex-sans-thai")] for w in (400, 700) for sub in ("thai", "latin"))
        ctx.route(re.compile(r".*fonts\.googleapis\.com/css2.*"), lambda r: r.fulfill(body=css, content_type="text/css"))
        def gfont(route):
            n = route.request.url.rsplit("/", 1)[1]; d = "sarabun" if n.startswith("sarabun") else "ibm-plex-sans-thai"
            route.fulfill(path=f"{FS}/{d}/files/{n}", content_type="font/woff2", headers={"Access-Control-Allow-Origin": "*"})
        ctx.route(re.compile(r".*fonts\.gstatic\.com/x/.*"), gfont)
        ctx.route(re.compile(r".*supabase-js.*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        shots = []; shot = lambda n: (pg.screenshot(path=f"/tmp/ros_{len(shots):02d}_{n}.png", full_page=True), shots.append(n))
        pg.goto(URL + "#/signup"); pg.fill("input[name=name]", "แอดมิน"); pg.fill("input[name=school]", "รร")
        pg.fill("input[name=email]", "a@t.th"); pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]")
        pg.get_by_role("button", name="สร้างบัญชี").click(); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto(URL + "#/admin"); pg.get_by_role("button", name=re.compile("จัดการทะเบียนนักเรียน")).click()
        # Excel
        pg.set_input_files("#xl", "/tmp/roster.xlsx")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(timeout=20000)
        expect(pg.locator("#defcls")).to_have_value("ม.2/3")
        assert pg.locator('[data-k="name"]').nth(2).input_value() == "นายสมปอง ตั้งใจ"; shot("xl_preview")
        pg.get_by_role("button", name=re.compile("บันทึก 4 คน")).click()
        expect(pg.locator("table.t tbody tr")).to_have_count(4); expect(pg.get_by_text("นางสาวขวัญ ดี")).to_be_visible(); shot("roster")
        # รูปใบรายชื่อ (OCR)
        t0 = time.time(); pg.set_input_files("#img", "/tmp/roster_photo.jpg")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(timeout=180000); ocr_s = time.time() - t0
        ids = [i.input_value() for i in pg.locator('[data-k="student_id"]').all()]
        names = [i.input_value() for i in pg.locator('[data-k="name"]').all()]
        T = {r["student_id"]: r["name"] for r in rt["rows"]}
        okid = sum(i in T for i in ids); okname = sum(T.get(i) == n for i, n in zip(ids, names))
        print(f"OCR {ocr_s:.1f}s rows {len(ids)} ids {okid}/{len(T)} names {okname}/{len(T)}")
        shot("ocr_preview"); print("defcls", pg.locator("#defcls").input_value(), "first", ids[:2], names[:2], [i.input_value() for i in pg.locator('[data-k="class_name"]').all()][:3])
        assert okid >= len(T) - 1 and pg.locator("#defcls").input_value() == rt["class_name"]
        pg.get_by_role("button", name=re.compile(r"บันทึก \d+ คน")).click()
        expect(pg.locator("#cls")).to_be_visible(); expect(pg.locator("#cls option")).to_have_count(2)
        # PDF ที่มีตัวหนังสือ (2 หน้า)
        pg.set_input_files("#xl", "/tmp/roster_text.pdf")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(timeout=30000)
        ids = [i.input_value() for i in pg.locator('[data-k="student_id"]').all()]; names = [i.input_value() for i in pg.locator('[data-k="name"]').all()]
        TP = {r["student_id"]: r["name"] for r in rtp["rows"]}
        assert len(ids) == 35 and sum(TP.get(i) == n for i, n in zip(ids, names)) == 35, (len(ids), [(i, n) for i, n in zip(ids, names) if TP.get(i) != n][:3])
        assert pg.locator("#defcls").input_value() == rtp["class_name"]; shot("pdf_text_preview")
        pg.get_by_role("button", name="ยกเลิก").click()
        # PDF ที่เป็นภาพสแกน → OCR
        pg.set_input_files("#xl", "/tmp/roster_scan.pdf")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(timeout=180000)
        ids = [i.input_value() for i in pg.locator('[data-k="student_id"]').all()]
        print("scanned PDF ids", sum(i in TP for i in ids), "/ 35"); assert sum(i in TP for i in ids) >= 34
        expect(pg.locator('img[alt="รูปใบรายชื่อ"]')).to_have_count(1); pg.get_by_role("button", name="ยกเลิก").click()
        # การสอบ + สแกน → ชื่อขึ้น
        pg.goto(URL + "#/new"); pg.fill("#subject", "คณิต"); pg.fill("#class_name", "ม.2/3"); pg.fill("#name", "กลางภาค")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); e1 = pg.url
        pg.goto(e1 + "/scan"); pg.set_input_files("#file", "/tmp/photo2.jpg")
        expect(pg.locator("#last")).to_contain_text("นายสมปอง ตั้งใจ", timeout=90000); shot("scan_name")
        pg.goto(e1); expect(pg.locator(".item b", has_text="3. นายสมปอง ตั้งใจ")).to_be_visible()
        # กระดาษคำตอบรายคน (A4 และ 2 ชุด/แผ่น)
        for mode in ["a4", "a5x2"]:
            pg.goto(e1 + "/sheet"); expect(pg.locator("#each")).to_be_visible(timeout=90000)
            pg.locator(f'#mode [data-v="{mode}"]').click(); expect(pg.locator("#ros")).to_have_value("ม.2/3")
            with pg.expect_download(timeout=90000) as d: pg.locator("#each").click()
            d.value.save_as(f"/tmp/each_{mode}.pdf")
        shot("sheet_each"); pg.goto(e1); expect(pg.locator(".item b", has_text="สมปอง")).to_be_visible()
        # ทะเบียนบอก ม.2/3 แต่ฝน ม.2/12 → เตือน
        expect(pg.get_by_text("ตรวจห้อง")).to_be_visible(); shot("exam_names")
        pg.locator(".item", has_text="สมปอง").click(); expect(pg.get_by_text(re.compile("ฝนห้อง ม.2/12 แต่ทะเบียนเป็น ม.2/3"))).to_be_visible()
        pg.get_by_role("button", name="แก้ห้อง").click(); pg.fill("#v", "ม.2/3"); pg.locator("#okb").click()
        expect(pg.get_by_text("ห้อง ม.2/3")).to_be_visible(); expect(pg.get_by_text("ทะเบียนเป็น")).to_have_count(0); shot("fixed_room")
        pg.goto(e1); expect(pg.get_by_text("ยังไม่ได้สแกน 3 คน")).to_be_visible()
        # สมุดคะแนน ม.2/3: ทุกคนในทะเบียน เรียงเลขที่
        pg.goto(URL + "#/classes"); pg.locator("button.item", has_text="ม.2/3").click()
        expect(pg.locator("table.gradebook tbody tr")).to_have_count(4)
        first = [r.inner_text().split("\t")[0] for r in pg.locator("table.gradebook tbody tr").all()]
        assert first == ["1", "2", "3", "4"], first; shot("gradebook")
        with pg.expect_download() as d: pg.get_by_role("button", name=re.compile("ส่งออก Excel")).click()
        d.value.save_as("/tmp/gb2.xlsx"); w = load_workbook("/tmp/gb2.xlsx")["สมุดคะแนน"]
        assert [c.value for c in w[1]][:3] == ["เลขที่", "รหัสนักเรียน", "ชื่อ-สกุล"] and w.cell(4, 3).value == "นายสมปอง ตั้งใจ" and w.cell(4, 4).value == truth["s2"] + 0, [c.value for c in w[4]]
        # PDF ผลสอบรายห้อง + สมุดคะแนน + ทุกห้อง
        pg.goto(e1 + "/summary")
        with pg.expect_download(timeout=60000) as d: pg.get_by_role("button", name=re.compile("ส่งออก PDF รายห้อง")).click()
        d.value.save_as("/tmp/exam_rooms.pdf"); assert d.value.suggested_filename.endswith(".pdf")
        pg.goto(URL + "#/classes"); pg.locator("button.item", has_text="ม.2/3").click()
        with pg.expect_download(timeout=60000) as d: pg.locator("#pdf").click()
        d.value.save_as("/tmp/gradebook.pdf")
        pg.goto(URL + "#/classes")
        with pg.expect_download(timeout=60000) as d: pg.locator("[data-pdf]").first.click()
        d.value.save_as("/tmp/all_rooms.pdf")
        # ห้องเต็ม 35 คน (จากรูป) → สมุดคะแนนหลายหน้า
        pg.goto(URL + "#/new"); pg.fill("#subject", "ไทย"); pg.fill("#class_name", rt["class_name"]); pg.fill("#name", "เก็บคะแนน")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible()
        pg.goto(URL + "#/classes"); pg.locator("button.item", has_text=rt["class_name"]).click()
        expect(pg.locator("table.gradebook tbody tr")).to_have_count(35)
        with pg.expect_download(timeout=60000) as d: pg.locator("#pdf").click()
        d.value.save_as("/tmp/gradebook35.pdf")
        assert not errs, errs
        print("E2E ROSTER PASSED;", len(shots), "screenshots")
        b.close()
finally:
    srv.terminate()
