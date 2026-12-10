import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import { useDispatch } from 'react-redux';
import { useNavigate, useParams } from 'react-router-dom';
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
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { filesHub, gameHub, lobbyHub } from '~/api';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { ChatPanel } from '~/components/ChatPanel/ChatPanel';
import { useAppSelector } from '~/hooks';
import { type Lobby } from '~/models';
import { gameSlice, type Dispatch } from '~/redux';

function getAnswerFileError(file: File) {
  if (file.size > 10 * 1024 * 1024) {
    return 'Images must be 10 MiB or smaller.';
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    return 'Choose a PNG, JPEG, or WebP image.';
  }
  return undefined;
}

export function GamePage() {
  const { lobbyId = '' } = useParams();
  const navigate = useNavigate();
  const game = useAppSelector((state) => state.game);
  const auth = useAppSelector((state) => state.auth);
  const dispatch = useDispatch<Dispatch>();
  const { fireConfetti, playSynth, setPhaseAccent } = useChaos();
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
  const celebratedRoundRef = useRef<number | null>(null);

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
          setLobbyError(error instanceof Error ? error.message : 'Unable to load lobby.');
        }
        isRefreshing = false;
        return;
      }

      if (!isActive) {
        return;
      }
      setLobby(currentLobby);
      setLobbyError(undefined);

      if (currentLobby.state !== 'waiting_for_players' && currentLobby.state !== 'starting') {
        const statusAction = await dispatch(gameSlice.actions.getGameStatus(lobbyId));
        if (
          isActive &&
          gameSlice.actions.getGameStatus.fulfilled.match(statusAction) &&
          statusAction.payload.state === 'pending_answers' &&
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
  const canStart = isHost;
  const phaseLabel = progress
    ? {
        assigning_roles: 'Preparing round',
        finished: 'Game over',
        pending_answers: 'Answer submissions',
        voting: 'Voting',
        waiting_for_players: 'Waiting for players',
      }[progress.state]
    : lobby?.state === 'starting'
      ? 'Starting'
      : 'Waiting for players';

  useEffect(() => {
    if (progress?.state === 'pending_answers') {
      setPhaseAccent('answers');
    } else if (progress?.state === 'voting') {
      setPhaseAccent('voting');
    } else if (progress?.state === 'finished') {
      setPhaseAccent('finished');
      if (celebratedRoundRef.current !== progress.round) {
        celebratedRoundRef.current = progress.round;
        fireConfetti('gold');
        playSynth('fanfare');
      }
    } else {
      setPhaseAccent('lobby');
    }
    return () => setPhaseAccent('default');
  }, [fireConfetti, playSynth, progress?.round, progress?.state, setPhaseAccent]);

  const submitVote = async () => {
    if (!progress || !suspectUsername) {
      return;
    }
    const result = await dispatch(
      gameSlice.actions.submitGameVote({
        lobbyId,
        suspectUsername,
      })
    );
    if (gameSlice.actions.submitGameVote.fulfilled.match(result)) {
      setSubmittedVoteRound(progress.round);
      playSynth('coin');
      fireConfetti('impostor');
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
      playSynth('sparkle');
      fireConfetti('rainbow');
      await dispatch(gameSlice.actions.getGameStatus(lobbyId));
    } catch (error) {
      setAnswerError(error instanceof Error ? error.message : 'Unable to submit image.');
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
      progress?.state !== 'pending_answers' ||
      !game.question ||
      isUploadingAnswer ||
      submittedAnswerRound === progress.round
    ) {
      return;
    }

    const handlePaste = (event: ClipboardEvent) => {
      const imageItem = Array.from(event.clipboardData?.items ?? []).find(
        (item) => item.kind === 'file' && item.type.startsWith('image/')
      );
      const file = imageItem?.getAsFile();
      if (!file) {
        return;
      }

      event.preventDefault();
      selectAnswerFile(file);
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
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
      playSynth('fanfare');
      fireConfetti('rainbow');
      await dispatch(gameSlice.actions.startGame({ lobbyId, lobbyState: lobby.state }));
    }
  };

  const leaveLobby = async () => {
    if (!lobby || lobby.state !== 'waiting_for_players') {
      return;
    }

    setIsLeavingLobby(true);
    setLeaveError(undefined);
    try {
      await lobbyHub.leaveLobby(lobbyId, auth.account.username);
      dispatch(gameSlice.actions.reset());
      void navigate('/lobbies', { replace: true });
    } catch (error) {
      setLeaveError(error instanceof Error ? error.message : 'Unable to leave lobby.');
    } finally {
      setIsLeavingLobby(false);
    }
  };

  const resetFinishedGame = async () => {
    if (!isHost) {
      return;
    }

    setIsResettingGame(true);
    setResetGameError(undefined);
    try {
      const response = await gameHub.resetFinishedGame(lobbyId);
      dispatch(gameSlice.actions.reset());
      setLobby((currentLobby) =>
        currentLobby
          ? { ...currentLobby, state: 'waiting_for_players', round: response.round }
          : currentLobby
      );
    } catch (error) {
      setResetGameError(
        error instanceof Error ? error.message : 'Unable to return the lobby to waiting.'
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
              <Card className="fd-card fd-card-cyan" padding="md">
                <Group justify="space-between" align="center" wrap="wrap">
                  <div>
                    <Text size="xs" fw={800} c="#00f5ff">
                      ★ CURRENT LOBBY ★
                    </Text>
                    <Title order={2} c="#ffe600" style={{ textShadow: '2px 2px 0 #000' }}>
                      {lobby.info.name}
                    </Title>
                  </div>
                  <Group gap="sm">
                    <Badge size="xl" color="yellow" c="#000" variant="filled">
                      Code: {lobby.code}
                    </Badge>
                    {lobby.state === 'waiting_for_players' ? (
                      <Button
                        color="red"
                        variant="filled"
                        loading={isLeavingLobby}
                        onClick={() => void leaveLobby()}
                      >
                        Leave lobby
                      </Button>
                    ) : (
                      <Text size="xs" c="#b8ff00" fw={700}>
                        Leaving is unavailable after the game starts.
                      </Text>
                    )}
                  </Group>
                </Group>
              </Card>
            )}

            <Group justify="space-between" align="center">
              <div>
                <Title order={1} className="fd-hero-title" fz={{ base: 34, sm: 44 }}>
                  Game
                </Title>
                {currentRound > 0 && (
                  <Text fw={900} size="lg" c="#ffe600" style={{ textShadow: '2px 2px 0 #000' }}>
                    🔥 Round {currentRound} 🔥
                  </Text>
                )}
              </div>
              <div className="fd-starburst" style={{ fontSize: 12 }}>
                {phaseLabel}
              </div>
            </Group>

            {lobbyError && (
              <Alert color="red" variant="filled" title="Unable to load lobby">
                {lobbyError}
              </Alert>
            )}
            {leaveError && (
              <Alert color="red" variant="filled" title="Unable to leave lobby">
                {leaveError}
              </Alert>
            )}
            {game.errorMessage && (
              <Alert color="red" variant="filled" title="Game request failed">
                {game.errorMessage}
              </Alert>
            )}

            {!progress &&
              (lobby?.state === 'waiting_for_players' || lobby?.state === 'starting') && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                >
                  <Card className="fd-card fd-card-flyer" padding="lg">
                    <Stack gap="sm">
                      <Text fw={800} size="lg" c="#00f5ff">
                        🎪 {lobby.usernames.length} players are in this lobby.
                      </Text>
                      {canStart && (
                        <Button
                          onClick={() => void startGame()}
                          loading={game.isStarting}
                          className="fd-gel-btn"
                          size="lg"
                        >
                          {lobby.state === 'starting' ? 'Retry game start' : '★ START GAME ★'}
                        </Button>
                      )}
                    </Stack>
                  </Card>
                </motion.div>
              )}

            {lobby?.state === 'starting' && !progress && !canStart && (
              <Card className="fd-card" padding="md">
                <Text fw={700} c="#ffe600">
                  Waiting for the game service to initialize.
                </Text>
              </Card>
            )}

            {progress?.state === 'pending_answers' && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="fd-card fd-card-flyer" padding="lg">
                  <Stack gap="md">
                    <Title order={2} c="#ffe600" style={{ textShadow: '2px 2px 0 #000' }}>
                      🔮 Your question
                    </Title>
                    {game.question ? (
                      <div
                        style={{
                          padding: 14,
                          borderRadius: 14,
                          background:
                            'linear-gradient(135deg, rgba(255,20,147,0.28), rgba(0,245,255,0.24))',
                          border: '2px solid #00f5ff',
                        }}
                      >
                        <Badge color="lime" c="#000" mb={6}>
                          {game.question.question.category}
                        </Badge>
                        <Text size="xl" fw={900} c="#fff">
                          {game.question.question.question}
                        </Text>
                      </div>
                    ) : (
                      <Text c="#00f5ff" fw={700}>
                        Loading your private question...
                      </Text>
                    )}
                    <Text fw={700} c="#b8ff00">
                      📊 {progress.num_answers} of {progress.player_count} players have submitted an
                      answer.
                    </Text>
                    {game.question && (
                      <>
                        <Paper
                          p="lg"
                          radius="md"
                          role="button"
                          tabIndex={isAnswerDisabled ? -1 : 0}
                          aria-disabled={isAnswerDisabled}
                          aria-label={answerFile ? 'Replace answer image' : 'Choose answer image'}
                          onClick={() => {
                            if (!isAnswerDisabled) {
                              answerFileInputRef.current?.click();
                            }
                          }}
                          onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
                            if (event.key === 'Enter' || event.key === ' ') {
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
                            border: '3px dashed',
                            borderColor: isAnswerDropActive ? '#b8ff00' : '#ff1493',
                            background: isAnswerDropActive
                              ? 'rgba(184, 255, 0, 0.2)'
                              : 'rgba(10, 0, 24, 0.72)',
                            width: '100%',
                            textAlign: 'center',
                            cursor: isAnswerDisabled ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Text ta="center" fw={800} c="#ffe600">
                            {isAnswerDropActive
                              ? '⚡ Drop image to attach ⚡'
                              : '📸 Click, drag, or paste an image here!'}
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
                            selectAnswerFile(event.currentTarget.files?.item(0) ?? null);
                            event.currentTarget.value = '';
                          }}
                        />
                        {answerFile && (
                          <Group justify="space-between">
                            <Text size="sm" truncate c="#00f5ff" fw={700}>
                              {answerFile.name}
                            </Text>
                            <Button
                              color="red"
                              variant="filled"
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
                            radius="md"
                            style={{
                              border: '3px solid #00f5ff',
                              background: '#000',
                            }}
                          />
                        )}
                        {answerError && (
                          <Alert color="red" variant="filled">
                            {answerError}
                          </Alert>
                        )}
                        {submittedAnswerRound === progress.round ? (
                          <Alert color="lime" variant="filled" c="#000">
                            ✅ Your answer has been submitted!
                          </Alert>
                        ) : (
                          <Button
                            onClick={() => void submitAnswer()}
                            disabled={!answerFile}
                            loading={isUploadingAnswer}
                            className="fd-gel-btn-lime"
                            size="lg"
                          >
                            🚀 Submit image
                          </Button>
                        )}
                      </>
                    )}
                  </Stack>
                </Card>
              </motion.div>
            )}

            {progress?.state === 'assigning_roles' && (
              <Card className="fd-card" padding="lg">
                <Text fw={800} c="#ffe600">
                  ⚡ The next round is being prepared...
                </Text>
              </Card>
            )}

            {progress?.state === 'voting' && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
                <Card className="fd-card fd-card-flyer" padding="lg">
                  <Stack gap="md">
                    <Title order={2} className="fd-glitch-text" c="#ffe600" fz={28}>
                      🚨 Vote for the impostor 🚨
                    </Title>
                    {progress.actual_question && (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          border: '2px solid #ffe600',
                          background: 'rgba(0,0,0,0.65)',
                        }}
                      >
                        <Title order={3} c="#00f5ff" fz={16}>
                          Actual question ({progress.actual_question.category})
                        </Title>
                        <Text fw={800} size="lg" c="#fff">
                          {progress.actual_question.question}
                        </Text>
                      </div>
                    )}
                    <Title order={3} c="#b8ff00">
                      🖼️ Submitted images
                    </Title>
                    {Object.entries(progress.answers ?? {}).length > 0 ? (
                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
                        {Object.entries(progress.answers ?? {}).map(([username, imageKey]) => (
                          <motion.div key={username} whileHover={{ scale: 1.03, rotate: -0.6 }}>
                            <Card
                              padding="sm"
                              style={{
                                background: '#120024',
                                border: '3px solid #00f5ff',
                                borderRadius: 14,
                                boxShadow: '4px 4px 0 #ff1493',
                              }}
                            >
                              <Stack gap="xs">
                                <Group justify="space-between">
                                  <Text fw={900} c="#ffe600">
                                    🔎 {username}
                                  </Text>
                                  <Badge color="pink" variant="filled">
                                    SUS?
                                  </Badge>
                                </Group>
                                <Image
                                  src={filesHub.getAnswerImageUrl(imageKey)}
                                  alt={`${username}'s submitted answer`}
                                  h={240}
                                  fit="contain"
                                  radius="sm"
                                  style={{ background: '#000' }}
                                />
                              </Stack>
                            </Card>
                          </motion.div>
                        ))}
                      </SimpleGrid>
                    ) : (
                      <Text c="#ffe600">No submitted images are available.</Text>
                    )}
                    <Text fw={700} c="#00f5ff">
                      🗳️ {progress.num_votes} of {progress.player_count} votes submitted.
                    </Text>
                    <Select
                      label="Suspect"
                      placeholder="Choose a player"
                      data={
                        lobby?.usernames
                          .filter(
                            (username) =>
                              username.toLowerCase() !== auth.account.username.toLowerCase()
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
                      className="fd-gel-btn"
                      size="lg"
                    >
                      {submittedVoteRound === progress.round ? 'Update vote' : '⚖️ Submit vote'}
                    </Button>
                  </Stack>
                </Card>
              </motion.div>
            )}

            {progress?.state === 'finished' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: 'spring', stiffness: 260 }}
              >
                <Card className="fd-card fd-card-flyer" padding="lg">
                  <Stack gap="md">
                    <Title order={2} className="fd-hero-title" fz={30}>
                      🎉 Round result 🎉
                    </Title>
                    {progress.round_result ? (
                      <>
                        <Alert color="pink" variant="filled">
                          <Text size="lg" fw={800}>
                            🎭 Impostor:{' '}
                            <Text span fw={900} c="#ffe600">
                              {progress.round_result.impostor_username}
                            </Text>
                          </Text>
                        </Alert>
                        {Object.keys(progress.round_result.votes).length > 0 ? (
                          <Table
                            striped
                            highlightOnHover
                            style={{
                              background: 'rgba(0,0,0,0.5)',
                              borderRadius: 12,
                            }}
                          >
                            <Table.Thead>
                              <Table.Tr>
                                <Table.Th scope="col" c="#ffe600">
                                  Player
                                </Table.Th>
                                <Table.Th scope="col" c="#00f5ff">
                                  Voted for
                                </Table.Th>
                              </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                              {Object.entries(progress.round_result.votes).map(
                                ([voter, suspect]) => (
                                  <Table.Tr key={voter}>
                                    <Table.Td fw={700}>{voter}</Table.Td>
                                    <Table.Td fw={700} c="#ff8adc">
                                      {suspect}
                                    </Table.Td>
                                  </Table.Tr>
                                )
                              )}
                            </Table.Tbody>
                          </Table>
                        ) : (
                          <Text c="#ffe600">No votes were recorded.</Text>
                        )}
                      </>
                    ) : (
                      <Text c="#ffe600">Round results are not available.</Text>
                    )}
                    {resetGameError && (
                      <Alert color="red" variant="filled" title="Unable to return to lobby">
                        {resetGameError}
                      </Alert>
                    )}
                    {isHost && (
                      <Button
                        onClick={() => void resetFinishedGame()}
                        loading={isResettingGame}
                        className="fd-gel-btn-lime"
                        size="lg"
                      >
                        🔁 Return to lobby
                      </Button>
                    )}
                  </Stack>
                </Card>
              </motion.div>
            )}

            {lobby && (
              <Card className="fd-card" padding="md">
                <Stack gap="sm">
                  <Title order={2} c="#00f5ff" fz={20}>
                    👥 Players
                  </Title>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                    {lobby.usernames.map((username) => (
                      <div
                        key={username}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 12,
                          background: 'rgba(255, 255, 255, 0.08)',
                          border: '2px solid #ff1493',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <Text fw={800} c="#fff">
                          🌟 {username}
                        </Text>
                        {progress && (
                          <Badge color="lime" c="#000" size="sm">
                            In game
                          </Badge>
                        )}
                      </div>
                    ))}
                  </SimpleGrid>
                </Stack>
              </Card>
            )}
          </Stack>
        </Grid.Col>
        {lobby && (
          <Grid.Col
            span={{ base: 12, lg: 4 }}
            style={{
              alignSelf: 'start',
              position: 'sticky',
              top: 'var(--mantine-spacing-md)',
            }}
          >
            <ChatPanel lobbyId={lobbyId} accessToken={auth.accessToken} />
          </Grid.Col>
        )}
      </Grid>
    </Container>
  );
}
