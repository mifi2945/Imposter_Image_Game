import { useState, type SubmitEvent as ReactSubmitEvent } from 'react';
import { motion } from 'motion/react';
import {
  Alert,
  Button,
  Card,
  Container,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { MiniMoleculeToy } from '~/components/Chaos/ChaosStage';
import { useActions, useAppSelector } from '~/hooks';
import { authSlice } from '~/redux';

export function CredentialsPage() {
  const { clearError, signIn, signUp, signUpAdmin } = useActions(authSlice.actions);
  const { errorMessage, isLoading } = useAppSelector((state) => state.auth);
  const { fireConfetti, playSynth } = useChaos();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  function handleSubmit(event: ReactSubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    playSynth('coin');
    fireConfetti('rainbow');

    const submitter = event.nativeEvent.submitter as HTMLButtonElement | null;
    if (submitter?.value === 'signUp') {
      signUp({ username, password });
    } else if (submitter?.value === 'signUpAdmin') {
      signUpAdmin({ username, password });
    } else {
      signIn({ username, password });
    }
  }

  return (
    <Container size="sm" py="xl">
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
      >
        <Card className="fd-card fd-card-flyer" p="xl">
          <div
            style={{
              position: 'absolute',
              top: -22,
              right: -14,
              zIndex: 5,
            }}
          >
            <div className="fd-starburst">
              FREE!!
              <br />
              398円→¥0
            </div>
          </div>

          <Stack gap="lg">
            <div style={{ textAlign: 'center' }}>
              <div style={{ marginBottom: 8 }}>
                <span
                  className="fd-ransom-word"
                  style={{
                    background: '#ff1493',
                    color: '#fff',
                    transform: 'rotate(-3deg)',
                  }}
                >
                  WELCOME
                </span>
                <span
                  className="fd-ransom-word"
                  style={{
                    background: '#ffe600',
                    color: '#000',
                    transform: 'rotate(2deg)',
                  }}
                >
                  TO THE
                </span>
                <span
                  className="fd-ransom-word"
                  style={{
                    background: '#00f5ff',
                    color: '#000',
                    transform: 'rotate(-2deg)',
                  }}
                >
                  VORTEX!!
                </span>
              </div>
              <Title order={1} className="fd-hero-title" fz={{ base: 28, sm: 36 }}>
                Sign in or create an account
              </Title>
              <Text fw={700} c="#00f5ff" mt="xs">
                Continue with your username and password — expose the impostor!
              </Text>
            </div>

            <MiniMoleculeToy height={155} />

            <form onSubmit={handleSubmit}>
              <Stack gap="md">
                <TextInput
                  label="Username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.currentTarget.value)}
                  required
                />
                <PasswordInput
                  label="Password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.currentTarget.value)}
                  minLength={8}
                  required
                />

                {errorMessage && (
                  <Alert color="red" variant="filled" title="Unable to continue">
                    {errorMessage}
                  </Alert>
                )}

                <Group grow>
                  <Button
                    type="submit"
                    name="action"
                    value="signIn"
                    loading={isLoading}
                    className="fd-gel-btn"
                    size="md"
                  >
                    Sign in
                  </Button>
                  <Button
                    type="submit"
                    name="action"
                    value="signUp"
                    loading={isLoading}
                    className="fd-gel-btn-cyan"
                    size="md"
                  >
                    Sign up
                  </Button>
                </Group>
                {import.meta.env.DEV && (
                  <Button
                    type="submit"
                    name="action"
                    value="signUpAdmin"
                    loading={isLoading}
                    className="fd-gel-btn-lime"
                  >
                    ⚡ Sign up as admin
                  </Button>
                )}
              </Stack>
            </form>
          </Stack>
        </Card>
      </motion.div>
    </Container>
  );
}
