"""สร้างชุดทดสอบความแม่นยำ: กระดาษจริงจากแอป + สถานการณ์ยาก แยกเป็นหมวด"""
import json, sys, numpy as np, cv2
sys.path.insert(0, "/home/claude/omr-grader")
from omr.layout import SheetLayout
from omr.synthetic import simulate_photo

L = SheetLayout.auto(40, 4, 1)
SHEET = cv2.cvtColor(cv2.imread("/tmp/sheet_new.png"), cv2.COLOR_BGR2GRAY)   # แบบสีเขียว + ตรา + ช่องเขียนรหัส
R = L.bubble_radius

def mark(img, c, rng, tone=None, frac=None, jitter=2):
    x, y = c; jx, jy = rng.integers(-jitter, jitter + 1, 2)
    rr = int(R * (frac if frac else rng.uniform(0.8, 1.0)))
    tone = int(rng.integers(25, 90)) if tone is None else tone
    cv2.circle(img, (int(x + jx), int(y + jy)), rr, tone, -1, cv2.LINE_AA)
    # เนื้อดินสอไม่เรียบ
    noise = rng.normal(0, 12, (2 * R + 6, 2 * R + 6))
    y0, x0 = int(y) - R - 3, int(x) - R - 3
    patch = img[y0:y0 + 2 * R + 6, x0:x0 + 2 * R + 6].astype(np.float32)
    m = patch < 200
    patch[m] = np.clip(patch[m] + noise[m], 0, 255); img[y0:y0 + 2 * R + 6, x0:x0 + 2 * R + 6] = patch.astype(np.uint8)

def scribble(img, c, rng):          # ฝนแบบขีดไปมา ไม่เต็มวง
    x, y = c
    for k in range(6):
        yy = int(y - R * 0.6 + k * R * 0.24)
        cv2.line(img, (int(x - R * 0.7), yy), (int(x + R * 0.7), yy + int(rng.integers(-2, 3))), int(rng.integers(40, 90)), 3, cv2.LINE_AA)

def make(kind, rng):
    img = SHEET.copy(); qb = L.question_bubbles; truth = []
    for q in range(40):
        roll = rng.random(); c = int(rng.integers(0, 4))
        if kind == "clean" or roll < 0.70:
            mark(img, qb[q][c], rng); truth.append({"t": "single", "c": c}); continue
        if kind == "light":                    # ดินสอสีอ่อน / ฝนเบา
            mark(img, qb[q][c], rng, tone=int(rng.integers(105, 150))); truth.append({"t": "single", "c": c}); continue
        if kind == "partial":                  # ฝนไม่เต็มวง / ขีด ๆ
            if rng.random() < 0.5: mark(img, qb[q][c], rng, frac=rng.uniform(0.55, 0.75))
            else: scribble(img, qb[q][c], rng)
            truth.append({"t": "single", "c": c}); continue
        if kind == "erased":                   # ลบไม่สะอาดแล้วฝนใหม่
            o = (c + 1 + int(rng.integers(0, 3))) % 4
            mark(img, qb[q][o], rng, tone=int(rng.integers(185, 215))); mark(img, qb[q][c], rng)
            truth.append({"t": "single", "c": c}); continue
        if kind == "tricky":                   # ว่าง / ฝน 2 ช่อง / จุดเปื้อนนอกวง
            r2 = rng.random()
            if r2 < 0.35: truth.append({"t": "blank"})
            elif r2 < 0.7:
                o = (c + 1 + int(rng.integers(0, 3))) % 4; mark(img, qb[q][c], rng); mark(img, qb[q][o], rng); truth.append({"t": "multiple"})
            else:
                mark(img, qb[q][c], rng); x, y = qb[q][c]
                cv2.circle(img, (int(x + R + 6), int(y - R)), 3, 60, -1); truth.append({"t": "single", "c": c})
            continue
        mark(img, qb[q][c], rng); truth.append({"t": "single", "c": c})
    sid = "".join(str(d) for d in rng.integers(0, 10, 5))
    for d, ch in enumerate(sid): mark(img, L.id_bubbles[d][int(ch)], rng)
    return img, truth, sid

cases = []; rng = np.random.default_rng(2026)
plan = [("clean", "ปกติ", 1.0, 1.0, None), ("clean", "ถ่ายยาก (เอียง/มืด/เบลอ)", 1.7, 1.0, None),
        ("clean", "พิมพ์ A5", 1.0, 0.707, None), ("clean", "A5 + กล้องความละเอียดต่ำ", 1.2, 0.707, 1000),
        ("light", "ฝนเบา/ดินสออ่อน", 1.0, 1.0, None), ("partial", "ฝนไม่เต็มวง/ขีด ๆ", 1.0, 1.0, None),
        ("erased", "ลบไม่สะอาด", 1.0, 1.0, None), ("tricky", "ว่าง/ฝน 2 ช่อง/รอยเปื้อน", 1.0, 1.0, None)]
N = 40
for kind, label, strength, scale, lowres in plan:
    for i in range(N):
        img, truth, sid = make(kind, rng)
        if scale != 1.0: img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        ph = simulate_photo(img, rng, strength=strength, upside_down=(i % 9 == 0))[..., 0]
        if lowres:
            s = lowres / max(ph.shape); ph = cv2.resize(ph, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        f = f"data/{kind}_{label[:6]}_{i}.pgm".replace(" ", "_").replace("/", "-")
        f = f"data/c{len(cases)}.pgm"; cv2.imwrite(f, ph)
        cases.append({"file": f, "group": label, "sid": sid, "truth": truth})
json.dump(cases, open("cases.json", "w")); print(len(cases), "photos")
