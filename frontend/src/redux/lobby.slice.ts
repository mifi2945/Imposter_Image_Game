import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { Lobby } from "~/models/lobby.model";
import { getLobbies } from "./lobby.thunks";

export interface LobbyState {
    isLoading: boolean;
    errorMessage: string | undefined;
    lobbies: Lobby[];
    currentLobby: Lobby | null;
}

const initialState: LobbyState = {
    isLoading: false,
    errorMessage: "",
    lobbies: [],
    currentLobby: null,
};

const slice = createSlice({
    name: "lobby",
    initialState,
    reducers: {
        reset(state) {
            Object.assign(state, initialState);
        },
        clearError(state) {
            state.errorMessage = "";
        },
        setCurrentLobby(state, action: PayloadAction<Lobby | null>) {
            state.currentLobby = action.payload;
        },
        removeLobby(state, action: PayloadAction<string>) {
            state.lobbies = state.lobbies.filter((lobby) => lobby.lobby_id !== action.payload);
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(getLobbies.pending, (state) => {
                state.isLoading = true;
                state.errorMessage = "";
            })
            .addCase(getLobbies.fulfilled, (state, action) => {
                state.isLoading = false;
                state.lobbies = action.payload;
            })
            .addCase(getLobbies.rejected, (state, action) => {
                state.isLoading = false;
                state.errorMessage = action.error.message;
            });
    },
});

export const lobbySlice = {
    ...slice,
    actions: {
        ...slice.actions,
        getLobbies,
    },
};
