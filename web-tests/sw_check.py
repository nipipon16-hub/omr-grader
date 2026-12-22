"""Service worker: เปิดออนไลน์ 1 ครั้ง → ตัดเน็ตทั้งหมด → โหลดหน้าแอปใหม่ได้ + โหลดตัวตรวจ (OpenCV) ได้"""
import re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; OPENCV = "/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8773", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8773/"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        ctx = b.new_context(service_workers="allow")
        ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path=OPENCV, content_type="application/javascript", headers={"Access-Control-Allow-Origin": "*"}))
        ctx.route(re.compile(r".*(fonts\.googleapis|fonts\.gstatic|supabase-js).*"), lambda r: r.abort())
        pg = ctx.new_page()
        pg.goto(URL + "#/home"); expect(pg.locator("#app")).not_to_be_empty()
        pg.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)")
        pg.reload(); pg.wait_for_function("navigator.serviceWorker.controller !== null", timeout=10000)
        pg.evaluate("fetch('https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js', {mode: 'no-cors'}).then(r => r.type)")
        pg.wait_for_timeout(1500)
        cached = pg.evaluate("caches.open('omr-v1').then(c => c.keys()).then(k => k.map(r => r.url))")
        print(len(cached), "cached:", [u.split('/')[-1][:40] for u in cached])
        assert any("opencv.js" in u for u in cached) and any("app.js?v=" in u for u in cached)
        ctx.set_offline(True); ctx.unroute(re.compile(r".*opencv\.js$"))
        pg.reload(); expect(pg.get_by_role("link", name="เงื่อนไขการใช้งาน")).to_be_visible(timeout=15000); expect(pg.locator("#netbar")).to_contain_text("ไม่มีอินเทอร์เน็ต")
        ok = pg.evaluate("""() => new Promise(res => { const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js'; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); })""")
        assert ok, "opencv not available offline"
        print("SW CHECK PASSED (app + scanner load with no network)")
        b.close()
finally:
    srv.terminate()
