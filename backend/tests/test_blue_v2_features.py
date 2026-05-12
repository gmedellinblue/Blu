"""Blue v2 backend tests — Tavily search, routines, memory export/import, isolation."""
import os
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "http://localhost:8001").rstrip("/")
API = f"{BASE}/api"

ADMIN_EMAIL = "admin@blue.ai"
ADMIN_PASS = "BlueAdmin2026!"
USER_EMAIL = "gerardo@blue.ai"
USER_PASS = "GerardoTest2026!"


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login {email} -> {r.status_code} {r.text}"
    return r.json()


def _register_or_login(email, password, name):
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": password, "name": name}, timeout=30)
    if r.status_code == 200:
        return r.json()
    if r.status_code == 400:
        return _login(email, password)
    raise AssertionError(f"register {email} -> {r.status_code} {r.text}")


def H(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def gerardo():
    # Ensure exists & active
    r = requests.post(f"{API}/auth/login", json={"email": USER_EMAIL, "password": USER_PASS}, timeout=30)
    if r.status_code != 200:
        requests.post(f"{API}/auth/register", json={"email": USER_EMAIL, "password": USER_PASS, "name": "Gerardo"}, timeout=30)
    # If deactivated by previous run, reactivate via admin
    if r.status_code != 200:
        admin = _login(ADMIN_EMAIL, ADMIN_PASS)
        users = requests.get(f"{API}/admin/users", headers=H(admin["token"]), timeout=15).json()
        for u in users:
            if u["email"] == USER_EMAIL:
                requests.put(f"{API}/admin/users/{u['id']}/active?active=true", headers=H(admin["token"]), timeout=15)
                break
    return _login(USER_EMAIL, USER_PASS)


@pytest.fixture(scope="session")
def fresh_user():
    """A brand-new user for cross-account import isolation tests."""
    email = f"test_import_{uuid.uuid4().hex[:8]}@blue.ai"
    return _register_or_login(email, "Pass1234!", "ImportTester")


# ----------------- Memory Export -----------------
class TestMemoryExport:
    def test_export_structure(self, gerardo):
        # seed at least one memory so counts > 0
        seed = requests.post(f"{API}/memories", headers=H(gerardo["token"]),
                             json={"type": "semantic", "content": f"TEST export anchor {uuid.uuid4().hex[:6]}",
                                   "tags": ["TEST", "export"]}, timeout=15)
        assert seed.status_code == 200

        r = requests.get(f"{API}/memory/export", headers=H(gerardo["token"]), timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["magic"] == "BLUE_MEMORY"
        assert isinstance(j["version"], int) and j["version"] >= 1
        assert "exported_at" in j
        assert "blue_name" in j
        assert isinstance(j["memories"], list) and len(j["memories"]) >= 1
        assert isinstance(j["emotion_settings"], dict)
        for k in ("palettes", "keywords", "custom_emotions"):
            assert k in j["emotion_settings"]
        assert "counts" in j
        assert j["counts"]["memories"] == len(j["memories"])
        # cleanup seed
        mid = seed.json()["id"]
        requests.delete(f"{API}/memories/{mid}", headers=H(gerardo["token"]), timeout=15)

    def test_export_requires_auth(self):
        r = requests.get(f"{API}/memory/export", timeout=15)
        assert r.status_code in (401, 403)


# ----------------- Memory Import -----------------
class TestMemoryImport:
    def test_import_invalid_magic(self, gerardo):
        r = requests.post(f"{API}/memory/import", headers=H(gerardo["token"]),
                          json={"data": {"version": 1, "memories": []}, "mode": "merge"}, timeout=15)
        assert r.status_code == 400, r.text

    def test_import_requires_auth(self):
        r = requests.post(f"{API}/memory/import",
                          json={"data": {"magic": "BLUE_MEMORY", "version": 1, "memories": []}, "mode": "merge"},
                          timeout=15)
        assert r.status_code in (401, 403)

    def test_import_merge_dedupes(self, fresh_user):
        token = fresh_user["token"]
        # First import: 2 unique memories
        payload = {
            "data": {
                "magic": "BLUE_MEMORY",
                "version": 1,
                "memories": [
                    {"type": "semantic", "content": "TEST_MERGE Le gusta el café por la mañana", "tags": ["TEST"]},
                    {"type": "semantic", "content": "TEST_MERGE Vive en Santiago", "tags": ["TEST"]},
                ],
            },
            "mode": "merge",
        }
        r = requests.post(f"{API}/memory/import", headers=H(token), json=payload, timeout=20)
        assert r.status_code == 200, r.text
        assert r.json()["imported"]["memories"] == 2

        # Second import: same 2 + 1 new -> only 1 should be inserted
        payload["data"]["memories"].append({"type": "semantic", "content": "TEST_MERGE Tiene un gato negro", "tags": ["TEST"]})
        r2 = requests.post(f"{API}/memory/import", headers=H(token), json=payload, timeout=20)
        assert r2.status_code == 200
        assert r2.json()["imported"]["memories"] == 1, r2.json()

        # Verify via GET /memories
        ml = requests.get(f"{API}/memories", headers=H(token), timeout=15).json()
        contents = [m["content"] for m in ml]
        assert "TEST_MERGE Le gusta el café por la mañana" in contents
        assert "TEST_MERGE Vive en Santiago" in contents
        assert "TEST_MERGE Tiene un gato negro" in contents
        # No duplicates of the first content
        assert sum(1 for c in contents if c == "TEST_MERGE Vive en Santiago") == 1

    def test_import_replace_wipes_previous(self, fresh_user):
        token = fresh_user["token"]
        # Seed a memory via API
        s = requests.post(f"{API}/memories", headers=H(token),
                          json={"type": "semantic", "content": "TEST_REPLACE old memory anchor",
                                "tags": ["TEST"]}, timeout=15)
        assert s.status_code == 200
        before = requests.get(f"{API}/memories", headers=H(token), timeout=15).json()
        before_count = len(before)
        assert before_count >= 1

        # Import replace with 1 memory only
        payload = {
            "data": {
                "magic": "BLUE_MEMORY",
                "version": 1,
                "memories": [
                    {"type": "semantic", "content": "TEST_REPLACE single replacement memory", "tags": ["TEST"]},
                ],
            },
            "mode": "replace",
        }
        r = requests.post(f"{API}/memory/import", headers=H(token), json=payload, timeout=20)
        assert r.status_code == 200, r.text
        assert r.json()["imported"]["memories"] == 1

        after = requests.get(f"{API}/memories", headers=H(token), timeout=15).json()
        contents = [m["content"] for m in after]
        assert "TEST_REPLACE single replacement memory" in contents
        assert "TEST_REPLACE old memory anchor" not in contents
        # Replace mode should leave exactly the imported memories
        assert len(after) == 1

    def test_import_custom_emotions_and_palettes(self, fresh_user):
        token = fresh_user["token"]
        payload = {
            "data": {
                "magic": "BLUE_MEMORY",
                "version": 1,
                "memories": [],
                "emotion_settings": {
                    "palettes": {
                        "triste": {"primary": "#112233", "secondary": "#445566"},
                    },
                    "keywords": {
                        "feliz": ["jubilo", "eufori"],
                    },
                    "custom_emotions": [
                        {
                            "id": "melancolia_test",
                            "label": "Melancolía",
                            "primary": "#7766AA",
                            "secondary": "#332244",
                            "keywords": ["melancolic", "nostalg"],
                        }
                    ],
                },
            },
            "mode": "merge",
        }
        r = requests.post(f"{API}/memory/import", headers=H(token), json=payload, timeout=20)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["imported"]["custom_emotions"] == 1
        assert body["imported"]["settings"] is True

        # Verify via export round-trip
        exp = requests.get(f"{API}/memory/export", headers=H(token), timeout=15).json()
        es = exp["emotion_settings"]
        # palette persisted
        assert es["palettes"].get("triste", {}).get("primary", "").lower() == "#112233"
        # keywords persisted
        assert "jubilo" in (es["keywords"].get("feliz") or [])
        # custom emotion present
        ids = [c.get("id") for c in (es["custom_emotions"] or [])]
        assert "melancolia_test" in ids

    def test_cross_account_isolation_export_import(self, gerardo, fresh_user):
        """Export from gerardo, import as fresh_user — fresh_user should only see imported items,
        and gerardo's memories shouldn't be visible to fresh_user beyond what was imported."""
        g_token = gerardo["token"]
        f_token = fresh_user["token"]

        # Seed a unique memory in gerardo
        marker = f"TEST_ISOLATION marker {uuid.uuid4().hex[:8]}"
        s = requests.post(f"{API}/memories", headers=H(g_token),
                          json={"type": "semantic", "content": marker, "tags": ["TEST"]}, timeout=15)
        assert s.status_code == 200

        # fresh_user CANNOT see gerardo's memories before import
        before = requests.get(f"{API}/memories", headers=H(f_token), timeout=15).json()
        assert marker not in [m["content"] for m in before]

        # Export from gerardo
        exp = requests.get(f"{API}/memory/export", headers=H(g_token), timeout=30).json()
        assert exp["magic"] == "BLUE_MEMORY"
        # Import as fresh user (merge)
        r = requests.post(f"{API}/memory/import", headers=H(f_token),
                          json={"data": exp, "mode": "merge"}, timeout=30)
        assert r.status_code == 200, r.text

        # Now fresh_user should have the marker
        after = requests.get(f"{API}/memories", headers=H(f_token), timeout=15).json()
        assert marker in [m["content"] for m in after]

        # cleanup gerardo's marker
        for m in requests.get(f"{API}/memories", headers=H(g_token), timeout=15).json():
            if m["content"] == marker:
                requests.delete(f"{API}/memories/{m['id']}", headers=H(g_token), timeout=15)


# ----------------- Routines / Schedules learning -----------------
class TestRoutinesLearning:
    def test_routine_message_creates_memory(self, gerardo):
        """The system prompt says when user mentions a temporal pattern,
        the assistant should emit [REMEMBER: ... tags ['rutina','horario']].
        We verify by counting memories with those tags before/after a clear routine message."""
        token = gerardo["token"]
        # Snapshot existing routine memories
        mems_before = requests.get(f"{API}/memories", headers=H(token), timeout=15).json()
        routine_before = sum(
            1 for m in mems_before
            if any(t.lower() in ("rutina", "horario") for t in (m.get("tags") or []))
        )

        # Send a strong routine message
        msg = f"Entreno todos los días a las 7 am en el gimnasio, sin falta. ID:{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{API}/chat", headers=H(token),
                          json={"message": msg}, timeout=180)
        assert r.status_code == 200, r.text
        # Give DB a beat
        import time as _t
        _t.sleep(1.5)

        mems_after = requests.get(f"{API}/memories", headers=H(token), timeout=15).json()
        routine_after = sum(
            1 for m in mems_after
            if any(t.lower() in ("rutina", "horario") for t in (m.get("tags") or []))
        )
        # We expect at least one new routine-tagged memory. If the LLM tags differently,
        # at least one memory should reference 7 am / entreno content.
        gained_routine_tag = routine_after > routine_before
        gained_any_temporal_mem = any(
            ("7" in (m.get("content") or "")) and ("entren" in (m.get("content") or "").lower())
            for m in mems_after if m not in mems_before
        )
        assert gained_routine_tag or gained_any_temporal_mem, (
            f"No routine memory captured. before={routine_before} after={routine_after}. "
            f"recent mems: {[m for m in mems_after if m not in mems_before][:5]}"
        )

    def test_system_prompt_references_routines(self):
        """Static check: server.py builds a prompt containing 'RUTINAS Y HORARIOS'."""
        with open("/app/backend/server.py", "r", encoding="utf-8") as f:
            src = f.read()
        assert "RUTINAS Y HORARIOS" in src, "System prompt missing RUTINAS Y HORARIOS section"


# ----------------- Tavily Web Search -----------------
class TestTavilySearch:
    def test_search_trigger_returns_sources(self, gerardo):
        token = gerardo["token"]
        r = requests.post(f"{API}/chat", headers=H(token),
                          json={"message": "Busca en internet noticias de hoy en Chile"}, timeout=180)
        assert r.status_code == 200, r.text
        j = r.json()
        am = j["assistant_message"]
        sources = am.get("search_sources")
        assert sources is not None, f"search_sources missing. assistant_message keys={list(am.keys())}"
        assert isinstance(sources, list) and len(sources) >= 1, f"empty search_sources: {sources}"
        for s in sources:
            assert "title" in s and "url" in s
            assert s["url"].startswith("http"), f"bad url: {s['url']}"
        assert am.get("search_query"), "search_query missing"

    def test_no_search_for_plain_message(self, gerardo):
        token = gerardo["token"]
        r = requests.post(f"{API}/chat", headers=H(token),
                          json={"message": "Hola, ¿cómo estás hoy?"}, timeout=180)
        assert r.status_code == 200, r.text
        am = r.json()["assistant_message"]
        # search_sources should be absent OR None — must NOT be a populated list
        assert not am.get("search_sources"), f"unexpected search_sources on plain msg: {am.get('search_sources')}"
