"""โมดูลทดสอบ: สร้างกระดาษที่ฝนแล้ว + จำลองการถ่ายรูปด้วยมือถือ (เอียง, แสงไม่เท่ากัน, noise, JPEG)"""
from __future__ import annotations

import cv2
import numpy as np

from .layout import SheetLayout


def _mark(img, center, r, rng, tone=None):
    x, y = center
    jx, jy = rng.integers(-2, 3, 2)
    rr = int(r * rng.uniform(0.8, 1.0))
    tone = int(rng.integers(25, 90)) if tone is None else tone
    cv2.circle(img, (x + jx, y + jy), rr, tone, -1, cv2.LINE_AA)


def fill_sheet(sheet: np.ndarray, layout: SheetLayout, answers, student_id: str = "",
               exam_set: int | None = None, rng=None, faint: dict[int, int] | None = None,
               room: tuple[int, int] | None = None):
    """answers[q] = int | list[int] | None ; faint = {ข้อ: ตัวเลือกที่มีรอยลบจาง ๆ}"""
    rng = rng or np.random.default_rng(0)
    img = sheet.copy()
    r = layout.bubble_radius
    qb = layout.question_bubbles
    for q, a in enumerate(answers):
        for c in ([] if a is None else [a] if isinstance(a, int) else a):
            _mark(img, qb[q][c], r, rng)
    for q, c in (faint or {}).items():
        _mark(img, qb[q][c], r, rng, tone=int(rng.integers(195, 215)))
    for d, ch in enumerate(student_id):
        _mark(img, layout.id_bubbles[d][int(ch)], r, rng)
    if exam_set is not None:
        _mark(img, layout.set_bubbles[exam_set], r, rng)
    if room is not None:                      # (ชั้น 1-6, ห้อง 1-99)
        g, n = room; rb = layout.room_bubbles
        _mark(img, rb[0][g - 1], r, rng); _mark(img, rb[1][n // 10], r, rng); _mark(img, rb[2][n % 10], r, rng)
    return img


def simulate_photo(sheet: np.ndarray, rng=None, strength: float = 1.0,
                   upside_down: bool = False) -> np.ndarray:
    rng = rng or np.random.default_rng(0)
    h, w = sheet.shape
    if upside_down:
        sheet = cv2.rotate(sheet, cv2.ROTATE_180)
    H, W = int(h * 1.3), int(w * 1.3)
    bg = int(rng.integers(50, 130))
    canvas = np.full((H, W), bg, np.uint8)
    canvas = cv2.add(canvas, rng.integers(0, 25, (H, W), dtype=np.uint8))

    scale = rng.uniform(0.75, 0.9)
    ang = np.deg2rad(rng.uniform(-8, 8) * strength)
    cx, cy = W / 2, H / 2
    corners = np.array([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) * scale
    rot = np.array([[np.cos(ang), -np.sin(ang)], [np.sin(ang), np.cos(ang)]])
    dst = corners @ rot.T + [cx, cy]
    dst += rng.uniform(-0.04, 0.04, (4, 2)) * [w, h] * scale * strength   # มุมมองเอียง
    src = np.array([[0, 0], [w, 0], [w, h], [0, h]], np.float32)
    M = cv2.getPerspectiveTransform(src, dst.astype(np.float32))
    warped = cv2.warpPerspective(sheet, M, (W, H), flags=cv2.INTER_LINEAR)
    mask = cv2.warpPerspective(np.full_like(sheet, 255), M, (W, H))
    out = np.where(mask > 127, warped, canvas).astype(np.uint8)

    # แสงไม่สม่ำเสมอ (เงามือ/ไฟเพดาน)
    gx = np.linspace(rng.uniform(0.6, 0.85) if strength else 1, 1.05, W, dtype=np.float32)
    gy = np.linspace(1.0, rng.uniform(0.75, 1.0) if strength else 1, H, dtype=np.float32)
    light = np.outer(gy, gx)
    out = cv2.multiply(out.astype(np.float32), light).clip(0, 255).astype(np.uint8)
    out = cv2.GaussianBlur(out, (5, 5), 0.8 + strength)
    noise = rng.normal(0, 6 * strength, out.shape).astype(np.float32)
    out = cv2.add(out.astype(np.float32), noise).clip(0, 255).astype(np.uint8)
    ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 70])
    return cv2.cvtColor(cv2.imdecode(buf, cv2.IMREAD_GRAYSCALE), cv2.COLOR_GRAY2BGR)
