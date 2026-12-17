"""ตรวจ layout ตรงกับ Python + สร้างภาพถ่ายจำลองจากกระดาษที่ JS เรนเดอร์ (พร้อมเฉลยจริง)"""
import json, sys, numpy as np, cv2
sys.path.insert(0, "/home/claude/omr-grader")
from omr.layout import SheetLayout
from omr.synthetic import fill_sheet, simulate_photo

def read_pgm(p): return cv2.imread(p, cv2.IMREAD_GRAYSCALE)
def write_pgm(p, img): cv2.imwrite(p, img)

cases = []
for n, c, s in [(40, 4, 1), (60, 4, 4), (100, 5, 1), (15, 4, 2)]:
    L = SheetLayout.auto(n, c, s)
    js = json.load(open(f"data/layout_{n}_{c}_{s}.json"))
    assert js["q"] == [list(map(list, r)) for r in L.question_bubbles], "question layout mismatch"
    assert js["id"] == [list(map(list, r)) for r in L.id_bubbles]
    assert js["set"] == [list(p) for p in L.set_bubbles]
    assert js["room"] == [[list(p) for p in col] for col in L.room_bubbles], "room layout mismatch"
    assert js["markers"] == [list(p) for p in L.marker_centers]
    sheet = read_pgm(f"data/sheet_{n}_{c}_{s}.pgm")
    rng = np.random.default_rng(n * 7 + c)
    for i in range(25):
        ans = [int(rng.integers(0, c)) for _ in range(n)]
        special = {}
        if i % 5 == 1: ans[0] = None; special["blank"] = 1
        if i % 5 == 2: ans[1] = [0, 1]; special["multiple"] = 2
        faint = {2: (ans[2] + 1) % c} if i % 5 == 3 else None   # ฝน + รอยลบจาง → ยังต้องได้ ok
        sid = "".join(str(d) for d in rng.integers(0, 10, 5))
        set_i = int(rng.integers(0, s)) if s > 1 else None
        room = None if i % 4 == 3 else (int(rng.integers(1, 7)), int(rng.integers(1, 100)))   # บางแผ่นไม่ฝนห้อง
        img = fill_sheet(sheet, L, ans, sid, set_i, rng, faint=faint, room=room)
        photo = simulate_photo(img, rng, strength=1.0, upside_down=(i % 6 == 0))[..., 0]
        name = f"data/photo_{n}_{c}_{s}_{i}.pgm"
        write_pgm(name, photo)
        cases.append({"file": name, "n": n, "c": c, "s": s, "sid": sid,
                      "set": None if set_i is None else "ABCD"[set_i], "code": js["code"], "room": None if room is None else f"ม.{room[0]}/{room[1]}",
                      "answers": [a if isinstance(a, int) or a is None else -1 for a in ans]})
json.dump(cases, open("data/cases.json", "w"))
print("layout parity OK;", len(cases), "photos")
