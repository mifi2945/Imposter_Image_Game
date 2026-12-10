import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Alert, Button, Group, ScrollArea, Stack, Text, TextInput, Title } from '@mantine/core';
import { getServiceUrls } from '~/api';
import { sendChatMessage, type ChatMessage } from '~/api/chat.hub';
import { refreshCurrentAccessToken } from '~/api/hub';
import { useChaos } from '~/components/Chaos/ChaosContext';

interface ChatPanelProps {
  lobbyId: string;
  accessToken: string;
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export function ChatPanel({ lobbyId, accessToken }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState('');
  const [connection, setConnection] = useState<'connecting' | 'connected' | 'disconnected'>(
    'connecting'
  );
  const [errorMessage, setErrorMessage] = useState<string>();
  const [isSending, setIsSending] = useState(false);
  const refreshAttempted = useRef(false);
  const { playSynth } = useChaos();

  useEffect(() => {
    const viewport = scrollAreaRef.current;
    if (viewport) {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior: 'smooth' });
    }
  }, [messages]);

  useEffect(() => {
    refreshAttempted.current = false;
  }, [lobbyId]);

  useEffect(() => {
    let isActive = true;
    setMessages([]);
    setConnection('connecting');
    setErrorMessage(undefined);

    const url = new URL(`${getServiceUrls().chat}/ws/${encodeURIComponent(lobbyId)}`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);

    socket.onopen = () => {
      socket.send(JSON.stringify({ access_token: accessToken }));
    };
    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as {
          type?: string;
          messages?: ChatMessage[];
          message?: ChatMessage;
        };
        if (payload.type === 'history' && payload.messages) {
          refreshAttempted.current = false;
          setMessages(payload.messages);
          setConnection('connected');
        } else if (payload.type === 'message' && payload.message) {
          const incoming = payload.message;
          setMessages((current) =>
            current.some((message) => message.id === incoming.id) ? current : [...current, incoming]
          );
        }
      } catch {
        setErrorMessage('Received an invalid chat update.');
      }
    };
    socket.onerror = () => {
      if (isActive) {
        setConnection('disconnected');
        setErrorMessage('Unable to connect to lobby chat.');
      }
    };
    socket.onclose = (event) => {
      if (isActive) {
        setConnection('disconnected');
        if (event.code === 4401) {
          if (!refreshAttempted.current) {
            refreshAttempted.current = true;
            setConnection('connecting');
            void refreshCurrentAccessToken(accessToken).catch((error: unknown) => {
              if (!isActive) {
                return;
              }
              setConnection('disconnected');
              const reason = error instanceof Error ? error.message : 'Unknown refresh error';
              setErrorMessage(`Chat token refresh failed: ${reason}`);
            });
          } else {
            setErrorMessage('The refreshed token was rejected. Sign in again.');
          }
        } else if (event.code === 4403) {
          setErrorMessage(event.reason || 'You are not a member of this lobby.');
        } else if (event.code === 4404) {
          setErrorMessage('This lobby no longer exists.');
        } else if (event.code === 1013) {
          setErrorMessage(event.reason || 'Chat is temporarily unavailable.');
        } else if (event.code !== 1000) {
          setErrorMessage(event.reason || `Chat disconnected (code ${event.code}).`);
        }
      }
    };

    return () => {
      isActive = false;
      socket.close();
    };
  }, [accessToken, lobbyId]);

  async function submitMessage(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || connection !== 'connected') {
      return;
    }

    setIsSending(true);
    setErrorMessage(undefined);
    try {
      await sendChatMessage(lobbyId, message);
      playSynth('click');
      setDraft('');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to send message.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="fd-win95-window">
      <div className="fd-win95-titlebar">
        <Title order={2} fz={12} style={{ fontFamily: '"Silkscreen", monospace' }}>
          💬 LOBBY_CHAT.EXE
        </Title>
        <Group gap={6}>
          <Text
            size="xs"
            fw={700}
            style={{
              fontFamily: '"Silkscreen", monospace',
              color:
                connection === 'connected'
                  ? '#b8ff00'
                  : connection === 'connecting'
                    ? '#ffe600'
                    : '#ff4d6d',
            }}
          >
            ●{' '}
            {connection === 'connected'
              ? 'Connected'
              : connection === 'connecting'
                ? 'Connecting'
                : 'Disconnected'}
          </Text>
        </Group>
      </div>
      <Stack gap="sm" p="md" bg="#14002b" c="#fff">
        <ScrollArea
          h={260}
          offsetScrollbars
          viewportRef={scrollAreaRef}
          style={{
            background: 'rgba(6, 0, 18, 0.88)',
            border: '2px solid #00f5ff',
            borderRadius: 10,
            padding: 8,
          }}
        >
          <Stack gap="sm" pr="sm">
            {messages.length === 0 ? (
              <Text size="sm" c="#00f5ff" fw={600}>
                No messages yet — accuse someone!!
              </Text>
            ) : (
              messages.map((message, index) => (
                <div
                  key={message.id}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 10,
                    background:
                      index % 2 === 0 ? 'rgba(255, 20, 147, 0.16)' : 'rgba(0, 245, 255, 0.14)',
                    border: `1.5px solid ${index % 2 === 0 ? '#ff1493' : '#00f5ff'}`,
                  }}
                >
                  <Text size="xs" fw={800} c="#ffe600">
                    {message.username} · {formatTimestamp(message.created_at)}
                  </Text>
                  <Text style={{ overflowWrap: 'anywhere' }} c="#fff">
                    {message.message}
                  </Text>
                </div>
              ))
            )}
          </Stack>
        </ScrollArea>
        {errorMessage && (
          <Alert color="red" variant="filled">
            {errorMessage}
          </Alert>
        )}
        <form onSubmit={(event) => void submitMessage(event)}>
          <Group align="end" gap="sm">
            <TextInput
              aria-label="Chat message"
              placeholder="Drop hot takes..."
              maxLength={500}
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
              disabled={connection !== 'connected' || isSending}
              style={{ flex: 1 }}
              styles={{
                input: {
                  backgroundColor: '#0a0018',
                  color: '#fff',
                  border: '2px solid #ffe600',
                },
              }}
            />
            <Button
              type="submit"
              disabled={!draft.trim() || connection !== 'connected'}
              loading={isSending}
              className="fd-gel-btn-lime"
            >
              Send
            </Button>
          </Group>
        </form>
      </Stack>
    </div>
  );
}
