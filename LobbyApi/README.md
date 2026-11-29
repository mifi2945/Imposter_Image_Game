Lobby Object:
info: LobbyInfo
code: string (entry code; empty for private lobbies)
state: string
usernames: string[]
round: number

LobbyInfo:
name: string
host_username: string
created_at: string
max_players: number
private: boolean

GET /lobbies/
Get all stored lobbies
200 - Returns a list of Lobby objects
401 - Unauthorized

POST /lobbies/new
Create a new lobby
Body: LobbyInfo
name: string
host_username: string (replaced by the authenticated username)
created_at: string
max_players: number
private: boolean
201 - Created, returns a Lobby object
400 - User is already in a lobby
401 - Unauthorized
422 - Validation failed

GET /lobbies/{lobby_id}/
Get a lobby by id
Not implemented (501)

POST /lobbies/{lobby_id}/join/
Join a lobby
Not implemented (501)

POST /lobbies/{lobby_id}/start/
Start a lobby
Not implemented (501)

DELETE /lobbies/{lobby_id}/removePlayer/{username}
Remove a player from a lobby
Not implemented (501)

POST /lobbies/{lobby_id}/vote
Vote for a suspect
suspect_username: string (query parameter)
Not implemented (501)

GET /lobbies/{lobby_id}/votes
Not registered
