const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { checkAccess } = require('../netlify/functions/_shared');

// Stand-in values for the unit tests only. These are not site access codes.
const PRIMARY = 'test-primary-access-code';
const SECOND = 'test-second-access-code';
const WRONG = 'test-wrong-access-code';

const ENV_KEYS = ['APP_ACCESS_TOKEN', 'APP_ACCESS_TOKEN_2'];

function eventWith(token, headerName = 'x-app-token') {
  return { headers: { [headerName]: token } };
}

function denied() {
  return { statusCode: 401, body: JSON.stringify({ error: 'Invalid or missing access token.' }) };
}

describe('checkAccess', () => {
  const saved = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      saved[key] = process.env[key];
      delete process.env[key];
    }
    process.env.APP_ACCESS_TOKEN = PRIMARY;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('accepts the existing APP_ACCESS_TOKEN', () => {
    assert.equal(checkAccess(eventWith(PRIMARY)), null);
    assert.equal(checkAccess(eventWith(PRIMARY, 'X-App-Token')), null);
  });

  it('accepts APP_ACCESS_TOKEN_2 when it is set', () => {
    process.env.APP_ACCESS_TOKEN_2 = SECOND;
    assert.equal(checkAccess(eventWith(SECOND)), null);
    assert.equal(checkAccess(eventWith(PRIMARY)), null);
  });

  it('rejects a wrong token with 401', () => {
    process.env.APP_ACCESS_TOKEN_2 = SECOND;
    assert.deepEqual(checkAccess(eventWith(WRONG)), denied());
  });

  it('rejects an empty header with 401', () => {
    process.env.APP_ACCESS_TOKEN_2 = SECOND;
    assert.deepEqual(checkAccess(eventWith('')), denied());
    assert.deepEqual(checkAccess({ headers: {} }), denied());
  });

  it('ignores APP_ACCESS_TOKEN_2 when it is unset', () => {
    assert.equal(process.env.APP_ACCESS_TOKEN_2, undefined);
    assert.equal(checkAccess(eventWith(PRIMARY)), null);
    assert.deepEqual(checkAccess(eventWith(SECOND)), denied());
  });

  it('ignores APP_ACCESS_TOKEN_2 when it is empty', () => {
    process.env.APP_ACCESS_TOKEN_2 = '';
    assert.equal(checkAccess(eventWith(PRIMARY)), null);
    assert.deepEqual(checkAccess(eventWith('')), denied());
    assert.deepEqual(checkAccess(eventWith(SECOND)), denied());
  });

  it('returns 500 when APP_ACCESS_TOKEN is unset, even if the second token is set', () => {
    delete process.env.APP_ACCESS_TOKEN;
    process.env.APP_ACCESS_TOKEN_2 = SECOND;
    assert.deepEqual(checkAccess(eventWith(SECOND)), {
      statusCode: 500,
      body: JSON.stringify({ error: 'APP_ACCESS_TOKEN is not set in this site\'s environment variables.' }),
    });
    assert.deepEqual(checkAccess(eventWith(PRIMARY)), {
      statusCode: 500,
      body: JSON.stringify({ error: 'APP_ACCESS_TOKEN is not set in this site\'s environment variables.' }),
    });
  });
});
