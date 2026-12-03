import { createAsyncThunk } from "@reduxjs/toolkit";
import type { State } from "./store";
import { accountsHub, authHub } from "~/api";
import { validationHelpers } from "~/helpers";

export const signIn = createAsyncThunk(
    "auth/signIn",
    async (parameters: { username: string; password: string }) => {
        const { username, password } = parameters;

        validationHelpers.validateUsername(username);
        validationHelpers.validatePassword(password);

        return await authHub.signIn(parameters);
    },
    // this third argument is really weird syntax.
    // but basically what is says is if we are already loading
    // don't try to login again
    {
        condition: (_, { getState }) => {
            const {
                auth: { isLoading },
            } = getState() as State;
            if (isLoading) {
                return false;
            }
        },
    },
);

export const signUp = createAsyncThunk(
    "auth/signUp",
    async (parameters: { username: string; password: string }) => {
        const { username, password } = parameters;

        validationHelpers.validateUsername(username);
        validationHelpers.validatePassword(password);

        return await authHub.signUp(parameters);
    },
    {
        condition: (_, { getState }) => {
            const {
                auth: { isLoading },
            } = getState() as State;
            if (isLoading) {
                return false;
            }
        },
    },
);

export const signUpAdmin = createAsyncThunk(
    "auth/signUpAdmin",
    async (parameters: { username: string; password: string }) => {
        const { username, password } = parameters;

        validationHelpers.validateUsername(username);
        validationHelpers.validatePassword(password);

        return authHub.signUpAdmin(parameters);
    },
    {
        condition: (_, { getState }) => {
            const {
                auth: { isLoading },
            } = getState() as State;
            return !isLoading;
        },
    },
);

export const getAccount = createAsyncThunk(
    "auth/getAccount",
    async () => {
        return await accountsHub.getAccount();
    },
    {
        condition: (_, { getState }) => {
            const {
                auth: { isLoading },
            } = getState() as State;
            if (isLoading) {
                return false;
            }
        },
    },
);
