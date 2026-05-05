# Flowagent-Web V1.0

Web app completa con frontend React, backend Fastify e database PostgreSQL in 3 container separati.

## Avvio rapido (Docker)

1. Da questa cartella:

```bash
cd "C:\Users\Marco Di Vece\Desktop\FlowAgentv1.0\Flowagent-Web V1.0"
```

2. Avvia i container:

```bash
docker compose up --build
```

3. Apri:

- Frontend: http://localhost:8080
- Backend: http://localhost:4000/health

## Credenziali

Crea il primo utente dalla UI (Registrati). Le credenziali vengono salvate su PostgreSQL.

## Modalita sviluppo (hot-reload)

Usa il file `docker-compose.dev.yml` per lavorare veloce senza rebuild completi:

```bash
docker compose -f docker-compose.dev.yml up --build
```

- Frontend dev: http://localhost:8000
- Backend dev: http://localhost:4000/health

## Struttura progetto

- `api/` backend Fastify + TypeScript
- `web/` frontend React + TypeScript (Vite)
- `docker-compose.yml` orchestration 3 container

## Note

- Migrazioni SQL in `api/src/migrations` eseguite all'avvio del backend.
- Variabili ambiente di default nel `docker-compose.yml`.
- Per produzione, cambia `JWT_SECRET` e le password DB.
