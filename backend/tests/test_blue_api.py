"""Blue API end-to-end backend tests."""
import os
import time
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "https://emotional-ai-37.preview.emergentagent.com").rstrip("/")
API = f"{BASE}/api"

ADMIN_EMAIL = "admin@blue.ai"
ADMIN_PASS = "BlueAdmin2026!"
USER_EMAIL = "gerardo@blue.ai"
USER_PASS = "GerardoTest2026!"


def _login(email, password):
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": password}, timeout=30)
    assert r.status_code == 200, f"login {email} -> {r.status_code} {r.text}"
    return r.json()


@pytest.fixture(scope="session")
def admin():
    return _login(ADMIN_EMAIL, ADMIN_PASS)


@pytest.fixture(scope="session")
def gerardo():
    # Ensure user exists
    r = requests.post(f"{API}/auth/login", json={"email": USER_EMAIL, "password": USER_PASS}, timeout=30)
    if r.status_code != 200:
        requests.post(f"{API}/auth/register", json={"email": USER_EMAIL, "password": USER_PASS, "name": "Gerardo"}, timeout=30)
    return _login(USER_EMAIL, USER_PASS)


def H(token):
    return {"Authorization": f"Bearer {token}"}


# ---------- Health & Auth ----------
def test_health():
    r = requests.get(f"{API}/", timeout=10)
    assert r.status_code == 200
    assert r.json()["status"] == "alive"


def test_register_new_user():
    email = f"test_{uuid.uuid4().hex[:8]}@blue.ai"
    r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Pass1234!", "name": "T"}, timeout=30)
    assert r.status_code == 200
    j = r.json()
    assert "token" in j and j["user"]["email"] == email.lower() and j["user"]["role"] == "user"


def test_register_duplicate():
    r = requests.post(f"{API}/auth/register", json={"email": ADMIN_EMAIL, "password": "x", "name": "x"}, timeout=30)
    assert r.status_code == 400


def test_login_admin_role(admin):
    assert admin["user"]["role"] == "admin"
    assert admin["user"]["email"] == ADMIN_EMAIL


def test_login_invalid():
    r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"}, timeout=30)
    assert r.status_code == 401


def test_me(gerardo):
    r = requests.get(f"{API}/auth/me", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    assert r.json()["email"] == USER_EMAIL


def test_me_no_token():
    r = requests.get(f"{API}/auth/me", timeout=10)
    assert r.status_code in (401, 403)


def test_update_identity(gerardo):
    r = requests.put(f"{API}/auth/identity", headers=H(gerardo["token"]), json={"blue_name": "Nova"}, timeout=15)
    assert r.status_code == 200 and r.json()["blue_name"] == "Nova"
    me = requests.get(f"{API}/auth/me", headers=H(gerardo["token"]), timeout=15).json()
    assert me["blue_name"] == "Nova"
    # restore
    requests.put(f"{API}/auth/identity", headers=H(gerardo["token"]), json={"blue_name": "Blue"}, timeout=15)


# ---------- Chat & Emotions ----------
@pytest.fixture(scope="session")
def chat_state(gerardo):
    return {"conv_id": None, "user_msg_id": None}


def test_chat_creates_conversation_triste(gerardo, chat_state):
    r = requests.post(f"{API}/chat", headers=H(gerardo["token"]),
                      json={"message": "Estoy muy triste hoy"}, timeout=120)
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["emotion"] == "triste"
    assert j["conversation_id"]
    assert j["assistant_message"]["content"]
    chat_state["conv_id"] = j["conversation_id"]
    chat_state["user_msg_id"] = j["user_message"]["id"]


def test_chat_emotion_tecnica(gerardo, chat_state):
    r = requests.post(f"{API}/chat", headers=H(gerardo["token"]),
                      json={"conversation_id": chat_state["conv_id"], "message": "Necesito ayuda con código Python"}, timeout=120)
    assert r.status_code == 200
    assert r.json()["emotion"] == "tecnica"


def test_chat_emotion_neutral(gerardo):
    r = requests.post(f"{API}/chat", headers=H(gerardo["token"]),
                      json={"message": "Hola me llamo Gerardo"}, timeout=120)
    assert r.status_code == 200
    assert r.json()["emotion"] in ("neutral", "feliz")


def test_list_conversations(gerardo, chat_state):
    r = requests.get(f"{API}/conversations", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    ids = [c["id"] for c in r.json()]
    assert chat_state["conv_id"] in ids


def test_list_messages(gerardo, chat_state):
    r = requests.get(f"{API}/conversations/{chat_state['conv_id']}/messages", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    msgs = r.json()
    assert len(msgs) >= 2
    assert msgs[0]["role"] == "user"


def test_edit_message(gerardo, chat_state):
    r = requests.put(f"{API}/messages/{chat_state['user_msg_id']}", headers=H(gerardo["token"]),
                     json={"content": "Editado"}, timeout=15)
    assert r.status_code == 200


def test_delete_message_and_conversation(gerardo, chat_state):
    # Create a throwaway message and delete
    r = requests.post(f"{API}/chat", headers=H(gerardo["token"]),
                      json={"message": "mensaje a borrar"}, timeout=120)
    cid = r.json()["conversation_id"]
    mid = r.json()["user_message"]["id"]
    rd = requests.delete(f"{API}/messages/{mid}", headers=H(gerardo["token"]), timeout=15)
    assert rd.status_code == 200
    rc = requests.delete(f"{API}/conversations/{cid}", headers=H(gerardo["token"]), timeout=15)
    assert rc.status_code == 200
    # verify gone
    rl = requests.get(f"{API}/conversations", headers=H(gerardo["token"]), timeout=15)
    assert cid not in [c["id"] for c in rl.json()]


# ---------- Memories ----------
@pytest.fixture(scope="session")
def memory_id(gerardo):
    r = requests.post(f"{API}/memories", headers=H(gerardo["token"]),
                      json={"type": "semantic", "content": "TEST le gusta la guitarra", "tags": ["TEST", "musica"]}, timeout=15)
    assert r.status_code == 200
    return r.json()["id"]


def test_list_memories(gerardo, memory_id):
    r = requests.get(f"{API}/memories", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    assert memory_id in [m["id"] for m in r.json()]


def test_delete_memory(gerardo, memory_id):
    r = requests.delete(f"{API}/memories/{memory_id}", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    r2 = requests.delete(f"{API}/memories/{memory_id}", headers=H(gerardo["token"]), timeout=15)
    assert r2.status_code == 404


# ---------- Analytics ----------
def test_analytics(gerardo):
    r = requests.get(f"{API}/analytics/emotions", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 200
    j = r.json()
    assert isinstance(j["counts"], dict) and "triste" in j["counts"]
    assert isinstance(j["timeline"], list)
    assert isinstance(j["recommendations"], list) and len(j["recommendations"]) > 0


# ---------- Admin ----------
def test_admin_users(admin):
    r = requests.get(f"{API}/admin/users", headers=H(admin["token"]), timeout=15)
    assert r.status_code == 200
    assert any(u["email"] == ADMIN_EMAIL for u in r.json())


def test_admin_stats(admin):
    r = requests.get(f"{API}/admin/stats", headers=H(admin["token"]), timeout=15)
    assert r.status_code == 200
    j = r.json()
    for k in ("users", "conversations", "messages", "memories"):
        assert k in j and isinstance(j[k], int)


def test_admin_forbidden_for_user(gerardo):
    r = requests.get(f"{API}/admin/users", headers=H(gerardo["token"]), timeout=15)
    assert r.status_code == 403
    r2 = requests.get(f"{API}/admin/stats", headers=H(gerardo["token"]), timeout=15)
    assert r2.status_code == 403


def test_admin_toggle_active(admin, gerardo):
    uid = gerardo["user"]["id"]
    r = requests.put(f"{API}/admin/users/{uid}/active?active=false", headers=H(admin["token"]), timeout=15)
    assert r.status_code == 200
    # Now user token should fail
    rme = requests.get(f"{API}/auth/me", headers=H(gerardo["token"]), timeout=15)
    assert rme.status_code == 401
    # Login should also fail with 403
    rl = requests.post(f"{API}/auth/login", json={"email": USER_EMAIL, "password": USER_PASS}, timeout=15)
    assert rl.status_code == 403
    # Reactivate
    r2 = requests.put(f"{API}/admin/users/{uid}/active?active=true", headers=H(admin["token"]), timeout=15)
    assert r2.status_code == 200


# ---------- Multi-user isolation ----------
def test_user_isolation(admin, gerardo):
    # Admin creates conv
    rc = requests.post(f"{API}/chat", headers=H(admin["token"]),
                       json={"message": "Hola admin secreto"}, timeout=120)
    admin_cid = rc.json()["conversation_id"]
    # Gerardo cannot list it
    rl = requests.get(f"{API}/conversations", headers=H(gerardo["token"]), timeout=15)
    assert admin_cid not in [c["id"] for c in rl.json()]
    # Gerardo cannot read messages of admin conv
    rm = requests.get(f"{API}/conversations/{admin_cid}/messages", headers=H(gerardo["token"]), timeout=15)
    assert rm.status_code == 200 and rm.json() == []
    # Gerardo cannot delete admin conv
    rd = requests.delete(f"{API}/conversations/{admin_cid}", headers=H(gerardo["token"]), timeout=15)
    assert rd.status_code == 404
    # cleanup
    requests.delete(f"{API}/conversations/{admin_cid}", headers=H(admin["token"]), timeout=15)
