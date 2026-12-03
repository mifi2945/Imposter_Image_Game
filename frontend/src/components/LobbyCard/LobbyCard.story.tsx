import type { Meta, StoryObj } from "@storybook/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { LobbyCard } from "./LobbyCard";
import type { Lobby } from "~/models";
import { createStore } from "~/redux";

const lobby: Lobby = {
    lobby_id: "lobby-1234",
    info: {
        name: "Friday Game Night",
        host_username: "player-one",
        created_at: "2026-05-01T12:00:00.000Z",
        max_players: 8,
        private: false,
    },
    code: "FGN42",
    state: "waiting_for_players",
    usernames: ["player-one", "player-two"],
    round: 2,
};

const meta = {
    title: "Lobbies/LobbyCard",
    component: LobbyCard,
    args: { lobby },
    decorators: [
        (Story) => (
            <Provider store={createStore()}>
                <MemoryRouter>
                    <Story />
                </MemoryRouter>
            </Provider>
        ),
    ],
} satisfies Meta<typeof LobbyCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
