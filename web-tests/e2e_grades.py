"""ตัดเกรด: สัดส่วน 70:10:20, ปัดเศษ, เกณฑ์, ขาดสอบ → 0 หรือ ร, Excel สำหรับ SGS, PDF"""
import json, re, subprocess, sys, time
from openpyxl import Workbook, load_workbook
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; XLSX = "/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js"; PL = "/home/claude/pdflibs/node_modules"
wb = Workbook(); ws = wb.active; ws.append(["เลขที่", "เลขประจำตัว", "ชื่อ-สกุล", "ชั้น/ห้อง"])
for r in [(1, "20001", "นายเอ หนึ่ง"), (2, "20002", "นายบี สอง"), (3, "20003", "นายซี สาม"), (4, "20004", "นายดี สี่")]: ws.append([*r, "ม.2/3"])
wb.save("/tmp/roster_grade.xlsx")
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8771", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8771/"
# คะแนน (เต็ม 20 ทุกครั้ง): เก็บ, กลางภาค, ปลายภาค
SC = {"20001": (18, 15, 10), "20002": (10, 10, 10), "20004": (20, 20, None)}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path=XLSX, content_type="application/javascript"))
        ctx.route(re.compile(r".*jspdf@4\.2\.1/dist/jspdf\.umd\.min\.js"), lambda r: r.fulfill(path=PL + "/jspdf/dist/jspdf.umd.min.js", content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js|opencv).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL + "#/signup"); pg.fill("input[name=name]", "ครูเกรด"); pg.fill("input[name=email]", "g@t.th")
        pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]"); pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto(URL + "#/students"); pg.set_input_files("#xl", "/tmp/roster_grade.xlsx")
        expect(pg.get_by_text("ตรวจรายชื่อก่อนบันทึก")).to_be_visible(); pg.get_by_role("button", name=re.compile("บันทึก 4 คน")).click()
        expect(pg.locator("table.t tbody tr")).to_have_count(4)
        for name in ["เก็บคะแนน 1", "กลางภาค", "ปลายภาค"]:
            pg.goto(URL + "#/new"); pg.fill("#subject", "คณิตศาสตร์"); pg.fill("#class_name", "ม.2/3"); pg.fill("#term", "2/2569"); pg.fill("#name", name)
            pg.fill("#n", "20"); pg.locator("#n").dispatch_event("change")
            pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 5)
            pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
            expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible()
        # ใส่ผลตรวจตรง ๆ ในข้อมูลโหมดทดลอง
        pg.evaluate("""SC => { const sess = JSON.parse(localStorage.omr_demo_session), k = 'omr_demo_data_' + sess, d = JSON.parse(localStorage[k]);
          const ex = d.exams.sort((a, b) => a.id - b.id); let id = 1000;
          Object.entries(SC).forEach(([sid, sc]) => sc.forEach((v, i) => { if (v === null) return;
            d.subs.push({ id: ++id, exam_id: ex[i].id, student_id: sid, exam_set: 'A', score: v, max_score: 20, chosen: [], correct: [], read: {}, overrides: {}, flags: [], needs_review: false, room: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }); }));
          localStorage[k] = JSON.stringify(d); }""", SC)
        pg.goto(URL + "?r=1#/classes"); pg.locator("button.item", has_text="ม.2/3").click()
        expect(pg.locator("#grading table tbody tr")).to_have_count(4, timeout=15000)
        def grid():
            pg.wait_for_timeout(150); return {r.locator("td").nth(1).inner_text(): [c.inner_text().split("\n")[0] for c in r.locator("td").all()[3:]] for r in pg.locator("#grading table tbody tr").all()}
        G = grid(); print(G)
        assert G["20001"] == ["63", "7.5", "10", "80.5", "4"], G["20001"]       # 80.5 → ปัด 81 → 4
        assert G["20002"] == ["35", "5", "10", "50", "1"], G["20002"]
        assert G["20003"] == ["-", "-", "-", "-", "-"], G["20003"]
        assert G["20004"] == ["70", "10", "0", "80", "4"], G["20004"]            # ขาดปลายภาค นับ 0
        expect(pg.locator("#grading")).to_contain_text("เกรด 4: 2 · เกรด 1: 1")
        pg.locator("#g-set summary").click()
        pg.locator('[data-cut="0"]').fill("81"); pg.locator('[data-cut="0"]').dispatch_event("change")
        assert grid()["20001"][4] == "4" and grid()["20004"][4] == "3.5"
        pg.locator("#g-round").uncheck(); assert grid()["20001"][4] == "3.5"     # 80.5 < 81
        pg.locator("#g-r").check(); assert grid()["20004"][4] == "ร"
        pg.locator('[data-w="0"]').fill("80"); pg.locator('[data-w="0"]').dispatch_event("change"); pg.locator('[data-w="2"]').fill("10"); pg.locator('[data-w="2"]').dispatch_event("change")
        assert grid()["20002"][:4] == ["40", "5", "5", "50"], grid()["20002"]
        pg.locator("#g-save").click(); expect(pg.locator("#toast")).to_contain_text("บันทึกการตั้งค่าเกรดแล้ว")
        pg.screenshot(path="/tmp/grades.png", full_page=True)
        # โหลดใหม่ → ใช้การตั้งค่าที่บันทึก
        pg.goto(URL + "?r=2#/classes"); pg.locator("button.item", has_text="ม.2/3").click()
        expect(pg.locator("#grading table tbody tr")).to_have_count(4, timeout=15000); assert grid()["20004"][4] == "ร" and grid()["20002"][0] == "40"
        with pg.expect_download() as d: pg.locator("#g-xlsx").click()
        d.value.save_as("/tmp/grades.xlsx"); w = load_workbook("/tmp/grades.xlsx")
        rows = [[c.value for c in r] for r in w["สำหรับกรอก SGS"].iter_rows()]; print(rows)
        assert rows[0] == ["เลขที่", "เลขประจำตัว", "ชื่อ-สกุล", "คะแนนเก็บ (80)", "กลางภาค (10)", "ปลายภาค (10)", "รวม (100)", "เกรด"], rows[0]
        assert rows[1][1:] == ["20001", "นายเอ หนึ่ง", 72, 7.5, 5, 84.5, "4"], rows[1]
        assert rows[4][-1] == "ร" and w.sheetnames == ["สำหรับกรอก SGS", "รายละเอียด", "เกณฑ์"]
        with pg.expect_download(timeout=60000) as d: pg.locator("#g-pdf").click()
        d.value.save_as("/tmp/grades.pdf")
        assert not errs, errs
        print("E2E GRADES PASSED")
        b.close()
finally:
    srv.terminate()
