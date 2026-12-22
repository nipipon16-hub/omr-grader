"""ภาพสำหรับทดสอบเบราว์เซอร์: กล้องปลอม (y4m) + รูปให้เลือกจากเครื่อง"""
import json, sys, numpy as np, cv2
sys.path.insert(0, "/home/claude/omr-grader")
from omr.layout import SheetLayout
from omr.synthetic import fill_sheet, simulate_photo
L = SheetLayout.auto(40, 4, 1)
sheet = cv2.imread("/home/claude/jsomr/data/sheet_40_4_1.pgm", cv2.IMREAD_GRAYSCALE)
key = [q % 4 for q in range(40)]                        # เฉลย กขคง ซ้ำ
rng = np.random.default_rng(3)
a1 = [int(x) for x in rng.integers(0, 4, 40)]
a2 = [int(x) for x in rng.integers(0, 4, 40)]; a2[5] = [0, 2]   # ข้อ 6 ฝน 2 ช่อง
p1 = simulate_photo(fill_sheet(sheet, L, a1, "40213", None, rng, room=(2, 3)), rng)[..., 0]
p2 = simulate_photo(fill_sheet(sheet, L, a2, "51234", None, rng, room=(2, 12)), rng)
cv2.imwrite("/tmp/photo2.jpg", p2); cv2.imwrite("/tmp/photo1.jpg", p1)
# กล้องปลอม: ย่อให้กว้าง 1080 (ด้านคู่)
h, w = p1.shape; s = 1080 / w; W, H = 1080, int(h * s) // 2 * 2
y = cv2.resize(p1, (W, H), interpolation=cv2.INTER_AREA)
with open("/tmp/cam.y4m", "wb") as f:
    f.write(f"YUV4MPEG2 W{W} H{H} F10:1 Ip A1:1 C420jpeg\n".encode())
    uv = np.full((H // 2) * (W // 2), 128, np.uint8).tobytes()
    for _ in range(10):
        f.write(b"FRAME\n"); f.write(y.tobytes()); f.write(uv); f.write(uv)
t1 = sum(a == key[q] for q, a in enumerate(a1))
t2 = sum(isinstance(a, int) and a == key[q] for q, a in enumerate(a2))
json.dump({"s1": int(t1), "s2": int(t2), "q6_key": key[5]}, open("/tmp/truth.json", "w"))
print("truth", t1, t2)
