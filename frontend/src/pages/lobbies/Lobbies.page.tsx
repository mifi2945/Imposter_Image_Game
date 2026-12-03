import { useEffect, useState, type SubmitEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
    Alert,
    Button,
    Card,
    Container,
    NumberInput,
    Stack,
    Switch,
    Text,
    TextInput,
    Title,
} from "@mantine/core";
import { lobbyHub } from "~/api";
import { LobbyCard } from "~/components/LobbyCard/LobbyCard";
import { useActions, useAppSelector } from "~/hooks";
import { lobbySlice } from "~/redux";

export function LobbiesPage() {
    const navigate = useNavigate();
    const { getLobbies, removeLobby } = useActions(lobbySlice.actions);
    const { accessToken, account } = useAppSelector((state) => state.auth);
    const { errorMessage, isLoading, lobbies } = useAppSelector((state) => state.lobby);
    const [lobbyName, setLobbyName] = useState("");
    const [maxPlayers, setMaxPlayers] = useState<number | string>(4);
    const [isPrivate, setIsPrivate] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [createError, setCreateError] = useState<string>();
    const [lobbyCode, setLobbyCode] = useState("");
    const [isJoining, setIsJoining] = useState(false);
    const [joinError, setJoinError] = useState<string>();

    useEffect(() => {
        getLobbies();
        const intervalId = window.setInterval(() => getLobbies(), 60_000);

        return () => window.clearInterval(intervalId);
    }, [getLobbies]);

    const createLobby = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const playerLimit = Number(maxPlayers);
        if (!lobbyName.trim() || !Number.isInteger(playerLimit) || playerLimit < 2) {
            setCreateError("Enter a lobby name and a whole-number player limit of at least 2.");
            return;
        }

        setIsCreating(true);
        setCreateError(undefined);
        try {
            const lobby = await lobbyHub.createLobby({
                name: lobbyName.trim(),
                host_username: account.username,
                created_at: new Date().toISOString(),
                max_players: playerLimit,
                private: isPrivate,
            });
            void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
        } catch (error) {
            setCreateError(error instanceof Error ? error.message : "Unable to create lobby.");
        } finally {
            setIsCreating(false);
        }
    };

    const joinLobbyWithCode = async (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        const code = lobbyCode.trim().toUpperCase();
        if (!/^[A-Z]{5}$/.test(code)) {
            setJoinError("Enter the five-letter lobby code.");
            return;
        }

        setIsJoining(true);
        setJoinError(undefined);
        try {
            const availableLobbies = await lobbyHub.getLobbies();
            const lobby = availableLobbies.find(
                (candidate) => candidate.code.toUpperCase() === code,
            );
            if (!lobby) {
                setJoinError("No lobby found with that code.");
                return;
            }
            if (lobby.state !== "waiting_for_players") {
                setJoinError("That lobby has already started and is not accepting players.");
                return;
            }
            if (
                !lobby.usernames.some(
                    (username) => username.toLowerCase() === account.username.toLowerCase(),
                )
            ) {
                await lobbyHub.joinLobby(lobby.lobby_id);
            }
            void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
        } catch (error) {
            setJoinError(error instanceof Error ? error.message : "Unable to join lobby.");
        } finally {
            setIsJoining(false);
        }
    };

    return (
        <Container component="main" size="md" py="xl">
            <Stack gap="lg">
                <Title order={1}>Lobbies</Title>

                <Card withBorder radius="md" padding="lg">
                    <form onSubmit={(event) => void joinLobbyWithCode(event)}>
                        <Stack gap="sm">
                            <Title order={2}>Join with a code</Title>
                            <TextInput
                                label="Lobby code"
                                placeholder="ABCDE"
                                value={lobbyCode}
                                onChange={(event) =>
                                    setLobbyCode(event.currentTarget.value.toUpperCase())
                                }
                                maxLength={5}
                                required
                            />
                            {joinError && <Alert color="red">{joinError}</Alert>}
                            <Button
                                type="submit"
                                loading={isJoining}
                                disabled={!accessToken || !account.username}
                            >
                                Join lobby
                            </Button>
                        </Stack>
                    </form>
                </Card>

                <Card withBorder radius="md" padding="lg">
                    <form onSubmit={(event) => void createLobby(event)}>
                        <Stack gap="sm">
                            <Title order={2}>Create a lobby</Title>
                            <TextInput
                                label="Lobby name"
                                placeholder="Friday Game Night"
                                value={lobbyName}
                                onChange={(event) => setLobbyName(event.currentTarget.value)}
                                required
                                maxLength={80}
                            />
                            <NumberInput
                                label="Player limit"
                                description="Includes you as the host."
                                min={2}
                                step={1}
                                value={maxPlayers}
                                onChange={setMaxPlayers}
                                allowDecimal={false}
                                allowNegative={false}
                            />
                            <Switch
                                label="Private lobby"
                                checked={isPrivate}
                                onChange={(event) => setIsPrivate(event.currentTarget.checked)}
                            />
                            {!accessToken && (
                                <Text size="sm" c="dimmed">
                                    Sign in to create a lobby.
                                </Text>
                            )}
                            {createError && <Alert color="red">{createError}</Alert>}
                            <Button
                                type="submit"
                                loading={isCreating}
                                disabled={!accessToken || !account.username}
                            >
                                Create lobby
                            </Button>
                        </Stack>
                    </form>
                </Card>

                {errorMessage && (
                    <Alert color="red" title="Unable to load lobbies">
                        {errorMessage}
                    </Alert>
                )}

                {isLoading && lobbies.length === 0 && <Text>Loading lobbies...</Text>}

                {!isLoading && !errorMessage && lobbies.length === 0 && (
                    <Text c="dimmed">There are no lobbies available right now.</Text>
                )}

                <Stack gap="md">
                    {lobbies.map((lobby) => (
                        <LobbyCard
                            key={lobby.lobby_id}
                            lobby={lobby}
                            onLobbyDeleted={() => removeLobby(lobby.lobby_id)}
                        />
                    ))}
                </Stack>
            </Stack>
        </Container>
    );
}
