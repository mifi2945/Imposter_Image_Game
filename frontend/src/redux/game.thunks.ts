import { createAsyncThunk } from "@reduxjs/toolkit";
import { gameHub, lobbyHub } from "~/api";

export const startGame = createAsyncThunk(
    "game/start",
    async ({ lobbyId, lobbyState }: { lobbyId: string; lobbyState: string }) => {
        if (lobbyState === "waiting_for_players" || lobbyState === "starting") {
            await lobbyHub.startLobby(lobbyId);
        }
        return gameHub.getGameStatus(lobbyId);
    },
);

export const getGameStatus = createAsyncThunk("game/getStatus", async (lobbyId: string) =>
    gameHub.getGameStatus(lobbyId),
);

export const getPlayerQuestion = createAsyncThunk(
    "game/getPlayerQuestion",
    async (lobbyId: string) => gameHub.getPlayerQuestion(lobbyId),
);

export const submitGameVote = createAsyncThunk(
    "game/submitVote",
    async ({
        lobbyId,
        round,
        suspectUsername,
    }: {
        lobbyId: string;
        round: number;
        suspectUsername: string;
    }) => gameHub.submitVote(lobbyId, round, suspectUsername),
);
