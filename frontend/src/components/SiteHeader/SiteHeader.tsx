import { jwtDecode } from 'jwt-decode';
import { motion } from 'motion/react';
import { NavLink, useLocation } from 'react-router-dom';
import { Burger, Container, Divider, Drawer, Group, ScrollArea, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import classes from './SiteHeader.module.css';
import { useChaos } from '~/components/Chaos/ChaosContext';
import { useAppSelector } from '~/hooks';
import { AccountRole } from '~/models';

export function SiteHeader() {
  const [opened, { toggle, close }] = useDisclosure(false);
  const { pathname } = useLocation();
  const { accessToken, account } = useAppSelector((state) => state.auth);
  const { playSynth } = useChaos();
  const hideNavigation = pathname === '/' || pathname === '/credentials';
  let tokenRole = '';
  try {
    tokenRole = jwtDecode<{ role?: string }>(accessToken).role ?? '';
  } catch {
    tokenRole = '';
  }
  const isAdmin = account.role === AccountRole.Admin || tokenRole === 'admin';

  const links = [
    ...(isAdmin ? [{ to: '/admin', label: '⚡ Admin' }] : []),
    { to: '/game', label: '🎮 Game' },
    { to: '/lobbies', label: '🎪 Lobbies' },
    { to: '/leaderboard', label: '🏆 Ranking' },
    { to: '/account', label: '🪪 Account' },
  ];

  const items = links.map(({ to, label }) => (
    <NavLink
      key={to}
      to={to}
      className={classes.link}
      data-active={pathname === to || undefined}
      onClick={() => {
        playSynth('click');
        close();
      }}
    >
      {label}
    </NavLink>
  ));

  return (
    <header className={classes.header}>
      <Container size="lg" className={classes.inner}>
        <motion.div
          className={classes.brandBadge}
          whileHover={{ scale: 1.06, rotate: -2 }}
          transition={{ type: 'spring', stiffness: 450, damping: 18 }}
        >
          <span aria-hidden="true">👁️‍🗨️</span>
          <Text span inherit>
            IMPOSTER★IMAGE
          </Text>
          <span
            style={{
              background: '#ff1493',
              color: '#fff',
              fontSize: 10,
              padding: '2px 6px',
              borderRadius: 999,
              border: '2px solid #fff',
            }}
          >
            DX
          </span>
        </motion.div>

        {!hideNavigation && (
          <>
            <Group gap={8} visibleFrom="xs">
              {items}
              {account.username && (
                <div
                  style={{
                    padding: '6px 10px',
                    borderRadius: 999,
                    background: '#000',
                    border: '2px solid #b8ff00',
                    color: '#b8ff00',
                    fontFamily: '"Silkscreen", monospace',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  🪙 {account.points}
                </div>
              )}
            </Group>
            <Burger
              opened={opened}
              onClick={toggle}
              hiddenFrom="xs"
              size="sm"
              color="#ffe600"
              aria-label="Toggle navigation"
            />
          </>
        )}
      </Container>

      {!hideNavigation && (
        <Drawer
          opened={opened}
          onClose={close}
          size="100%"
          padding="md"
          title="★ HYPER PORTAL NAV ★"
          hiddenFrom="xs"
          zIndex={1000000}
        >
          <ScrollArea h="calc(100vh - 80px)" mx="-md">
            <Divider my="sm" />
            <Stack gap="sm" px="md">
              {items}
            </Stack>
          </ScrollArea>
        </Drawer>
      )}
    </header>
  );
}
