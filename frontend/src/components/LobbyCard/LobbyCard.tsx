import { useState } from "react";
import { jwtDecode } from "jwt-decode";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Card, Group, Modal, Stack, Text } from "@mantine/core";
import { lobbyHub } from "~/api";
import { useAppSelector } from "~/hooks";
import { AccountRole, type Lobby } from "~/models";

export interface LobbyCardProps {
    lobby: Lobby;
    onLobbyDeleted?: () => void;
}

export function LobbyCard({ lobby, onLobbyDeleted }: LobbyCardProps) {
    const { accessToken, account } = useAppSelector((state) => state.auth);
    const username = account.username;
    const navigate = useNavigate();
    const [isJoining, setIsJoining] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string>();
    let tokenRole = "";
    try {
        tokenRole = jwtDecode<{ role?: string }>(accessToken).role ?? "";
    } catch {
        tokenRole = "";
    }
    const isAdmin = account.role === AccountRole.Admin || tokenRole === "admin";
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

    const deleteLobby = async () => {
        setIsDeleting(true);
        setErrorMessage(undefined);
        try {
            await lobbyHub.deleteLobby(lobby.lobby_id);
            setIsDeleteConfirmationOpen(false);
            onLobbyDeleted?.();
        } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : "Unable to delete lobby.");
        } finally {
            setIsDeleting(false);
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
                <Group gap="sm">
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
                            {lobby.state === "waiting_for_players"
                                ? "Join lobby"
                                : "Game in progress"}
                        </Button>
                    )}
                    {isAdmin && (
                        <Button
                            color="red"
                            variant="light"
                            onClick={() => setIsDeleteConfirmationOpen(true)}
                        >
                            Delete lobby
                        </Button>
                    )}
                </Group>
                <Modal
                    opened={isDeleteConfirmationOpen}
                    onClose={() => setIsDeleteConfirmationOpen(false)}
                    title="Delete lobby?"
                    centered
                >
                    <Stack gap="md">
                        <Text>
                            This will permanently delete {lobby.info.name} and remove it for all
                            players.
                        </Text>
                        <Group justify="flex-end">
                            <Button
                                variant="default"
                                onClick={() => setIsDeleteConfirmationOpen(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                color="red"
                                loading={isDeleting}
                                onClick={() => void deleteLobby()}
                            >
                                Delete lobby
                            </Button>
                        </Group>
                    </Stack>
                </Modal>
            </Stack>
        </Card>
    );
}
