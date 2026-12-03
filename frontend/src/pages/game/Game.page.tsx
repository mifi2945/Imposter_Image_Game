import { useEffect, useState } from "react";
import { jwtDecode } from "jwt-decode";
import { useDispatch } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Container,
    FileInput,
    Group,
    Image,
    Select,
    Stack,
    Text,
    Title,
} from "@mantine/core";
import { filesHub, lobbyHub } from "~/api";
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
    const navigate = useNavigate();
    const game = useAppSelector((state) => state.game);
    const auth = useAppSelector((state) => state.auth);
    const dispatch = useDispatch<Dispatch>();
    const [lobby, setLobby] = useState<Lobby | null>(null);
    const [lobbyError, setLobbyError] = useState<string>();
    const [suspectUsername, setSuspectUsername] = useState<string | null>(null);
    const [submittedVoteRound, setSubmittedVoteRound] = useState<number | null>(null);
    const [answerFile, setAnswerFile] = useState<File | null>(null);
    const [answerPreviewUrl, setAnswerPreviewUrl] = useState<string | null>(null);
    const [isUploadingAnswer, setIsUploadingAnswer] = useState(false);
    const [answerError, setAnswerError] = useState<string>();
    const [submittedAnswerRound, setSubmittedAnswerRound] = useState<number | null>(null);
    const [isLeavingLobby, setIsLeavingLobby] = useState(false);
    const [leaveError, setLeaveError] = useState<string>();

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

    useEffect(() => {
        setAnswerFile(null);
        setAnswerError(undefined);
        setSubmittedAnswerRound(null);
    }, [game.progress?.round]);

    useEffect(() => {
        if (!answerFile) {
            setAnswerPreviewUrl(null);
            return;
        }

        const previewUrl = URL.createObjectURL(answerFile);
        setAnswerPreviewUrl(previewUrl);
        return () => URL.revokeObjectURL(previewUrl);
    }, [answerFile]);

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
                suspectUsername,
            }),
        );
        if (gameSlice.actions.submitGameVote.fulfilled.match(result)) {
            setSubmittedVoteRound(progress.round);
        }
    };

    const submitAnswer = async () => {
        if (!progress || !answerFile || !game.question) {
            return;
        }

        setIsUploadingAnswer(true);
        setAnswerError(undefined);
        try {
            await filesHub.uploadAnswerImage({
                file: answerFile,
                lobbyId,
                round: progress.round,
            });
            setSubmittedAnswerRound(progress.round);
            await dispatch(gameSlice.actions.getGameStatus(lobbyId));
        } catch (error) {
            setAnswerError(error instanceof Error ? error.message : "Unable to submit image.");
        } finally {
            setIsUploadingAnswer(false);
        }
    };

    const selectAnswerFile = (file: File | null) => {
        setAnswerError(undefined);
        if (file && file.size > 10 * 1024 * 1024) {
            setAnswerFile(null);
            setAnswerError("Images must be 10 MiB or smaller.");
            return;
        }
        setAnswerFile(file);
    };

    const startGame = async () => {
        if (lobby) {
            await dispatch(gameSlice.actions.startGame({ lobbyId, lobbyState: lobby.state }));
        }
    };

    const leaveLobby = async () => {
        if (!lobby || lobby.state !== "waiting_for_players") {
            return;
        }

        setIsLeavingLobby(true);
        setLeaveError(undefined);
        try {
            await lobbyHub.leaveLobby(lobbyId, auth.account.username);
            dispatch(gameSlice.actions.reset());
            void navigate("/lobbies", { replace: true });
        } catch (error) {
            setLeaveError(error instanceof Error ? error.message : "Unable to leave lobby.");
        } finally {
            setIsLeavingLobby(false);
        }
    };

    return (
        <Container component="main" size="md" py="xl">
            <Stack gap="lg">
                {lobby && (
                    <Group justify="space-between" align="flex-start" wrap="wrap">
                        <div>
                            <Text size="sm" c="dimmed">
                                Current lobby
                            </Text>
                            <Title order={2}>{lobby.info.name}</Title>
                        </div>
                        <Group gap="sm">
                            <Badge size="lg" variant="light">
                                Code: {lobby.code}
                            </Badge>
                            {lobby.state === "waiting_for_players" ? (
                                <Button
                                    color="red"
                                    variant="light"
                                    loading={isLeavingLobby}
                                    onClick={() => void leaveLobby()}
                                >
                                    Leave lobby
                                </Button>
                            ) : (
                                <Text size="sm" c="dimmed">
                                    Leaving is unavailable after the game starts.
                                </Text>
                            )}
                        </Group>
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
                {leaveError && (
                    <Alert color="red" title="Unable to leave lobby">
                        {leaveError}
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
                            {game.question && (
                                <>
                                    <FileInput
                                        label="Your image answer"
                                        description="PNG, JPEG, or WebP. Maximum 10 MiB."
                                        placeholder="Choose an image"
                                        accept="image/png,image/jpeg,image/webp"
                                        value={answerFile}
                                        onChange={selectAnswerFile}
                                        clearable
                                        disabled={
                                            isUploadingAnswer ||
                                            submittedAnswerRound === progress.round
                                        }
                                    />
                                    {answerPreviewUrl && (
                                        <Image
                                            src={answerPreviewUrl}
                                            alt="Preview of your image answer"
                                            h={280}
                                            fit="contain"
                                        />
                                    )}
                                    {answerError && <Alert color="red">{answerError}</Alert>}
                                    {submittedAnswerRound === progress.round ? (
                                        <Text c="green">Your answer has been submitted.</Text>
                                    ) : (
                                        <Button
                                            onClick={() => void submitAnswer()}
                                            disabled={!answerFile}
                                            loading={isUploadingAnswer}
                                        >
                                            Submit image
                                        </Button>
                                    )}
                                </>
                            )}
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
                            {progress.actual_question && (
                                <Card withBorder radius="sm" padding="sm">
                                    <Stack gap="xs">
                                        <Title order={3}>Actual question</Title>
                                        <Text size="sm" c="dimmed">
                                            {progress.actual_question.category}
                                        </Text>
                                        <Text>{progress.actual_question.question}</Text>
                                    </Stack>
                                </Card>
                            )}
                            <Title order={3}>Submitted images</Title>
                            {Object.entries(progress.answers ?? {}).length > 0 ? (
                                Object.entries(progress.answers ?? {}).map(
                                    ([username, imageKey]) => (
                                        <Card key={username} withBorder radius="sm" padding="sm">
                                            <Stack gap="xs">
                                                <Text fw={600}>{username}</Text>
                                                <Image
                                                    src={filesHub.getAnswerImageUrl(imageKey)}
                                                    alt={`${username}'s submitted answer`}
                                                    h={280}
                                                    fit="contain"
                                                />
                                            </Stack>
                                        </Card>
                                    ),
                                )
                            ) : (
                                <Text c="dimmed">No submitted images are available.</Text>
                            )}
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
