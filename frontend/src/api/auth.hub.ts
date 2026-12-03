import { executeRequest, requestRefreshedAccessToken, send } from "./hub";
import { getServiceUrls } from "./service-urls";

interface AccountsTokenResponse {
    access_token: string;
    refresh_token: string;
}

export interface SignUpRequest {
    username: string;
    password: string;
}

export interface SignUpResponse {
    accessToken: string;
    refreshToken: string;
}

export async function signUp(request: SignUpRequest) {
    const response = await send<AccountsTokenResponse>({
        baseUrl: getServiceUrls().accounts,
        endpoint: "/sign_up",
        method: "POST",
        authorization: "None",
        body: request,
    });

    return {
        accessToken: response.access_token,
        refreshToken: response.refresh_token,
    };
}

export async function signUpAdmin(request: SignUpRequest) {
    const response = await send<AccountsTokenResponse>({
        baseUrl: getServiceUrls().accounts,
        endpoint: "/sign_up_admin",
        method: "POST",
        authorization: "None",
        body: request,
    });

    return {
        accessToken: response.access_token,
        refreshToken: response.refresh_token,
    };
}

export interface SignInRequest {
    username: string;
    password: string;
}

export interface SignInResponse {
    accessToken: string;
    refreshToken: string;
}

export async function signIn(request: SignInRequest) {
    const response = await send<AccountsTokenResponse>({
        baseUrl: getServiceUrls().accounts,
        endpoint: "/sign_in",
        method: "POST",
        authorization: "None",
        body: request,
    });

    return {
        accessToken: response.access_token,
        refreshToken: response.refresh_token,
    };
}

export async function logout() {
    await executeRequest({
        baseUrl: getServiceUrls().accounts,
        endpoint: "/logout",
    });
}

export interface TokenRequest {
    username: string;
    refreshToken: string;
}

export interface TokenResponse {
    accessToken: string;
}

export async function exchangeRefreshToken(request: TokenRequest) {
    return {
        accessToken: await requestRefreshedAccessToken(request.username, request.refreshToken),
    } satisfies TokenResponse;
}
