"""เทสต์แยกตามโมดูล + end-to-end"""
import csv

import cv2
import numpy as np
import pytest
from openpyxl import load_workbook

from omr import analytics, exporter
from omr.answer_key import AnswerKey
from omr.generator import render_sheet
from omr.grader import GradeResult, grade
from omr.layout import SheetLayout
from omr.pipeline import ExamSession, annotate, process_image
from omr.reader import QuestionRead, SheetRead, Status, Thresholds, classify, read_sheet
from omr.scanner import SheetNotFoundError, find_markers, warp_sheet
from omr.synthetic import fill_sheet, simulate_photo

LAYOUT = SheetLayout()


@pytest.fixture(scope="module")
def blank():
    return render_sheet(LAYOUT)


def rand_answers(rng, n=60, k=4, blank_rate=0.0):
    return [None if rng.random() < blank_rate else int(rng.integers(0, k)) for _ in range(n)]


# ---------------- 1. layout ----------------
class TestLayout:
    def test_bubbles_inside_page(self):
        r = LAYOUT.bubble_radius
        for x, y in LAYOUT.all_bubbles():
            assert r < x < LAYOUT.width - r and r < y < LAYOUT.height - r

    def test_no_overlap(self):
        pts = np.array(LAYOUT.all_bubbles(), float)
        d = np.linalg.norm(pts[:, None] - pts[None], axis=-1)
        np.fill_diagonal(d, 1e9)
        assert d.min() > 2 * LAYOUT.bubble_radius + 4

    def test_counts(self):
        assert len(LAYOUT.question_bubbles) == 60
        assert len(LAYOUT.all_bubbles()) == 60 * 4 + 5 * 10 + 4

    def test_other_configs(self):
        lay = SheetLayout(num_questions=100, num_choices=5, questions_per_column=25)
        assert lay.num_columns == 4

    def test_invalid_config(self):
        with pytest.raises(ValueError):
            SheetLayout(num_choices=9)
        with pytest.raises(ValueError):
            SheetLayout(questions_per_column=60)


# ---------------- 2. generator ----------------
class TestGenerator:
    def test_size_and_markers(self, blank):
        assert blank.shape == (LAYOUT.height, LAYOUT.width)
        for x, y in LAYOUT.marker_centers:
            assert blank[y, x] == 0

    def test_pdf(self, blank, tmp_path):
        from omr.generator import save_pdf
        p = tmp_path / "s.pdf"
        save_pdf(blank, str(p))
        assert p.read_bytes()[:4] == b"%PDF"


# ---------------- 3. scanner ----------------
class TestScanner:
    def test_markers_on_clean_sheet(self, blank):
        q = find_markers(blank)
        assert np.abs(q - np.array(LAYOUT.marker_centers)).max() < 2

    @pytest.mark.parametrize("seed", range(6))
    def test_warp_photo_aligns(self, blank, seed):
        rng = np.random.default_rng(seed)
        photo = simulate_photo(blank, rng)
        warped = warp_sheet(photo, LAYOUT)
        q = find_markers(warped)
        assert np.abs(q - np.array(LAYOUT.marker_centers)).max() < 4

    def test_upside_down(self, blank):
        sheet = fill_sheet(blank, LAYOUT, [0] * 60, "12345", 1)
        photo = simulate_photo(sheet, np.random.default_rng(1), upside_down=True)
        res = read_sheet(warp_sheet(photo, LAYOUT), LAYOUT)
        assert res.student_id == "12345"

    def test_no_sheet_raises(self):
        noise = np.random.default_rng(0).integers(0, 255, (1000, 800), dtype=np.uint8)
        with pytest.raises(SheetNotFoundError):
            warp_sheet(noise, LAYOUT)

    def test_cropped_corner_raises(self, blank):
        with pytest.raises(SheetNotFoundError):
            warp_sheet(blank[:, 200:], LAYOUT)


# ---------------- 4. reader ----------------
class TestReader:
    def test_classify_rules(self):
        t = Thresholds()
        assert classify([0.9, 0, 0, 0], t).status == Status.OK
        assert classify([0, 0, 0, 0], t).status == Status.BLANK
        assert classify([0.8, 0.85, 0, 0], t).status == Status.MULTIPLE
        assert classify([0.25, 0, 0, 0], t).status == Status.UNCERTAIN
        r = classify([0.9, 0.2, 0, 0], t)          # รอยลบจาง ๆ แต่ต่างชัด
        assert r.status == Status.OK and r.choice == 0
        r = classify([0.5, 0.35, 0, 0], t)         # ใกล้กันเกินไป
        assert r.status == Status.UNCERTAIN

    def test_clean_sheet_exact(self, blank):
        rng = np.random.default_rng(3)
        ans = rand_answers(rng)
        res = read_sheet(fill_sheet(blank, LAYOUT, ans, "40213", 2, rng), LAYOUT)
        assert [a.choice for a in res.answers] == ans
        assert res.student_id == "40213" and res.exam_set == "C"

    def test_blank_multiple_faint(self, blank):
        ans = [0] * 60
        ans[1], ans[2], ans[3] = None, [1, 2], None
        sheet = fill_sheet(blank, LAYOUT, ans, "00000", 0, faint={3: 1, 4: 3})
        photo = simulate_photo(sheet, np.random.default_rng(5))
        res = read_sheet(warp_sheet(photo, LAYOUT), LAYOUT)
        assert res.answers[1].status == Status.BLANK
        assert res.answers[2].status == Status.MULTIPLE
        assert res.answers[3].needs_review       # รอยจางอย่างเดียว
        assert res.answers[4].status == Status.OK and res.answers[4].choice == 0  # ฝน A + รอยลบ D

    def test_missing_id_digit(self, blank):
        res = read_sheet(fill_sheet(blank, LAYOUT, [0] * 60, "12"), LAYOUT)
        assert not res.id_ok and res.student_id.startswith("12")


# ---------------- 5. answer key ----------------
class TestAnswerKey:
    def test_parse_formats(self):
        assert AnswerKey.parse("ABCD") == [frozenset({i}) for i in range(4)]
        assert AnswerKey.parse("กขคง") == [frozenset({i}) for i in range(4)]
        assert AnswerKey.parse("A, A/C 3") == [frozenset({0}), frozenset({0, 2}), frozenset({2})]

    def test_validation(self):
        with pytest.raises(ValueError):
            AnswerKey.from_strings({"A": "ABC", "B": "AB"})
        with pytest.raises(ValueError):
            AnswerKey.parse("AXZ")
        with pytest.raises(ValueError):
            AnswerKey.from_strings({"A": "ABC"}, points=[1, 2])


# ---------------- 6. grader ----------------
def _read(choices, sid="11111", s="A"):
    qs = [QuestionRead(Status.OK if c is not None else Status.BLANK, c, []) for c in choices]
    return SheetRead(sid, True, s, True, qs)


class TestGrader:
    def test_basic(self):
        key = AnswerKey.from_strings({"A": "ABCD"})
        g = grade(_read([0, 1, 3, None]), key)
        assert g.score == 2 and g.correct == [True, True, False, False]

    def test_sets_points_dropped_multi(self):
        key = AnswerKey.from_strings({"A": "A B C D", "B": "D C B A/B"},
                                     points=[1, 2, 3, 4], dropped={2})
        g = grade(_read([3, 2, 0, 1], s="B"), key)
        assert g.exam_set == "B" and g.score == 10 and g.max_score == 10

    def test_unknown_set_flagged(self):
        key = AnswerKey.from_strings({"A": "AB", "B": "BA"})
        g = grade(_read([0, 1], s=None), key)
        assert g.exam_set == "A" and g.needs_review

    def test_override(self):
        key = AnswerKey.from_strings({"A": "AB"})
        g = grade(_read([None, None]), key, overrides={0: 0})
        assert g.score == 1


# ---------------- 7. analytics ----------------
class TestAnalytics:
    def _results(self):
        mk = lambda s, ch, co: GradeResult("x", "A", s, 3, ch, co)
        return [mk(3, [0, 1, 2], [True, True, True]),
                mk(2, [0, 1, 0], [True, True, False]),
                mk(1, [0, 0, None], [True, False, False]),
                mk(0, [1, 0, 0], [False, False, False])]

    def test_summary(self):
        s = analytics.summarize(self._results())
        assert s.mean == 1.5 and s.min == 0 and s.max == 3 and s.median == 1.5

    def test_item(self):
        items = analytics.item_analysis(self._results(), 4)
        assert items[0].p == 0.75 and items[0].choice_counts == [3, 1, 0, 0]
        assert items[2].blank == 1 and items[2].r == 1.0


# ---------------- 8. exporter ----------------
class TestExporter:
    def test_excel_csv(self, tmp_path):
        res = TestAnalytics()._results()
        x = tmp_path / "r.xlsx"
        exporter.export_excel(str(x), res, analytics.summarize(res),
                              analytics.item_analysis(res, 4), LAYOUT.choice_labels)
        wb = load_workbook(x)
        assert wb.sheetnames == ["คะแนน", "คำตอบรายข้อ", "วิเคราะห์ข้อสอบ", "สรุป"]
        assert wb["คะแนน"].max_row == 5
        c = tmp_path / "r.csv"
        exporter.export_csv(str(c), res, LAYOUT.choice_labels)
        rows = list(csv.reader(open(c, encoding="utf-8-sig")))
        assert rows[1][5] == "ก"


# ---------------- 9. end-to-end ----------------
class TestEndToEnd:
    def test_class_of_30(self, blank, tmp_path):
        rng = np.random.default_rng(42)
        key_str = {s: "".join("ABCD"[i] for i in rng.integers(0, 4, 60)) for s in "AB"}
        key = AnswerKey.from_strings(key_str)
        session = ExamSession(LAYOUT, key)
        truth = {}
        for i in range(30):
            sid = f"{10000 + i * 37:05d}"
            set_i = int(rng.integers(0, 2))
            ans = rand_answers(rng, blank_rate=0.03)
            correct = AnswerKey.parse(key_str["AB"[set_i]])
            truth[sid] = sum(a is not None and a in correct[q] for q, a in enumerate(ans))
            photo = simulate_photo(fill_sheet(blank, LAYOUT, ans, sid, set_i, rng), rng,
                                   upside_down=bool(i % 7 == 0))
            res, dup = session.add(photo)
            assert not dup
        got = {sid: r.grade.score for sid, r in session.results.items()}
        assert got == truth
        assert not any(r.grade.needs_review for r in session.results.values())
        session.export(str(tmp_path / "class.xlsx"))

    def test_duplicate_and_override(self, blank):
        key = AnswerKey.from_strings({"A": "A" * 60})
        s = ExamSession(LAYOUT, key)
        ans = [0] * 60
        ans[0] = [0, 1]
        img = simulate_photo(fill_sheet(blank, LAYOUT, ans, "55555", 0), np.random.default_rng(9))
        r, dup = s.add(img)
        assert r.grade.score == 59 and r.grade.needs_review
        assert s.add(img)[1] is True
        assert s.override("55555", 1, 0).score == 60

    def test_annotate(self, blank):
        key = AnswerKey.from_strings({"A": "A" * 60})
        img = fill_sheet(blank, LAYOUT, [0] * 60, "12345", 0)
        out = annotate(process_image(img, LAYOUT, key), LAYOUT, key)
        assert out.shape == (LAYOUT.height, LAYOUT.width, 3)
