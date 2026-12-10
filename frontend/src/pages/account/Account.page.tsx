import { useState } from 'react';
import { motion } from 'motion/react';
import { Badge, Button, Card, Container, Group, Stack, Table, Text, Title } from '@mantine/core';
import { authHub } from '~/api';
import { useActions, useAppSelector } from '~/hooks';
import { AccountRole } from '~/models';
import { authSlice } from '~/redux';

export function AccountPage() {
  const account = useAppSelector((state) => state.auth.account);
  const { reset } = useActions(authSlice.actions);
  const [isSigningOut, setIsSigningOut] = useState(false);

  const signOut = async () => {
    setIsSigningOut(true);
    try {
      await authHub.logout();
    } catch {
      // Clear local auth even if the Accounts API cannot be reached.
    } finally {
      reset();
    }
  };

  return (
    <Container component="main" size="sm" py="xl">
      <motion.div
        initial={{ opacity: 0, rotate: -1.5, scale: 0.95 }}
        animate={{ opacity: 1, rotate: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260 }}
      >
        <Card className="fd-card fd-card-flyer" padding="xl">
          <Stack gap="lg">
            <Group justify="space-between" align="center" wrap="wrap">
              <div>
                <Badge color="lime" c="#000" mb={6}>
                  ★ PLAYER PASSPORT ★
                </Badge>
                <Title order={1} className="fd-hero-title" fz={{ base: 30, sm: 38 }}>
                  Account
                </Title>
                <Text c="#00f5ff" fw={700} mt="xs">
                  Your official Y2K Imposter License
                </Text>
              </div>
              <Button
                color="red"
                variant="filled"
                loading={isSigningOut}
                onClick={() => void signOut()}
              >
                🚪 Sign out
              </Button>
            </Group>

            <Table>
              <Table.Tbody>
                <Table.Tr>
                  <Table.Th scope="row" c="#ffe600">
                    Username
                  </Table.Th>
                  <Table.Td fw={900} c="#fff">
                    {account.username}
                  </Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th scope="row" c="#ffe600">
                    Role
                  </Table.Th>
                  <Table.Td>
                    <Badge color="pink" variant="filled">
                      {account.role === AccountRole.Admin ? 'Admin' : 'User'}
                    </Badge>
                  </Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th scope="row" c="#ffe600">
                    Points
                  </Table.Th>
                  <Table.Td fw={900} c="#b8ff00">
                    🪙 {account.points}
                  </Table.Td>
                </Table.Tr>
                <Table.Tr>
                  <Table.Th scope="row" c="#ffe600">
                    Member since
                  </Table.Th>
                  <Table.Td fw={700} c="#00f5ff">
                    {new Date(account.createdAt).toLocaleDateString()}
                  </Table.Td>
                </Table.Tr>
              </Table.Tbody>
            </Table>
          </Stack>
        </Card>
      </motion.div>
    </Container>
  );
}
