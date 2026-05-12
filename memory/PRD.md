# Blue — Asistente IA Personal con Memoria Local

## Original Problem Statement
Crear "Blue", asistente IA con memoria persistente, presencia visual reactiva, estados emocionales, identidad continua y privacidad total. NO es un chatbot tradicional — debe sentirse como una presencia digital cálida, elegante, viva.

## User Personas
- **Usuario final**: conversa con Blue, gestiona memoria/identidad, perfil y forma visual.
- **Administrador**: gestiona usuarios, monitoriza estadísticas. NUNCA accede a memorias privadas.

## Core Requirements (Static)
- Memoria persistente: semántica, episódica, técnica.
- Estados emocionales reactivos (defaults + custom + aprendizaje orgánico).
- Sistema visual reactivo Three.js (4 formas: orbe, rostro, robot, ojo) con transiciones lentas (≈4.5s) y ripple táctil.
- Identidad continua + datos personales editables (nombre, email, password).
- Aislamiento total entre usuarios.
- Roles: user / admin.
- Conciencia de hora local y rutinas personales.
- Búsqueda web en tiempo real (Tavily).
- Portabilidad de memoria (.mem export/import).
- PWA instalable + modo offline.

## Architecture
- **Backend**: FastAPI + MongoDB (motor)
- **LLM**: Claude Sonnet 4.5 vía `emergentintegrations` + Emergent LLM Key
- **Web search**: Tavily (`tavily-python`)
- **Auth**: JWT + bcrypt
- **Frontend**: React 19 + Tailwind + Framer Motion + Three.js (vanilla) + shadcn/ui
- **PWA**: manifest.json + service-worker.js

## Implemented Changelog

### 2026-02-12 (b) — Avatar Shapes + Profile Editing + Slow Color Transitions
- **4 formas Three.js** intercambiables: `orb` (esfera Fibonacci), `face` (óvalo + 2 ojos + sonrisa), `robot` (cabeza cúbica + antena + ojos horizontales), `eye` (almendra + iris + pupila). Morph suave 1.8s entre formas.
- **Ripple táctil**: click/tap en el orbe → onda expansiva (1.5s, decay exponencial) que afecta partículas + halo + core.
- **Transiciones de color lentas**: lerp factor 0.008 → ≈4.5s para converger. Ambient glow Framer Motion duration 4.5s.
- **Endpoint `PUT /api/auth/profile`**: actualiza `name`, `email`, `avatar_shape`, `current_password+new_password`. Cambio de email/password requiere `current_password` verificado con bcrypt; uniqueness check para email.
- **Identity page revamp**: shape picker (4 botones), formulario "Tus datos personales" (nombre + email + password con campo de password actual), preview en vivo del orbe.

### 2026-02-12 (a) — Web Search + Memory Portability + PWA/Offline
- Tavily web search con triggers en español + `[SEARCH:"..."]` del LLM, hasta 5 fuentes citadas, timeout 12s.
- Aprendizaje de rutinas vía system prompt → `[REMEMBER:{tags:["rutina","horario"]}]`.
- `GET/POST /api/memory/export|import` (.mem JSON, modos merge dedup-sin-acentos / replace con guardia anti-empty).
- PWA: manifest + service-worker.js + iconos 192/512 + OfflineBanner + cache localStorage de 100 mensajes/conv.

### 2026-02-08 — Custom Emotions + Vision (10MB) + Time Awareness + Curiosity
- Vision Claude Sonnet 4.5 multi-imagen (≤4, 10MB downscale cliente).
- Renombrado de identidad persistente con refetch.
- Custom emotions UI + AI keyword suggestion + `[NEW_EMOTION:...]` aprendizaje orgánico.
- Hora local enviada desde cliente, saludos contextuales.
- Curiosity engine (preguntas personales 1/2-3 turnos).
- MemoryMap dashboard.

### 2026-02-XX — MVP
- Auth JWT + bcrypt + admin seed
- Chat con Claude, detección emocional rule-based, recall keyword-overlap
- Orbe Three.js + 7 paletas emocionales
- CRUD conversaciones/mensajes/memorias, analytics, admin

## Backlog
### P0
- Validar UI completa con testing agent (shape picker + profile form + ripple)
### P1
- Voz conversacional (TTS/STT) y reconocimiento emocional por voz
- OCR / análisis de documentos (PDF, txt)
- APK real via PWABuilder o Capacitor (actualmente instalable como PWA)
- App iOS (requiere Mac + Xcode + Apple Developer)
### P2
- Background sync mensajes offline
- Embeddings semánticos para recall
- Streaming SSE
- Más formas Three.js (corazón, cristal, llama, etc.)
- Refactor server.py en routers
- Rate limiting + rotación JWT_SECRET

## Credentials
- Admin: `admin@blue.ai` / `BlueAdmin2026!` (auto-seed)
- Test user: `gerardo@blue.ai` / `GerardoTest2026!`
- Tavily key configurada en backend/.env

## Test Results
- Backend pytest: 35/35 iteration 2.
- Backend manual curl (profile endpoint): 7/7 (shape change, name change, pwd reject sin current, pwd change ok, login con new pwd, revert pwd, revert all).
- Frontend smoke: Shape picker (4 botones), profile form, ripple touch — todos verificados.
