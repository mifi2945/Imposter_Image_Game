# Orchestrator API

FastAPI service for coordinating game rounds. `GET /` is a health endpoint; the
legacy answer/vote handlers remain stubs. `POST /game/upload` accepts
`image_key`, `lobby_id`, and `round` with the player's bearer token.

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
write proxy still awaits its request contract. Set `REDIS_URL` for game state storage.
Deployment supplies these using internal Kubernetes DNS names. Authenticated
`POST /message/chat` forwards a lobby message and the user's bearer token to
ChatApi. Set `REDIS_URL` for game state storage.
Lobby's `POST /lobbies/{lobby_id}/start` marks a lobby as `starting` and calls
Orchestrator's `POST /game/startGame/{lobby_id}` with the host's token. Orchestrator verifies the host, requests the
question pair, chooses one impostor, and stores the assignment privately in
Redis. Players can fetch only their own assignment from authenticated
`GET /game/{lobby_id}/question`.

Players upload directly to Files with multipart fields `file`, `lobby_id`, and
`round` plus their bearer token. Files notifies Orchestrator after storage.
The authenticated `POST /game/{lobby_id}/answer` route also accepts an image key directly.
Each player counts once per round. When everyone has answered, the game state
becomes `voting`, and Orchestrator updates Lobby's state. Players then vote through Lobby's
`POST /lobbies/{lobby_id}/vote`. Lobby stores each vote and notifies Orchestrator,
which reads Lobby's vote map. After all players vote, the
game briefly enters `assigning_roles` and automatically starts the next round.
`GET /game/{lobby_id}/status` exposes round, state, player count, and submission
counts without exposing roles or questions. Submitted image keys are included
only during voting so players can inspect each answer before voting. At start, Orchestrator
reserves disjoint question pairs from the existing Questions list route so
later rounds never reuse a question. When no pairs remain, the game becomes
`finished`. Questions added after the game starts are available to future
games, not this game's reserved queue.

**Regular hosts still cannot start a game.** Questions' existing
`GET /questions/round` requires an admin JWT. Orchestrator currently forwards
the caller's JWT to that route, so an admin who is also the lobby host can
exercise the Orchestrator start endpoint, but a regular host receives 501.
Lobby forwards the host's token, so a regular host receives an Orchestrator
error until Questions provides a service-authorized round endpoint. Lobby's
start route can be retried after a failed call. Lobby's internal state, round,
and vote-read routes are currently unauthenticated and should be secured before
exposure outside the cluster.
The Orchestrator manifest applies its own Redis StatefulSet; local runs need
Redis available at `REDIS_URL`. Browser clients need a reachable Orchestrator
URL and `CORS_ORIGINS` set to the frontend origin.

Submit `cloudbuild.yaml` with the repository root as the source context.
