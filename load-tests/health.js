import http from 'k6/http';
import { check } from 'k6';

const paths = {
  accounts: '/health',
  chat: '/health',
  files: '/',
  lobby: '/health',
  orchestrator: '/',
  questions: '/',
};
const ports = {
  accounts: 8000,
  chat: 8006,
  files: 8003,
  lobby: 8004,
  orchestrator: 8002,
  questions: 8005,
};
const service = __ENV.SERVICE || 'orchestrator';
if (!(service in paths)) {
  throw new Error(`SERVICE must be one of: ${Object.keys(paths).join(', ')}`);
}

const rate = Number(__ENV.RATE || 10);
const preAllocatedVUs = Number(__ENV.PRE_ALLOCATED_VUS || 5);
const maxVUs = Number(__ENV.MAX_VUS || 50);
if (!Number.isInteger(rate) || rate < 1 || !Number.isInteger(preAllocatedVUs) ||
    preAllocatedVUs < 1 || !Number.isInteger(maxVUs) || maxVUs < preAllocatedVUs) {
  throw new Error('RATE, PRE_ALLOCATED_VUS, and MAX_VUS must be positive integers; MAX_VUS >= PRE_ALLOCATED_VUS');
}

const baseUrl = (__ENV.BASE_URL || `http://127.0.0.1:${ports[service]}`).replace(/\/$/, '');

export const options = {
  scenarios: {
    health: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: __ENV.DURATION || '30s',
      preAllocatedVUs,
      maxVUs,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    http_req_duration: [`p(95)<${Number(__ENV.P95_MS || 1000)}`],
  },
};

export default function () {
  const response = http.get(`${baseUrl}${paths[service]}`, {
    tags: { name: `${service}_health`, service },
    timeout: '10s',
  });
  check(response, { 'health returns 200': (result) => result.status === 200 });
}
