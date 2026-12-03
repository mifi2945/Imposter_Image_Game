import { getServiceUrls } from "./service-urls";
// API hub. This file contains helper functions which will make calling our api easier.
import { type State, type Store } from "~/redux";

class HttpError extends Error {
    public readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = "HttpError";
        this.status = status;
    }
}

export type HttpMethod = "GET" | "PUT" | "POST" | "PATCH" | "DELETE";
export type AuthorizationOption = "Bearer" | "None";

export interface RequestOptions {
    baseUrl?: string;
    endpoint: string;
    method?: HttpMethod;
    authorization?: AuthorizationOption;
    body?: object | string | FormData;
}

let lateBoundStore: Store | null;

export function bindStore(store: Store) {
    lateBoundStore = store;
}

function getStore() {
    if (lateBoundStore == null) {
        throw new Error("Redux store hasn't been bound yet.");
    }

    return lateBoundStore;
}

function isFormDataBody(body: RequestOptions["body"]): body is FormData {
    return typeof FormData !== "undefined" && body instanceof FormData;
}

function buildHeaders(accessToken: string, body: RequestOptions["body"]) {
    return {
        ...(!isFormDataBody(body) && { "Content-Type": "application/json" }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
    };
}

function buildBody(body: RequestOptions["body"]) {
    switch (typeof body) {
        case "undefined":
            return undefined;
        case "string":
            return body;
        case "object":
            if (isFormDataBody(body)) {
                return body;
            }
            return JSON.stringify(body);
    }
}

export async function executeRequest(request: RequestOptions) {
    const {
        baseUrl = getServiceUrls().accounts,
        endpoint,
        method = "GET",
        authorization = "Bearer",
        body,
    } = request;
    const url = `${baseUrl}${endpoint}`;

    let accessToken = "";

    if (authorization === "Bearer") {
        const state = getStore().getState() as State;
        accessToken = state.auth.accessToken;
    }

    const response = await fetch(url, {
        method,
        headers: buildHeaders(accessToken, body),
        body: buildBody(body),
    });

    if (!response.ok) {
        throw new HttpError(response.status, await response.text());
    }

    return response;
}

export async function send<T>(request: RequestOptions) {
    const response = await executeRequest(request);
    return (await response.json()) as T;
}

export async function fallback<T>(request: RequestOptions, defaultValue: T) {
    try {
        const response = await executeRequest(request);
        return (await response.json()) as T;
    } catch {
        return defaultValue;
    }
}
