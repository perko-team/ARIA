"""ARIA secretary routes: tasks, reminders, voice choice and the mail guard."""

from __future__ import annotations

import time

import pytest

pytest.importorskip("fastapi")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from aria.server import aria_routes, aria_safety  # noqa: E402


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(aria_safety, "DB_PATH", tmp_path / "aria.db")
    app = FastAPI()
    app.include_router(aria_routes.aria_router)
    return TestClient(app, base_url="http://127.0.0.1")


def test_task_lifecycle(client):
    due = time.time() + 3600
    r = client.post("/v1/aria/tasks", json={"title": "Call Dana", "due": due, "priority": "high", "remind": True})
    assert r.status_code == 200
    task = r.json()
    assert task["title"] == "Call Dana" and task["priority"] == "high" and task["done"] is False

    # remind=True also put it in the scheduler's reminders table
    rem = client.get("/v1/aria/reminders").json()["reminders"]
    assert [x["text"] for x in rem] == ["Call Dana"]

    r = client.patch(f"/v1/aria/tasks/{task['id']}", json={"done": True})
    assert r.json()["done"] is True
    assert client.get("/v1/aria/overview").json()["open_tasks"] == 0

    assert client.delete(f"/v1/aria/tasks/{task['id']}").json() == {"deleted": True}
    assert client.get("/v1/aria/tasks").json()["tasks"] == []
    assert client.patch("/v1/aria/tasks/999", json={"done": True}).status_code == 404


def test_bad_priority_is_normal(client):
    assert client.post("/v1/aria/tasks", json={"title": "x", "priority": "urgent!!"}).json()["priority"] == "normal"


def test_reminders(client):
    assert client.post("/v1/aria/reminders", json={"text": "old", "due": time.time() - 7200}).status_code == 400
    rid = client.post("/v1/aria/reminders", json={"text": "Tea", "due": time.time() + 60}).json()["id"]
    assert client.delete(f"/v1/aria/reminders/{rid}").json() == {"cancelled": True}
    assert client.get("/v1/aria/reminders").json()["reminders"] == []


def test_foreign_origin_refused(client):
    r = client.post("/v1/aria/tasks", json={"title": "x"}, headers={"Origin": "https://evil.example"})
    assert r.status_code == 403


def test_mail_not_configured(client, monkeypatch):
    monkeypatch.delenv("GMAIL_ADDRESS", raising=False)
    monkeypatch.delenv("GMAIL_APP_PASSWORD", raising=False)
    assert client.get("/v1/aria/mail").status_code == 412


def test_voice_choice():
    assert aria_routes.pick_voice("שלום, מה שלומך?") == "he-IL-HilaNeural"
    assert aria_routes.pick_voice("Hello there") == "en-US-AvaNeural"
    assert aria_routes.pick_voice("Hello", "en", "en-GB-SoniaNeural") == "en-GB-SoniaNeural"
    assert aria_routes.pick_voice("Hello", "he") == "he-IL-HilaNeural"
    assert aria_routes.rate_str(1.25) == "+25%"
    assert aria_routes.rate_str(0.1) == "-50%"


def test_imap_query():
    assert aria_routes._imap_query("", False) == ["ALL"]
    assert aria_routes._imap_query('from:boss "x"', True) == ["UNSEEN", "X-GM-RAW", '"from:boss x"']


def test_brain_task_tools(tmp_path, monkeypatch):
    from aria.server import assistant_tools

    monkeypatch.setattr(aria_safety, "DB_PATH", tmp_path / "aria.db")
    run = assistant_tools.run
    assert "Only change" in run("add_task", {"title": "x"}, "what's the weather")
    assert run("add_task", {"title": "Pay rent", "priority": "high"}, "add a task to pay rent").startswith("Task added")
    assert run("add_task", {"title": "לקנות חלב"}, "תוסיפי משימה לקנות חלב").startswith("Task added")
    titles = [t["title"] for t in run("list_tasks", {}, "")["tasks"]]
    assert set(titles) == {"Pay rent", "לקנות חלב"}
    assert run("complete_task", {"id_or_text": "rent"}, "mark rent as done") == "Marked 1 task(s) done."


def test_hebrew_reminder_is_allowed(tmp_path, monkeypatch):
    from aria.server import assistant_tools

    monkeypatch.setattr(aria_safety, "DB_PATH", tmp_path / "aria.db")
    out = assistant_tools.run("set_reminder", {"text": "להתקשר לדנה", "in_minutes": 30}, "תזכירי לי להתקשר לדנה")
    assert out.startswith("Reminder set")


class _FakeImap:
    """Answers like imaplib for a two-message inbox (one unread)."""

    HEAD = b"From: Dana Levi <dana@example.com>\r\nTo: me@example.com\r\nSubject: Budget\r\nDate: Fri, 18 Dec 2026 09:00:00 +0000\r\nContent-Type: text/plain; charset=utf-8\r\n"
    BODY = b"Hi, can we review the Q1 budget today?"

    def __init__(self, *a, **k):
        self.appended = None

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def login(self, *a):
        pass

    def select(self, *a, **k):
        pass

    def search(self, _charset, *crit):
        return "OK", [b"1 2"]

    def fetch(self, mid, what):
        flags = b"(\\Seen)" if mid == b"1" else b"()"
        if b"BODY.PEEK[]" in what.encode():
            return "OK", [(b"2 (FLAGS " + flags + b" BODY[] {9}", self.HEAD + b"\r\n" + self.BODY), b")"]
        return "OK", [
            (mid + b" (FLAGS " + flags + b" BODY[HEADER] {9}", self.HEAD),
            (b" BODY[TEXT]<0> {9}", self.BODY),
            b")",
        ]


def test_mail_inbox_and_message(client, monkeypatch):
    monkeypatch.setenv("GMAIL_ADDRESS", "me@example.com")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "x")
    monkeypatch.setattr(aria_routes.imaplib, "IMAP4_SSL", _FakeImap)
    data = client.get("/v1/aria/mail").json()
    assert data["total"] == 2
    newest, older = data["messages"]
    assert newest["id"] == "2" and newest["unread"] is True and older["unread"] is False
    assert newest["subject"] == "Budget" and "Q1 budget" in newest["preview"]
    msg = client.get("/v1/aria/mail/2").json()
    assert msg["body"] == "Hi, can we review the Q1 budget today?"
    assert client.get("/v1/aria/mail/abc").status_code == 400


def test_desktop_is_aria():
    import ast
    from pathlib import Path

    src = Path(aria_routes.__file__).parents[1] / "aria_desktop.py"
    text = src.read_text(encoding="utf-8")
    ast.parse(text)
    assert "aria_hotkey.watch(" in text and "self.talk_now, key=" in text
    assert "You are ARIA" in text and "'sir'" not in text


def test_desktop_prefs(client, tmp_path, monkeypatch):
    monkeypatch.setattr(aria_routes, "desktop_prefs_path", lambda: tmp_path / "aria-desktop.json")
    assert client.get("/v1/aria/desktop").json() == {"hotkey": "right", "always_show": True}
    assert client.post("/v1/aria/desktop", json={"hotkey": "left"}).json()["hotkey"] == "left"
    assert client.post("/v1/aria/desktop", json={"hotkey": "bogus", "always_show": True}).json() == {
        "hotkey": "left",
        "always_show": True,
    }
    assert aria_routes.read_desktop_prefs()["hotkey"] == "left"


def test_keys_file(client, tmp_path, monkeypatch):
    monkeypatch.setattr(aria_routes, "keys_file", lambda: tmp_path / "cloud-keys.env")
    import os

    env = {k: v for k, v in os.environ.items() if k not in aria_routes.KEY_NAMES}
    monkeypatch.setattr(os, "environ", env)  # the endpoint sets keys live; keep them out of other tests
    (tmp_path / "cloud-keys.env").write_text("# mine\nNVIDIA_API_KEY=\nOTHER=1\n", encoding="utf-8")
    r = client.post("/v1/aria/keys", json={"values": {"ARIA_PROVIDER": "nvidia", "NVIDIA_API_KEY": "nvapi-x"}})
    assert r.status_code == 200
    body = r.json()
    assert body["provider"] == "nvidia" and body["keys"]["NVIDIA_API_KEY"] is True
    assert "nvapi-x" not in r.text  # values never come back
    text = (tmp_path / "cloud-keys.env").read_text(encoding="utf-8")
    assert "# mine" in text and "OTHER=1" in text and "NVIDIA_API_KEY=nvapi-x" in text
    assert client.post("/v1/aria/keys", json={"values": {"PATH": "x"}}).status_code == 400
    assert client.post("/v1/aria/keys", json={"values": {"ARIA_PROVIDER": "evil"}}).status_code == 400
