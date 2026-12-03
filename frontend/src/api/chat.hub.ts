import { getServiceUrls } from "./service-urls";
import { send } from "./hub";

export interface ChatMessage {
    id: string;
    lobby_id: string;
    username: string;
    message: string;
    created_at: string;
}

export function sendChatMessage(lobbyId: string, message: string) {
    return send<ChatMessage>({
        baseUrl: getServiceUrls().orchestrator,
        endpoint: "/message/chat",
        method: "POST",
        body: { lobby_id: lobbyId, message },
    });
}