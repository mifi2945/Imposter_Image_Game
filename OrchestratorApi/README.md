# Orchestrator API

FastAPI service for coordinating game rounds. `GET /` is a health endpoint; the
message, legacy upload, answer, and vote handlers remain 501 stubs. `POST /game/upload` accepts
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

Players submit an uploaded image key through authenticated
`POST /game/{lobby_id}/answer` with `{"round": 1, "image_key": "..."}`.
Each player counts once per round. When everyone has answered, the game state
becomes `voting`. Players then call authenticated `POST /votes/{lobby_id}` with
`{"round": 1, "suspect_username": "..."}`. After all players vote, the
game briefly enters `assigning_roles` and automatically starts the next round.
`GET /game/{lobby_id}/status` exposes round, state, player count, and the two
submission counts without exposing roles or questions. At start, Orchestrator
reserves disjoint question pairs from the existing Questions list route so
later rounds never reuse a question. When no pairs remain, the game becomes
`finished`. Questions added after the game starts are available to future
games, not this game's reserved queue.

**The normal player start flow is not wired yet.** Questions' existing
`GET /questions/round` requires an admin JWT. Orchestrator currently forwards
the caller's JWT to that route, so an admin who is also the lobby host can
exercise the Orchestrator start endpoint, but a regular host receives 501.
Lobby does not call Orchestrator or mirror later game states yet. The Files
upload event is also not connected to answer counting: a player must submit
the returned image key to Orchestrator separately.
The Orchestrator manifest applies its own Redis StatefulSet; local runs need
Redis available at `REDIS_URL`. Browser clients need a reachable Orchestrator
URL and `CORS_ORIGINS` set to the frontend origin.

Submit `cloudbuild.yaml` with the repository root as the source context.
