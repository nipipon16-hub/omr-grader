"""โมดูล 1: Layout — กำหนดรูปแบบกระดาษคำตอบและตำแหน่งของทุกวงกลม

ทุกโมดูลอื่นอ้างอิงพิกัดจากที่นี่ที่เดียว (single source of truth)
พิกัดทั้งหมดอยู่ใน "ระบบพิกัดมาตรฐาน" = กระดาษ A4 ที่ 150 dpi (1240x1754 px)
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

Point = tuple[int, int]


@dataclass(frozen=True)
class SheetLayout:
    num_questions: int = 60
    num_choices: int = 4
    id_digits: int = 5
    exam_sets: tuple[str, ...] = ("A", "B", "C", "D")   # () = ไม่มีหลายชุด
    questions_per_column: int = 20
    # ป้ายตัวเลือกที่ใช้ในข้อมูล/รายงาน (พิมพ์บนกระดาษเป็น A B C D เสมอ)
    choice_labels: tuple[str, ...] = ("ก", "ข", "ค", "ง", "จ", "ฉ")

    # geometry (px ในระบบพิกัดมาตรฐาน)
    width: int = 1240
    height: int = 1754
    marker_size: int = 50
    marker_margin: int = 40
    bubble_radius: int = 13
    choice_spacing: int = 40
    row_spacing: int = 38
    id_top: int = 260
    id_left: int = 130
    id_col_spacing: int = 42
    id_row_spacing: int = 34
    questions_top: int = 700
    rooms: bool = False          # วงฝน ชั้น ม.1-6 + ห้อง 2 หลัก

    def __post_init__(self):
        if not 2 <= self.num_choices <= 6:
            raise ValueError("num_choices ต้องอยู่ระหว่าง 2-6")
        if self.num_questions < 1:
            raise ValueError("num_questions ต้อง >= 1")
        last_row_y = self.questions_top + (self.questions_per_column - 1) * self.row_spacing
        if last_row_y > self.height - self.marker_margin - self.marker_size - 30:
            raise ValueError("questions_per_column มากเกินไป ไม่พอดีหน้ากระดาษ")
        if self.question_column_width * self.num_columns > self.width - 160:
            raise ValueError("จำนวนคอลัมน์/ตัวเลือกมากเกินไป ไม่พอดีความกว้างกระดาษ")

    # ---------- markers & orientation ----------
    @property
    def marker_centers(self) -> list[Point]:
        """จุดกึ่งกลาง marker 4 มุม เรียง tl, tr, br, bl"""
        h = self.marker_margin + self.marker_size // 2
        return [(h, h), (self.width - h, h),
                (self.width - h, self.height - h), (h, self.height - h)]

    @property
    def orientation_bar(self) -> tuple[int, int, int, int]:
        """แถบดำด้านบนกลาง (x, y, w, h) ใช้ตรวจว่ากระดาษกลับหัวหรือไม่"""
        w, h = 260, 22
        return ((self.width - w) // 2, 60, w, h)

    # ---------- questions ----------
    @property
    def num_columns(self) -> int:
        return math.ceil(self.num_questions / self.questions_per_column)

    @property
    def question_column_width(self) -> int:
        return 60 + self.num_choices * self.choice_spacing + 10

    def _column_x0(self, col: int) -> int:
        usable = self.width - 2 * 100
        step = usable / self.num_columns
        return int(100 + col * step + (step - self.question_column_width) / 2)

    def question_label_pos(self, q: int) -> Point:
        col, row = divmod(q, self.questions_per_column)
        return self._column_x0(col), self.questions_top + row * self.row_spacing

    @property
    def question_bubbles(self) -> list[list[Point]]:
        """[ข้อ][ตัวเลือก] -> (x, y)"""
        out = []
        for q in range(self.num_questions):
            x0, y = self.question_label_pos(q)
            out.append([(x0 + 70 + c * self.choice_spacing, y)
                        for c in range(self.num_choices)])
        return out

    # ---------- student id ----------
    @property
    def id_bubbles(self) -> list[list[Point]]:
        """[หลัก][เลข 0-9] -> (x, y)"""
        return [[(self.id_left + d * self.id_col_spacing, self.id_top + n * self.id_row_spacing)
                 for n in range(10)] for d in range(self.id_digits)]

    # ---------- exam set ----------
    @property
    def set_bubbles(self) -> list[Point]:
        x = self.id_left + max(self.id_digits, 1) * self.id_col_spacing + (170 if self.rooms else 140)
        return [(x, int(self.id_top + i * self.id_row_spacing * 1.5))
                for i in range(len(self.exam_sets))]

    @property
    def legacy_set_bubbles(self) -> list[Point]:
        if not self.rooms:
            return []
        x = self.id_left + max(self.id_digits, 1) * self.id_col_spacing + 140
        return [(x, int(self.id_top + i * self.id_row_spacing * 1.5))
                for i in range(len(self.exam_sets))]

    @property
    def room_bubbles(self) -> list[list[Point]]:
        if not self.rooms:
            return []
        x0 = self.id_left + self.id_digits * self.id_col_spacing + 10
        col = lambda x, n: [(x, self.id_top + k * self.id_row_spacing) for k in range(n)]
        gap = self.id_col_spacing + 14
        return [col(x0, 6), col(x0 + gap, 10), col(x0 + gap + self.id_col_spacing, 10)]

    def all_bubbles(self) -> list[Point]:
        pts = [p for row in self.question_bubbles for p in row]
        pts += [p for col in self.id_bubbles for p in col]
        pts += list(self.set_bubbles)
        pts += [p for col in self.room_bubbles for p in col]
        pts += list(self.legacy_set_bubbles)
        return pts

    @classmethod
    def auto(cls, num_questions: int, num_choices: int = 4, num_sets: int = 1,
             id_digits: int = 5, rooms: bool = True) -> "SheetLayout":
        """สร้าง layout จากจำนวนข้อ (สูงสุด 100 ข้อ) — ผลลัพธ์คงที่ ใช้ได้ทั้งตอนพิมพ์และตอนสแกน"""
        if not 1 <= num_questions <= 100:
            raise ValueError("จำนวนข้อต้องอยู่ระหว่าง 1-100")
        cols = math.ceil(num_questions / 25)
        sets = tuple("ABCD"[:num_sets]) if num_sets > 1 else ()
        return cls(num_questions=num_questions, num_choices=num_choices, id_digits=id_digits,
                   exam_sets=sets, questions_per_column=math.ceil(num_questions / cols), rooms=rooms)

    def label(self, choice: int | None) -> str:
        return "" if choice is None else self.choice_labels[choice]
