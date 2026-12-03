import { send } from "./hub";
import { getServiceUrls } from "./service-urls";
import type { Question } from "~/models";

export type ServerGameState =
    | "waiting_for_players"
    | "assigning_roles"
    | "pending_answers"
    | "voting"
    | "finished";

export interface GameProgress {
    lobby_id: string;
    round: number;
    state: ServerGameState;
    player_count: number;
    num_answers: number;
    num_votes: number;
}

export interface GameStartResponse {
    lobby_id: string;
    round: number;
    state: ServerGameState;
    player_count: number;
}

export interface PlayerQuestion {
    round: number;
    is_impostor: boolean;
    question: Question;
}

export async function startGame(lobbyId: string) {
    return send<GameStartResponse>({
        baseUrl: getServiceUrls().orchestrator,
        endpoint: `/game/startGame/${encodeURIComponent(lobbyId)}`,
        method: "POST",
    });
}

export async function getGameStatus(lobbyId: string) {
    return send<GameProgress>({
        baseUrl: getServiceUrls().orchestrator,
        endpoint: `/game/${encodeURIComponent(lobbyId)}/status`,
    });
}

export async function getPlayerQuestion(lobbyId: string) {
    return send<PlayerQuestion>({
        baseUrl: getServiceUrls().orchestrator,
        endpoint: `/game/${encodeURIComponent(lobbyId)}/question`,
    });
}

export async function submitVote(lobbyId: string, round: number, suspectUsername: string) {
    return send<GameProgress>({
        baseUrl: getServiceUrls().orchestrator,
        endpoint: `/votes/${encodeURIComponent(lobbyId)}`,
        method: "POST",
        body: { round, suspect_username: suspectUsername },
    });
}
