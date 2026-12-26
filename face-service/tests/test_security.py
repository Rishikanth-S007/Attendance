import importlib

import pytest
from fastapi.testclient import TestClient

from tests.conftest import encode_jpeg


def make_client(monkeypatch, token):
    if token is None:
        monkeypatch.delenv("FACE_SERVICE_TOKEN", raising=False)
    else:
        monkeypatch.setenv("FACE_SERVICE_TOKEN", token)
    from app import main
    importlib.reload(main)
    return TestClient(main.app)


def _register(client, face_bgr, headers=None):
    return client.post(
        "/api/face/register",
        data={"employee_id": "E1", "label": "primary"},
        files={"image": ("f.jpg", encode_jpeg(face_bgr), "image/jpeg")},
        headers=headers or {},
    )


def test_health_stays_open_even_when_token_is_set(monkeypatch):
    c = make_client(monkeypatch, "tok")
    assert c.get("/api/health").status_code == 200


@pytest.mark.parametrize("headers", [{}, {"X-Service-Token": "wrong"}, {"X-Service-Token": ""}])
def test_face_routes_reject_missing_or_wrong_token(monkeypatch, face_bgr, headers):
    c = make_client(monkeypatch, "tok")
    assert _register(c, face_bgr, headers).status_code == 401


def test_compare_and_recognize_are_guarded_too(monkeypatch):
    c = make_client(monkeypatch, "tok")
    assert c.post("/api/face/compare", data={"embedding": "[]", "registered_employees": "[]"}).status_code == 401
    assert c.post("/api/face/recognize", data={"registered_employees": "[]"}).status_code == 401


def test_correct_token_passes_the_guard(monkeypatch, face_bgr):
    c = make_client(monkeypatch, "tok")
    r = _register(c, face_bgr, {"X-Service-Token": "tok"})
    assert r.status_code != 401  # reaches the real handler


def test_guard_is_off_when_token_unset(monkeypatch, face_bgr):
    c = make_client(monkeypatch, None)
    assert _register(c, face_bgr).status_code != 401
