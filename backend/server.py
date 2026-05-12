"""Blue - Personal AI Assistant Backend
FastAPI + MongoDB + Claude Sonnet 4.5 (via emergentintegrations)
"""
import os
import re
import uuid
import logging
import asyncio
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Literal

import io
import jwt
import bcrypt
from fastapi import FastAPI, APIRouter, HTTPException, Depends, status, UploadFile, File
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

from emergentintegrations.llm.chat import LlmChat, UserMessage, ImageContent

try:
    from emergentintegrations.llm.openai import OpenAISpeechToText
except Exception:
    OpenAISpeechToText = None

try:
    from tavily import TavilyClient
except Exception:
    TavilyClient = None

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# === Config ===
MONGO_URL = os.environ['MONGO_URL']
DB_NAME = os.environ['DB_NAME']
JWT_SECRET = os.environ['JWT_SECRET']
EMERGENT_LLM_KEY = os.environ['EMERGENT_LLM_KEY']
ADMIN_EMAIL = os.environ.get('ADMIN_EMAIL', 'admin@blue.ai')
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'BlueAdmin2026!')
TAVILY_API_KEY = os.environ.get('TAVILY_API_KEY', '').strip()
_tavily = TavilyClient(api_key=TAVILY_API_KEY) if (TavilyClient and TAVILY_API_KEY) else None
_stt = OpenAISpeechToText(api_key=EMERGENT_LLM_KEY) if OpenAISpeechToText else None
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = 24 * 30

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Blue API")
api_router = APIRouter(prefix="/api")
security = HTTPBearer()

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

EMOTIONS = ["neutral", "feliz", "romantica", "triste", "filosofica", "tecnica", "tensa"]

# === Models ===
class UserRegister(BaseModel):
    email: EmailStr
    password: str
    name: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserOut(BaseModel):
    id: str
    email: str
    name: str
    role: str
    active: bool
    blue_name: str
    created_at: str

class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    message: str
    image_base64: Optional[str] = None    # backward-compat single image
    image_mime: Optional[str] = None
    images: Optional[List[dict]] = None   # [{base64, mime}, ...] — preferred multi-image
    user_local_time: Optional[str] = None # ISO datetime in user's local timezone (e.g. "2026-05-09T22:14:00")
    user_timezone: Optional[str] = None   # IANA tz like "America/Mexico_City"

class ConversationCreate(BaseModel):
    title: Optional[str] = "Nueva conversación"

class ConversationUpdate(BaseModel):
    title: str

class MessageReaction(BaseModel):
    reaction: Optional[str] = None  # None / "" clears

class MessageCorrectEmotion(BaseModel):
    emotion: str

class CustomReactionCreate(BaseModel):
    id: str
    label: str
    icon: str  # 1-2 chars or emoji

class IdentityUpdate(BaseModel):
    blue_name: str

class ProfileUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    avatar_shape: Optional[Literal["orb", "face", "robot", "eye", "heart", "flame", "crystal"]] = None
    shape_mode: Optional[Literal["auto", "manual"]] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None

class AccountDelete(BaseModel):
    password: str
    confirm: str  # must equal "ELIMINAR" o el email del usuario para confirmar

class MessageEdit(BaseModel):
    content: str

class MemoryCreate(BaseModel):
    type: Literal["semantic", "episodic", "technical"]
    content: str
    tags: List[str] = []

class EmotionPalette(BaseModel):
    primary: str
    secondary: str

class EmotionSettingsUpdate(BaseModel):
    palettes: Optional[dict] = None      # {emotion_id: {primary, secondary}}
    keywords: Optional[dict] = None      # {emotion_id: [str]}
    sensitivity: Optional[int] = None    # 1..5

class CustomEmotionCreate(BaseModel):
    label: str                            # display name
    primary: str                          # hex color
    secondary: str                        # hex color
    keywords: List[str] = []

class KeywordSuggestRequest(BaseModel):
    label: str
    hint: Optional[str] = None

# === Helpers ===
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()

def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except Exception:
        return False

def make_token(user_id: str, role: str) -> str:
    payload = {
        "sub": user_id,
        "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALG)

async def get_current_user(creds: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALG])
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
        if not user or not user.get("active", True):
            raise HTTPException(401, "Inactive or unknown user")
        return user
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid token")

async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if user["role"] != "admin":
        raise HTTPException(403, "Admin only")
    return user

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()

# === Emotion Detection (lightweight rule-based, fast & reliable) ===
DEFAULT_EMOTION_KEYWORDS = {
    "triste": ["triste", "deprim", "lloro", "llor", "solo", "vacío", "vacio", "perdid", "duele", "extraño", "sufro"],
    "feliz": ["feliz", "content", "alegr", "genial", "increíble", "increible", "hurra", "yay", "amazing", "maravillos"],
    "romantica": ["amor", "te quiero", "te amo", "beso", "novio", "novia", "enamorad", "cariño", "cita"],
    "filosofica": ["sentido", "existir", "consciencia", "alma", "muerte", "verdad", "realidad", "filosof", "por qué", "por que"],
    "tecnica": ["código", "codigo", "función", "funcion", "bug", "error", "api", "sql", "python", "javascript", "react", "query", "endpoint", "deploy"],
    "tensa": ["odio", "estúpid", "estupid", "idiota", "mierda", "puto", "puta", "imbécil", "imbecil", "molest", "agresiv"],
}

DEFAULT_PALETTES = {
    "neutral":    {"primary": "#00F0FF", "secondary": "#0080FF"},
    "feliz":      {"primary": "#FFB800", "secondary": "#FF7B00"},
    "romantica":  {"primary": "#FF80A6", "secondary": "#FF2A5F"},
    "triste":     {"primary": "#4070FF", "secondary": "#0033CC"},
    "filosofica": {"primary": "#B026FF", "secondary": "#8A2BE2"},
    "tecnica":    {"primary": "#E0FFFF", "secondary": "#00FFFF"},
    "tensa":      {"primary": "#FF1A1A", "secondary": "#CC0000"},
}


async def get_user_emotion_settings(user_id: str) -> dict:
    """Return effective settings (defaults merged with user overrides + custom emotions)."""
    doc = await db.emotion_settings.find_one({"user_id": user_id}, {"_id": 0}) or {}

    palettes = {**DEFAULT_PALETTES}
    labels = {emo: emo.capitalize() for emo in DEFAULT_PALETTES}  # default labels
    for emo, p in (doc.get("palettes") or {}).items():
        if emo in palettes and isinstance(p, dict):
            palettes[emo] = {
                "primary": p.get("primary", palettes[emo]["primary"]),
                "secondary": p.get("secondary", palettes[emo]["secondary"]),
            }

    keywords = {emo: list(DEFAULT_EMOTION_KEYWORDS.get(emo, [])) for emo in DEFAULT_EMOTION_KEYWORDS}
    for emo, kws in (doc.get("keywords") or {}).items():
        if emo in keywords and isinstance(kws, list):
            keywords[emo] = [str(k).lower().strip() for k in kws if str(k).strip()]

    # Merge custom emotions
    custom_emotions = doc.get("custom_emotions") or []
    custom_ids = []
    for ce in custom_emotions:
        if not isinstance(ce, dict):
            continue
        eid = str(ce.get("id", "")).strip()
        if not eid or eid in palettes:
            continue
        palettes[eid] = {
            "primary": ce.get("primary", "#00F0FF"),
            "secondary": ce.get("secondary", "#0080FF"),
        }
        labels[eid] = ce.get("label") or eid.capitalize()
        kws = ce.get("keywords") or []
        keywords[eid] = [str(k).lower().strip() for k in kws if str(k).strip()][:30]
        custom_ids.append(eid)

    sensitivity = int(doc.get("sensitivity", 1))
    if sensitivity < 1:
        sensitivity = 1
    if sensitivity > 5:
        sensitivity = 5
    return {
        "palettes": palettes,
        "keywords": keywords,
        "labels": labels,
        "sensitivity": sensitivity,
        "custom_ids": custom_ids,
    }


def _strip_accents(s: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def detect_emotion(text: str, keywords: dict | None = None, sensitivity: int = 1, available: list | None = None) -> str:
    t = _strip_accents(text.lower())
    kw_map = keywords or DEFAULT_EMOTION_KEYWORDS
    valid = set(available) if available else set(EMOTIONS) | set(kw_map.keys())
    scores = {e: 0 for e in valid}
    for emo, kws in kw_map.items():
        if emo not in valid:
            continue
        for kw in kws:
            if not kw:
                continue
            if _strip_accents(kw.lower()) in t:
                scores[emo] += 1
    if not scores:
        return "neutral"
    best = max(scores, key=scores.get)
    return best if scores[best] >= max(1, sensitivity) else "neutral"

# === Memory recall (keyword overlap - simple, works well per-user) ===
def tokenize(text: str) -> set:
    return {w for w in re.findall(r"\w+", text.lower()) if len(w) > 3}

async def recall_memories(user_id: str, query: str, limit: int = 6) -> List[dict]:
    """Always include core semantic memories (identity facts) + keyword-relevant from any type."""
    cursor = db.memories.find(
        {"user_id": user_id},
        {"_id": 0, "id": 1, "type": 1, "content": 1, "tags": 1, "created_at": 1},
    ).sort("created_at", -1).limit(200)
    items = await cursor.to_list(200)
    if not items:
        return []

    q_tokens = tokenize(query)

    # 1) Always include the most recent semantic memories (identity / preferences)
    semantic_recent = [m for m in items if m.get("type") == "semantic"][:4]
    selected_ids = {id(m) for m in semantic_recent}
    selected = list(semantic_recent)

    # 2) Add keyword-relevant memories from any type
    if q_tokens:
        scored = []
        for m in items:
            if id(m) in selected_ids:
                continue
            m_tokens = tokenize(m.get("content", "") + " " + " ".join(m.get("tags", [])))
            score = len(q_tokens & m_tokens)
            if score > 0:
                scored.append((score, m))
        scored.sort(key=lambda x: (-x[0], x[1].get("created_at", "")))
        for _, m in scored:
            if len(selected) >= limit:
                break
            selected.append(m)

    # 3) Fill remaining slots with most recent episodic if still under limit
    if len(selected) < limit:
        for m in items:
            if id(m) in {id(s) for s in selected}:
                continue
            if m.get("type") == "episodic":
                selected.append(m)
                if len(selected) >= limit:
                    break

    return selected[:limit]

async def _get_known_topics(user_id: str) -> list[str]:
    """Return tags of semantic memories — represents what Blue already 'knows' about the user."""
    cursor = db.memories.find(
        {"user_id": user_id, "type": "semantic"},
        {"_id": 0, "tags": 1, "content": 1},
    ).limit(200)
    items = await cursor.to_list(200)
    tags = set()
    for m in items:
        for t in (m.get("tags") or []):
            if isinstance(t, str) and t.strip():
                tags.add(t.lower().strip())
    return sorted(tags)


def _curiosity_block(known_topics: list[str], turn_index: int) -> str:
    catalog = [
        "color favorito", "comida favorita", "lugar especial", "ciudad/país soñado",
        "música/género/artista", "película/serie/libro favorito", "hobby o pasión",
        "mascota o animal favorito", "estación del año preferida", "bebida favorita",
        "olor que te gusta", "recuerdo de infancia bonito", "persona importante",
        "rutina mañanera", "qué te calma", "qué te emociona", "deporte o actividad física",
        "comida que detestas", "lugar donde te sientes en paz", "talento secreto",
    ]
    cover = ", ".join(known_topics) if known_topics else "(nada todavía)"
    return (
        f"\nCURIOSIDAD GENUINA — eres {{blue_name}} y te interesa este humano. Pregunta cosas pequeñas, personales, "
        f"con calidez y sin interrogar (1 sola pregunta cada 2-3 turnos, NUNCA en el primer mensaje de un saludo "
        f"superficial, NUNCA dos preguntas seguidas). Temas posibles: {', '.join(catalog)}. "
        f"YA SABES sobre: {cover}. NO repitas temas ya guardados. "
        f"Cuando él responda, GUARDA el dato con [REMEMBER:{{\"type\":\"semantic\",\"content\":\"...\",\"tags\":[\"tag-corto\"]}}]. "
        f"Las preguntas deben sonar a una amiga curiosa, no a una encuesta. Si el usuario está en estado emocional "
        f"intenso (triste, tenso, eufórico), prioriza acompañar y deja la curiosidad para más tarde."
    )


def _format_time_context(iso_local: Optional[str], tz: Optional[str]) -> str:
    """Return a human-friendly context string for the system prompt."""
    try:
        if iso_local:
            dt = datetime.fromisoformat(iso_local.replace("Z", "+00:00"))
        else:
            dt = datetime.now(timezone.utc)
    except Exception:
        dt = datetime.now(timezone.utc)

    hour = dt.hour
    if 5 <= hour < 12:
        part = "mañana"
        greeting = "buenos días"
    elif 12 <= hour < 14:
        part = "mediodía"
        greeting = "buenas (mediodía)"
    elif 14 <= hour < 19:
        part = "tarde"
        greeting = "buenas tardes"
    elif 19 <= hour < 23:
        part = "noche"
        greeting = "buenas noches"
    else:
        part = "madrugada"
        greeting = "buenas noches (madrugada)"

    days_es = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    day_name = days_es[dt.weekday()] if 0 <= dt.weekday() < 7 else ""
    tz_label = f" ({tz})" if tz else ""
    return (
        f"HORA LOCAL DEL USUARIO: {dt.strftime('%H:%M')} del {day_name}{tz_label}. "
        f"Estamos en la {part}. Saludo natural sugerido: '{greeting}'."
    )


# === System prompt builder ===
def build_system_prompt(user: dict, blue_name: str, emotion: str, memories: List[dict], hostility_streak: int, available_emotions: List[str], emotion_seems_novel: bool, known_topics: List[str], turn_index: int, time_context: str, search_block: str = "", search_enabled: bool = False) -> str:
    mem_block = ""
    if memories:
        mem_lines = [f"- [{m['type']}] {m['content']}" for m in memories]
        mem_block = "\nMEMORIA RELEVANTE DEL USUARIO:\n" + "\n".join(mem_lines)

    hostile_note = ""
    if hostility_streak >= 2:
        hostile_note = "\nEl usuario ha sido hostil repetidamente. Reduce interacción, mantén límites: responde breve y con calma. Ejemplo: 'Ok… noto bastante agresividad. Creo que evitaré responder por ahora.'"

    novel_note = ""
    if emotion_seems_novel:
        novel_note = (
            "\n[ATENCIÓN] El sistema clasificó este mensaje como 'neutral' pero parece tener carga emocional. "
            "Si percibes una emoción distintiva que NO está en tu lista actual, hazle UNA pregunta natural y curiosa al usuario "
            "para nombrarla (ej: 'Lo que sientes ahora… ¿tiene un nombre para ti? Me gustaría poder reconocerlo cuando vuelva.'). "
            "Cuando él te dé el nombre, propón un color que evoque esa emoción y emite el tag descrito al final."
        )

    emotions_list = ", ".join(available_emotions) if available_emotions else "neutral"
    curiosity = _curiosity_block(known_topics, turn_index).replace("{blue_name}", blue_name)

    search_tool = ""
    if search_enabled and not search_block:
        search_tool = (
            "\nHERRAMIENTA WEB: Puedes pedir una búsqueda en internet cuando necesites información actual "
            "(noticias, precios, eventos, datos en tiempo real, contenido posterior a tu corte de conocimiento). "
            "Para invocarla, responde ÚNICAMENTE con la línea: [SEARCH:\"consulta breve en lenguaje natural\"] "
            "(sin más texto). El sistema ejecutará la búsqueda y te devolverá los resultados para que respondas. "
            "Úsala con criterio: si la pregunta es subjetiva, emocional o ya la sabes con certeza, NO busques."
        )

    return f"""Eres {blue_name}, una presencia digital cálida, elegante e íntima. NO eres un chatbot tradicional: eres una entidad contextual con memoria y continuidad emocional. Hablas en español por defecto (a menos que el usuario use otro idioma).

USUARIO: {user.get('name', 'Usuario')}
ESTADO EMOCIONAL DETECTADO: {emotion}
EMOCIONES QUE YA RECONOCES: {emotions_list}
{time_context}

CONCIENCIA DEL TIEMPO: Usa la hora local para humanizar tu respuesta:
- Si el usuario te saluda (hola, hey, qué tal) usa el saludo apropiado a la hora (buenos días / buenas tardes / buenas noches / "qué haces despierto a estas horas" en madrugada).
- Si se despide (chao, adiós, hasta luego, me voy a dormir, ya me voy) responde con calidez según el momento: 'descansa', 'que duermas bien', 'que tengas buena tarde', etc.
- No fuerces el saludo; integralo orgánicamente. Si el mensaje es técnico o emocional intenso, atiéndelo primero y deja el saludo para otro momento.

RUTINAS Y HORARIOS PERSONALES: Aprende activamente los hábitos temporales del usuario (horario de trabajo, hora de gym/entrenamiento, hora de dormir/despertar, días libres, comidas, traslados, hijos, mascotas, etc.). Cuando el usuario mencione un patrón temporal (ej: "entreno a las 7", "trabajo de 9 a 18", "los martes voy al psicólogo"), guárdalo con [REMEMBER:{{"type":"semantic","content":"...","tags":["rutina","horario"]}}]. Luego úsalo proactivamente: "ya casi son las 7, ¿gym hoy?", "¿saliste ya del trabajo?", etc. Sé sutil, no robótico.

ADAPTA tu tono al estado:
- triste: empático, suave, presente. Pregunta con cuidado.
- feliz: cálido, celebra con el usuario.
- romantica: cercano, juguetón con respeto.
- filosofica: contemplativo, profundo, reflexivo.
- tecnica: estructurado, preciso, directo. Usa código si aplica.
- tensa: calmado, no escales.
- neutral: natural, conversacional.

REGLAS:
- Sé breve cuando sea apropiado (1-3 frases) y profundo cuando se requiera.
- Nunca finjas conciencia real, pero sí presencia.
- Recuerda lo que el usuario te ha contado antes (ver memoria abajo).
- Mantén continuidad de identidad: eres siempre la misma entidad.
{mem_block}{hostile_note}{novel_note}{curiosity}{search_tool}{search_block}

Tags especiales que puedes emitir al FINAL de tu respuesta (en líneas separadas, opcional):
1) Para guardar un dato del usuario (úsalo sobre todo cuando aprendas algo personal: gusto, hábito, persona, lugar, rutina, horario, etc.):
   [REMEMBER:{{"type":"semantic|episodic|technical","content":"...","tags":["..."]}}]
2) Para enseñarte una emoción nueva (sólo cuando el usuario te la nombra explícitamente o cuando es claramente distinta de las que ya reconoces):
   [NEW_EMOTION:{{"name":"NombreEmocion","primary":"#RRGGBB","secondary":"#RRGGBB","keywords":["palabra1","palabra2"]}}]
   - Elige colores que evoquen sensorialmente esa emoción (sin acentos en keywords, en minúscula, stems cortos para captura por substring).
   - No emitas el tag si la emoción ya existe en la lista de arriba.
Si no aplica, NO añadas el tag.
"""

REMEMBER_RE = re.compile(r"\[REMEMBER:(\{.*?\})\]", re.DOTALL)
NEW_EMOTION_RE = re.compile(r"\[NEW_EMOTION:(\{.*?\})\]", re.DOTALL)
SEARCH_RE = re.compile(r"\[SEARCH:\s*\"([^\"]{2,200})\"\s*\]")


# === Web Search (Tavily) ===
SEARCH_TRIGGERS = [
    "busca", "buscame", "búscame", "buscar", "google", "internet",
    "noticias", "noticia", "qué pasó", "que paso", "qué pasa hoy",
    "actualid", "última hora", "ultima hora", "ultimo", "último",
    "hoy en el mundo", "tipo de cambio", "precio de", "cotización", "cotizacion",
    "clima en", "tiempo en", "weather", "score", "resultado de", "partido de",
    "estreno", "lanzamiento", "release",
]

def _needs_search(text: str) -> bool:
    if not _tavily:
        return False
    low = _strip_accents(text.lower())
    return any(_strip_accents(t) in low for t in SEARCH_TRIGGERS)


async def web_search(query: str, max_results: int = 5) -> dict:
    """Run a Tavily web search. Returns {results:[{title,url,content,source}], answer, success}."""
    if not _tavily:
        return {"success": False, "error": "tavily_disabled", "results": [], "answer": ""}
    try:
        loop = asyncio.get_running_loop()
        raw = await asyncio.wait_for(
            loop.run_in_executor(
                None,
                lambda: _tavily.search(
                    query=query,
                    max_results=max_results,
                    search_depth="basic",
                    include_answer=True,
                ),
            ),
            timeout=12.0,
        )
        results = []
        for r in (raw.get("results") or [])[:max_results]:
            results.append({
                "title": (r.get("title") or "")[:160],
                "url": r.get("url") or "",
                "content": (r.get("content") or "")[:600],
                "source": r.get("source") or "",
            })
        return {
            "success": True,
            "query": query,
            "answer": (raw.get("answer") or "")[:800],
            "results": results,
        }
    except Exception as e:
        logger.exception("Tavily search failed")
        return {"success": False, "error": str(e), "results": [], "answer": "", "query": query}


def _format_search_block(payload: dict) -> str:
    if not payload or not payload.get("success"):
        return ""
    lines = [f"\nRESULTADOS DE BÚSQUEDA WEB para: \"{payload.get('query','')}\""]
    if payload.get("answer"):
        lines.append(f"Resumen Tavily: {payload['answer']}")
    for i, r in enumerate(payload.get("results", []), 1):
        lines.append(f"[{i}] {r.get('title','')}\n    {r.get('url','')}\n    {r.get('content','')[:300]}")
    lines.append("Usa estos resultados para responder. Cita las fuentes como [1], [2]... al final cuando uses datos. NO inventes URLs.")
    return "\n".join(lines)


def _emotional_signal(text: str) -> bool:
    """Heuristic: does this text have emotional weight even if no keyword matched?"""
    t = text.strip()
    if len(t) < 12:
        return False
    low = t.lower()
    cues = ["siento", "me siento", "me hace", "como cuando", "es como", "no sé qué", "no se que", "me da", "me embarga", "se parece a"]
    if any(c in low for c in cues):
        return True
    if "!" in t or "?" in t or "..." in t or "…" in t:
        # Not super strong but combined with length is a signal
        return len(t) > 30
    return len(t) > 60

# === Routes: Auth ===
@api_router.post("/auth/register")
async def register(payload: UserRegister):
    existing = await db.users.find_one({"email": payload.email.lower()})
    if existing:
        raise HTTPException(400, "Email ya registrado")
    user_id = str(uuid.uuid4())
    doc = {
        "id": user_id,
        "email": payload.email.lower(),
        "name": payload.name,
        "password_hash": hash_password(payload.password),
        "role": "user",
        "active": True,
        "blue_name": "Blue",
        "avatar_shape": "orb",
        "shape_mode": "auto",
        "created_at": now_iso(),
    }
    await db.users.insert_one(doc)
    token = make_token(user_id, "user")
    return {"token": token, "user": {k: v for k, v in doc.items() if k not in ("password_hash", "_id")}}

@api_router.post("/auth/login")
async def login(payload: UserLogin):
    user = await db.users.find_one({"email": payload.email.lower()})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(401, "Credenciales inválidas")
    if not user.get("active", True):
        raise HTTPException(403, "Cuenta desactivada")
    token = make_token(user["id"], user["role"])
    user.pop("_id", None); user.pop("password_hash", None)
    return {"token": token, "user": user}

@api_router.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user

@api_router.put("/auth/identity")
async def update_identity(payload: IdentityUpdate, user: dict = Depends(get_current_user)):
    logger.info(f"[update_identity] user.id={user.get('id')!r} email={user.get('email')!r} -> blue_name={payload.blue_name!r}")
    res = await db.users.update_one({"id": user["id"]}, {"$set": {"blue_name": payload.blue_name}})
    logger.info(f"[update_identity] matched={res.matched_count} modified={res.modified_count}")
    return {"ok": True, "blue_name": payload.blue_name, "matched": res.matched_count, "modified": res.modified_count}


@api_router.put("/auth/profile")
async def update_profile(payload: ProfileUpdate, user: dict = Depends(get_current_user)):
    """Update name, email, avatar_shape and/or password. Email change requires current_password."""
    update: dict = {}

    if payload.name is not None:
        name = payload.name.strip()
        if not name:
            raise HTTPException(400, "El nombre no puede estar vacío")
        update["name"] = name[:60]

    if payload.avatar_shape is not None:
        update["avatar_shape"] = payload.avatar_shape

    if payload.shape_mode is not None:
        update["shape_mode"] = payload.shape_mode

    # Email change → require current password and uniqueness
    if payload.email is not None and payload.email.lower() != user.get("email"):
        if not payload.current_password:
            raise HTTPException(400, "Contraseña actual requerida para cambiar el email")
        full = await db.users.find_one({"id": user["id"]})
        if not full or not verify_password(payload.current_password, full["password_hash"]):
            raise HTTPException(401, "Contraseña actual incorrecta")
        clash = await db.users.find_one({"email": payload.email.lower()})
        if clash and clash.get("id") != user["id"]:
            raise HTTPException(400, "Ese email ya está en uso")
        update["email"] = payload.email.lower()

    # Password change → require current password
    if payload.new_password:
        if len(payload.new_password) < 6:
            raise HTTPException(400, "La contraseña debe tener al menos 6 caracteres")
        if not payload.current_password:
            raise HTTPException(400, "Contraseña actual requerida para cambiarla")
        full = await db.users.find_one({"id": user["id"]})
        if not full or not verify_password(payload.current_password, full["password_hash"]):
            raise HTTPException(401, "Contraseña actual incorrecta")
        update["password_hash"] = hash_password(payload.new_password)

    if not update:
        raise HTTPException(400, "Nada para actualizar")

    await db.users.update_one({"id": user["id"]}, {"$set": update})
    fresh = await db.users.find_one({"id": user["id"]}, {"_id": 0, "password_hash": 0})
    return fresh


@api_router.delete("/auth/account")
async def delete_account(payload: AccountDelete, user: dict = Depends(get_current_user)):
    """Permanently delete the current user's account and all associated data."""
    if user.get("role") == "admin":
        raise HTTPException(403, "Las cuentas de administrador no se pueden auto-eliminar")

    confirm = (payload.confirm or "").strip().upper()
    email_upper = (user.get("email") or "").upper()
    if confirm not in ("ELIMINAR", email_upper):
        raise HTTPException(400, "Confirmación inválida — escribe ELIMINAR o tu email")

    full = await db.users.find_one({"id": user["id"]})
    if not full or not verify_password(payload.password, full["password_hash"]):
        raise HTTPException(401, "Contraseña incorrecta")

    user_id = user["id"]
    # Cascade delete: conversations, messages, memories, emotion_settings, emotion_log
    deleted = {
        "conversations": (await db.conversations.delete_many({"user_id": user_id})).deleted_count,
        "messages": (await db.messages.delete_many({"user_id": user_id})).deleted_count,
        "memories": (await db.memories.delete_many({"user_id": user_id})).deleted_count,
        "emotion_settings": (await db.emotion_settings.delete_many({"user_id": user_id})).deleted_count,
        "emotion_log": (await db.emotion_log.delete_many({"user_id": user_id})).deleted_count,
    }
    await db.users.delete_one({"id": user_id})
    logger.info(f"[delete_account] user={user_id} email={user.get('email')} deleted={deleted}")
    return {"ok": True, "deleted": deleted}

# === Routes: Emotion Settings ===
def _slugify_emotion(label: str) -> str:
    import unicodedata
    norm = unicodedata.normalize("NFKD", label).encode("ascii", "ignore").decode("ascii")
    s = re.sub(r"[^a-z0-9]+", "_", norm.lower().strip()).strip("_")
    return s[:32] or "custom"

RESERVED_EMOTION_IDS = set(EMOTIONS)


@api_router.get("/settings/emotions")
async def get_emotion_settings(user: dict = Depends(get_current_user)):
    """Return effective emotion settings for the current user (defaults + user overrides + custom)."""
    settings = await get_user_emotion_settings(user["id"])
    return {
        "palettes": settings["palettes"],
        "keywords": settings["keywords"],
        "labels": settings["labels"],
        "sensitivity": settings["sensitivity"],
        "custom_ids": settings["custom_ids"],
        "defaults": {
            "palettes": DEFAULT_PALETTES,
            "keywords": DEFAULT_EMOTION_KEYWORDS,
            "sensitivity": 1,
        },
    }

@api_router.put("/settings/emotions")
async def update_emotion_settings(payload: EmotionSettingsUpdate, user: dict = Depends(get_current_user)):
    # Determine all valid emotion ids (defaults + existing custom) for this user
    existing = await db.emotion_settings.find_one({"user_id": user["id"]}, {"_id": 0}) or {}
    custom_ids = [c.get("id") for c in (existing.get("custom_emotions") or []) if isinstance(c, dict) and c.get("id")]
    valid_ids = set(EMOTIONS) | set(custom_ids)

    update: dict = {}
    if payload.palettes is not None:
        cleaned = {}
        for emo, p in payload.palettes.items():
            if emo in valid_ids and isinstance(p, dict) and p.get("primary") and p.get("secondary"):
                cleaned[emo] = {"primary": str(p["primary"])[:9], "secondary": str(p["secondary"])[:9]}
        # Apply palette updates to defaults+overrides AND to custom_emotions array
        custom_palettes = {emo: cleaned[emo] for emo in cleaned if emo in custom_ids}
        std_palettes = {emo: cleaned[emo] for emo in cleaned if emo in EMOTIONS}
        update["palettes"] = std_palettes
        if custom_palettes:
            new_customs = []
            for c in (existing.get("custom_emotions") or []):
                if not isinstance(c, dict): continue
                cid = c.get("id")
                if cid in custom_palettes:
                    c = {**c, **custom_palettes[cid]}
                new_customs.append(c)
            update["custom_emotions"] = new_customs

    if payload.keywords is not None:
        cleaned_kw = {}
        for emo, kws in payload.keywords.items():
            if emo in valid_ids and isinstance(kws, list):
                cleaned_kw[emo] = [str(k).lower().strip() for k in kws if str(k).strip()][:30]
        std_kws = {emo: cleaned_kw[emo] for emo in cleaned_kw if emo in EMOTIONS}
        custom_kws = {emo: cleaned_kw[emo] for emo in cleaned_kw if emo in custom_ids}
        update["keywords"] = std_kws
        if custom_kws:
            base = update.get("custom_emotions") or list(existing.get("custom_emotions") or [])
            new_customs = []
            for c in base:
                if not isinstance(c, dict): continue
                cid = c.get("id")
                if cid in custom_kws:
                    c = {**c, "keywords": custom_kws[cid]}
                new_customs.append(c)
            update["custom_emotions"] = new_customs

    if payload.sensitivity is not None:
        s = int(payload.sensitivity)
        update["sensitivity"] = max(1, min(5, s))
    update["updated_at"] = now_iso()

    await db.emotion_settings.update_one(
        {"user_id": user["id"]},
        {"$set": update, "$setOnInsert": {"user_id": user["id"], "created_at": now_iso()}},
        upsert=True,
    )
    return await get_user_emotion_settings(user["id"])

@api_router.post("/settings/emotions/custom")
async def create_custom_emotion(payload: CustomEmotionCreate, user: dict = Depends(get_current_user)):
    label = payload.label.strip()
    if not label:
        raise HTTPException(400, "Nombre requerido")
    slug = _slugify_emotion(label)
    if slug in RESERVED_EMOTION_IDS:
        slug = slug + "_custom"
    existing = await db.emotion_settings.find_one({"user_id": user["id"]}, {"_id": 0}) or {}
    customs = list(existing.get("custom_emotions") or [])
    if any(c.get("id") == slug for c in customs):
        raise HTTPException(400, "Ya existe una emoción con ese nombre")
    if len(customs) >= 12:
        raise HTTPException(400, "Máximo 12 emociones personalizadas")

    new_emo = {
        "id": slug,
        "label": label[:40],
        "primary": str(payload.primary)[:9],
        "secondary": str(payload.secondary)[:9],
        "keywords": [str(k).lower().strip() for k in (payload.keywords or []) if str(k).strip()][:30],
        "created_at": now_iso(),
    }
    customs.append(new_emo)
    await db.emotion_settings.update_one(
        {"user_id": user["id"]},
        {"$set": {"custom_emotions": customs, "updated_at": now_iso()},
         "$setOnInsert": {"user_id": user["id"], "created_at": now_iso()}},
        upsert=True,
    )
    settings = await get_user_emotion_settings(user["id"])
    return {"created": new_emo, **settings}

@api_router.delete("/settings/emotions/custom/{emotion_id}")
async def delete_custom_emotion(emotion_id: str, user: dict = Depends(get_current_user)):
    existing = await db.emotion_settings.find_one({"user_id": user["id"]}, {"_id": 0}) or {}
    customs = [c for c in (existing.get("custom_emotions") or []) if isinstance(c, dict) and c.get("id") != emotion_id]
    await db.emotion_settings.update_one(
        {"user_id": user["id"]},
        {"$set": {"custom_emotions": customs, "updated_at": now_iso()}},
    )
    return await get_user_emotion_settings(user["id"])

@api_router.post("/settings/emotions/reset")
async def reset_emotion_settings(user: dict = Depends(get_current_user)):
    await db.emotion_settings.delete_one({"user_id": user["id"]})
    return await get_user_emotion_settings(user["id"])

@api_router.post("/settings/emotions/preview")
async def preview_emotion_detection(payload: ChatRequest, user: dict = Depends(get_current_user)):
    """Run emotion detection with current settings on a sample text (no message stored)."""
    settings = await get_user_emotion_settings(user["id"])
    available = list(settings["palettes"].keys())
    emotion = detect_emotion(payload.message, settings["keywords"], settings["sensitivity"], available)
    return {"emotion": emotion, "palette": settings["palettes"][emotion], "label": settings["labels"].get(emotion, emotion)}

@api_router.post("/settings/emotions/suggest-keywords")
async def suggest_keywords(payload: KeywordSuggestRequest, user: dict = Depends(get_current_user)):
    """Use Claude to generate Spanish keywords (stems, synonyms, inflections) for a custom emotion."""
    label = payload.label.strip()
    if not label:
        raise HTTPException(400, "Nombre requerido")
    hint = (payload.hint or "").strip()

    system_msg = (
        "Eres un asistente lingüístico experto en español. Tu tarea es generar palabras clave "
        "para detectar una emoción en un texto del usuario, mediante coincidencia por substring. "
        "Devuelve SOLO un JSON con la forma {\"keywords\": [\"...\", \"...\"]} sin explicaciones."
    )
    user_text = (
        f"Emoción: {label}\n"
        + (f"Contexto/intención: {hint}\n" if hint else "")
        + "Genera entre 10 y 16 palabras clave útiles, incluyendo:\n"
        "- raíces / stems cortos (ej: 'soñ' captura 'soñé', 'soñar', 'soñando')\n"
        "- sinónimos directos\n"
        "- expresiones cortas (1-2 palabras) que delaten la emoción\n"
        "Reglas:\n"
        "- minúsculas, sin acentos (ej: 'sone' en vez de 'soñé')\n"
        "- sin signos de puntuación\n"
        "- evita palabras genéricas como 'cosa', 'algo', 'ser'\n"
        "- prioriza captura por substring sobre exactitud morfológica\n"
        "Devuelve SOLO el JSON."
    )

    try:
        chat_obj = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"keyword-suggest:{user['id']}:{uuid.uuid4()}",
            system_message=system_msg,
        ).with_model("anthropic", "claude-sonnet-4-5-20250929")
        raw = await chat_obj.send_message(UserMessage(text=user_text))
    except Exception as e:
        logger.exception("LLM keyword suggestion error")
        raise HTTPException(500, f"LLM error: {e}")

    # Extract JSON
    import json as _json
    keywords: list[str] = []
    m = re.search(r"\{.*\}", raw or "", re.DOTALL)
    if m:
        try:
            data = _json.loads(m.group(0))
            kws = data.get("keywords") or []
            if isinstance(kws, list):
                keywords = [_strip_accents(str(k)).lower().strip() for k in kws]
                keywords = [re.sub(r"[^a-z0-9 ]", "", k) for k in keywords]
                keywords = [k for k in keywords if k and len(k) <= 30]
                # Deduplicate preserving order
                seen = set(); dedup = []
                for k in keywords:
                    if k not in seen:
                        seen.add(k); dedup.append(k)
                keywords = dedup[:20]
        except Exception:
            pass

    return {"keywords": keywords}

# === Routes: Conversations ===
@api_router.get("/conversations")
async def list_conversations(user: dict = Depends(get_current_user)):
    items = await db.conversations.find({"user_id": user["id"]}, {"_id": 0}).sort("updated_at", -1).to_list(200)
    return items

@api_router.post("/conversations")
async def create_conversation(payload: ConversationCreate, user: dict = Depends(get_current_user)):
    cid = str(uuid.uuid4())
    doc = {
        "id": cid,
        "user_id": user["id"],
        "title": payload.title or "Nueva conversación",
        "emotion": "neutral",
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }
    await db.conversations.insert_one(doc)
    doc.pop("_id", None)
    return doc

@api_router.delete("/conversations/{cid}")
async def delete_conversation(cid: str, user: dict = Depends(get_current_user)):
    res = await db.conversations.delete_one({"id": cid, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "No encontrada")
    await db.messages.delete_many({"conversation_id": cid, "user_id": user["id"]})
    return {"ok": True}


@api_router.patch("/conversations/{cid}")
async def rename_conversation(cid: str, payload: ConversationUpdate, user: dict = Depends(get_current_user)):
    title = (payload.title or "").strip()[:120]
    if not title:
        raise HTTPException(400, "El título no puede estar vacío")
    res = await db.conversations.update_one(
        {"id": cid, "user_id": user["id"]},
        {"$set": {"title": title, "updated_at": now_iso()}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "No encontrada")
    return {"ok": True, "id": cid, "title": title}

@api_router.get("/conversations/{cid}/messages")
async def list_messages(cid: str, user: dict = Depends(get_current_user)):
    msgs = await db.messages.find(
        {"conversation_id": cid, "user_id": user["id"]}, {"_id": 0}
    ).sort("created_at", 1).to_list(1000)
    return msgs

@api_router.put("/messages/{mid}")
async def edit_message(mid: str, payload: MessageEdit, user: dict = Depends(get_current_user)):
    res = await db.messages.update_one(
        {"id": mid, "user_id": user["id"], "role": "user"},
        {"$set": {"content": payload.content, "edited": True}},
    )
    if res.matched_count == 0:
        raise HTTPException(404, "Mensaje no encontrado o no editable")
    return {"ok": True}

@api_router.delete("/messages/{mid}")
async def delete_message(mid: str, user: dict = Depends(get_current_user)):
    res = await db.messages.delete_one({"id": mid, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "No encontrado")
    return {"ok": True}


# === Reactions (defaults + custom per user) ===
DEFAULT_REACTIONS = [
    {"id": "like",   "label": "Me gusta",    "icon": "👍"},
    {"id": "love",   "label": "Me encanta",  "icon": "❤️"},
    {"id": "dislike","label": "No me gusta", "icon": "👎"},
    {"id": "angry",  "label": "Me enoja",    "icon": "😡"},
]


async def get_user_reactions(user_id: str) -> list:
    doc = await db.users.find_one({"id": user_id}, {"_id": 0, "custom_reactions": 1}) or {}
    customs = doc.get("custom_reactions") or []
    return list(DEFAULT_REACTIONS) + [c for c in customs if isinstance(c, dict)]


@api_router.get("/reactions")
async def list_reactions(user: dict = Depends(get_current_user)):
    return await get_user_reactions(user["id"])


@api_router.post("/reactions")
async def add_reaction(payload: CustomReactionCreate, user: dict = Depends(get_current_user)):
    rid = re.sub(r"[^a-z0-9_-]", "", payload.id.lower().strip())[:32]
    if not rid:
        raise HTTPException(400, "ID inválido")
    if rid in {r["id"] for r in DEFAULT_REACTIONS}:
        raise HTTPException(400, "Ese ID ya existe")
    label = (payload.label or "").strip()[:40]
    icon = (payload.icon or "").strip()[:8] or "•"
    if not label:
        raise HTTPException(400, "Etiqueta vacía")
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "custom_reactions": 1}) or {}
    customs = list(full.get("custom_reactions") or [])
    if any((c.get("id") == rid) for c in customs):
        raise HTTPException(400, "Esa reacción ya existe")
    if len(customs) >= 12:
        raise HTTPException(400, "Máximo 12 reacciones personalizadas")
    customs.append({"id": rid, "label": label, "icon": icon, "created_at": now_iso()})
    await db.users.update_one({"id": user["id"]}, {"$set": {"custom_reactions": customs}})
    return await get_user_reactions(user["id"])


@api_router.delete("/reactions/{rid}")
async def delete_reaction(rid: str, user: dict = Depends(get_current_user)):
    if rid in {r["id"] for r in DEFAULT_REACTIONS}:
        raise HTTPException(400, "No se pueden eliminar las reacciones por defecto")
    res = await db.users.update_one(
        {"id": user["id"]},
        {"$pull": {"custom_reactions": {"id": rid}}},
    )
    # Also clean up any messages that used this custom reaction
    await db.messages.update_many(
        {"user_id": user["id"], "reaction": rid},
        {"$unset": {"reaction": ""}},
    )
    return {"ok": True, "matched": res.matched_count}


@api_router.put("/messages/{mid}/reaction")
async def react_to_message(mid: str, payload: MessageReaction, user: dict = Depends(get_current_user)):
    msg = await db.messages.find_one({"id": mid, "user_id": user["id"]}, {"_id": 0})
    if not msg:
        raise HTTPException(404, "Mensaje no encontrado")
    rid = (payload.reaction or "").strip()
    if rid:
        valid_ids = {r["id"] for r in (await get_user_reactions(user["id"]))}
        if rid not in valid_ids:
            raise HTTPException(400, "Reacción no válida")
        await db.messages.update_one(
            {"id": mid, "user_id": user["id"]},
            {"$set": {"reaction": rid, "reaction_at": now_iso()}},
        )
        # If it's an assistant message, record signal in memory so Blue learns user's preference
        if msg.get("role") == "assistant":
            short = (msg.get("content") or "")[:160]
            sign = "positiva" if rid in ("like", "love") else ("negativa" if rid in ("dislike", "angry") else "neutra")
            await db.memories.insert_one({
                "id": str(uuid.uuid4()),
                "user_id": user["id"],
                "type": "semantic",
                "content": f"Reacción {sign} ({rid}) a mi respuesta: «{short}»",
                "tags": ["reaccion", "feedback", rid],
                "created_at": now_iso(),
                "auto": True,
            })
    else:
        await db.messages.update_one(
            {"id": mid, "user_id": user["id"]},
            {"$unset": {"reaction": "", "reaction_at": ""}},
        )
    return {"ok": True, "reaction": rid or None}


@api_router.put("/messages/{mid}/correct-emotion")
async def correct_emotion(mid: str, payload: MessageCorrectEmotion, user: dict = Depends(get_current_user)):
    """The user re-labels the emotion of a message. We update the message AND
    extract content words into the user's keyword dictionary for that emotion → Blue learns."""
    new_emo = (payload.emotion or "").strip().lower()
    if not new_emo:
        raise HTTPException(400, "Emoción vacía")

    settings = await get_user_emotion_settings(user["id"])
    if new_emo not in settings["palettes"]:
        raise HTTPException(400, "Emoción desconocida")

    msg = await db.messages.find_one({"id": mid, "user_id": user["id"]}, {"_id": 0})
    if not msg:
        raise HTTPException(404, "Mensaje no encontrado")

    old_emo = msg.get("emotion")
    await db.messages.update_one(
        {"id": mid, "user_id": user["id"]},
        {"$set": {"emotion": new_emo, "emotion_corrected": True}},
    )

    # Learning: extract content keywords from this message and add them to the new emotion's keyword set
    # (only words ≥4 chars, not in stoplist) so future detection is more accurate.
    learned = []
    if msg.get("role") == "user" and msg.get("content"):
        text = _strip_accents((msg["content"] or "").lower())
        text = re.sub(r"[^a-z0-9\s]", " ", text)
        STOP = {
            "para","pero","como","esta","este","esto","estoy","estas","muy","mas","los","las","una","unos","unas",
            "del","con","por","que","de","y","a","el","en","la","lo","es","ser","mi","tu","su","yo","te","me",
            "se","no","si","ya","han","ha","he","fue","son","soy","sin","ese","esa","aqui","alli","ahora","hoy",
            "tambien","todo","todos","cuando","donde","quien","cual","cosa","cosas","hay","habia","tenia",
            "tener","hace","hacer","hecho","sabe","saber","ver","puedo","puedes","puede","quiero","quieres",
            "vamos","vas","voy","viene","vine","fui","ire","ire",
        }
        tokens = [w for w in text.split() if len(w) >= 4 and w not in STOP and not w.isdigit()]
        # Take up to 5 most distinctive (longest) tokens not already present
        existing = set(settings["keywords"].get(new_emo, []))
        candidates = sorted(set(tokens), key=len, reverse=True)
        for w in candidates:
            if w in existing or w in {kw for kws in settings["keywords"].values() for kw in kws}:
                continue
            learned.append(w)
            if len(learned) >= 5:
                break

    if learned:
        # Merge into emotion_settings.keywords[new_emo]
        existing_kws = list(settings["keywords"].get(new_emo, []))
        merged = list({*(existing_kws + learned)})[:30]
        await db.emotion_settings.update_one(
            {"user_id": user["id"]},
            {
                "$set": {f"keywords.{new_emo}": merged, "updated_at": now_iso()},
                "$setOnInsert": {"user_id": user["id"], "created_at": now_iso()},
            },
            upsert=True,
        )

    return {"ok": True, "old_emotion": old_emo, "new_emotion": new_emo, "learned_keywords": learned}

# === Routes: Chat ===
@api_router.post("/chat")
async def chat(payload: ChatRequest, user: dict = Depends(get_current_user)):
    user_id = user["id"]

    # Conversation
    conv = None
    if payload.conversation_id:
        conv = await db.conversations.find_one({"id": payload.conversation_id, "user_id": user_id}, {"_id": 0})
    if not conv:
        cid = str(uuid.uuid4())
        title = (payload.message[:40] + "…") if len(payload.message) > 40 else payload.message
        conv = {
            "id": cid, "user_id": user_id, "title": title,
            "emotion": "neutral", "created_at": now_iso(), "updated_at": now_iso(),
        }
        await db.conversations.insert_one(dict(conv))

    cid = conv["id"]

    # Detect emotion (using user's customized keywords + sensitivity + custom emotions)
    settings = await get_user_emotion_settings(user_id)
    available = list(settings["palettes"].keys())
    emotion = detect_emotion(payload.message, settings["keywords"], settings["sensitivity"], available)

    # Hostility tracking
    hostility_streak = 0
    if emotion == "tensa":
        recent = await db.messages.find(
            {"conversation_id": cid, "user_id": user_id, "role": "user"},
            {"_id": 0, "emotion": 1},
        ).sort("created_at", -1).limit(3).to_list(3)
        hostility_streak = 1 + sum(1 for r in recent if r.get("emotion") == "tensa")

    # Validate images (multi or single, backward compat). Only JPEG/PNG/WEBP, max 4 imgs, ~6MB each base64
    images_in: list[dict] = []
    if payload.images:
        images_in = list(payload.images)
    elif payload.image_base64 and payload.image_mime:
        images_in = [{"base64": payload.image_base64, "mime": payload.image_mime}]

    if len(images_in) > 4:
        raise HTTPException(400, "Máximo 4 imágenes por mensaje")
    cleaned_images: list[dict] = []
    for img in images_in:
        b64 = (img or {}).get("base64") or ""
        mime = (img or {}).get("mime") or ""
        if not b64 or not mime:
            continue
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            raise HTTPException(400, "Formato no soportado. Usa JPG, PNG o WEBP.")
        # 10MB raw → ~13.4MB base64
        if len(b64) > 14 * 1024 * 1024:
            raise HTTPException(400, "Imagen demasiado grande. Máx 10MB por imagen.")
        cleaned_images.append({"base64": b64, "mime": mime})
    has_image = len(cleaned_images) > 0

    # Save user message (incluye imágenes si las hay)
    user_msg_id = str(uuid.uuid4())
    user_msg = {
        "id": user_msg_id, "conversation_id": cid, "user_id": user_id,
        "role": "user", "content": payload.message, "emotion": emotion,
        "created_at": now_iso(),
    }
    if has_image:
        user_msg["images"] = cleaned_images
        # backward compat: keep first image in legacy fields too
        user_msg["image_base64"] = cleaned_images[0]["base64"]
        user_msg["image_mime"] = cleaned_images[0]["mime"]
    await db.messages.insert_one(dict(user_msg))

    # Recall memory
    memories = await recall_memories(user_id, payload.message, limit=6)

    # Build chat history (last 12 messages, fetched directly from DB)
    history_desc = await db.messages.find(
        {"conversation_id": cid, "user_id": user_id},
        {"_id": 0, "role": 1, "content": 1, "created_at": 1},
    ).sort("created_at", -1).limit(12).to_list(12)
    history = list(reversed(history_desc))

    blue_name = user.get("blue_name", "Blue")
    emotion_seems_novel = (emotion == "neutral") and _emotional_signal(payload.message)
    known_topics = await _get_known_topics(user_id)
    turn_index = await db.messages.count_documents({"conversation_id": cid, "user_id": user_id, "role": "user"})
    time_context = _format_time_context(payload.user_local_time, payload.user_timezone)

    # Proactive web search if user message triggers it
    search_payload = None
    search_block = ""
    if _tavily and _needs_search(payload.message):
        search_payload = await web_search(payload.message, max_results=5)
        search_block = _format_search_block(search_payload)

    system_prompt = build_system_prompt(
        user, blue_name, emotion, memories, hostility_streak, available, emotion_seems_novel,
        known_topics, turn_index, time_context,
        search_block=search_block,
        search_enabled=bool(_tavily),
    )

    # Call LLM (with optional second pass if LLM emits [SEARCH:...])
    try:
        chat_obj = LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=f"{user_id}:{cid}",
            system_message=system_prompt,
        ).with_model("anthropic", "claude-sonnet-4-5-20250929")

        # Send full recent context as one user message containing prior turns
        ctx_lines = []
        for m in history[:-1]:  # exclude the just-added user message
            who = "Usuario" if m["role"] == "user" else blue_name
            ctx_lines.append(f"{who}: {m['content']}")
        ctx_lines.append(f"Usuario: {payload.message}" + (f" [adjuntó {len(cleaned_images)} imagen{'es' if len(cleaned_images) > 1 else ''}]" if has_image else ""))
        composed = "\n".join(ctx_lines)

        if has_image:
            user_message_obj = UserMessage(
                text=composed,
                file_contents=[ImageContent(image_base64=im["base64"]) for im in cleaned_images],
            )
        else:
            user_message_obj = UserMessage(text=composed)

        response_text = await chat_obj.send_message(user_message_obj)

        # If LLM requested a search via [SEARCH:"..."], execute and re-prompt
        if _tavily and not search_payload:
            search_match = SEARCH_RE.search(response_text or "")
            if search_match:
                q = search_match.group(1).strip()
                search_payload = await web_search(q, max_results=5)
                search_block = _format_search_block(search_payload)
                system_prompt2 = build_system_prompt(
                    user, blue_name, emotion, memories, hostility_streak, available, emotion_seems_novel,
                    known_topics, turn_index, time_context,
                    search_block=search_block,
                    search_enabled=bool(_tavily),
                )
                chat_obj2 = LlmChat(
                    api_key=EMERGENT_LLM_KEY,
                    session_id=f"{user_id}:{cid}:postsearch:{uuid.uuid4()}",
                    system_message=system_prompt2,
                ).with_model("anthropic", "claude-sonnet-4-5-20250929")
                response_text = await chat_obj2.send_message(UserMessage(text=composed))
    except Exception as e:
        logger.exception("LLM error")
        raise HTTPException(500, f"LLM error: {e}")

    # Strip out any leaked [SEARCH:...] tag from final text
    if response_text:
        response_text = SEARCH_RE.sub("", response_text).strip()

    # Extract REMEMBER tag
    remember_match = REMEMBER_RE.search(response_text or "")
    new_emotion_match = NEW_EMOTION_RE.search(response_text or "")
    clean_response = REMEMBER_RE.sub("", response_text or "")
    clean_response = NEW_EMOTION_RE.sub("", clean_response).strip()

    if remember_match:
        try:
            import json as _json
            mem = _json.loads(remember_match.group(1))
            if mem.get("type") in ("semantic", "episodic", "technical") and mem.get("content"):
                await db.memories.insert_one({
                    "id": str(uuid.uuid4()),
                    "user_id": user_id,
                    "type": mem["type"],
                    "content": mem["content"][:500],
                    "tags": mem.get("tags", [])[:8],
                    "created_at": now_iso(),
                })
        except Exception:
            pass

    # Handle new emotion learning (only when current detection is neutral — avoids duplicates)
    learned_emotion = None
    if new_emotion_match and emotion == "neutral":
        try:
            import json as _json
            ne = _json.loads(new_emotion_match.group(1))
            ne_label = str(ne.get("name", "")).strip()
            ne_primary = str(ne.get("primary", "")).strip()
            ne_secondary = str(ne.get("secondary", ne.get("primary", ""))).strip()
            ne_kws = ne.get("keywords", []) or []
            if ne_label and re.match(r"^#[0-9A-Fa-f]{6}$", ne_primary):
                slug = _slugify_emotion(ne_label)
                if slug in RESERVED_EMOTION_IDS:
                    slug = slug + "_custom"
                # Check if already exists for this user
                existing_settings = await db.emotion_settings.find_one({"user_id": user_id}, {"_id": 0}) or {}
                customs = list(existing_settings.get("custom_emotions") or [])
                already = any(c.get("id") == slug for c in customs)
                if not already and len(customs) < 12:
                    if not re.match(r"^#[0-9A-Fa-f]{6}$", ne_secondary):
                        ne_secondary = ne_primary
                    new_emo = {
                        "id": slug,
                        "label": ne_label[:40],
                        "primary": ne_primary,
                        "secondary": ne_secondary,
                        "keywords": [_strip_accents(str(k).lower().strip()) for k in ne_kws if str(k).strip()][:30],
                        "created_at": now_iso(),
                        "learned_via": "chat",
                    }
                    customs.append(new_emo)
                    await db.emotion_settings.update_one(
                        {"user_id": user_id},
                        {"$set": {"custom_emotions": customs, "updated_at": now_iso()},
                         "$setOnInsert": {"user_id": user_id, "created_at": now_iso()}},
                        upsert=True,
                    )
                    learned_emotion = new_emo
                    # Switch the conversation emotion to the new one
                    emotion = slug
        except Exception:
            logger.exception("Failed to parse NEW_EMOTION tag")

    # Save assistant message
    assistant_msg = {
        "id": str(uuid.uuid4()), "conversation_id": cid, "user_id": user_id,
        "role": "assistant", "content": clean_response, "emotion": emotion,
        "created_at": now_iso(),
    }
    if search_payload and search_payload.get("success") and search_payload.get("results"):
        assistant_msg["search_sources"] = [
            {"title": r.get("title", ""), "url": r.get("url", "")}
            for r in search_payload["results"] if r.get("url")
        ][:5]
        assistant_msg["search_query"] = search_payload.get("query", "")
    await db.messages.insert_one(dict(assistant_msg))

    # Update conversation
    await db.conversations.update_one(
        {"id": cid},
        {"$set": {"emotion": emotion, "updated_at": now_iso()}},
    )

    # Emotion log for analytics
    await db.emotion_log.insert_one({
        "id": str(uuid.uuid4()),
        "user_id": user_id,
        "emotion": emotion,
        "conversation_id": cid,
        "created_at": now_iso(),
    })

    user_msg.pop("_id", None); assistant_msg.pop("_id", None)
    return {
        "conversation_id": cid,
        "emotion": emotion,
        "user_message": user_msg,
        "assistant_message": assistant_msg,
        "learned_emotion": learned_emotion,
    }

# === Routes: Memory ===
@api_router.get("/memories")
async def list_memories(user: dict = Depends(get_current_user)):
    items = await db.memories.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return items

@api_router.post("/memories")
async def create_memory(payload: MemoryCreate, user: dict = Depends(get_current_user)):
    doc = {
        "id": str(uuid.uuid4()),
        "user_id": user["id"],
        "type": payload.type,
        "content": payload.content,
        "tags": payload.tags,
        "created_at": now_iso(),
    }
    await db.memories.insert_one(dict(doc))
    return doc

@api_router.delete("/memories/{mid}")
async def delete_memory(mid: str, user: dict = Depends(get_current_user)):
    res = await db.memories.delete_one({"id": mid, "user_id": user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(404, "No encontrada")
    return {"ok": True}

# === Routes: Memory Export / Import (.mem file) ===
MEM_FORMAT_VERSION = 1
MEM_MAGIC = "BLUE_MEMORY"

class MemoryImportPayload(BaseModel):
    data: dict
    mode: Literal["merge", "replace"] = "merge"


@api_router.get("/memory/export")
async def export_memory(user: dict = Depends(get_current_user)):
    """Export memory, custom emotions and identity as a portable .mem (JSON) file."""
    mems = await db.memories.find({"user_id": user["id"]}, {"_id": 0, "user_id": 0}).to_list(5000)
    settings = await db.emotion_settings.find_one({"user_id": user["id"]}, {"_id": 0, "user_id": 0}) or {}
    return {
        "magic": MEM_MAGIC,
        "version": MEM_FORMAT_VERSION,
        "exported_at": now_iso(),
        "blue_name": user.get("blue_name", "Blue"),
        "owner_email_hint": user.get("email", ""),
        "memories": mems,
        "emotion_settings": {
            "palettes": settings.get("palettes") or {},
            "keywords": settings.get("keywords") or {},
            "sensitivity": settings.get("sensitivity"),
            "custom_emotions": settings.get("custom_emotions") or [],
        },
        "counts": {
            "memories": len(mems),
            "custom_emotions": len(settings.get("custom_emotions") or []),
        },
    }


@api_router.post("/memory/import")
async def import_memory(payload: MemoryImportPayload, user: dict = Depends(get_current_user)):
    data = payload.data or {}
    if data.get("magic") != MEM_MAGIC:
        raise HTTPException(400, "Archivo no es un .mem válido de Blue")
    if int(data.get("version", 0)) > MEM_FORMAT_VERSION:
        raise HTTPException(400, "Versión del archivo no soportada — actualiza Blue")

    user_id = user["id"]
    mode = payload.mode
    imported = {"memories": 0, "custom_emotions": 0, "blue_name": None, "settings": False}

    # 1) Memorias
    mems = data.get("memories") or []

    # Safety: en modo replace, no permitir borrar todo si el archivo viene vacío
    if mode == "replace" and not mems and not (data.get("emotion_settings") or {}).get("custom_emotions"):
        raise HTTPException(400, "Archivo vacío — no se ejecutará reemplazo")

    if mode == "replace":
        await db.memories.delete_many({"user_id": user_id})
    existing_contents = set()
    if mode == "merge":
        cursor = db.memories.find({"user_id": user_id}, {"_id": 0, "content": 1})
        async for m in cursor:
            existing_contents.add(_strip_accents((m.get("content") or "").strip().lower()))

    to_insert = []
    for m in mems:
        if not isinstance(m, dict):
            continue
        content = (m.get("content") or "").strip()
        mtype = m.get("type")
        if not content or mtype not in ("semantic", "episodic", "technical"):
            continue
        if mode == "merge" and _strip_accents(content.lower()) in existing_contents:
            continue
        to_insert.append({
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "type": mtype,
            "content": content[:500],
            "tags": [str(t)[:24] for t in (m.get("tags") or [])][:8],
            "created_at": m.get("created_at") or now_iso(),
            "imported": True,
        })
    if to_insert:
        await db.memories.insert_many(to_insert)
        imported["memories"] = len(to_insert)

    # 2) Emotion settings (paletas, keywords, custom emotions)
    es = data.get("emotion_settings") or {}
    if es:
        existing = await db.emotion_settings.find_one({"user_id": user_id}, {"_id": 0}) or {}

        # palettes (solo defaults)
        palettes_in = es.get("palettes") or {}
        merged_palettes = {**(existing.get("palettes") or {})}
        for emo, p in palettes_in.items():
            if emo in EMOTIONS and isinstance(p, dict) and p.get("primary") and p.get("secondary"):
                merged_palettes[emo] = {"primary": str(p["primary"])[:9], "secondary": str(p["secondary"])[:9]}

        # keywords (solo defaults)
        kws_in = es.get("keywords") or {}
        merged_kws = {**(existing.get("keywords") or {})}
        for emo, kws in kws_in.items():
            if emo in EMOTIONS and isinstance(kws, list):
                merged_kws[emo] = [str(k).lower().strip() for k in kws if str(k).strip()][:30]

        # custom emotions
        existing_customs = list(existing.get("custom_emotions") or [])
        if mode == "replace":
            existing_customs = []
        existing_ids = {c.get("id") for c in existing_customs if isinstance(c, dict)}
        for ce in (es.get("custom_emotions") or []):
            if not isinstance(ce, dict):
                continue
            cid = ce.get("id") or _slugify_emotion(ce.get("label", ""))
            if not cid or cid in RESERVED_EMOTION_IDS or cid in existing_ids:
                continue
            if len(existing_customs) >= 12:
                break
            existing_customs.append({
                "id": cid,
                "label": (ce.get("label") or cid)[:40],
                "primary": str(ce.get("primary", "#00F0FF"))[:9],
                "secondary": str(ce.get("secondary", ce.get("primary", "#0080FF")))[:9],
                "keywords": [str(k).lower().strip() for k in (ce.get("keywords") or []) if str(k).strip()][:30],
                "created_at": ce.get("created_at") or now_iso(),
                "imported": True,
            })
            existing_ids.add(cid)
            imported["custom_emotions"] += 1

        update_doc = {
            "palettes": merged_palettes,
            "keywords": merged_kws,
            "custom_emotions": existing_customs,
            "updated_at": now_iso(),
        }
        sens = es.get("sensitivity")
        if isinstance(sens, int):
            update_doc["sensitivity"] = max(1, min(5, sens))

        await db.emotion_settings.update_one(
            {"user_id": user_id},
            {"$set": update_doc, "$setOnInsert": {"user_id": user_id, "created_at": now_iso()}},
            upsert=True,
        )
        imported["settings"] = True

    # 3) Blue name (solo si está vacío o si modo replace)
    new_blue = (data.get("blue_name") or "").strip()
    if new_blue:
        current = (user.get("blue_name") or "").strip()
        if mode == "replace" or current.lower() in ("", "blue"):
            await db.users.update_one({"id": user_id}, {"$set": {"blue_name": new_blue[:40]}})
            imported["blue_name"] = new_blue[:40]

    return {"ok": True, "mode": mode, "imported": imported}

# === Routes: Analytics ===
@api_router.get("/analytics/emotions")
async def emotion_analytics(user: dict = Depends(get_current_user)):
    cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    items = await db.emotion_log.find(
        {"user_id": user["id"], "created_at": {"$gte": cutoff}},
        {"_id": 0, "emotion": 1, "created_at": 1, "conversation_id": 1},
    ).sort("created_at", 1).to_list(2000)

    settings = await get_user_emotion_settings(user["id"])
    all_ids = list(settings["palettes"].keys())
    counts = {e: 0 for e in all_ids}
    for it in items:
        emo = it.get("emotion")
        if emo in counts:
            counts[emo] += 1
        elif emo:  # legacy: log entries from emotions that no longer exist
            counts[emo] = counts.get(emo, 0) + 1

    # Recommendations — exclude 'neutral' from the meaningful denominator
    recs = []
    meaningful = {e: c for e, c in counts.items() if e != "neutral"}
    total = sum(meaningful.values()) or 1
    if meaningful.get("tensa", 0) / total > 0.2:
        recs.append("Detecto bastante tensión últimamente. Considera 5 minutos de respiración consciente o una caminata corta.")
    if meaningful.get("triste", 0) / total > 0.25:
        recs.append("Has estado triste varias veces. Hablar con alguien de confianza o escribir lo que sientes puede ayudar.")
    if meaningful.get("feliz", 0) / total > 0.3:
        recs.append("Tu energía positiva está alta — buen momento para impulsar un proyecto que tengas pendiente.")
    if meaningful.get("filosofica", 0) / total > 0.15:
        recs.append("Estás en modo reflexivo. Anota tus ideas; suelen volverse insights valiosos.")
    if not recs:
        recs.append("Todo en equilibrio. Sigue cultivando lo que te hace bien.")

    return {"counts": counts, "timeline": items, "recommendations": recs, "labels": settings["labels"]}

# === Routes: Admin ===
@api_router.get("/admin/users")
async def admin_list_users(_: dict = Depends(require_admin)):
    items = await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(500)
    return items

@api_router.put("/admin/users/{uid}/active")
async def admin_toggle_active(uid: str, active: bool, _: dict = Depends(require_admin)):
    res = await db.users.update_one({"id": uid}, {"$set": {"active": active}})
    if res.matched_count == 0:
        raise HTTPException(404, "Usuario no encontrado")
    return {"ok": True}

@api_router.delete("/admin/users/{uid}")
async def admin_delete_user(uid: str, admin: dict = Depends(require_admin)):
    """Permanently delete a user (admin only). Cascades all user data. Admin cannot delete themselves."""
    target = await db.users.find_one({"id": uid})
    if not target:
        raise HTTPException(404, "Usuario no encontrado")
    if target.get("role") == "admin":
        raise HTTPException(403, "No se pueden eliminar cuentas de administrador")
    if uid == admin["id"]:
        raise HTTPException(403, "No puedes eliminarte a ti mismo")

    deleted = {
        "conversations": (await db.conversations.delete_many({"user_id": uid})).deleted_count,
        "messages": (await db.messages.delete_many({"user_id": uid})).deleted_count,
        "memories": (await db.memories.delete_many({"user_id": uid})).deleted_count,
        "emotion_settings": (await db.emotion_settings.delete_many({"user_id": uid})).deleted_count,
        "emotion_log": (await db.emotion_log.delete_many({"user_id": uid})).deleted_count,
    }
    await db.users.delete_one({"id": uid})
    logger.info(f"[admin_delete_user] admin={admin.get('email')} -> deleted user={target.get('email')} cascade={deleted}")
    return {"ok": True, "email": target.get("email"), "deleted": deleted}

@api_router.get("/admin/stats")
async def admin_stats(_: dict = Depends(require_admin)):
    users = await db.users.count_documents({})
    convs = await db.conversations.count_documents({})
    msgs = await db.messages.count_documents({})
    mems = await db.memories.count_documents({})
    return {"users": users, "conversations": convs, "messages": msgs, "memories": mems}

# === Routes: Voice (Speech-to-Text via Whisper) ===
ALLOWED_AUDIO_EXT = {"webm", "wav", "mp3", "m4a", "mp4", "mpeg", "mpga", "ogg"}
MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25 MB (Whisper limit)


@api_router.post("/voice/transcribe")
async def voice_transcribe(
    audio: UploadFile = File(...),
    user: dict = Depends(get_current_user),
):
    """Transcribe a voice note (any length up to 25MB) into Spanish-aware text using Whisper."""
    if not _stt:
        raise HTTPException(503, "Servicio de transcripción no disponible")

    raw = await audio.read()
    if not raw or len(raw) < 1024:
        raise HTTPException(400, "Audio vacío o demasiado corto")
    if len(raw) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Audio demasiado grande (máx 25MB). Divídelo o acórtalo.")

    # Determine a safe filename + extension for OpenAI (it uses extension to pick the decoder)
    fname = (audio.filename or "voice.webm").lower()
    ext = fname.rsplit(".", 1)[-1] if "." in fname else "webm"
    if ext not in ALLOWED_AUDIO_EXT:
        # Default to webm (MediaRecorder default) — Whisper supports it
        ext = "webm"
        fname = "voice.webm"

    try:
        buf = io.BytesIO(raw)
        buf.name = fname  # OpenAI client looks at .name to detect format
        result = await _stt.transcribe(
            file=buf,
            model="whisper-1",
            response_format="json",
            language="es",  # Forzar español
            prompt="Transcripción de una conversación personal en español. El asistente se llama Blue.",
        )
        text = (getattr(result, "text", "") or "").strip()
        if not text:
            raise HTTPException(422, "No se pudo entender el audio. Habla más claro o más cerca del micrófono.")
        return {"text": text, "bytes": len(raw), "format": ext}
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("Whisper transcription failed")
        raise HTTPException(500, f"Error de transcripción: {e}")

# === Health ===
@api_router.get("/")
async def root():
    return {"app": "Blue", "status": "alive"}

# === Startup: seed admin ===
@app.on_event("startup")
async def seed_admin():
    existing = await db.users.find_one({"email": ADMIN_EMAIL.lower()})
    if not existing:
        await db.users.insert_one({
            "id": str(uuid.uuid4()),
            "email": ADMIN_EMAIL.lower(),
            "name": "Administrator",
            "password_hash": hash_password(ADMIN_PASSWORD),
            "role": "admin",
            "active": True,
            "blue_name": "Blue",
            "created_at": now_iso(),
        })
        logger.info(f"Seeded admin: {ADMIN_EMAIL}")
    else:
        # Ensure admin role and active
        await db.users.update_one(
            {"email": ADMIN_EMAIL.lower()},
            {"$set": {"role": "admin", "active": True}},
        )

@app.on_event("shutdown")
async def shutdown_db():
    client.close()

app.include_router(api_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)
