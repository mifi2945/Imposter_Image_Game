import { send } from "./hub";
import { getServiceUrls } from "./service-urls";
import { Account } from "~/models";

export interface GetAccountResponse {
    account: Account;
}

export interface AccountStat {
    username: string;
    points: number;
}

export async function getAccount() {
    return await send<GetAccountResponse>({
        baseUrl: getServiceUrls().accounts,
        endpoint: "/accounts/me",
    });
}

export async function getStats(limit = 50) {
    return await send<AccountStat[]>({
        baseUrl: getServiceUrls().accounts,
        endpoint: `/stats?n=${limit}`,
    });
}
