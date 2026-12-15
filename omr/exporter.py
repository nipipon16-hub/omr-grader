"""โมดูล 8: Exporter — ส่งออกผลเป็น Excel (หลายชีต) และ CSV"""
from __future__ import annotations

import csv

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

from .analytics import ItemStat, Summary
from .grader import GradeResult

_HEAD = Font(bold=True, color="FFFFFF")
_HEAD_FILL = PatternFill("solid", fgColor="305496")
_WARN = PatternFill("solid", fgColor="FCE4D6")


def _label(c, labels):
    return "" if c is None else labels[c]


def _header(ws, cols):
    ws.append(cols)
    for cell in ws[1]:
        cell.font, cell.fill = _HEAD, _HEAD_FILL
    ws.freeze_panes = "A2"


def export_excel(path: str, results: list[GradeResult], summary: Summary,
                 items: list[ItemStat], labels: tuple[str, ...]) -> None:
    wb = Workbook()

    ws = wb.active
    ws.title = "คะแนน"
    _header(ws, ["รหัสนักเรียน", "ชุด", "คะแนน", "เต็ม", "ร้อยละ", "ต้องตรวจ"])
    for r in sorted(results, key=lambda r: r.student_id):
        ws.append([r.student_id, r.exam_set, r.score, r.max_score,
                   round(r.percent, 1), "; ".join(r.flags)])
        if r.needs_review:
            for cell in ws[ws.max_row]:
                cell.fill = _WARN

    ws = wb.create_sheet("คำตอบรายข้อ")
    nq = len(results[0].chosen) if results else 0
    _header(ws, ["รหัสนักเรียน"] + [f"ข้อ {i + 1}" for i in range(nq)])
    for r in sorted(results, key=lambda r: r.student_id):
        ws.append([r.student_id] + [_label(c, labels) + ("" if ok else " ✗")
                                    for c, ok in zip(r.chosen, r.correct)])

    ws = wb.create_sheet("วิเคราะห์ข้อสอบ")
    nc = len(items[0].choice_counts) if items else 0
    _header(ws, ["ข้อ", "ความยาก p", "อำนาจจำแนก r"] + [f"เลือก {labels[c]}" for c in range(nc)]
            + ["ว่าง", "ผลวิเคราะห์"])
    for it in items:
        ws.append([it.question, it.p, it.r, *it.choice_counts, it.blank, it.quality])

    ws = wb.create_sheet("สรุป")
    for k, v in [("จำนวนคน", summary.count), ("คะแนนเต็ม", summary.max_score),
                 ("ค่าเฉลี่ย", round(summary.mean, 2)), ("ส่วนเบี่ยงเบนมาตรฐาน", round(summary.sd, 2)),
                 ("มัธยฐาน", summary.median), ("ต่ำสุด", summary.min), ("สูงสุด", summary.max)]:
        ws.append([k, v])

    for sheet in wb.worksheets:
        for i, col in enumerate(sheet.columns, 1):
            width = max(len(str(c.value or "")) for c in col) + 2
            sheet.column_dimensions[get_column_letter(i)].width = min(max(width, 8), 50)
    wb.save(path)


def export_csv(path: str, results: list[GradeResult], labels: tuple[str, ...]) -> None:
    with open(path, "w", newline="", encoding="utf-8-sig") as f:   # BOM ให้ Excel อ่านไทยได้
        w = csv.writer(f)
        nq = len(results[0].chosen) if results else 0
        w.writerow(["student_id", "set", "score", "max", "flags"] + [f"q{i + 1}" for i in range(nq)])
        for r in results:
            w.writerow([r.student_id, r.exam_set, r.score, r.max_score, "; ".join(r.flags)]
                       + [_label(c, labels) for c in r.chosen])
