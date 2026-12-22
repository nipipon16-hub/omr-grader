"""สแกนทีละปึกจาก PDF: หน้าเต็ม + หน้า 2 แผ่น + หน้าว่าง + แผ่นซ้ำ"""
import json, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
PL = "/home/claude/pdflibs/node_modules"; truth = json.load(open("/tmp/batch_truth.json"))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8770", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8770/"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(viewport={"width": 1100, "height": 900})
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*pdfjs-dist@3\.11\.174/build/(pdf(\.worker)?\.min\.js).*"), lambda r: r.fulfill(path=PL + "/pdfjs-dist/build/" + re.search(r"build/([^?]+)", r.request.url).group(1), content_type="application/javascript"))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(URL + "#/signup"); pg.fill("input[name=name]", "ครู"); pg.fill("input[name=email]", "b@t.th")
        pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]"); pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto(URL + "#/new"); pg.fill("#subject", "คณิต"); pg.fill("#name", "ปึก"); pg.fill("#n", "40"); pg.locator("#n").dispatch_event("change")
        pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
        pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
        expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible(); e1 = pg.url
        assert e1.rstrip("/").endswith("/1"), e1      # การสอบแรก → รหัสกระดาษ 1 ตรงกับ PDF
        pg.goto(e1 + "/scan"); t0 = time.time()
        pg.set_input_files("#file", "/tmp/batch.pdf")
        dup = pg.get_by_role("heading", name=re.compile("สแกนไปแล้ว"))
        dup.wait_for(timeout=120000); assert pg.locator("#dup-all").is_checked()
        pg.locator(".modal [data-v='']").click()        # เก็บผลเดิม
        expect(pg.get_by_role("heading", name="ตรวจ PDF เสร็จแล้ว")).to_be_visible(timeout=120000)
        txt = pg.locator(".modal").inner_text(); print(txt.replace("\n", " | ")); print(f"batch time {time.time() - t0:.1f}s")
        stats = [s.inner_text() for s in pg.locator(".modal .stat b").all()]
        assert stats == ["3", "0", "1"], stats
        assert "หน้า 3" in txt and "หากระดาษไม่เจอ" in txt, txt
        pg.screenshot(path="/tmp/batch_summary.png"); pg.locator(".modal [data-v=ok]").click()
        pg.goto(e1); 
        for t in truth: expect(pg.get_by_text(t["sid"])).to_be_visible()
        exp = {t["sid"]: sum(1 for q, a in enumerate(t["answers"]) if a == q % 4) for t in truth}
        rows = pg.locator(".item .t").all_inner_texts(); print(rows, exp)
        for sid, sc in exp.items(): assert any(sid in r and f"{sc}/40" in r for r in rows), (sid, sc, rows)
        assert not errs, errs
        print("E2E BATCH PASSED")
        b.close()
finally:
    srv.terminate()
