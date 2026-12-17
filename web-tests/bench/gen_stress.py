import json, sys, numpy as np, cv2
sys.path.insert(0, "/home/claude/bench"); sys.path.insert(0, "/home/claude/omr-grader")
import gen
from omr.synthetic import simulate_photo
L, R, qb = gen.L, gen.R, gen.L.question_bubbles
def sheet_with(fn, rng):
    img = gen.SHEET.copy(); truth = []
    for q in range(40):
        c = int(rng.integers(0, 4)); truth.append(fn(img, q, c, rng))
    sid = "".join(str(d) for d in rng.integers(0, 10, 5))
    for d, ch in enumerate(sid): gen.mark(img, L.id_bubbles[d][int(ch)], rng)
    return img, truth, sid
def single(**kw):
    def f(img, q, c, rng): gen.mark(img, qb[q][c], rng, **kw); return {"t": "single", "c": c}
    return f
def erased_heavy(img, q, c, rng):
    o = (c + 1) % 4; gen.mark(img, qb[q][o], rng, tone=int(rng.integers(140, 185))); gen.mark(img, qb[q][c], rng); return {"t": "single", "c": c}
def offcenter(img, q, c, rng):
    gen.mark(img, qb[q][c], rng, jitter=7); return {"t": "single", "c": c}
def dot(img, q, c, rng):
    gen.mark(img, qb[q][c], rng, frac=rng.uniform(0.3, 0.5)); return {"t": "single", "c": c}
plan = [("ฝนจางมาก (โทน 150-190)", single(tone=None), "vlight"), ("จุดเล็กกลางวง (30-50%)", dot, None),
        ("ลบไม่สะอาดหนัก", erased_heavy, None), ("ฝนเลยขอบ/ไม่ตรงวง", offcenter, None),
        ("ถ่ายแย่มาก (strength 2.3)", single(), "s23"), ("กล้องต่ำมาก (700px)", single(), "lr700")]
cases = []; rng = np.random.default_rng(77)
for label, fn, mode in plan:
    for i in range(30):
        if mode == "vlight":
            f = lambda img, q, c, rng: (gen.mark(img, qb[q][c], rng, tone=int(rng.integers(150, 190))), {"t": "single", "c": c})[1]
            img, truth, sid = sheet_with(f, rng)
        else:
            img, truth, sid = sheet_with(fn, rng)
        ph = simulate_photo(img, rng, strength=2.3 if mode == "s23" else 1.0)[..., 0]
        if mode == "lr700": s = 700 / max(ph.shape); ph = cv2.resize(ph, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        fn_ = f"data/s{len(cases)}.pgm"; cv2.imwrite(fn_, ph); cases.append({"file": fn_, "group": label, "sid": sid, "truth": truth})
json.dump(cases, open("cases_stress.json", "w")); print(len(cases))
