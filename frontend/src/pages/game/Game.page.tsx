import { useEffect, useState } from "react";
import { jwtDecode } from "jwt-decode";
import { useDispatch } from "react-redux";
import { useParams } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Container,
    Group,
    Select,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import { lobbyHub } from "~/api";
import { useAppSelector } from "~/hooks";
import { AccountRole, type Lobby } from "~/models";
import { gameSlice, type Dispatch } from "~/redux";

function tokenHasAdminRole(token: string) {
    try {
        return jwtDecode<{ role?: string }>(token).role === "admin";
    } catch {
        return false;
    }
}

export function GamePage() {
    const { lobbyId = "" } = useParams();
    const game = useAppSelector((state) => state.game);
    const auth = useAppSelector((state) => state.auth);
    const dispatch = useDispatch<Dispatch>();
    const [lobby, setLobby] = useState<Lobby | null>(null);
    const [lobbyError, setLobbyError] = useState<string>();
    const [suspectUsername, setSuspectUsername] = useState<string | null>(null);
    const [submittedVoteRound, setSubmittedVoteRound] = useState<number | null>(null);

    useEffect(() => {
        dispatch(gameSlice.actions.reset());
    }, [dispatch, lobbyId]);

    useEffect(() => {
        let isActive = true;
        let isRefreshing = false;

        const refresh = async () => {
            if (isRefreshing) {
                return;
            }
            isRefreshing = true;
            let currentLobby: Lobby;
            try {
                currentLobby = await lobbyHub.getLobby(lobbyId);
            } catch (error) {
                if (isActive) {
                    setLobbyError(error instanceof Error ? error.message : "Unable to load lobby.");
                }
                isRefreshing = false;
                return;
            }

            if (!isActive) {
                return;
            }
            setLobby(currentLobby);
            setLobbyError(undefined);

            if (currentLobby.state !== "waiting_for_players" && currentLobby.state !== "starting") {
                const statusAction = await dispatch(gameSlice.actions.getGameStatus(lobbyId));
                if (
                    isActive &&
                    gameSlice.actions.getGameStatus.fulfilled.match(statusAction) &&
                    statusAction.payload.state === "pending_answers" &&
                    game.question?.round !== statusAction.payload.round
                ) {
                    await dispatch(gameSlice.actions.getPlayerQuestion(lobbyId));
                }
            }
            isRefreshing = false;
        };

        void refresh();
        const intervalId = window.setInterval(() => void refresh(), 2500);
        return () => {
            isActive = false;
            window.clearInterval(intervalId);
        };
    }, [dispatch, game.question?.round, lobbyId]);

    useEffect(() => {
        setSuspectUsername(null);
        setSubmittedVoteRound(null);
    }, [game.progress?.round]);

    const progress = game.progress;
    const currentRound = progress?.round ?? lobby?.round ?? 0;
    const isHost = lobby?.info.host_username.toLowerCase() === auth.account.username.toLowerCase();
    const canStart =
        isHost && (auth.account.role === AccountRole.Admin || tokenHasAdminRole(auth.accessToken));
    const phaseLabel = progress
        ? {
              assigning_roles: "Preparing round",
              finished: "Game over",
              pending_answers: "Answer submissions",
              voting: "Voting",
              waiting_for_players: "Waiting for players",
          }[progress.state]
        : lobby?.state === "starting"
          ? "Starting"
          : "Waiting for players";

    const submitVote = async () => {
        if (!progress || !suspectUsername) {
            return;
        }
        const result = await dispatch(
            gameSlice.actions.submitGameVote({
                lobbyId,
                round: progress.round,
                suspectUsername,
            }),
        );
        if (gameSlice.actions.submitGameVote.fulfilled.match(result)) {
            setSubmittedVoteRound(progress.round);
        }
    };

    const startGame = async () => {
        if (lobby) {
            await dispatch(gameSlice.actions.startGame({ lobbyId, lobbyState: lobby.state }));
        }
    };

    return (
        <Container component="main" size="md" py="xl">
            <Stack gap="lg">
                {lobby && (
                    <Group justify="space-between" align="flex-start">
                        <div>
                            <Text size="sm" c="dimmed">
                                Current lobby
                            </Text>
                            <Title order={2}>{lobby.info.name}</Title>
                        </div>
                        <Badge size="lg" variant="light">
                            Code: {lobby.code}
                        </Badge>
                    </Group>
                )}

                <Group justify="space-between" align="center">
                    <div>
                        <Title order={1}>Game</Title>
                        {currentRound > 0 && <Text c="dimmed">Round {currentRound}</Text>}
                    </div>
                    <Badge size="lg" variant="light">
                        {phaseLabel}
                    </Badge>
                </Group>

                {lobbyError && (
                    <Alert color="red" title="Unable to load lobby">
                        {lobbyError}
                    </Alert>
                )}
                {game.errorMessage && (
                    <Alert color="red" title="Game request failed">
                        {game.errorMessage}
                    </Alert>
                )}

                {!progress &&
                    (lobby?.state === "waiting_for_players" || lobby?.state === "starting") && (
                        <Card withBorder radius="md" padding="lg">
                            <Stack gap="sm">
                                <Text c="dimmed">
                                    {lobby.usernames.length} players are in this lobby.
                                </Text>
                                {canStart && (
                                    <Button
                                        onClick={() => void startGame()}
                                        loading={game.isStarting}
                                    >
                                        {lobby.state === "starting"
                                            ? "Retry game start"
                                            : "Start game"}
                                    </Button>
                                )}
                                {isHost && !canStart && (
                                    <Alert color="yellow" title="Game start unavailable">
                                        The current game-start API requires the lobby host to have
                                        an admin account.
                                    </Alert>
                                )}
                            </Stack>
                        </Card>
                    )}

                {lobby?.state === "starting" && !progress && !canStart && (
                    <Text c="dimmed">Waiting for the game service to initialize.</Text>
                )}

                {progress?.state === "pending_answers" && (
                    <Card withBorder radius="md" padding="lg">
                        <Stack gap="sm">
                            <Title order={2}>Your question</Title>
                            {game.question ? (
                                <>
                                    <Text size="sm" c="dimmed">
                                        {game.question.question.category}
                                    </Text>
                                    <Text>{game.question.question.question}</Text>
                                </>
                            ) : (
                                <Text c="dimmed">Loading your private question...</Text>
                            )}
                            <Text c="dimmed">
                                {progress.num_answers} of {progress.player_count} players have
                                submitted an answer.
                            </Text>
                            <Text size="sm" c="dimmed">
                                Image answer submission is not connected yet.
                            </Text>
                        </Stack>
                    </Card>
                )}

                {progress?.state === "assigning_roles" && (
                    <Text c="dimmed">The next round is being prepared.</Text>
                )}

                {progress?.state === "voting" && (
                    <Card withBorder radius="md" padding="lg">
                        <Stack gap="sm">
                            <Title order={2}>Vote for the impostor</Title>
                            <Text c="dimmed">
                                {progress.num_votes} of {progress.player_count} votes submitted.
                            </Text>
                            <Select
                                label="Suspect"
                                placeholder="Choose a player"
                                data={
                                    lobby?.usernames
                                        .filter(
                                            (username) =>
                                                username.toLowerCase() !==
                                                auth.account.username.toLowerCase(),
                                        )
                                        .map((username) => ({
                                            value: username,
                                            label: username,
                                        })) ?? []
                                }
                                value={suspectUsername}
                                onChange={setSuspectUsername}
                            />
                            <Button
                                onClick={() => void submitVote()}
                                disabled={!suspectUsername}
                                loading={game.isVoting}
                            >
                                {submittedVoteRound === progress.round
                                    ? "Update vote"
                                    : "Submit vote"}
                            </Button>
                        </Stack>
                    </Card>
                )}

                {progress?.state === "finished" && (
                    <Alert title="Game finished">
                        Final scores and winners are not available from the game service yet.
                    </Alert>
                )}

                {lobby && (
                    <Stack gap="sm">
                        <Title order={2}>Players</Title>
                        {lobby.usernames.map((username) => (
                            <Card key={username} withBorder radius="md" padding="sm">
                                <Group justify="space-between">
                                    <Text>{username}</Text>
                                    {progress && (
                                        <Text size="sm" c="dimmed">
                                            In game
                                        </Text>
                                    )}
                                </Group>
                            </Card>
                        ))}
                    </Stack>
                )}
            </Stack>
        </Container>
    );
}
