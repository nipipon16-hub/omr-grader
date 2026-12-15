"""โมดูล 2: Generator — สร้างกระดาษคำตอบเปล่าสำหรับพิมพ์ (PNG / PDF)"""
from __future__ import annotations

import cv2
import numpy as np

from .layout import SheetLayout

_FONT = cv2.FONT_HERSHEY_SIMPLEX
_PRINT_LABELS = "ABCDEF"


def _text(img, s, org, scale=0.5, thick=1, center=False):
    if center:
        (w, h), _ = cv2.getTextSize(s, _FONT, scale, thick)
        org = (int(org[0] - w / 2), int(org[1] + h / 2))
    cv2.putText(img, s, org, _FONT, scale, 0, thick, cv2.LINE_AA)


def render_sheet(layout: SheetLayout, title: str = "ANSWER SHEET") -> np.ndarray:
    """คืนภาพ grayscale uint8 ขนาด layout.height x layout.width"""
    img = np.full((layout.height, layout.width), 255, np.uint8)
    r = layout.bubble_radius

    # markers 4 มุม
    s = layout.marker_size
    for cx, cy in layout.marker_centers:
        cv2.rectangle(img, (cx - s // 2, cy - s // 2), (cx + s // 2, cy + s // 2), 0, -1)

    # แถบบอกทิศ + หัวกระดาษ
    x, y, w, h = layout.orientation_bar
    cv2.rectangle(img, (x, y), (x + w, y + h), 0, -1)
    _text(img, title, (layout.width // 2, 125), 0.9, 2, center=True)
    _text(img, "Name ______________________________   Class ________   No. ______",
          (130, 185), 0.6)
    _text(img, "Fill bubbles completely with a dark pencil. Erase cleanly.",
          (130, 215), 0.45)

    # รหัสนักเรียน
    if layout.id_digits:
        idb = layout.id_bubbles
        _text(img, "STUDENT ID", (idb[0][0][0] - r, layout.id_top - 30), 0.5, 1)
        for d, col in enumerate(idb):
            for n, (bx, by) in enumerate(col):
                cv2.circle(img, (bx, by), r, 0, 1, cv2.LINE_AA)
                _text(img, str(n), (bx, by), 0.38, 1, center=True)

    # ชุดข้อสอบ
    if layout.exam_sets:
        sb = layout.set_bubbles
        _text(img, "SET", (sb[0][0] - 18, layout.id_top - 30), 0.5, 1)
        for name, (bx, by) in zip(layout.exam_sets, sb):
            cv2.circle(img, (bx, by), r, 0, 1, cv2.LINE_AA)
            _text(img, name, (bx, by), 0.42, 1, center=True)

    # คำถาม
    qb = layout.question_bubbles
    for col in range(layout.num_columns):
        first = col * layout.questions_per_column
        if first >= layout.num_questions:
            break
        for c in range(layout.num_choices):
            bx, by = qb[first][c]
            _text(img, _PRINT_LABELS[c], (bx, by - 30), 0.5, 1, center=True)
    for q, row in enumerate(qb):
        lx, ly = layout.question_label_pos(q)
        _text(img, f"{q + 1:>3}", (lx, ly + 6), 0.5, 1)
        for bx, by in row:
            cv2.circle(img, (bx, by), r, 0, 1, cv2.LINE_AA)
    return img


def save_pdf(img: np.ndarray, path: str, dpi: int = 150) -> None:
    """บันทึกเป็น PDF หน้า A4 (ใช้ Pillow)"""
    from PIL import Image
    Image.fromarray(img).convert("L").save(path, "PDF", resolution=dpi)
