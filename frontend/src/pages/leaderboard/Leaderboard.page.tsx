import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Container,
  Loader,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { accountsHub } from '~/api';
import type { AccountStat } from '~/api/accounts.hub';

const RANK_ICONS = ['👑', '💎', '🔥'];

export function LeaderboardPage() {
  const [entries, setEntries] = useState<AccountStat[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string>();
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setErrorMessage(undefined);

    accountsHub
      .getStats()
      .then((results) => {
        if (isCurrent) {
          setEntries(results);
        }
      })
      .catch((error: unknown) => {
        if (isCurrent) {
          setErrorMessage(error instanceof Error ? error.message : 'Unable to load leaderboard.');
        }
      })
      .finally(() => {
        if (isCurrent) {
          setIsLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [reloadCount]);

  return (
    <Container component="main" size="md" py="xl">
      <Stack gap="lg">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <Title order={1} className="fd-hero-title" fz={{ base: 34, sm: 44 }}>
              Leaderboard
            </Title>
            <Text fw={800} c="#00f5ff" mt="xs" style={{ textShadow: '2px 2px 0 #000' }}>
              ★ ランキング — Top players ranked by points ★
            </Text>
          </div>
          <div className="fd-starburst">
            TOP
            <br />
            STARS!!
          </div>
        </div>

        {isLoading && (
          <Card className="fd-card" padding="xl">
            <Stack align="center" py="xl">
              <Loader color="pink" aria-label="Loading leaderboard" />
              <Text c="#ffe600" fw={700}>
                Loading leaderboard...
              </Text>
            </Stack>
          </Card>
        )}

        {!isLoading && errorMessage && (
          <Alert color="red" variant="filled" title="Unable to load leaderboard">
            <Stack gap="sm" align="flex-start">
              <Text>{errorMessage}</Text>
              <Button
                className="fd-gel-btn-cyan"
                onClick={() => setReloadCount((count) => count + 1)}
              >
                Try again
              </Button>
            </Stack>
          </Alert>
        )}

        {!isLoading && !errorMessage && entries.length === 0 && (
          <Card className="fd-card" padding="lg">
            <Text c="#ffe600" fw={700}>
              No scores have been recorded yet.
            </Text>
          </Card>
        )}

        {!isLoading && !errorMessage && entries.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260 }}
          >
            <Card className="fd-card fd-card-cyan" padding="lg">
              <Table.ScrollContainer minWidth={360}>
                <Table highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th scope="col" c="#ffe600">
                        Rank
                      </Table.Th>
                      <Table.Th scope="col" c="#00f5ff">
                        Player
                      </Table.Th>
                      <Table.Th scope="col" ta="right" c="#b8ff00">
                        Points
                      </Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {entries.map((entry, index) => (
                      <Table.Tr key={entry.username}>
                        <Table.Td fw={900}>
                          <Badge
                            color={index < 3 ? 'yellow' : 'pink'}
                            c={index < 3 ? '#000' : '#fff'}
                            variant="filled"
                          >
                            {RANK_ICONS[index] ?? '✨'} #{index + 1}
                          </Badge>
                        </Table.Td>
                        <Table.Td fw={800} c="#fff">
                          {entry.username}
                        </Table.Td>
                        <Table.Td ta="right" fw={900} c="#b8ff00">
                          {entry.points.toLocaleString()}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Card>
          </motion.div>
        )}
      </Stack>
    </Container>
  );
}
