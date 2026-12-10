import http from 'k6/http';
import encoding from 'k6/encoding';
import { check } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

const urls = {
  accounts: (__ENV.ACCOUNTS_URL || 'http://127.0.0.1:8000').replace(/\/$/, ''),
  files: (__ENV.FILES_URL || 'http://127.0.0.1:8003').replace(/\/$/, ''),
  lobby: (__ENV.LOBBY_URL || 'http://127.0.0.1:8004').replace(/\/$/, ''),
  orchestrator: (__ENV.ORCHESTRATOR_URL || 'http://127.0.0.1:8002').replace(/\/$/, ''),
};
const answerMode = __ENV.ANSWER_MODE || 'direct';
const playersPerGame = Number(__ENV.PLAYERS || 4);
const rate = Number(__ENV.ROUNDS_PER_SECOND || 1);
const preAllocatedVUs = Number(__ENV.PRE_ALLOCATED_VUS || 2);
const maxVUs = Number(__ENV.MAX_VUS || 8);
const maxTestUsers = 100;
if (!['direct', 'files'].includes(answerMode)) {
  throw new Error('ANSWER_MODE must be direct or files');
}
if (!Number.isInteger(playersPerGame) || playersPerGame < 2 || playersPerGame > 20 ||
    !Number.isInteger(rate) || rate < 1 || !Number.isInteger(preAllocatedVUs) ||
    preAllocatedVUs < 1 || !Number.isInteger(maxVUs) || maxVUs < preAllocatedVUs ||
    maxVUs * playersPerGame > maxTestUsers) {
  throw new Error('PLAYERS must be 2-20, VU counts must be positive integers, and MAX_VUS * PLAYERS cannot exceed 100');
}

const thresholds = {
  round_success: ['rate>0.95'],
  http_req_failed: ['rate<0.05'],
  round_duration_ms: [`p(95)<${Number(__ENV.ROUND_P95_MS || 15000)}`],
};
const measuredServices = ['accounts', 'lobby', 'orchestrator'];
if (answerMode === 'files') measuredServices.push('files');
for (const service of measuredServices) {
  thresholds[`http_reqs{service:${service}}`] = ['count>0'];
  thresholds[`http_req_failed{service:${service}}`] = ['rate<0.05'];
  thresholds[`http_req_duration{service:${service}}`] = ['p(95)<30000'];
}

export const options = {
  scenarios: {
    game_rounds: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: __ENV.DURATION || '1m',
      preAllocatedVUs,
      maxVUs,
      gracefulStop: '1m',
    },
  },
  thresholds,
};

const roundsCompleted = new Counter('rounds_completed');
const roundSuccess = new Rate('round_success');
const roundDuration = new Trend('round_duration_ms');

// A valid 1x1 red PNG. Only used for ANSWER_MODE=files.
const png = encoding.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC');

function uuidV4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const randomNibble = Math.floor(Math.random() * 16);
    const value = character === 'x' ? randomNibble : (randomNibble & 0x3) | 0x8;
    return value.toString(16);
  });
}

const runId = (__ENV.RUN_ID || uuidV4().replace(/-/g, '').slice(0, 12)).toLowerCase();
if (!/^[a-z0-9_]{1,30}$/.test(runId)) {
  throw new Error('RUN_ID must contain 1-30 lowercase letters, digits, or underscores');
}

function params(service, operation, token, json = false, traceId = null) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers['Content-Type'] = 'application/json';
  if (traceId) headers['X-Trace-ID'] = traceId;
  return {
    headers,
    tags: { name: `${service}_${operation}`, service, operation },
    timeout: '30s',
  };
}

function requireStatus(response, expected, operation) {
  const ok = check(response, { [`${operation} returns ${expected}`]: (result) => result.status === expected });
  if (!ok) throw new Error(`${operation} returned HTTP ${response.status}, expected ${expected}`);
  return response;
}

function jsonPost(service, path, body, token, operation, traceId) {
  return http.post(
    `${urls[service]}${path}`,
    JSON.stringify(body),
    params(service, operation, token, true, traceId),
  );
}

export function setup() {
  let accounts;
  try {
    accounts = JSON.parse(__ENV.TEST_USERS_JSON || '');
  } catch {
    throw new Error('TEST_USERS_JSON must be a JSON array of {username, password} objects');
  }
  const requiredAccounts = maxVUs * playersPerGame;
  if (!Array.isArray(accounts) || accounts.length < requiredAccounts) {
    throw new Error(`TEST_USERS_JSON must contain at least ${requiredAccounts} accounts for MAX_VUS and PLAYERS`);
  }

  const selectedAccounts = accounts.slice(0, requiredAccounts);
  const usernames = new Set();
  for (const account of selectedAccounts) {
    if (typeof account.username !== 'string' || !/^[a-z0-9_]+$/.test(account.username) ||
        typeof account.password !== 'string' || account.password.length < 5 ||
        usernames.has(account.username)) {
      throw new Error('Test accounts must have unique lowercase usernames and valid passwords');
    }
    usernames.add(account.username);
  }

  const responses = http.batch(selectedAccounts.map((account) => ({
    method: 'POST',
    url: `${urls.accounts}/sign_in`,
    body: JSON.stringify({ username: account.username, password: account.password }),
    params: params('accounts', 'sign_in', null, true),
  })));
  const players = selectedAccounts.map((account, index) => {
    const response = requireStatus(responses[index], 200, 'sign_in');
    const token = response.json('access_token');
    if (typeof token !== 'string' || !token) {
      throw new Error(`Accounts sign_in returned no access_token for ${account.username}`);
    }
    return { username: account.username, token };
  });
  return { players };
}

function getPlayers(data) {
  const firstIndex = (exec.vu.idInTest - 1) * playersPerGame;
  const group = data.players.slice(firstIndex, firstIndex + playersPerGame);
  if (group.length !== playersPerGame) {
    throw new Error(`No complete test-player group configured for VU ${exec.vu.idInTest}`);
  }
  return group;
}

function submitAnswer(player, lobbyId, round, traceId, imageKeys) {
  if (answerMode === 'direct') {
    requireStatus(
      jsonPost(
        'orchestrator', `/game/${lobbyId}/answer`,
        { round, image_key: uuidV4() }, player.token, 'answer', traceId,
      ),
      200,
      'answer',
    );
    return null;
  }

  const response = requireStatus(
    http.post(
      `${urls.files}/files/`,
      { file: http.file(png, 'answer.png', 'image/png'), lobby_id: lobbyId, round: String(round) },
      params('files', 'upload', player.token, false, traceId),
    ),
    201,
    'upload',
  );
  const imageKey = response.json('image_key');
  if (!imageKey) throw new Error('Files upload returned no image_key');
  imageKeys.push(imageKey);
  requireStatus(
    http.get(`${urls.files}/files/${imageKey}`, params('files', 'download', player.token, false, traceId)),
    200,
    'download',
  );
  return imageKey;
}

function cleanup(lobbyId, joined, imageKeys, traceId) {
  for (const imageKey of imageKeys) {
    const response = http.del(
      `${urls.files}/files/${imageKey}`, null,
      params('files', 'cleanup_image', null, false, traceId),
    );
    check(response, { 'image cleanup returns 204': (result) => result.status === 204 });
  }
  if (!lobbyId) return;
  for (const player of joined.reverse()) {
    const response = http.del(
      `${urls.lobby}/lobbies/${lobbyId}/removePlayer/${player.username}`,
      null,
      params('lobby', 'cleanup_player', player.token, false, traceId),
    );
    check(response, { 'player cleanup returns 200': (result) => result.status === 200 });
  }
}

export default function (data) {
  const traceId = uuidV4();
  const joined = [];
  const imageKeys = [];
  let lobbyId = null;
  let succeeded = false;
  const start = Date.now();

  try {
    const group = getPlayers(data);
    const created = requireStatus(
      jsonPost('lobby', '/lobbies/new', {
        name: `k6 ${runId}`,
        host_username: group[0].username,
        created_at: new Date().toISOString(),
        max_players: playersPerGame,
        private: true,
      }, group[0].token, 'create_lobby', traceId),
      201,
      'create_lobby',
    );
    lobbyId = created.json('lobby_id');
    if (!lobbyId) throw new Error('Lobby creation returned no lobby_id');
    joined.push(group[0]);

    for (const player of group.slice(1)) {
      requireStatus(
        http.post(
          `${urls.lobby}/lobbies/${lobbyId}/join/`, null,
          params('lobby', 'join', player.token, false, traceId),
        ),
        200,
        'join',
      );
      joined.push(player);
    }

    requireStatus(
      http.post(
        `${urls.lobby}/lobbies/${lobbyId}/start`, null,
        params('lobby', 'start', group[0].token, false, traceId),
      ),
      200,
      'start',
    );

    let round = null;
    let impostor = null;
    for (const player of group) {
      const response = requireStatus(
        http.get(
          `${urls.orchestrator}/game/${lobbyId}/question`,
          params('orchestrator', 'question', player.token, false, traceId),
        ),
        200,
        'question',
      );
      const question = response.json();
      round = question.round;
      if (question.is_impostor) impostor = player.username;
    }
    if (!impostor || !round) throw new Error('No impostor or round returned by Orchestrator');

    for (const player of group) {
      requireStatus(
        jsonPost(
          'orchestrator', '/message/chat',
          { lobby_id: lobbyId, message: `Load test ${runId} chat message` },
          player.token, 'chat', traceId,
        ),
        201,
        'chat',
      );
    }

    for (const player of group) {
      submitAnswer(player, lobbyId, round, traceId, imageKeys);
    }

    const voting = requireStatus(
      http.get(
        `${urls.orchestrator}/game/${lobbyId}/status`,
        params('orchestrator', 'voting_status', group[0].token, false, traceId),
      ),
      200,
      'voting_status',
    );
    if (voting.json('state') !== 'voting') throw new Error('Game did not enter voting');

    const nonImpostors = group.filter((player) => player.username !== impostor);
    for (const [index, player] of group.entries()) {
      // Alternate correct and incorrect guesses; the impostor must vote for someone else.
      const suspect = player.username === impostor || index % 2 === 1
        ? nonImpostors.find((other) => other.username !== player.username)?.username || impostor
        : impostor;
      requireStatus(
        http.post(
          `${urls.lobby}/lobbies/${lobbyId}/vote?suspect_username=${encodeURIComponent(suspect)}`,
          null,
          params('lobby', 'vote', player.token, false, traceId),
        ),
        200,
        'vote',
      );
    }

    const finished = requireStatus(
      http.get(
        `${urls.orchestrator}/game/${lobbyId}/status`,
        params('orchestrator', 'finished_status', group[0].token, false, traceId),
      ),
      200,
      'finished_status',
    );
    const progress = finished.json();
    if (progress.state !== 'finished' || progress.round_result?.impostor_username !== impostor ||
        Object.keys(progress.round_result?.votes || {}).length !== playersPerGame) {
      throw new Error('Finished round has the wrong result');
    }

    roundDuration.add(Date.now() - start);
    roundsCompleted.add(1);
    succeeded = true;
  } finally {
    roundSuccess.add(succeeded);
    cleanup(lobbyId, joined, imageKeys, traceId);
  }
}
