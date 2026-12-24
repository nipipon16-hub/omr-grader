import re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS="/home/claude/omr-grader/docs"; OPENCV="/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
srv=subprocess.Popen([sys.executable,"-m","http.server","8768","-d",DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
n={"cv":0}
def cv(r):
    n["cv"]+=1
    if n["cv"]==1: r.abort()
    else: r.fulfill(path=OPENCV, content_type="application/javascript")
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path="/usr/bin/google-chrome"); ctx=b.new_context(viewport={"width":420,"height":900})
    ctx.route(re.compile(r".*opencv\.js$"), cv); ctx.route(re.compile(r".*supabase-js.*"), lambda r:r.abort())
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8768/#/signup"); pg.fill("input[name=name]","ครู"); pg.fill("input[name=email]","a@b.th"); pg.fill("input[name=password]","password123"); pg.check("input[name=ok]")
    pg.get_by_role("button",name="สร้างบัญชี").click(); expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
    pg.goto("http://localhost:8768/#/new"); pg.fill("#subject","ทดสอบ"); pg.fill("#name","x"); pg.get_by_role("button",name="ถัดไป: ใส่เฉลย").click()
    pg.wait_for_url(re.compile(r".*/key$")); eid=pg.url.split("/exam/")[1].split("/")[0]
    pg.goto(f"http://localhost:8768/#/exam/{eid}/sheet"); expect(pg.get_by_text("โหลดตัวตรวจไม่สำเร็จ")).to_be_visible(timeout=20000)
    pg.goto("http://localhost:8768/#/home"); pg.goto(f"http://localhost:8768/#/exam/{eid}/sheet")
    expect(pg.locator("#print-area img").first).to_be_visible(timeout=90000)
    # บันทึกหัวกระดาษแล้วสร้างใหม่ต้องไม่ค้าง
    pg.locator("#hdr summary").click(); pg.fill("#h-date","2027-01-05"); pg.fill("#h-t1","13:00"); pg.fill("#h-t2","13:30"); pg.locator("#h-save").click()
    expect(pg.locator("#toast")).to_contain_text("บันทึกหัวกระดาษแล้ว"); expect(pg.locator("#h-t2")).to_have_value("13:30", timeout=30000)
    expect(pg.locator("#print-area img").first).to_be_visible(timeout=30000)
    scripts=pg.evaluate("[...document.scripts].filter(s=>/opencv/.test(s.src)).length")
    assert scripts==1, scripts; assert not errs, errs
    print("CV RETRY PASSED requests=%d scripts=%d"%(n["cv"],scripts))
finally: srv.terminate()
