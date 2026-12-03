import { executeRequest, send } from "./hub";
import { getServiceUrls } from "./service-urls";
import { Lobby, LobbyInfo } from "~/models";

export type NewLobbyRequestBody = LobbyInfo;

export async function getLobbies() {
    return send<Lobby[]>({
        baseUrl: getServiceUrls().lobby,
        endpoint: "/lobbies/",
    });
}

export async function deleteLobby(id: string) {
    const query = new URLSearchParams({ lobby_id: id });
    await executeRequest({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/?${query.toString()}`,
        method: "DELETE",
    });
}

export async function getLobby(id: string) {
    return send<Lobby>({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/${encodeURIComponent(id)}`,
    });
}

export async function startLobby(id: string) {
    await executeRequest({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/${encodeURIComponent(id)}/start`,
        method: "POST",
    });
}

export async function joinLobby(id: string) {
    await executeRequest({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/${encodeURIComponent(id)}/join/`,
        method: "POST",
    });
}

export async function leaveLobby(id: string, username: string) {
    await executeRequest({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/${encodeURIComponent(id)}/removePlayer/${encodeURIComponent(username)}`,
        method: "DELETE",
    });
}

export interface LobbyVoteResponse {
    username: string;
    suspect_username: string;
    round: number;
}

export async function submitLobbyVote(lobbyId: string, suspectUsername: string) {
    const query = new URLSearchParams({ suspect_username: suspectUsername });
    return send<LobbyVoteResponse>({
        baseUrl: getServiceUrls().lobby,
        endpoint: `/lobbies/${encodeURIComponent(lobbyId)}/vote?${query}`,
        method: "POST",
    });
}

export async function createLobby(body: NewLobbyRequestBody) {
    return send<Lobby>({
        baseUrl: getServiceUrls().lobby,
        endpoint: "/lobbies/new",
        method: "POST",
        body,
    });
}
