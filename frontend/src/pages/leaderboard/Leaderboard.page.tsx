import { useEffect, useState } from "react";
import { Alert, Button, Container, Loader, Stack, Table, Text, Title } from "@mantine/core";
import { accountsHub } from "~/api";
import type { AccountStat } from "~/api/accounts.hub";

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
                if (isCurrent) setEntries(results);
            })
            .catch((error: unknown) => {
                if (isCurrent) {
                    setErrorMessage(
                        error instanceof Error ? error.message : "Unable to load leaderboard.",
                    );
                }
            })
            .finally(() => {
                if (isCurrent) setIsLoading(false);
            });

        return () => {
            isCurrent = false;
        };
    }, [reloadCount]);

    return (
        <Container component="main" size="md" py="xl">
            <Stack gap="lg">
                <div>
                    <Title order={1}>Leaderboard</Title>
                    <Text c="dimmed" mt="xs">
                        Top players ranked by points
                    </Text>
                </div>

                {isLoading && (
                    <Stack align="center" py="xl">
                        <Loader aria-label="Loading leaderboard" />
                        <Text c="dimmed">Loading leaderboard...</Text>
                    </Stack>
                )}

                {!isLoading && errorMessage && (
                    <Alert color="red" title="Unable to load leaderboard">
                        <Stack gap="sm" align="flex-start">
                            <Text>{errorMessage}</Text>
                            <Button
                                variant="light"
                                onClick={() => setReloadCount((count) => count + 1)}
                            >
                                Try again
                            </Button>
                        </Stack>
                    </Alert>
                )}

                {!isLoading && !errorMessage && entries.length === 0 && (
                    <Text c="dimmed">No scores have been recorded yet.</Text>
                )}

                {!isLoading && !errorMessage && entries.length > 0 && (
                    <Table.ScrollContainer minWidth={360}>
                        <Table striped highlightOnHover>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th scope="col">Rank</Table.Th>
                                    <Table.Th scope="col">Player</Table.Th>
                                    <Table.Th scope="col" ta="right">
                                        Points
                                    </Table.Th>
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {entries.map((entry, index) => (
                                    <Table.Tr key={entry.username}>
                                        <Table.Td>{index + 1}</Table.Td>
                                        <Table.Td>{entry.username}</Table.Td>
                                        <Table.Td ta="right">
                                            {entry.points.toLocaleString()}
                                        </Table.Td>
                                    </Table.Tr>
                                ))}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                )}
            </Stack>
        </Container>
    );
}
