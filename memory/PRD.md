# Blue — Asistente IA Personal con Memoria Local

## Original Problem Statement
Crear "Blue", asistente IA con memoria persistente, presencia visual reactiva, estados emocionales, identidad continua y privacidad total. NO es un chatbot tradicional — debe sentirse como una presencia digital cálida, elegante, viva.

## User Personas
- **Usuario final**: conversa con Blue, gestiona memoria/identidad, ve analíticas emocionales privadas.
- **Administrador**: gestiona usuarios (activar/desactivar), monitoriza estadísticas. NUNCA accede a conversaciones/memorias privadas.

## Core Requirements (Static)
- Memoria persistente: semántica, episódica, técnica.
- Estados emocionales reactivos (defaults + custom; el LLM puede aprender nuevos).
- Sistema visual reactivo (orbe Three.js + glow ambiental + colores sincronizados).
- Identidad continua: renombrar Blue sin perder memoria/historial.
- Aislamiento total entre usuarios.
- Roles: user / admin con privacidad estricta.
- Retirada conversacional ante hostilidad repetida.
- Conciencia de hora local y rutinas personales.
- Búsqueda web en tiempo real cuando aplique.
- Portabilidad de memoria: exportar/importar `.mem`.
- PWA instalable + modo offline (lectura).

## Architecture
- **Backend**: FastAPI + MongoDB (motor)
- **LLM**: Claude Sonnet 4.5 vía `emergentintegrations` + Emergent LLM Key
- **Web search**: Tavily (`tavily-python`), triggered by Spanish substring patterns o por `[SEARCH:"..."]` que emite el LLM.
- **Auth**: JWT + bcrypt (admin auto-seeded en startup)
- **Frontend**: React 19 + Tailwind + Framer Motion + Three.js (vanilla) + shadcn/ui + recharts
- **PWA**: manifest.json + service-worker.js (cache app-shell, navigate-network-first, static stale-while-revalidate)

## Implemented Changelog

### 2026-02-12 — Web Search + Memory Portability + PWA/Offline
- **Tavily Web Search**:
  - Trigger automático por palabras-clave en español (`busca`, `noticias`, `precio de`, `clima en`, `actualid`, `última hora`, etc.).
  - El LLM también puede pedir búsqueda emitiendo `[SEARCH:"consulta"]` → segunda pasada con resultados embedidos.
  - Timeout 12 s, 5 fuentes max, payload include_answer=True.
  - `search_sources` y `search_query` se guardan en el mensaje del asistente y se renderizan como links bajo la respuesta.
- **Aprendizaje de rutinas**:
  - Nueva sección en system prompt: detectar y guardar horarios (`[REMEMBER:{tags:["rutina","horario"]}]`).
  - Blue puede ahora preguntar proactivamente según la hora del día y rutinas conocidas.
- **Memoria portable (.mem)**:
  - `GET /api/memory/export` → JSON con magic `BLUE_MEMORY`, version, memorias, custom emotions, palette overrides, sensitivity, blue_name.
  - `POST /api/memory/import` modos `merge` (dedupe por content normalizado sin acentos) y `replace` (guardia contra archivo vacío).
  - UI en `/memory` con botones Exportar / Importar y prompt de modo.
- **Offline / PWA**:
  - `public/manifest.json` + iconos 192/512.
  - `public/service-worker.js` (registrado solo en producción).
  - `useOnline` hook + `OfflineBanner` global.
  - Cache de últimos 100 mensajes por conversación en `localStorage` → modo solo-lectura sin internet.
  - Input de chat bloqueado cuando `!online`.

### 2026-02-08 — Custom emotions + Identity persistence + Vision (10MB) + Time-awareness + Curiosity engine
- Vision Claude Sonnet 4.5 multi-imagen (≤4, 10MB c/u con downscale cliente).
- Identidad renombrable + sincronización (refetch `/auth/me` tras PUT).
- Custom emotions (UI completa) + AI keyword suggestion + organic learning via `[NEW_EMOTION:...]`.
- Conciencia de hora local enviada desde el cliente.
- Curiosity engine: Blue pregunta cosas personales (1/2-3 turnos).
- MemoryMap dashboard.
- Exclusión de emoción 'neutral' en analytics significativos.

### 2026-02-XX — MVP
- Auth JWT + bcrypt + admin seed
- Chat con Claude, detección emocional rule-based, recall por keyword overlap
- Orbe Three.js sincronizado a paletas por emoción
- CRUD conversaciones/mensajes/memorias, analytics, admin

## Backlog
### P0
- Validar UI completa con testing agent (Memory export/import flow, Chat sources rendering, OfflineBanner toggle)
### P1
- Voz conversacional (TTS/STT) y reconocimiento emocional por voz
- OCR / análisis de documentos (PDF, txt)
- Generar APK real via PWABuilder (PWA → Bubblewrap) — actualmente instalable como PWA en Android
- Background sync para mensajes redactados offline
### P2
- Embeddings semánticos (text-embedding-3-small) para recall mejor que keyword-overlap
- Streaming SSE de tokens
- Plugins / automatizaciones
- Rate limiting + rotación JWT_SECRET en producción
- Refactor server.py en routers (auth, chat, memory, admin, analytics)
- Migrar a `lifespan` (deprecation `@app.on_event`)
- Avatares y personalización avanzada

## Credentials
- Admin: `admin@blue.ai` / `BlueAdmin2026!` (auto-seed)
- Test user: `gerardo@blue.ai` / `GerardoTest2026!`
- Tavily key configurada en backend/.env

## Test Results
- Backend pytest: 35/35 (23 regression + 12 v2 features). 100% green.
- Frontend smoke: Memory portability card OK, search sources rendered with 5 real links from Tavily.
