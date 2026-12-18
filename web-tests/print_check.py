"""กระดาษคำตอบ: (1) PDF สำหรับพิมพ์ครบ 4 มุม (2) พิมพ์จากหน้าเว็บด้วยขอบกระดาษแบบ Safari (~12mm) ไม่โดนตัด (3) iPhone: ปุ่ม PNG/PDF ใช้เมนูแชร์"""
import re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; PL = "/home/claude/pdflibs/node_modules"
OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8768", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8768/"
def setup(ctx):
    ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
    ctx.route(re.compile(r".*jspdf@4\.2\.1/dist/jspdf\.umd\.min\.js"), lambda r: r.fulfill(path=PL + "/jspdf/dist/jspdf.umd.min.js", content_type="application/javascript"))
    ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
def make_exam(pg, mode):
    pg.goto(URL + "#/signup"); pg.fill("input[name=name]", "ครู"); pg.fill("input[name=school]", "รร")
    pg.fill("input[name=email]", f"p{mode}@t.th"); pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]")
    pg.get_by_role("button", name="สร้างบัญชี").click(); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
    pg.goto(URL + "#/new"); pg.fill("#subject", "คอม"); pg.fill("#name", "ทดสอบ"); pg.fill("#n", "40"); pg.locator("#n").dispatch_event("change")
    pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
    pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
    expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); pg.goto(pg.url + "/sheet"); expect(pg.locator("#print-area img").first).to_be_visible(timeout=90000)
    pg.locator(f'#mode [data-v="{mode}"]').click()
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        for mode in ["a4", "a5x2"]:
            ctx = b.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True); setup(ctx); pg = ctx.new_page()
            errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            make_exam(pg, mode)
            with pg.expect_download(timeout=60000) as d: pg.locator("#pdf").click()
            d.value.save_as(f"/tmp/sheet_{mode}.pdf")
            # พิมพ์จากหน้าเว็บ แบบมีขอบ 12mm (เลียนแบบ Safari ที่ไม่สนขอบ 0)
            pg.evaluate("document.querySelector('#print').onclick = (orig => () => { window.print = () => {}; orig(); })(document.querySelector('#print').onclick)")
            pg.locator("#print").click(); pg.wait_for_timeout(1500)
            pg.add_style_tag(content="@page { margin: 12mm !important; }")
            pg.emulate_media(media="print")
            pg.pdf(path=f"/tmp/print_{mode}.pdf", format="A4", margin={"top": "12mm", "bottom": "12mm", "left": "12mm", "right": "12mm"}, prefer_css_page_size=False)
            assert not errs, errs; ctx.close()
        # iPhone: ปุ่มดาวน์โหลดเรียกเมนูแชร์พร้อมไฟล์
        ctx = b.new_context(**p.devices["iPhone 13"], accept_downloads=True); setup(ctx)
        ctx.add_init_script("""navigator.canShare = () => true; window.__shared = [];
          navigator.share = async (d) => { window.__shared.push(d.files.map(f => [f.name, f.type, f.size])); };""")
        pg = ctx.new_page(); make_exam(pg, "a5x2")
        pg.locator("#png").click(); pg.locator("#pdf").click(); pg.wait_for_timeout(3000)
        shared = pg.evaluate("window.__shared"); print("iPhone share:", shared)
        assert len(shared) == 2 and shared[0][0][1] == "image/png" and shared[1][0][1] == "application/pdf" and all(s[0][2] > 50000 for s in shared)
        print("PRINT CHECK PASSED")
finally:
    srv.terminate()
