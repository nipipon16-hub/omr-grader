"""เทสต์ API หลังบ้าน: สมาชิก, แยกข้อมูลครู, สแกน, แก้คำตอบ, สรุป, ส่งออก"""
import os
import tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(tempfile.mkdtemp(), "test.db")
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-32b"

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from omr.generator import render_sheet
from omr.layout import SheetLayout
from omr.synthetic import fill_sheet, simulate_photo
from server.main import app

client = TestClient(app)
KEY = "กขคง" * 10            # 40 ข้อ: ก ข ค ง ก ข ...
LAYOUT = SheetLayout.auto(40, 4, 1)
BLANK = render_sheet(LAYOUT)


def photo(answers, sid, seed=0, **kw):
    rng = np.random.default_rng(seed)
    img = simulate_photo(fill_sheet(BLANK, LAYOUT, answers, sid, None, rng, **kw), rng)
    return cv2.imencode(".jpg", img)[1].tobytes()


def signup(email, name="ครู"):
    r = client.post("/auth/signup", json={"email": email, "password": "password123", "name": name})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="module")
def somsri():
    return signup("somsri@school.ac.th", "ครูสมศรี")


@pytest.fixture(scope="module")
def wichai():
    return signup("wichai@school.ac.th", "ครูวิชัย")


@pytest.fixture(scope="module")
def exam(somsri):
    r = client.post("/exams", headers=somsri,
                    json={"name": "คณิต ม.2/3", "num_questions": 40, "answer_key": {"A": KEY}})
    assert r.status_code == 201, r.text
    return r.json()


# ---------- สมาชิก ----------
class TestAuth:
    def test_login_and_me(self, somsri):
        r = client.post("/auth/login", json={"email": "SOMSRI@school.ac.th", "password": "password123"})
        assert r.status_code == 200
        me = client.get("/auth/me", headers={"Authorization": "Bearer " + r.json()["access_token"]})
        assert me.json()["name"] == "ครูสมศรี"

    def test_wrong_password(self, somsri):
        r = client.post("/auth/login", json={"email": "somsri@school.ac.th", "password": "nope-nope"})
        assert r.status_code == 401

    def test_duplicate_email(self, somsri):
        r = client.post("/auth/signup", json={"email": "somsri@school.ac.th", "password": "password123", "name": "x"})
        assert r.status_code == 409

    def test_short_password_and_bad_email(self):
        assert client.post("/auth/signup", json={"email": "a@b.co", "password": "123", "name": "x"}).status_code == 422
        assert client.post("/auth/signup", json={"email": "not-email", "password": "password123", "name": "x"}).status_code == 422

    def test_no_token_or_bad_token(self):
        assert client.get("/exams").status_code == 401
        assert client.get("/exams", headers={"Authorization": "Bearer garbage"}).status_code == 401

    def test_update_profile(self, wichai):
        r = client.patch("/auth/me", headers=wichai, json={"school": "โรงเรียนทดสอบ"})
        assert r.json()["school"] == "โรงเรียนทดสอบ"


# ---------- แยกข้อมูลครู ----------
class TestIsolation:
    def test_other_teacher_cannot_see(self, exam, wichai):
        assert client.get("/exams", headers=wichai).json() == []
        for method, url in [("get", f"/exams/{exam['id']}"), ("get", f"/exams/{exam['id']}/summary"),
                            ("delete", f"/exams/{exam['id']}"), ("get", f"/exams/{exam['id']}/sheet.pdf")]:
            assert getattr(client, method)(url, headers=wichai).status_code == 404

    def test_other_teacher_cannot_scan_or_touch_submission(self, exam, somsri, wichai):
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri,
                        files={"file": ("a.jpg", photo([0] * 40, "99999", 3), "image/jpeg")})
        sid = r.json()["id"]
        assert client.post(f"/exams/{exam['id']}/scan", headers=wichai,
                           files={"file": ("a.jpg", b"x", "image/jpeg")}).status_code == 404
        assert client.get(f"/submissions/{sid}", headers=wichai).status_code == 404
        assert client.post(f"/submissions/{sid}/override", headers=wichai,
                           json={"question": 1, "choice": "ก"}).status_code == 404
        client.delete(f"/submissions/{sid}", headers=somsri)


# ---------- การสอบ ----------
class TestExams:
    def test_validation(self, somsri):
        bad = client.post("/exams", headers=somsri, json={"name": "x", "num_questions": 4, "answer_key": {"A": "กขค"}})
        assert bad.status_code == 422
        bad = client.post("/exams", headers=somsri, json={"name": "x", "num_questions": 4, "answer_key": {"B": "กขคง"}})
        assert bad.status_code == 422
        bad = client.post("/exams", headers=somsri, json={"name": "x", "num_questions": 2, "num_choices": 4,
                                                          "answer_key": {"A": "กจ"}})
        assert bad.status_code == 422

    def test_sheet_downloads(self, exam, somsri):
        pdf = client.get(f"/exams/{exam['id']}/sheet.pdf", headers=somsri)
        assert pdf.content[:4] == b"%PDF"
        png = client.get(f"/exams/{exam['id']}/sheet.png", headers=somsri)
        assert png.headers["content-type"] == "image/png"

    def test_scan_answer_key(self, somsri):
        e = client.post("/exams", headers=somsri, json={"name": "เฉลยจากการสแกน", "num_questions": 40}).json()
        ans = [int(c) for c in np.random.default_rng(1).integers(0, 4, 40)]
        r = client.post(f"/exams/{e['id']}/answer-key/scan", headers=somsri,
                        files={"file": ("k.jpg", photo(ans, "00000", 1), "image/jpeg")})
        assert r.status_code == 200, r.text
        assert r.json()["answer_key"]["A"].split() == ["กขคง"[a] for a in ans]

    def test_scan_requires_key(self, somsri):
        e = client.post("/exams", headers=somsri, json={"name": "ไม่มีเฉลย", "num_questions": 40}).json()
        r = client.post(f"/exams/{e['id']}/scan", headers=somsri,
                        files={"file": ("a.jpg", photo([0] * 40, "12345"), "image/jpeg")})
        assert r.status_code == 409


# ---------- สแกน + ตรวจ ----------
class TestScanFlow:
    def test_full_class(self, exam, somsri):
        rng = np.random.default_rng(7)
        truth = {}
        for i in range(12):
            ans = [int(c) for c in rng.integers(0, 4, 40)]
            sid = f"{20000 + i:05d}"
            truth[sid] = sum(a == q % 4 for q, a in enumerate(ans))
            r = client.post(f"/exams/{exam['id']}/scan", headers=somsri,
                            files={"file": ("s.jpg", photo(ans, sid, i), "image/jpeg")})
            assert r.status_code == 201, r.text
            assert r.json()["score"] == truth[sid]
        info = client.get(f"/exams/{exam['id']}", headers=somsri).json()
        assert info["scanned"] == 12

    def test_duplicate_then_replace(self, exam, somsri):
        img = photo([0] * 40, "20000", 99)
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri, files={"file": ("s.jpg", img, "image/jpeg")})
        assert r.status_code == 409 and r.json()["detail"]["existing_id"]
        r = client.post(f"/exams/{exam['id']}/scan?replace=true", headers=somsri,
                        files={"file": ("s.jpg", img, "image/jpeg")})
        assert r.status_code == 201 and r.json()["score"] == 10

    def test_review_and_override(self, exam, somsri):
        ans = [q % 4 for q in range(40)]
        ans[5] = [1, 2]                     # ฝน 2 ช่อง
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri,
                        files={"file": ("s.jpg", photo(ans, "30001", 5), "image/jpeg")}).json()
        assert r["score"] == 39 and r["needs_review"] and r["review_questions"] == [6]
        assert client.get(f"/exams/{exam['id']}/submissions?review_only=true", headers=somsri).json()[0]["id"] == r["id"]
        r2 = client.post(f"/submissions/{r['id']}/override", headers=somsri,
                         json={"question": 6, "choice": "ข"}).json()
        assert r2["score"] == 40 and not r2["needs_review"]
        assert r2["questions"][5]["overridden"]

    def test_fix_student_id(self, exam, somsri):
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri,
                        files={"file": ("s.jpg", photo([0] * 40, "12", 8), "image/jpeg")}).json()
        assert "?" in r["student_id"] and r["needs_review"]
        r2 = client.post(f"/submissions/{r['id']}/student-id", headers=somsri, json={"student_id": "12345"}).json()
        assert r2["student_id"] == "12345" and not r2["needs_review"]
        assert client.post(f"/submissions/{r['id']}/student-id", headers=somsri,
                           json={"student_id": "20000"}).status_code == 409

    def test_change_key_regrades(self, exam, somsri):
        before = {s["student_id"]: s["score"] for s in
                  client.get(f"/exams/{exam['id']}/submissions", headers=somsri).json()}
        r = client.patch(f"/exams/{exam['id']}", headers=somsri, json={"dropped": [1]})
        assert r.status_code == 200
        after = {s["student_id"]: s["score"] for s in
                 client.get(f"/exams/{exam['id']}/submissions", headers=somsri).json()}
        assert after["30001"] == 40 and after["20001"] >= before["20001"]

    def test_bad_images(self, exam, somsri):
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri, files={"file": ("x.jpg", b"notimage", "image/jpeg")})
        assert r.status_code == 415
        noise = cv2.imencode(".jpg", np.random.default_rng(0).integers(0, 255, (900, 700), dtype=np.uint8))[1].tobytes()
        r = client.post(f"/exams/{exam['id']}/scan", headers=somsri, files={"file": ("x.jpg", noise, "image/jpeg")})
        assert r.status_code == 422

    def test_image_summary_export(self, exam, somsri):
        subs = client.get(f"/exams/{exam['id']}/submissions", headers=somsri).json()
        img = client.get(f"/submissions/{subs[0]['id']}/image.jpg", headers=somsri)
        assert img.status_code == 200 and img.content[:2] == b"\xff\xd8"
        s = client.get(f"/exams/{exam['id']}/summary", headers=somsri).json()
        assert s["count"] == len(subs) and len(s["items"]) == 40
        x = client.get(f"/exams/{exam['id']}/export.xlsx", headers=somsri)
        assert x.status_code == 200 and x.content[:2] == b"PK"

    def test_delete_account_cascades(self):
        h = signup("temp@school.ac.th")
        e = client.post("/exams", headers=h, json={"name": "t", "num_questions": 5, "answer_key": {"A": "กขคงก"}}).json()
        assert client.delete("/auth/me", headers=h).status_code == 204
        assert client.get("/auth/me", headers=h).status_code == 401
