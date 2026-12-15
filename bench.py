"""วัดความแม่นยำกับภาพจำลองจำนวนมาก: python bench.py"""
import time, numpy as np
from omr import SheetLayout, AnswerKey, process_image, SheetNotFoundError
from omr.generator import render_sheet
from omr.synthetic import fill_sheet, simulate_photo
for lay, strength in [(SheetLayout(), 1.0), (SheetLayout(), 1.6),
                      (SheetLayout(num_questions=100, num_choices=5, questions_per_column=25), 1.0)]:
    rng = np.random.default_rng(7); blank = render_sheet(lay)
    n, wrong_q, fail, review, t = 100, 0, 0, 0, 0
    keyset = [frozenset({0})] * lay.num_questions
    key = AnswerKey({"A": keyset, "B": keyset, "C": keyset, "D": keyset})
    for i in range(n):
        ans = [int(rng.integers(0, lay.num_choices)) for _ in range(lay.num_questions)]
        sid = "".join(str(d) for d in rng.integers(0, 10, 5))
        img = simulate_photo(fill_sheet(blank, lay, ans, sid, 0, rng), rng, strength=strength,
                             upside_down=bool(rng.random() < .2))
        t0 = time.perf_counter()
        try:
            r = process_image(img, lay, key)
        except SheetNotFoundError:
            fail += 1; continue
        t += time.perf_counter() - t0
        wrong_q += sum(a.choice != b for a, b in zip(r.read.answers, ans)) + (r.read.student_id != sid)
        review += r.grade.needs_review
    print(f"{lay.num_questions}q/{lay.num_choices}ch strength={strength}: sheets={n} not_found={fail} "
          f"wrong_bubbles={wrong_q} flagged={review} avg={1000*t/(n-fail):.0f}ms")
