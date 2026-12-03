import { useEffect, useState, type FormEvent } from "react";
import {
    Alert,
    Button,
    Group,
    Paper,
    ScrollArea,
    Stack,
    Text,
    TextInput,
    Title,
} from "@mantine/core";
import { getServiceUrls } from "~/api";
import { sendChatMessage, type ChatMessage } from "~/api/chat.hub";

interface ChatPanelProps {
    lobbyId: string;
    accessToken: string;
}

function formatTimestamp(value: string) {
    return new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
    }).format(new Date(value));
}

export function ChatPanel({ lobbyId, accessToken }: ChatPanelProps) {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [draft, setDraft] = useState("");
    const [connection, setConnection] = useState<"connecting" | "connected" | "disconnected">(
        "connecting",
    );
    const [errorMessage, setErrorMessage] = useState<string>();
    const [isSending, setIsSending] = useState(false);

    useEffect(() => {
        let isActive = true;
        setMessages([]);
        setConnection("connecting");
        setErrorMessage(undefined);

        const url = new URL(`${getServiceUrls().chat}/ws/${encodeURIComponent(lobbyId)}`);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        const socket = new WebSocket(url);

        socket.onopen = () => {
            socket.send(JSON.stringify({ access_token: accessToken }));
        };
        socket.onmessage = (event: MessageEvent<string>) => {
            try {
                const payload = JSON.parse(event.data) as {
                    type?: string;
                    messages?: ChatMessage[];
                    message?: ChatMessage;
                };
                if (payload.type === "history" && payload.messages) {
                    setMessages(payload.messages);
                    setConnection("connected");
                } else if (payload.type === "message" && payload.message) {
                    const incoming = payload.message;
                    setMessages((current) =>
                        current.some((message) => message.id === incoming.id)
                            ? current
                            : [...current, incoming],
                    );
                }
            } catch {
                setErrorMessage("Received an invalid chat update.");
            }
        };
        socket.onerror = () => {
            if (isActive) {
                setConnection("disconnected");
                setErrorMessage("Unable to connect to lobby chat.");
            }
        };
        socket.onclose = (event) => {
            if (isActive) {
                setConnection("disconnected");
                if (event.code === 4401 || event.code === 4403) {
                    setErrorMessage("You are not allowed to access this lobby chat.");
                }
            }
        };

        return () => {
            isActive = false;
            socket.close();
        };
    }, [accessToken, lobbyId]);

    async function submitMessage(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const message = draft.trim();
        if (!message || connection !== "connected") {
            return;
        }

        setIsSending(true);
        setErrorMessage(undefined);
        try {
            await sendChatMessage(lobbyId, message);
            setDraft("");
        } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : "Unable to send message.");
        } finally {
            setIsSending(false);
        }
    }

    return (
        <Paper withBorder p="md" radius="sm">
            <Stack gap="sm">
                <Group justify="space-between" align="center">
                    <Title order={2}>Lobby chat</Title>
                    <Text size="sm" c="dimmed">
                                                {connection === "connected"
                                                        ? "Connected"
                                                        : connection === "connecting"
                                                            ? "Connecting"
                                                            : "Disconnected"}
                    </Text>
                </Group>
                <ScrollArea h={240} offsetScrollbars>
                    <Stack gap="sm" pr="sm">
                        {messages.length === 0 ? (
                            <Text size="sm" c="dimmed">
                                No messages yet.
                            </Text>
                        ) : (
                            messages.map((message) => (
                                <div key={message.id}>
                                    <Text size="xs" c="dimmed">
                                        {message.username} · {formatTimestamp(message.created_at)}
                                    </Text>
                                    <Text style={{ overflowWrap: "anywhere" }}>
                                        {message.message}
                                    </Text>
                                </div>
                            ))
                        )}
                    </Stack>
                </ScrollArea>
                {errorMessage && <Alert color="red">{errorMessage}</Alert>}
                <form onSubmit={(event) => void submitMessage(event)}>
                    <Group align="end" gap="sm">
                        <TextInput
                            aria-label="Chat message"
                            placeholder="Write a message"
                            maxLength={500}
                            value={draft}
                            onChange={(event) => setDraft(event.currentTarget.value)}
                            disabled={connection !== "connected" || isSending}
                            style={{ flex: 1 }}
                        />
                        <Button
                            type="submit"
                            disabled={!draft.trim() || connection !== "connected"}
                            loading={isSending}
                        >
                            Send
                        </Button>
                    </Group>
                </form>
            </Stack>
        </Paper>
    );
}