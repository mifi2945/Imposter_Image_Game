import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Card, Group, Stack, Text } from "@mantine/core";
import { lobbyHub } from "~/api";
import { useAppSelector } from "~/hooks";
import type { Lobby } from "~/models";

export interface LobbyCardProps {
    lobby: Lobby;
}

export function LobbyCard({ lobby }: LobbyCardProps) {
    const username = useAppSelector((state) => state.auth.account.username);
    const navigate = useNavigate();
    const [isJoining, setIsJoining] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string>();
    const isMember = lobby.usernames.some(
        (player) => player.toLowerCase() === username.toLowerCase(),
    );

    const joinLobby = async () => {
        setIsJoining(true);
        setErrorMessage(undefined);
        try {
            await lobbyHub.joinLobby(lobby.lobby_id);
            void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
        } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : "Unable to join lobby.");
        } finally {
            setIsJoining(false);
        }
    };

    return (
        <Card withBorder radius="md" padding="lg">
            <Stack gap="sm">
                <Group justify="space-between" align="flex-start">
                    <div>
                        <Text fw={600} size="lg">
                            {lobby.info.name}
                        </Text>
                        <Text c="dimmed" size="sm">
                            Code: {lobby.code}
                        </Text>
                    </div>
                    <Text size="sm">Round {lobby.round}</Text>
                </Group>
                <Text size="sm">
                    {lobby.usernames.length} {lobby.usernames.length === 1 ? "player" : "players"}
                </Text>
                {errorMessage && <Alert color="red">{errorMessage}</Alert>}
                {isMember ? (
                    <Button
                        component={Link}
                        to={`/game/${encodeURIComponent(lobby.lobby_id)}`}
                        variant="light"
                    >
                        Open game
                    </Button>
                ) : (
                    <Button
                        onClick={() => void joinLobby()}
                        loading={isJoining}
                        disabled={lobby.state !== "waiting_for_players"}
                        variant="light"
                    >
                        {lobby.state === "waiting_for_players" ? "Join lobby" : "Game in progress"}
                    </Button>
                )}
            </Stack>
        </Card>
    );
}
