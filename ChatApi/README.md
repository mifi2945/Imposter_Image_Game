# ChatApi

ChatApi stores lobby chat messages in Redis and broadcasts new messages to connected
clients over WebSockets. The latest 100 messages per lobby are retained for 24 hours.

## Endpoints

- `POST /messages` accepts `{ "lobby_id": "...", "message": "..." }` with a
	user bearer token. The user must belong to that lobby. Orchestrator exposes this
	operation at `POST /message/chat` using its service-account bearer token and
	`X-Acting-User` set to the verified player name. Chat checks that player's
	lobby membership and records the message under their name.
- `WS /ws/{lobby_id}` accepts a JSON authentication frame after connecting:
	`{ "access_token": "..." }`. The service sends a `history` event, then a
	`message` event for each new lobby message.
- `GET /health` reports service health.

The WebSocket message envelopes are `{ "type": "history", "messages": [...] }`
and `{ "type": "message", "message": {...} }`.

## Configuration

Set `REDIS_URL`, `ACCOUNTS_API_URL`, and `LOBBY_API_URL` for the deployment.
ChatApi uses AccountsApi's public key to validate user tokens and LobbyApi to
verify membership. Redis stores history and distributes live events between
ChatApi replicas.
