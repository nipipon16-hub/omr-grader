"""ตรวจหน้าตาแอปหลายขนาดจอ: ภาพหน้าจอทุกหน้า + ตรวจอัตโนมัติ (ล้นจอแนวนอน, ปุ่มข้อความหักบรรทัด, ตัวหนังสือเล็กเกิน, ปุ่มเล็กเกินแตะ)"""
import json, re, subprocess, sys, time
from playwright.sync_api import sync_playwright, expect
DOCS = "/home/claude/omr-grader/docs"; XLSX = "/home/claude/jsomr/node_modules/xlsx/dist/xlsx.full.min.js"
FS = "/home/claude/pdflibs/node_modules/@fontsource"
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8775", "-d", DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = "http://localhost:8775/"
DEVICES = {"iPhoneSE": dict(viewport={"width": 375, "height": 667}, device_scale_factor=2, is_mobile=True, has_touch=True),
           "iPhone13": dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True),
           "Android": dict(viewport={"width": 412, "height": 915}, device_scale_factor=2, is_mobile=True, has_touch=True),
           "iPadPortrait": dict(viewport={"width": 820, "height": 1180}, device_scale_factor=1, is_mobile=True, has_touch=True),
           "iPadLandscape": dict(viewport={"width": 1180, "height": 820}, device_scale_factor=1, is_mobile=True, has_touch=True),
           "Desktop": dict(viewport={"width": 1440, "height": 900}, device_scale_factor=1)}
css = "".join(f"@font-face{{font-family:'{fam}';font-weight:{w};src:url(https://fonts.gstatic.com/x/{d}-{sub}-{w}-normal.woff2) format('woff2')}}"
              for fam, d in [("Sarabun", "sarabun"), ("IBM Plex Sans Thai", "ibm-plex-sans-thai")] for w in (400, 500, 600, 700) for sub in ("thai", "latin"))
def gfont(route):
    n = route.request.url.rsplit("/", 1)[1]; d = "sarabun" if n.startswith("sarabun") else "ibm-plex-sans-thai"
    import os; f = f"{FS}/{d}/files/{n}"
    if not os.path.exists(f): f = f.replace("-500-", "-400-").replace("-600-", "-700-")
    route.fulfill(path=f, content_type="font/woff2", headers={"Access-Control-Allow-Origin": "*"})
CHECK = """() => {
  const W = innerWidth, out = { overflow: document.documentElement.scrollWidth - W, wrapped: [], tiny: [], small: [] };
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  document.querySelectorAll('.btn, button, label.btn').forEach(b => { if (!vis(b) || b.closest('.modal-bg')) return;
    const r = b.getBoundingClientRect(), lh = parseFloat(getComputedStyle(b).lineHeight) || 22, txt = b.innerText.trim().replace(/\\s+/g, ' ');
    if (txt && b.classList.contains('btn') && r.height > 2.4 * lh + 24) out.wrapped.push(txt.slice(0, 40) + ` (${Math.round(r.height)}px)`);
    if (r.right > W + 1 && !b.closest('.table-wrap')) out.wrapped.push('ล้นขวา: ' + txt.slice(0, 30));
    if ((r.height < 30 || r.width < 30) && !b.closest('table') && !b.classList.contains('x')) out.small.push(txt.slice(0, 20) || b.getAttribute('aria-label') || b.className); });
  document.querySelectorAll('#app *').forEach(el => { if (!el.childNodes.length || !vis(el)) return;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own) return;
    const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 12) out.tiny.push(`${fs}px: ${el.textContent.trim().slice(0, 25)}`); });
  out.tiny = [...new Set(out.tiny)].slice(0, 6); out.small = [...new Set(out.small)].slice(0, 6); return out; }"""
report = {}
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
        # ---- เตรียมข้อมูลด้วยจอคอม แล้ว copy localStorage ไปทุกอุปกรณ์
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        ctx.route(re.compile(r".*xlsx\.full\.min\.js$"), lambda r: r.fulfill(path=XLSX, content_type="application/javascript"))
        ctx.route(re.compile(r".*(supabase-js|opencv).*"), lambda r: r.abort())
        ctx.route(re.compile(r".*fonts\.googleapis\.com/css2.*"), lambda r: r.fulfill(body=css, content_type="text/css"))
        ctx.route(re.compile(r".*fonts\.gstatic\.com/x/.*"), gfont)
        pg = ctx.new_page()
        pg.goto(URL + "#/signup"); pg.fill("input[name=name]", "ครูสมศรี ใจดีมากที่สุดในโรงเรียน"); pg.fill("input[name=email]", "ui@t.th")
        pg.fill("input[name=password]", "password123"); pg.check("input[name=ok]"); pg.get_by_role("button", name="สร้างบัญชี").click()
        expect(pg.get_by_text("เริ่มจากสร้างการสอบ")).to_be_visible()
        pg.goto(URL + "#/admin"); pg.fill("#s-name", "โรงเรียนวารินชำราบ"); pg.locator("#s-save").click(); pg.set_input_files("#s-logo", "/home/claude/school-logo-small.png"); pg.wait_for_timeout(500)
        pg.goto(URL + "#/students"); pg.set_input_files("#xl", "/tmp/roster_rooms.xlsx"); pg.get_by_role("button", name=re.compile("บันทึก 4 คน")).click(); pg.wait_for_timeout(400)
        for name, cls in [("กลางภาค 2/2569", "ม.2/3"), ("ปลายภาค 2/2569", "ม.2/3"), ("สอบย่อยครั้งที่ 1 บทที่ 3 สมการเชิงเส้นตัวแปรเดียว", "ม.2/4")]:
            pg.goto(URL + "#/new"); pg.fill("#subject", "คณิตศาสตร์พื้นฐาน"); pg.fill("#subject_code", "ค22102"); pg.fill("#class_name", cls); pg.fill("#name", name)
            pg.get_by_role("button", name="ถัดไป: ใส่เฉลย").click(); pg.locator("details summary").click(); pg.fill("#paste", "กขคง" * 10)
            pg.get_by_role("button", name="ใช้ข้อความนี้").click(); pg.get_by_role("button", name="บันทึกเฉลย").click()
            expect(pg.get_by_role("button", name="สแกนกระดาษคำตอบ")).to_be_visible()
        pg.evaluate("""() => { const sess = JSON.parse(localStorage.omr_demo_session), k = 'omr_demo_data_' + sess, d = JSON.parse(localStorage[k]); let id = 900;
          const sids = ['20001', '20002', '20101']; d.exams.forEach((e, i) => sids.forEach((sid, j) => d.subs.push({ id: ++id, exam_id: e.id, student_id: sid, exam_set: 'A', score: 20 + i * 3 + j * 4, max_score: 40,
            chosen: Array.from({length: 40}, (_, q) => (q + j) % 4), correct: Array.from({length: 40}, (_, q) => (q + j) % 3 === 0), read: { answers: Array.from({length: 40}, () => ({status: 'ok'})) }, overrides: {}, flags: j === 2 ? ['ฝนห้อง ม.2/12 แต่ทะเบียนเป็น ม.2/4'] : [],
            needs_review: j === 1, room: '', created_at: new Date().toISOString(), updated_at: new Date().toISOString() })));
          localStorage[k] = JSON.stringify(d); }""")
        state = pg.evaluate("JSON.stringify(Object.fromEntries(Object.entries(localStorage)))")
        exams = pg.evaluate("JSON.parse(localStorage['omr_demo_data_' + JSON.parse(localStorage.omr_demo_session)]).exams.map(e => e.id)")
        sub = pg.evaluate("JSON.parse(localStorage['omr_demo_data_' + JSON.parse(localStorage.omr_demo_session)]).subs[1].id")
        ctx.close()
        e1 = exams[0]
        PAGES = [("home", "#/home"), ("new", "#/new"), ("exam", f"#/exam/{e1}"), ("key", f"#/exam/{e1}/key"), ("sheet", f"#/exam/{e1}/sheet"),
                 ("summary", f"#/exam/{e1}/summary"), ("result", f"#/sub/{sub}"), ("classes", "#/classes"), ("class", None),
                 ("students", "#/students"), ("teaching", "#/teaching"), ("admin", "#/admin"), ("data", "#/data"), ("account", "#/account"), ("login", "#/login")]
        for dev, opts in DEVICES.items():
            ctx = b.new_context(**opts)
            ctx.route(re.compile(r".*opencv\.js$"), lambda r: r.fulfill(path="/home/claude/jsomr/node_modules/@techstark/opencv-js/dist/opencv.js", content_type="application/javascript"))
            ctx.route(re.compile(r".*supabase-js.*"), lambda r: r.abort())
            ctx.route(re.compile(r".*fonts\.googleapis\.com/css2.*"), lambda r: r.fulfill(body=css, content_type="text/css"))
            ctx.route(re.compile(r".*fonts\.gstatic\.com/x/.*"), gfont)
            ctx.add_init_script(f"if (!sessionStorage.__seeded) {{ const s = {state}; for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.__seeded = 1; }}")
            pg = ctx.new_page(); report[dev] = {}
            for name, route in PAGES:
                if name == "login":
                    pg.evaluate("localStorage.removeItem('omr_demo_session')"); route = "#/login"
                if name == "class":
                    pg.goto(URL + "#/classes"); pg.wait_for_timeout(600); pg.locator("button.item").first.click()
                else:
                    pg.goto(URL + "?d=" + dev + name + route)
                pg.wait_for_timeout(9000 if name == "sheet" else 700)
                r = pg.evaluate(CHECK); report[dev][name] = r
                pg.screenshot(path=f"/tmp/ui/{dev}_{name}.png", full_page=True)
            ctx.close()
        b.close()
finally:
    srv.terminate()
json.dump(report, open("/tmp/ui/report.json", "w"), ensure_ascii=False, indent=1)
for dev, pages in report.items():
    for name, r in pages.items():
        issues = []
        if r["overflow"] > 0: issues.append(f"ล้นจอ {r['overflow']}px")
        if r["wrapped"]: issues.append("ปุ่มหัก: " + " | ".join(r["wrapped"]))
        if r["tiny"]: issues.append("ตัวเล็ก: " + " | ".join(r["tiny"][:3]))
        if r["small"]: issues.append("ปุ่มเล็ก: " + " | ".join(r["small"][:3]))
        if issues: print(f"{dev:14} {name:9} " + " · ".join(issues))
print("AUDIT DONE")
