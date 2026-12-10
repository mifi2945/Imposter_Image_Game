import { useState } from 'react';
import { jwtDecode } from 'jwt-decode';
import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Badge, Button, Card, Group, Modal, Stack, Text } from '@mantine/core';
import { lobbyHub } from '~/api';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { useAppSelector } from '~/hooks';
import { AccountRole, type Lobby } from '~/models';

export interface LobbyCardProps {
  lobby: Lobby;
  onLobbyDeleted?: () => void;
}

export function LobbyCard({ lobby, onLobbyDeleted }: LobbyCardProps) {
  const { accessToken, account } = useAppSelector((state) => state.auth);
  const { fireConfetti, playSynth } = useChaos();
  const username = account.username;
  const navigate = useNavigate();
  const [isJoining, setIsJoining] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteConfirmationOpen, setIsDeleteConfirmationOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string>();
  let tokenRole = '';
  try {
    tokenRole = jwtDecode<{ role?: string }>(accessToken).role ?? '';
  } catch {
    tokenRole = '';
  }
  const isAdmin = account.role === AccountRole.Admin || tokenRole === 'admin';
  const isMember = lobby.usernames.some(
    (player) => player.toLowerCase() === username.toLowerCase()
  );

  const joinLobby = async () => {
    setIsJoining(true);
    setErrorMessage(undefined);
    try {
      await lobbyHub.joinLobby(lobby.lobby_id);
      playSynth('coin');
      fireConfetti('rainbow');
      void navigate(`/game/${encodeURIComponent(lobby.lobby_id)}`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to join lobby.');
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
      playSynth('error');
      onLobbyDeleted?.();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to delete lobby.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <motion.div
      whileHover={{ scale: 1.02, rotate: -0.4 }}
      transition={{ type: 'spring', stiffness: 360, damping: 22 }}
    >
      <Card className="fd-card" padding="lg">
        <Stack gap="sm">
          <Group justify="space-between" align="flex-start">
            <div>
              <Text fw={900} size="xl" c="#ffe600" style={{ textShadow: '2px 2px 0 #000' }}>
                🎪 {lobby.info.name}
              </Text>
              <Group gap="xs" mt={4}>
                <Badge color="cyan" variant="filled" c="#000">
                  Code: {lobby.code}
                </Badge>
                <Badge color="pink" variant="filled">
                  {lobby.usernames.length} {lobby.usernames.length === 1 ? 'player' : 'players'}
                </Badge>
              </Group>
            </div>
            <div className="fd-starburst" style={{ fontSize: 11, padding: '8px 12px' }}>
              ROUND {lobby.round}
            </div>
          </Group>
          {errorMessage && (
            <Alert color="red" variant="filled">
              {errorMessage}
            </Alert>
          )}
          <Group gap="sm">
            {isMember ? (
              <Button
                component={Link}
                to={`/game/${encodeURIComponent(lobby.lobby_id)}`}
                className="fd-gel-btn-lime"
                onClick={() => playSynth('click')}
              >
                ▶ Open game
              </Button>
            ) : (
              <Button
                onClick={() => void joinLobby()}
                loading={isJoining}
                disabled={lobby.state !== 'waiting_for_players'}
                className="fd-gel-btn"
              >
                {lobby.state === 'waiting_for_players' ? '★ Join lobby ★' : 'Game in progress'}
              </Button>
            )}
            {isAdmin && (
              <Button
                color="red"
                variant="filled"
                onClick={() => setIsDeleteConfirmationOpen(true)}
              >
                🗑 Delete lobby
              </Button>
            )}
          </Group>
          <Modal
            opened={isDeleteConfirmationOpen}
            onClose={() => setIsDeleteConfirmationOpen(false)}
            title="⚠ Delete lobby?"
            centered
          >
            <Stack gap="md">
              <Text>
                This will permanently delete {lobby.info.name} and remove it for all players.
              </Text>
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setIsDeleteConfirmationOpen(false)}>
                  Cancel
                </Button>
                <Button color="red" loading={isDeleting} onClick={() => void deleteLobby()}>
                  Delete lobby
                </Button>
              </Group>
            </Stack>
          </Modal>
        </Stack>
      </Card>
    </motion.div>
  );
}
