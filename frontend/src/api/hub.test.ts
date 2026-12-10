import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { authHub } from "~/api";
import { bindStore, send } from "./hub";
import { authSlice, createStore } from "~/redux";

describe("authenticated API requests", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        bindStore(createStore());
    });

    it("refreshes an expired access token and retries the request once", async () => {
        const store = createStore();
        store.dispatch(
            authSlice.actions.signIn.fulfilled(
                { accessToken: "expired-access", refreshToken: "refresh-secret" },
                "sign-in-request",
                { username: "alice", password: "password" },
            ),
        );
        bindStore(store);

        const fetchMock = vi.fn<typeof fetch>();
        fetchMock
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockResolvedValueOnce(
                new Response(JSON.stringify({ access_token: "renewed-access" }), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                }),
            )
            .mockResolvedValueOnce(
                new Response(JSON.stringify([{ username: "alice", points: 2400 }]), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                }),
            );
        vi.stubGlobal("fetch", fetchMock);

        const result = await send<Array<{ username: string; points: number }>>({
            baseUrl: "https://accounts.example",
            endpoint: "/stats",
        });

        expect(result).toEqual([{ username: "alice", points: 2400 }]);
        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
            Authorization: "Bearer expired-access",
        });
        expect(fetchMock.mock.calls[1][0]).toBe("http://127.0.0.1:8000/refresh");
        expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string)).toEqual({
            username: "alice",
            refresh_token: "refresh-secret",
        });
        expect(fetchMock.mock.calls[2][1]?.headers).toMatchObject({
            Authorization: "Bearer renewed-access",
        });
        const traceIds = fetchMock.mock.calls.map(([, options]) =>
            new Headers(options?.headers).get("X-Trace-ID"),
        );
        expect(traceIds).toHaveLength(3);
        expect(traceIds.every((traceId) => traceId !== null && /^[0-9a-f-]{36}$/i.test(traceId))).toBe(
            true,
        );
        expect(new Set(traceIds).size).toBe(3);
        expect(store.getState().auth.accessToken).toBe("renewed-access");
        expect(store.getState().auth.refreshToken).toBe("refresh-secret");
    });

    it("calls Accounts logout with the current access token", async () => {
        const store = createStore();
        store.dispatch(
            authSlice.actions.signIn.fulfilled(
                { accessToken: "active-access", refreshToken: "refresh-secret" },
                "sign-in-request",
                { username: "alice", password: "password" },
            ),
        );
        bindStore(store);

        const fetchMock = vi
            .fn<typeof fetch>()
            .mockResolvedValue(new Response(null, { status: 204 }));
        vi.stubGlobal("fetch", fetchMock);

        await authHub.logout();

        expect(fetchMock).toHaveBeenCalledOnce();
        expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:8000/logout");
        expect(fetchMock.mock.calls[0][1]?.method).toBe("GET");
        expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
            Authorization: "Bearer active-access",
        });
    });
});
