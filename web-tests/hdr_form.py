import re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS="/home/claude/omr-grader/docs"; OPENCV="/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
srv=subprocess.Popen([sys.executable,"-m","http.server","8769","-d",DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
try:
  with sync_playwright() as p:
    engines=[]
    try: engines.append(("webkit",p.webkit.launch()))
    except Exception as e: print("no webkit", str(e)[:80])
    engines.append(("chrome",p.chromium.launch(executable_path="/usr/bin/google-chrome")))
    for en,b in engines:
      for w,h in [(390,844),(1280,900)]:
        ctx=b.new_context(viewport={"width":w,"height":h}, device_scale_factor=2)
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript"))
        ctx.route(re.compile(r".*(supabase-js|fonts\.g).*"), lambda r:r.abort())
        pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto("http://localhost:8769/#/signup"); pg.fill("input[name=name]","นิพิฐพนธ์ โคตรรัตน์"); pg.fill("input[name=email]","a@b.th"); pg.fill("input[name=password]","password123"); pg.check("input[name=ok]")
        pg.get_by_role("button",name="สร้างบัญชี").click(); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto("http://localhost:8769/#/new"); pg.fill("#subject","เทคโนโลยี"); pg.fill("#class_name","ม.3/1"); pg.fill("#name","ปลายภาค"); pg.get_by_role("button",name="ถัดไป: ใส่เฉลย").click()
        pg.wait_for_url(re.compile(r".*/key$")); eid=pg.url.split("/exam/")[1].split("/")[0]
        pg.goto(f"http://localhost:8769/#/exam/{eid}/sheet"); expect(pg.locator("#print-area img").first).to_be_visible(timeout=120000)
        pg.screenshot(path=f"/tmp/hf_{en}_{w}_closed.png")
        pg.locator("#hdr summary").click(); pg.fill("#h-level","ม.3/1 - ม.3/8"); pg.fill("#h-date","2027-01-06"); pg.fill("#h-t1","13:00"); pg.fill("#h-t2","13:30")
        expect(pg.locator("#h-prev")).to_contain_text("วันที่ 6 มกราคม 2570 · 13:00 – 13:30")
        pg.locator("#hdr").scroll_into_view_if_needed(); pg.screenshot(path=f"/tmp/hf_{en}_{w}_open.png")
        pg.locator("#h-save").click(); expect(pg.locator("#toast")).to_contain_text("บันทึกหัวกระดาษแล้ว")
        expect(pg.locator("#h-t2")).to_have_value("13:30", timeout=60000)
        pg.locator("#h-clear").click(); expect(pg.locator("#h-date")).to_have_value("")
        assert not errs, errs; print(en, w, "OK"); ctx.close()
finally: srv.terminate()
