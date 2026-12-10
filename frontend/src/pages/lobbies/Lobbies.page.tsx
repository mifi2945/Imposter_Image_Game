import { useEffect, useState, type SubmitEvent } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  Container,
  Grid,
  NumberInput,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { lobbyHub } from '~/api';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { LobbyCard } from '~/components/LobbyCard/LobbyCard';
import { useActions, useAppSelector } from '~/hooks';
import { lobbySlice } from '~/redux';

export function LobbiesPage() {
  const navigate = useNavigate();
  const { getLobbies, removeLobby } = useActions(lobbySlice.actions);
  const { accessToken, account } = useAppSelector((state) => state.auth);
  const { errorMessage, isLoading, lobbies } = useAppSelector((state) => state.lobby);
  const { fireConfetti, playSynth, setPhaseAccent } = useChaos();
  const [lobbyName, setLobbyName] = useState('');
  const [maxPlayers, setMaxPlayers] = useState<number | string>(4);
  const [isPrivate, setIsPrivate] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string>();
  const [lobbyCode, setLobbyCode] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string>();

  useEffect(() => {
    setPhaseAccent('lobby');
    return () => setPhaseAccent('default');
  }, [setPhaseAccent]);

  useEffect(() => {
    getLobbies();
    const intervalId = window.setInterval(() => getLobbies(), 60_000);

    return () => window.clearInterval(intervalId);
  }, [getLobbies]);

  const createLobby = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const playerLimit = Number(maxPlayers);
    if (!lobbyName.trim() || !Number.isInteger(playerLimit) || playerLimit < 2) {
      setCreateError('Enter a lobby name and a whole-number player limit of at least 2.');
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
      playSynth('fanfare');
      fireConfetti('rainbow');
      void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Unable to create lobby.');
    } finally {
      setIsCreating(false);
    }
  };

  const joinLobbyWithCode = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const code = lobbyCode.trim().toUpperCase();
    if (!/^[A-Z]{5}$/.test(code)) {
      setJoinError('Enter the five-letter lobby code.');
      return;
    }

    setIsJoining(true);
    setJoinError(undefined);
    try {
      const availableLobbies = await lobbyHub.getLobbies();
      const lobby = availableLobbies.find((candidate) => candidate.code.toUpperCase() === code);
      if (!lobby) {
        setJoinError('No lobby found with that code.');
        return;
      }
      if (lobby.state !== 'waiting_for_players') {
        setJoinError('That lobby has already started and is not accepting players.');
        return;
      }
      if (
        !lobby.usernames.some(
          (username) => username.toLowerCase() === account.username.toLowerCase()
        )
      ) {
        await lobbyHub.joinLobby(lobby.lobby_id);
      }
      playSynth('coin');
      fireConfetti('gold');
      void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : 'Unable to join lobby.');
    } finally {
      setIsJoining(false);
    }
  };

  return (
    <Container component="main" size="md" py="xl">
      <Stack gap="xl">
        <motion.div
          initial={{ opacity: 0, y: -18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 280, damping: 18 }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <Title order={1} className="fd-hero-title" fz={{ base: 34, sm: 44 }}>
              Lobbies
            </Title>
            <Text fw={800} c="#ffe600" style={{ textShadow: '2px 2px 0 #000' }}>
              ★ スーパー玉出 LOBBY SUPERMARKET — FRESH ROOMS DAILY!! ★
            </Text>
          </div>
          <div className="fd-starburst">
            OPEN!!
            <br />
            {lobbies.length} ROOMS
          </div>
        </motion.div>

        <Grid gap="lg">
          <Grid.Col span={{ base: 12, md: 5 }}>
            <motion.div
              whileHover={{ scale: 1.02, rotate: -0.6 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            >
              <Card className="fd-card fd-card-cyan" padding="lg" h="100%">
                <form onSubmit={(event) => void joinLobbyWithCode(event)}>
                  <Stack gap="sm">
                    <Title order={2} c="#00f5ff">
                      🎟️ Join with a code
                    </Title>
                    <TextInput
                      label="Lobby code"
                      placeholder="ABCDE"
                      value={lobbyCode}
                      onChange={(event) => setLobbyCode(event.currentTarget.value.toUpperCase())}
                      maxLength={5}
                      required
                    />
                    {joinError && (
                      <Alert color="red" variant="filled">
                        {joinError}
                      </Alert>
                    )}
                    <Button
                      type="submit"
                      loading={isJoining}
                      disabled={!accessToken || !account.username}
                      className="fd-gel-btn-cyan"
                    >
                      Join lobby
                    </Button>
                  </Stack>
                </form>
              </Card>
            </motion.div>
          </Grid.Col>

          <Grid.Col span={{ base: 12, md: 7 }}>
            <motion.div
              whileHover={{ scale: 1.02, rotate: 0.6 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            >
              <Card className="fd-card fd-card-flyer" padding="lg">
                <form onSubmit={(event) => void createLobby(event)}>
                  <Stack gap="sm">
                    <Title order={2} c="#ffe600">
                      🔥 Create a lobby
                    </Title>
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
                      color="pink"
                      checked={isPrivate}
                      onChange={(event) => setIsPrivate(event.currentTarget.checked)}
                    />
                    {!accessToken && (
                      <Text size="sm" c="#ffe600">
                        Sign in to create a lobby.
                      </Text>
                    )}
                    {createError && (
                      <Alert color="red" variant="filled">
                        {createError}
                      </Alert>
                    )}
                    <Button
                      type="submit"
                      loading={isCreating}
                      disabled={!accessToken || !account.username}
                      className="fd-gel-btn"
                    >
                      Create lobby
                    </Button>
                  </Stack>
                </form>
              </Card>
            </motion.div>
          </Grid.Col>
        </Grid>

        {errorMessage && (
          <Alert color="red" variant="filled" title="Unable to load lobbies">
            {errorMessage}
          </Alert>
        )}

        {isLoading && lobbies.length === 0 && (
          <Text fw={700} c="#ffe600">
            Loading lobbies...
          </Text>
        )}

        {!isLoading && !errorMessage && lobbies.length === 0 && (
          <Card className="fd-card" padding="lg">
            <Text c="#00f5ff" fw={700} ta="center">
              There are no lobbies available right now — host one above!!
            </Text>
          </Card>
        )}

        <Stack gap="md">
          {lobbies.map((lobby, index) => (
            <motion.div
              key={lobby.lobby_id}
              initial={{ opacity: 0, x: index % 2 === 0 ? -24 : 24 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: index * 0.05, type: 'spring', stiffness: 260 }}
            >
              <LobbyCard lobby={lobby} onLobbyDeleted={() => removeLobby(lobby.lobby_id)} />
            </motion.div>
          ))}
        </Stack>
      </Stack>
    </Container>
  );
}
