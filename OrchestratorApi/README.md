# Orchestrator API

FastAPI service for coordinating game starts. `GET /` is a health endpoint; the
message, upload, answer, and vote handlers remain 501 stubs. `POST /game/upload` accepts
`image_key`, `user_id`, and `lobby_id` in its JSON body.

From this directory:

```bash
uv sync --locked
uv run --locked uvicorn api.main:create_app --factory --reload --port 8002
```

From the repository root:

```bash
docker build -t orchestrator-api:local OrchestratorApi
docker run --rm -p 127.0.0.1:8002:8080 orchestrator-api:local
```

Open [Swagger](http://localhost:8002/docs).

The service owns its `pyproject.toml` and `uv.lock`. Its Dockerfile uses Python
3.13 and uv and listens on port 8080.

`api.main` creates the app, a shared HTTP client, and a Redis-backed game store. Routes live in
`api.routers`; `api.proxies` holds downstream service clients. Set
`FILES_API_URL`, `LOBBY_API_URL`, `QUESTIONS_API_URL`, `ACCOUNTS_API_URL`, and
`CHAT_API_URL` to the services' base URLs when developing locally. The GKE
Deployment supplies the first four using internal Kubernetes DNS names. Chat
has no Kubernetes Service or message endpoint yet, so its proxy remains an
explicit stub and `CHAT_API_URL` is not configured in GKE. The Accounts points
proxy still awaits its request contract. Set `REDIS_URL` for game state storage.
After Lobby's `POST /lobbies/{lobby_id}/start` marks a lobby as `starting`,
Orchestrator's `POST /game/startGame/{lobby_id}` verifies the host, requests the
question pair, chooses one impostor, and stores the assignment privately in
Redis. Players can fetch only their own assignment from authenticated
`GET /game/{lobby_id}/question`.

**The normal player start flow is not wired yet.** Questions' existing
`GET /questions/round` requires an admin JWT. Orchestrator currently forwards
the caller's JWT to that route, so an admin who is also the lobby host can
exercise the Orchestrator start endpoint, but a regular host receives 501.
Lobby does not call Orchestrator or advance its state after the assignment.
The Orchestrator manifest applies its own Redis StatefulSet; local runs need
Redis available at `REDIS_URL`. Browser clients need a reachable Orchestrator
URL and `CORS_ORIGINS` set to the frontend origin.

Submit `cloudbuild.yaml` with the repository root as the source context.
