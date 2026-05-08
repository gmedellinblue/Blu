# Blue — Asistente IA Personal con Memoria Local

## Original Problem Statement
Crear "Blue", asistente IA con memoria persistente, presencia visual reactiva, estados emocionales, identidad continua y privacidad total. NO es un chatbot tradicional — debe sentirse como una presencia digital cálida, elegante, viva.

## User Personas
- **Usuario final**: conversa con Blue, gestiona memoria/identidad, ve analíticas emocionales privadas.
- **Administrador**: gestiona usuarios (activar/desactivar), monitoriza estadísticas. NUNCA accede a conversaciones/memorias privadas.

## Core Requirements (Static)
- Memoria persistente: semántica, episódica, técnica.
- 7 estados emocionales reactivos: neutral, feliz, romántica, triste, filosófica, técnica, tensa.
- Sistema visual reactivo (orbe Three.js + glow ambiental + colores sincronizados).
- Identidad continua: renombrar Blue (a "Nova" por ejemplo) sin perder memoria/historial.
- Aislamiento total entre usuarios.
- Roles: user / admin con privacidad estricta.
- Retirada conversacional: respuestas más cortas/calmadas ante hostilidad repetida.

## Architecture
- **Backend**: FastAPI + MongoDB (motor)
- **LLM**: Claude Sonnet 4.5 vía `emergentintegrations` + Emergent LLM Key
- **Auth**: JWT + bcrypt (admin auto-seeded en startup)
- **Frontend**: React 19 + Tailwind + Framer Motion + Three.js (vanilla, sin R3F por conflicto con visual-edits) + shadcn/ui + recharts
- **Tipografía**: Outfit (headings) + Manrope (body) + JetBrains Mono — no Inter/Roboto

## Implemented (2026-02-08)
### Backend (`/api`)
- POST /auth/register, /auth/login | GET /auth/me | PUT /auth/identity
- GET/POST/DELETE /conversations | GET /conversations/{id}/messages | PUT/DELETE /messages/{id}
- POST /chat (auto-crea conversación, detecta emoción, recall de memoria, llama Claude, guarda recuerdos vía tag `[REMEMBER:{...}]`)
- GET/POST/DELETE /memories
- GET /analytics/emotions (counts + timeline + recomendaciones)
- GET /admin/users, /admin/stats | PUT /admin/users/{id}/active
- Detección de emoción rule-based (substring match en español)
- Recall de memoria por overlap de tokens (per-user)
- Tracking de hostilidad y modo "retirada" automático

### Frontend
- Auth (login/register) con orbe + diseño "Cinematic Neon"
- Chat principal: orbe persistente arriba, mensajes con `mask-image` fade hacia el orbe, glow ambiental sincronizado a la emoción, streaming-like UX (typing dots)
- Sidebar: historial con búsqueda, navegación a Memoria/Analítica/Identidad/Admin
- Pages: Memory (CRUD + tabs), Analytics (Recharts barchart + recomendaciones), Identity (rename Blue), Admin (usuarios + stats)
- Editar/eliminar mensajes y conversaciones
- 7 paletas de emoción aplicadas vía CSS vars + Three.js lerp suave

### Test Results
- Backend: 23/23 pytest verde (auth, chat con LLM, CRUD, isolation, RBAC).

## Backlog / Next Tasks
### P0
- Validar end-to-end frontend con testing agent (UI flows: login, chat, rename, memoria, analítica)
- Verificar que el chat completo (envío + respuesta de Claude + cambio de orbe por emoción) funciona en navegador
### P1
- Streaming real de tokens (SSE) en lugar de respuesta completa
- Embeddings semánticos (text-embedding-3-small) para mejor recall que keyword-overlap
- Mejorar detección emocional con un mini-clasificador LLM
- Avatares y personalización avanzada de Blue
### P2
- Voz conversacional (TTS/STT)
- OCR / análisis de documentos
- Exportar/importar memoria
- Modo offline parcial (cache de últimas conversaciones)
- Plugins
- App móvil
- Rate limiting y rotación JWT_SECRET en producción
- Migrar a `lifespan` (deprecation `@app.on_event`)
- Refactor server.py en routers

## Credentials
- Admin: `admin@blue.ai` / `BlueAdmin2026!` (auto-seed)
- Test user: `gerardo@blue.ai` / `GerardoTest2026!`
