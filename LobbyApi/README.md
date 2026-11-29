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

GET /lobbies/{lobby_id}
Get a lobby by id
No authentication required
200 - Returns a Lobby object
404 - Lobby not found

GET /lobbies/{lobby_id}/state
Get the lobby state
No authentication required
200 - Returns {"state": string}
404 - Lobby not found

PUT /lobbies/{lobby_id}/state
Set the lobby state
Body: {"state": string}
No authentication required
200 - Returns the updated state
404 - Lobby not found

GET /lobbies/{lobby_id}/round
Get the current round
No authentication required
200 - Returns {"round": number}
404 - Lobby not found

PUT /lobbies/{lobby_id}/round
Set the current round
Body: {"round": non-negative number}
No authentication required
200 - Returns the updated round
404 - Lobby not found

GET /lobbies/{lobby_id}/users
Get the usernames in the lobby
No authentication required
200 - Returns {"usernames": string[]}
404 - Lobby not found

POST /lobbies/{lobby_id}/join/
Join a lobby
200 - Success
400 - User is already in a lobby, lobby is full, or game has started
401 - Unauthorized
404 - Lobby not found

POST /lobbies/{lobby_id}/start
Start a lobby
Changes the lobby state to starting
200 - Success
400 - Lobby is not waiting for players
401 - Unauthorized
403 - Only the lobby owner can start the game
404 - Lobby not found

DELETE /lobbies/{lobby_id}/removePlayer/{username}
Remove a player from a lobby
Admins can remove anyone; users can remove themselves
If the owner is removed, another player becomes the owner
If the last player is removed, the lobby is deleted
401 - Unauthorized
403 - Not allowed to remove this user
404 - Lobby or user not found

POST /lobbies/{lobby_id}/vote
Vote for another player
suspect_username: string (query parameter)
Votes are stored per round; a player's new vote replaces their previous vote in that round
200 - Returns the voter, suspect, and round
400 - Lobby is not in the voting state or vote is invalid
401 - Unauthorized
403 - User is not a lobby member
404 - Lobby not found

GET /lobbies/{lobby_id}/votes
Get the votes as a username-to-suspect_username object
Optional query parameter: round_id (defaults to the current round)
No authentication required
200 - Returns current votes
404 - Lobby not found

GET /lobbies/{lobby_id}/votes/{round}
Get the votes for a specific round
No authentication required
200 - Returns votes for that round
404 - Lobby not found
