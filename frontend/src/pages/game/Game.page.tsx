import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { jwtDecode } from "jwt-decode";
import { useDispatch } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import {
    Alert,
    Badge,
    Button,
    Card,
    Container,
    Grid,
    Group,
    Image,
    Paper,
    Select,
    Stack,
    Table,
    Text,
    Title,
} from "@mantine/core";
import { ChatPanel } from "~/components/ChatPanel/ChatPanel";
import { filesHub, gameHub, lobbyHub } from "~/api";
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

function getAnswerFileError(file: File) {
    if (file.size > 10 * 1024 * 1024) {
        return "Images must be 10 MiB or smaller.";
    }
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
        return "Choose a PNG, JPEG, or WebP image.";
    }
    return undefined;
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
    const answerFileInputRef = useRef<HTMLInputElement>(null);
    const [answerPreviewUrl, setAnswerPreviewUrl] = useState<string | null>(null);
    const [isAnswerDropActive, setIsAnswerDropActive] = useState(false);
    const [isUploadingAnswer, setIsUploadingAnswer] = useState(false);
    const [answerError, setAnswerError] = useState<string>();
    const [submittedAnswerRound, setSubmittedAnswerRound] = useState<number | null>(null);
    const [isLeavingLobby, setIsLeavingLobby] = useState(false);
    const [leaveError, setLeaveError] = useState<string>();
    const [isResettingGame, setIsResettingGame] = useState(false);
    const [resetGameError, setResetGameError] = useState<string>();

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
    const isAnswerDisabled = isUploadingAnswer || submittedAnswerRound === progress?.round;
    const currentRound = progress?.round ?? lobby?.round ?? 0;
    const isHost = lobby?.info.host_username.toLowerCase() === auth.account.username.toLowerCase();
    const isAdmin = auth.account.role === AccountRole.Admin || tokenHasAdminRole(auth.accessToken);
    const canStart = isHost && isAdmin;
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
        const error = file ? getAnswerFileError(file) : undefined;
        setAnswerError(error);
        if (error) {
            setAnswerFile(null);
            return;
        }
        setAnswerFile(file);
    };

    useEffect(() => {
        if (
            progress?.state !== "pending_answers" ||
            !game.question ||
            isUploadingAnswer ||
            submittedAnswerRound === progress.round
        ) {
            return;
        }

        const handlePaste = (event: ClipboardEvent) => {
            const imageItem = Array.from(event.clipboardData?.items ?? []).find(
                (item) => item.kind === "file" && item.type.startsWith("image/"),
            );
            const file = imageItem?.getAsFile();
            if (!file) {
                return;
            }

            event.preventDefault();
            selectAnswerFile(file);
        };

        window.addEventListener("paste", handlePaste);
        return () => window.removeEventListener("paste", handlePaste);
    }, [game.question, isUploadingAnswer, progress?.round, progress?.state, submittedAnswerRound]);

    const handleAnswerDrop = (event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setIsAnswerDropActive(false);
        if (isUploadingAnswer || submittedAnswerRound === progress?.round) {
            return;
        }
        const file = event.dataTransfer.files.item(0);
        if (file) {
            selectAnswerFile(file);
        }
    };

    const handleAnswerDragLeave = (event: DragEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsAnswerDropActive(false);
        }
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

    const resetFinishedGame = async () => {
        if (!isAdmin || !isHost) {
            return;
        }

        setIsResettingGame(true);
        setResetGameError(undefined);
        try {
            const response = await gameHub.resetFinishedGame(lobbyId);
            dispatch(gameSlice.actions.reset());
            setLobby((currentLobby) =>
                currentLobby
                    ? { ...currentLobby, state: "waiting_for_players", round: response.round }
                    : currentLobby,
            );
        } catch (error) {
            setResetGameError(
                error instanceof Error ? error.message : "Unable to return the lobby to waiting.",
            );
        } finally {
            setIsResettingGame(false);
        }
    };

    return (
        <Container component="main" size="xl" py="xl">
            <Grid gap="xl" align="start">
                <Grid.Col span={{ base: 12, lg: 8 }}>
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
                            (lobby?.state === "waiting_for_players" ||
                                lobby?.state === "starting") && (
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
                                                The current game-start API requires the lobby host
                                                to have an admin account.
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
                                        {progress.num_answers} of {progress.player_count} players
                                        have submitted an answer.
                                    </Text>
                                    {game.question && (
                                        <>
                                            <Paper
                                                withBorder
                                                p="md"
                                                radius="md"
                                                role="button"
                                                tabIndex={isAnswerDisabled ? -1 : 0}
                                                aria-disabled={isAnswerDisabled}
                                                aria-label={
                                                    answerFile
                                                        ? "Replace answer image"
                                                        : "Choose answer image"
                                                }
                                                onClick={() => {
                                                    if (!isAnswerDisabled) {
                                                        answerFileInputRef.current?.click();
                                                    }
                                                }}
                                                onKeyDown={(
                                                    event: KeyboardEvent<HTMLDivElement>,
                                                ) => {
                                                    if (
                                                        event.key === "Enter" ||
                                                        event.key === " "
                                                    ) {
                                                        event.preventDefault();
                                                        if (!isAnswerDisabled) {
                                                            answerFileInputRef.current?.click();
                                                        }
                                                    }
                                                }}
                                                onDragOver={(event) => {
                                                    if (!isAnswerDisabled) {
                                                        event.preventDefault();
                                                        setIsAnswerDropActive(true);
                                                    }
                                                }}
                                                onDragLeave={handleAnswerDragLeave}
                                                onDrop={handleAnswerDrop}
                                                style={{
                                                    borderStyle: "dashed",
                                                    borderColor: isAnswerDropActive
                                                        ? "var(--mantine-color-blue-6)"
                                                        : undefined,
                                                    backgroundColor: isAnswerDropActive
                                                        ? "var(--mantine-color-blue-light)"
                                                        : undefined,
                                                    width: "100%",
                                                    textAlign: "center",
                                                    cursor: isAnswerDisabled
                                                        ? "not-allowed"
                                                        : "pointer",
                                                }}
                                            >
                                                <Text ta="center">
                                                    {isAnswerDropActive
                                                        ? "Drop image to attach"
                                                        : "Click, drag, or paste an image here"}
                                                </Text>
                                            </Paper>
                                            <input
                                                ref={answerFileInputRef}
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                hidden
                                                tabIndex={-1}
                                                aria-hidden="true"
                                                onChange={(event) => {
                                                    selectAnswerFile(
                                                        event.currentTarget.files?.item(0) ?? null,
                                                    );
                                                    event.currentTarget.value = "";
                                                }}
                                            />
                                            {answerFile && (
                                                <Group justify="space-between">
                                                    <Text size="sm" truncate>
                                                        {answerFile.name}
                                                    </Text>
                                                    <Button
                                                        color="red"
                                                        variant="light"
                                                        disabled={isAnswerDisabled}
                                                        onClick={() => selectAnswerFile(null)}
                                                    >
                                                        Remove image
                                                    </Button>
                                                </Group>
                                            )}
                                            {answerPreviewUrl && (
                                                <Image
                                                    src={answerPreviewUrl}
                                                    alt="Preview of your image answer"
                                                    h={280}
                                                    fit="contain"
                                                />
                                            )}
                                            {answerError && (
                                                <Alert color="red">{answerError}</Alert>
                                            )}
                                            {submittedAnswerRound === progress.round ? (
                                                <Text c="green">
                                                    Your answer has been submitted.
                                                </Text>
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
                                                <Card
                                                    key={username}
                                                    withBorder
                                                    radius="sm"
                                                    padding="sm"
                                                >
                                                    <Stack gap="xs">
                                                        <Text fw={600}>{username}</Text>
                                                        <Image
                                                            src={filesHub.getAnswerImageUrl(
                                                                imageKey,
                                                            )}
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
                                        {progress.num_votes} of {progress.player_count} votes
                                        submitted.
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
                            <Card withBorder radius="md" padding="lg">
                                <Stack gap="md">
                                    <Title order={2}>Round result</Title>
                                    {progress.round_result ? (
                                        <>
                                            <Text>
                                                Impostor:{" "}
                                                <Text span fw={700}>
                                                    {progress.round_result.impostor_username}
                                                </Text>
                                            </Text>
                                            {Object.keys(progress.round_result.votes).length > 0 ? (
                                                <Table striped highlightOnHover>
                                                    <Table.Thead>
                                                        <Table.Tr>
                                                            <Table.Th scope="col">Player</Table.Th>
                                                            <Table.Th scope="col">
                                                                Voted for
                                                            </Table.Th>
                                                        </Table.Tr>
                                                    </Table.Thead>
                                                    <Table.Tbody>
                                                        {Object.entries(
                                                            progress.round_result.votes,
                                                        ).map(([voter, suspect]) => (
                                                            <Table.Tr key={voter}>
                                                                <Table.Td>{voter}</Table.Td>
                                                                <Table.Td>{suspect}</Table.Td>
                                                            </Table.Tr>
                                                        ))}
                                                    </Table.Tbody>
                                                </Table>
                                            ) : (
                                                <Text c="dimmed">No votes were recorded.</Text>
                                            )}
                                        </>
                                    ) : (
                                        <Text c="dimmed">Round results are not available.</Text>
                                    )}
                                    {resetGameError && (
                                        <Alert color="red" title="Unable to return to lobby">
                                            {resetGameError}
                                        </Alert>
                                    )}
                                    {isAdmin && isHost && (
                                        <Button
                                            onClick={() => void resetFinishedGame()}
                                            loading={isResettingGame}
                                        >
                                            Return to lobby
                                        </Button>
                                    )}
                                </Stack>
                            </Card>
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
                </Grid.Col>
                {lobby && (
                    <Grid.Col
                        span={{ base: 12, lg: 4 }}
                        style={{
                            alignSelf: "start",
                            position: "sticky",
                            top: "var(--mantine-spacing-md)",
                        }}
                    >
                        <ChatPanel lobbyId={lobbyId} accessToken={auth.accessToken} />
                    </Grid.Col>
                )}
            </Grid>
        </Container>
    );
}
