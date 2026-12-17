"""กระดาษแบบใหม่ (หัวไทย+ตราสี) → ฝน → จำลองถ่ายรูป 40 แบบ (รวมพิมพ์ A5 ที่เล็กลง) → ให้ตัวตรวจ JS อ่าน"""
import json, sys, numpy as np, cv2
sys.path.insert(0, "/home/claude/omr-grader")
from omr.layout import SheetLayout
from omr.synthetic import fill_sheet, simulate_photo
L = SheetLayout.auto(40, 4, 1)
sheet = cv2.cvtColor(cv2.imread("/tmp/sheet_new.png"), cv2.COLOR_BGR2GRAY)
cases = []
rng = np.random.default_rng(11)
for i in range(40):
    ans = [int(x) for x in rng.integers(0, 4, 40)]
    sid = "".join(str(d) for d in rng.integers(0, 10, 5))
    room = None if i % 5 == 4 else (int(rng.integers(1, 7)), int(rng.integers(1, 100)))
    img = fill_sheet(sheet, L, ans, sid, None, rng, room=room)
    if i % 2:   # พิมพ์ A5: ย่อ 0.707 แล้วถ่ายรูป (ความละเอียดต่อวงน้อยลง)
        img = cv2.resize(img, None, fx=0.707, fy=0.707, interpolation=cv2.INTER_AREA)
    ph = simulate_photo(img, rng, upside_down=(i % 7 == 0))[..., 0]
    f = f"data/new_{i}.pgm"; cv2.imwrite(f, ph)
    cases.append({"file": f, "n": 40, "c": 4, "s": 1, "sid": sid, "set": None, "code": 1, "answers": ans, "room": None if room is None else f"ม.{room[0]}/{room[1]}"})
json.dump(cases, open("data/cases_new.json", "w")); print(len(cases), "photos")
