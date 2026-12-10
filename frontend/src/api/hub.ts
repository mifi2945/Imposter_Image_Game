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
let refreshPromise: Promise<string> | null = null;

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

function buildTraceId() {
    // Fallback for HTTP / non-secure contexts
    // LOL we are HTTP LOL LOL LOLLLO
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);

    // Set version (4) and variant (10xx) bits per RFC 4122
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function buildHeaders(accessToken: string, body: RequestOptions["body"]) {
    return {
        ...(!isFormDataBody(body) && { "Content-Type": "application/json" }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        "X-Trace-ID": buildTraceId(),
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

export async function requestRefreshedAccessToken(username: string, refreshToken: string) {
    const response = await fetch(`${getServiceUrls().accounts}/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Trace-ID": buildTraceId() },
        body: JSON.stringify({ username, refresh_token: refreshToken }),
    });

    if (!response.ok) {
        throw new HttpError(response.status, await response.text());
    }

    const payload = (await response.json()) as { access_token?: unknown };
    if (typeof payload.access_token !== "string" || payload.access_token.length === 0) {
        throw new HttpError(502, "Accounts service returned an invalid refresh response");
    }

    return payload.access_token;
}

async function getReplacementAccessToken(store: Store, failedAccessToken: string) {
    const auth = (store.getState() as State).auth;
    if (auth.accessToken && auth.accessToken !== failedAccessToken) {
        return auth.accessToken;
    }

    if (!auth.account.username || !auth.refreshToken) {
        store.dispatch({ type: "auth/reset" });
        throw new HttpError(401, "Authentication required");
    }

    if (!refreshPromise) {
        const { username } = auth.account;
        const { refreshToken } = auth;
        refreshPromise = requestRefreshedAccessToken(username, refreshToken)
            .then((accessToken) => {
                store.dispatch({
                    type: "auth/setTokens",
                    payload: { accessToken, refreshToken },
                });
                return accessToken;
            })
            .catch((error: unknown) => {
                if (error instanceof HttpError && [400, 403].includes(error.status)) {
                    store.dispatch({ type: "auth/reset" });
                }
                throw error;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }

    return refreshPromise;
}

export function refreshCurrentAccessToken(failedAccessToken: string) {
    return getReplacementAccessToken(getStore(), failedAccessToken);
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

    let response = await fetch(url, {
        method,
        headers: buildHeaders(accessToken, body),
        body: buildBody(body),
    });

    if (response.status === 401 && authorization === "Bearer") {
        const store = getStore();
        const replacementAccessToken = await getReplacementAccessToken(store, accessToken);
        response = await fetch(url, {
            method,
            headers: buildHeaders(replacementAccessToken, body),
            body: buildBody(body),
        });
    }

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
