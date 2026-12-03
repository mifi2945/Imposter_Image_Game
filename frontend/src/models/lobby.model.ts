export interface LobbyInfo {
    name: string;
    host_username: string;
    created_at: string;
    max_players: number;
    private: boolean;
}

export interface Lobby {
    lobby_id: string;
    info: LobbyInfo;
    code: string;
    state: string;
    usernames: string[];
    round: number;
}
