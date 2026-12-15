"""โมดูล 5: Answer Key — เฉลย, หลายชุดข้อสอบ, คะแนนต่อข้อ, ข้อที่ตัดทิ้ง"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class AnswerKey:
    # ชื่อชุด -> list ของ set คำตอบที่ถูก (ข้อหนึ่งอาจถูกได้หลายตัวเลือก)
    sets: dict[str, list[frozenset[int]]]
    points: list[float] | None = None           # None = ข้อละ 1 คะแนน
    dropped: set[int] = field(default_factory=set)  # index ข้อที่ให้คะแนนฟรีทุกคน
    default_set: str | None = None

    def __post_init__(self):
        if not self.sets:
            raise ValueError("ต้องมีเฉลยอย่างน้อย 1 ชุด")
        lengths = {len(v) for v in self.sets.values()}
        if len(lengths) != 1:
            raise ValueError("ทุกชุดต้องมีจำนวนข้อเท่ากัน")
        n = lengths.pop()
        if self.points is not None and len(self.points) != n:
            raise ValueError("จำนวนคะแนนต่อข้อไม่ตรงกับจำนวนข้อ")
        if any(not 0 <= q < n for q in self.dropped):
            raise ValueError("ข้อที่ตัดทิ้งอยู่นอกช่วง")
        if self.default_set is None:
            self.default_set = next(iter(self.sets))

    @property
    def num_questions(self) -> int:
        return len(next(iter(self.sets.values())))

    def point(self, q: int) -> float:
        return 1.0 if self.points is None else self.points[q]

    @property
    def max_score(self) -> float:
        return sum(self.point(q) for q in range(self.num_questions))

    def correct(self, exam_set: str | None) -> list[frozenset[int]]:
        return self.sets.get(exam_set or "", self.sets[self.default_set])

    @staticmethod
    def parse(text: str, labels: str = "ABCDEF") -> list[frozenset[int]]:
        """แปลงสตริงเฉลย เช่น "ABCD A/C B" หรือ "ABCDACB" หรือ "กขคง"

        - ช่องว่าง/คอมมา/ขึ้นบรรทัดใหม่ เป็นตัวคั่นได้
        - "/" = ถูกได้หลายตัวเลือกในข้อเดียว
        """
        thai = "กขคงจฉ"
        tokens = text.replace(",", " ").split()
        if len(tokens) == 1 and "/" not in tokens[0]:
            tokens = list(tokens[0])
        out = []
        for tok in tokens:
            choices = set()
            for ch in tok.split("/"):
                ch = ch.strip().upper()
                if ch in labels:
                    choices.add(labels.index(ch))
                elif ch in thai:
                    choices.add(thai.index(ch))
                elif ch.isdigit():
                    choices.add(int(ch) - 1)
                else:
                    raise ValueError(f"ไม่รู้จักคำตอบ '{ch}'")
            out.append(frozenset(choices))
        return out

    @classmethod
    def from_strings(cls, sets: dict[str, str], **kw) -> "AnswerKey":
        return cls({name: cls.parse(s) for name, s in sets.items()}, **kw)
