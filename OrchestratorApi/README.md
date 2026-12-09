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
Deployment supplies these using internal Kubernetes DNS names.
Set `REDIS_URL` for game state storage. Authenticated `POST /message/chat`
sends a lobby message to ChatApi using Orchestrator's service token and the
verified player's username.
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
which reads Lobby's vote map. After all players vote, the round enters
`finished`. The host can then call `POST /game/{lobby_id}/next-round` to reopen
the lobby in `waiting_for_players`, where players can join or leave. When the
host starts the lobby again, Orchestrator uses its current player list to assign
roles and begin the next round. Other players see the change through status polling.
`GET /game/{lobby_id}/status` exposes round, state, player count, and submission
counts without exposing roles while players are answering or voting. Submitted
image keys and the actual question are available during voting and after the
round finishes. Only at `finished` does the response include `round_result`
with the impostor's username and Lobby's voter-to-suspect map. Orchestrator
fetches only one question pair at a time from Questions and keeps the IDs used
by this game. Questions excludes those IDs when selecting a later round. If no
unused pair remains, the lobby start request returns 409 and the lobby stays
open for players. When the final vote arrives, each player who voted for the
impostor earns one point; the impostor earns one point for every vote for someone
else. Orchestrator sends the round's awards to Accounts before marking Lobby
finished. Accounts increments totals atomically and records the round so
retries cannot award it twice. Reopening the lobby clears the previous round's
result; Orchestrator does not retain round history, while Accounts retains the
award record and cumulative scores.

Accounts exposes `POST /create_service_account` (localhost only) and
`POST /sign_in_service_account`. Create an account named `accounts`
once, then set `SERVICE_ACCOUNT_PASSWORD` to its password. Orchestrator uses the
player's JWT to verify incoming requests, signs in to Accounts as `accounts`,
and caches its service JWT for up to one week. All outbound proxy calls to Lobby,
Questions, Files, Chat, and Accounts carry that JWT.
The Accounts sign-in request itself uses the configured name and password.
For chat, Orchestrator also sends the verified player's username as
`X-Acting-User`; Chat checks that player's lobby membership and stores the
message under their name. Questions accepts any verified service-role JWT on
`GET /questions/round`; question creation and deletion remain admin only.
Without the password or if sign-in fails, dependent requests return 503.
Lobby's start route can be retried after a failed call. Lobby's internal state, round,
and vote-read routes now require a service-role JWT; Orchestrator sends its
service-account JWT to those routes.
Requests use `X-Trace-ID` for correlated logs. Orchestrator keeps a valid
incoming ID or generates one, returns it in the response, and forwards it to
downstream HTTP services.
The Orchestrator manifest applies its own Redis StatefulSet; local runs need
Redis available at `REDIS_URL`. Browser clients need a reachable Orchestrator
URL and `CORS_ORIGINS` set to the frontend origin.

Submit `cloudbuild.yaml` with the repository root as the source context.
