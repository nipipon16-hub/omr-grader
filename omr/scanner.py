"""โมดูล 3: Scanner — หากระดาษในภาพถ่าย แก้มุมเอียง และหมุนให้ถูกทิศ

input : ภาพถ่าย/ภาพสแกน (BGR หรือ grayscale) ขนาดใดก็ได้
output: ภาพ grayscale ในระบบพิกัดมาตรฐานของ SheetLayout
"""
from __future__ import annotations

import cv2
import numpy as np

from .layout import SheetLayout


class SheetNotFoundError(Exception):
    """หา marker 4 มุมไม่เจอ (ถ่ายไม่ครบมุม / มืดเกินไป / ไม่ใช่กระดาษคำตอบ)"""


def to_gray(image: np.ndarray) -> np.ndarray:
    if image.ndim == 3:
        return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    return image


def find_markers(gray: np.ndarray) -> np.ndarray:
    """คืนพิกัด 4 marker (float32, เรียง tl, tr, br, bl)"""
    h, w = gray.shape
    img_area = h * w
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    # adaptive threshold ทนแสงไม่สม่ำเสมอได้ดีกว่า Otsu
    block = max(31, (min(h, w) // 20) | 1)
    th = cv2.adaptiveThreshold(blur, 255, cv2.ADAPTIVE_THRESH_MEAN_C,
                               cv2.THRESH_BINARY_INV, block, 10)
    contours, _ = cv2.findContours(th, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    cands = []
    for c in contours:
        area = cv2.contourArea(c)
        if area < img_area * 0.0002 or area > img_area * 0.02:
            continue
        peri = cv2.arcLength(c, True)
        approx = cv2.approxPolyDP(c, 0.06 * peri, True)
        if len(approx) != 4 or not cv2.isContourConvex(approx):
            continue
        rect = cv2.minAreaRect(c)
        rw, rh = rect[1]
        if rw == 0 or rh == 0:
            continue
        if not 0.7 < rw / rh < 1.4:
            continue
        if area / (rw * rh) < 0.85:          # วงกลมทึบ ~0.785 จะถูกตัดทิ้ง
            continue
        # ต้องทึบจริง (ไม่ใช่กรอบสี่เหลี่ยมกลวง) — เช็คความมืดในภาพต้นฉบับ
        mask = np.zeros_like(gray)
        cv2.drawContours(mask, [c], -1, 255, -1)
        inside = cv2.mean(gray, mask)[0]
        if inside > 110:
            continue
        m = cv2.moments(c)
        cands.append((area, m["m10"] / m["m00"], m["m01"] / m["m00"]))

    if len(cands) < 4:
        raise SheetNotFoundError(f"พบ marker {len(cands)} จุด (ต้องการ 4)")

    # เลือกเฉพาะตัวที่ใหญ่ใกล้เคียงกัน แล้วเอา 4 ตัวที่อยู่มุมสุด
    cands.sort(reverse=True)
    top_area = cands[min(3, len(cands) - 1)][0]
    pts = np.array([(x, y) for a, x, y in cands if a >= top_area * 0.5], np.float32)
    s, d = pts.sum(1), pts[:, 0] - pts[:, 1]
    quad = np.array([pts[s.argmin()], pts[d.argmax()], pts[s.argmax()], pts[d.argmin()]],
                    np.float32)
    if len({tuple(p) for p in quad}) < 4:
        raise SheetNotFoundError("marker ซ้อนกัน ตำแหน่งไม่ถูกต้อง")
    # ตรวจรูปทรง: ต้องเป็นสี่เหลี่ยมนูนที่มีพื้นที่พอสมควร
    if cv2.contourArea(quad) < img_area * 0.08:
        raise SheetNotFoundError("กระดาษเล็กเกินไปในภาพ ถ่ายใกล้ขึ้นอีก")
    return quad


def _bar_darkness(gray: np.ndarray, layout: SheetLayout, flipped: bool) -> float:
    x, y, w, h = layout.orientation_bar
    if flipped:
        x, y = layout.width - x - w, layout.height - y - h
    roi = gray[y + 4:y + h - 4, x + 10:x + w - 10]
    return 1.0 - float(roi.mean()) / 255.0


def warp_sheet(image: np.ndarray, layout: SheetLayout) -> np.ndarray:
    """หากระดาษ → perspective transform → หมุน 180° ถ้ากลับหัว"""
    gray = to_gray(image)
    src = find_markers(gray)
    dst = np.array(layout.marker_centers, np.float32)
    M = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(gray, M, (layout.width, layout.height),
                                 flags=cv2.INTER_LINEAR, borderValue=255)
    normal, flipped = _bar_darkness(warped, layout, False), _bar_darkness(warped, layout, True)
    if flipped > normal + 0.2:
        warped = cv2.rotate(warped, cv2.ROTATE_180)
    elif max(normal, flipped) < 0.3:
        raise SheetNotFoundError("ไม่พบแถบบอกทิศทาง อาจไม่ใช่กระดาษคำตอบแบบนี้")
    return warped
