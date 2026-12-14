// k6 load test for the closet API.
//
//   k6 run k6/closet-load.js                          smoke + load against http://localhost:3000
//   k6 run -e BASE_URL=https://your-app.onrender.com k6/closet-load.js
//   k6 run -e PROFILE=smoke k6/closet-load.js         one quick pass (about 10 seconds)
//
// Every virtual user registers once (its own account, so users never see each other's data), then
// repeats a realistic session: add items, list them, ask for outfit suggestions, log what was worn,
// read the stats, and look at the recurring tasks. Only run it against your own server.
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PROFILE = __ENV.PROFILE || 'load';
const PASSWORD = 'LoadTest#Secure2026';

const stages = {
  smoke: [{ duration: '10s', target: 1 }],
  load: [
    { duration: '15s', target: 20 }, // ramp up
    { duration: '30s', target: 20 }, // hold
    { duration: '10s', target: 0 }, // ramp down
  ],
};

export const options = {
  scenarios: {
    sessions: { executor: 'ramping-vus', startVUs: PROFILE === 'smoke' ? 1 : 0, stages: stages[PROFILE] || stages.load, gracefulRampDown: '10s' },
  },
  thresholds: {
    // A run that did nothing must not pass.
    iterations: ['count>0'],
    // Almost nothing may fail.
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    // Reading and writing data stays fast. Register and login hash passwords on purpose, so they have their own limit.
    'http_req_duration{kind:api}': ['p(95)<500'],
    'http_req_duration{kind:auth}': ['p(95)<2000'],
  },
};

const json = { 'Content-Type': 'application/json' };

// State that lives for one virtual user: its token and the ids of the items it created.
let token = null;
let itemIds = [];

function authHeaders() {
  return { headers: { ...json, Authorization: `Bearer ${token}` }, tags: { kind: 'api' } };
}

function signUp() {
  const email = `k6-${__VU}-${Date.now()}@example.com`;
  const register = http.post(`${BASE_URL}/auth/register`, JSON.stringify({ email, password: PASSWORD, name: 'k6 user' }), {
    headers: json,
    tags: { kind: 'auth' },
  });
  check(register, { 'register is 201': (r) => r.status === 201 });
  const login = http.post(`${BASE_URL}/auth/login`, JSON.stringify({ email, password: PASSWORD }), {
    headers: json,
    tags: { kind: 'auth' },
  });
  check(login, { 'login is 200': (r) => r.status === 200 });
  token = login.json('token');
}

const wardrobe = [
  { name: 'Blue shirt', category: 'Tops', color: 'blue', season: 'All Season', fabric: 'cotton' },
  { name: 'Chinos', category: 'Bottoms', color: 'beige', season: 'All Season', fabric: 'cotton' },
  { name: 'White sneakers', category: 'Shoes', color: 'white', season: 'All Season', fabric: 'leather' },
  { name: 'Wool coat', category: 'Jackets', color: 'grey', season: 'Winter', fabric: 'wool' },
];

export default function () {
  if (token === null) {
    group('sign up', signUp);
    if (token === null) return;
  }

  group('closet', () => {
    // Only the first session of a user adds clothes; later sessions reuse them.
    if (itemIds.length === 0) {
      for (const item of wardrobe) {
        const created = http.post(`${BASE_URL}/items`, JSON.stringify(item), authHeaders());
        check(created, { 'item created (201)': (r) => r.status === 201 });
        if (created.status === 201) itemIds.push(created.json('id'));
      }
    }
    const list = http.get(`${BASE_URL}/items`, authHeaders());
    check(list, { 'items listed (200)': (r) => r.status === 200, 'all items are there': (r) => r.json().length >= itemIds.length });
  });

  group('outfits', () => {
    const suggestions = http.get(`${BASE_URL}/outfits/suggestions?occasion=casual&season=summer&limit=5`, authHeaders());
    check(suggestions, {
      'suggestions (200)': (r) => r.status === 200,
      'every suggestion has a breakdown': (r) => r.json().every((o) => Array.isArray(o.breakdown) && o.breakdown.length === 3),
    });
  });

  group('wear log', () => {
    const logged = http.post(`${BASE_URL}/wearlog`, JSON.stringify({ itemIds: itemIds.slice(0, 2) }), authHeaders());
    check(logged, { 'wear logged (201)': (r) => r.status === 201 });
    const stats = http.get(`${BASE_URL}/wearlog/stats`, authHeaders());
    check(stats, { 'stats (200)': (r) => r.status === 200 });
  });

  group('recurring and laundry', () => {
    check(http.get(`${BASE_URL}/recurring-tasks`, authHeaders()), { 'tasks (200)': (r) => r.status === 200 });
    check(http.get(`${BASE_URL}/occurrences`, authHeaders()), { 'occurrences (200)': (r) => r.status === 200 });
    check(http.get(`${BASE_URL}/reminders`, authHeaders()), { 'reminders (200)': (r) => r.status === 200 });
    check(http.get(`${BASE_URL}/laundry/suggested-loads`, authHeaders()), { 'suggested loads (200)': (r) => r.status === 200 });
  });

  group('security', () => {
    // A request with no token must never get data, even under load.
    const anonymous = http.get(`${BASE_URL}/items`, { tags: { kind: 'api' }, responseCallback: http.expectedStatuses(401) });
    check(anonymous, { 'no token is 401': (r) => r.status === 401 });
  });

  sleep(1);
}
