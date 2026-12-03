import { createSlice } from "@reduxjs/toolkit";
import { getGameStatus, getPlayerQuestion, startGame, submitGameVote } from "./game.thunks";
import type { GameProgress, PlayerQuestion } from "~/api/game.hub";

export interface GameState {
    progress: GameProgress | null;
    question: PlayerQuestion | null;
    isStarting: boolean;
    isVoting: boolean;
    errorMessage: string | undefined;
}

const initialState: GameState = {
    progress: null,
    question: null,
    isStarting: false,
    isVoting: false,
    errorMessage: "",
};

const slice = createSlice({
    name: "game",
    initialState,
    reducers: {
        reset: () => initialState,
        clearError(state) {
            state.errorMessage = "";
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(startGame.pending, (state) => {
                state.isStarting = true;
                state.errorMessage = "";
            })
            .addCase(startGame.fulfilled, (state, action) => {
                state.isStarting = false;
                state.progress = {
                    lobby_id: action.payload.lobby_id,
                    round: action.payload.round,
                    state: action.payload.state,
                    player_count: action.payload.player_count,
                    num_answers: 0,
                    num_votes: 0,
                };
            })
            .addCase(startGame.rejected, (state, action) => {
                state.isStarting = false;
                state.errorMessage = action.error.message;
            })
            .addCase(getGameStatus.pending, (state) => {
                state.errorMessage = "";
            })
            .addCase(getGameStatus.fulfilled, (state, action) => {
                if (state.progress?.round !== action.payload.round) {
                    state.question = null;
                }
                state.progress = action.payload;
            })
            .addCase(getGameStatus.rejected, (state, action) => {
                state.errorMessage = action.error.message;
            })
            .addCase(getPlayerQuestion.fulfilled, (state, action) => {
                state.question = action.payload;
            })
            .addCase(getPlayerQuestion.rejected, (state, action) => {
                state.errorMessage = action.error.message;
            })
            .addCase(submitGameVote.pending, (state) => {
                state.isVoting = true;
                state.errorMessage = "";
            })
            .addCase(submitGameVote.fulfilled, (state, action) => {
                state.isVoting = false;
                state.progress = action.payload;
            })
            .addCase(submitGameVote.rejected, (state, action) => {
                state.isVoting = false;
                state.errorMessage = action.error.message;
            });
    },
});

export const gameSlice = {
    ...slice,
    actions: {
        ...slice.actions,
        startGame,
        getGameStatus,
        getPlayerQuestion,
        submitGameVote,
    },
};
