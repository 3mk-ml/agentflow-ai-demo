import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, checkPassword, secureEqual, signToken, verifyToken, sameOrigin, localBootstrap, rateLimit } from '../lib/security';

test('passwords: salted hashes differ, verify correctly, and reject incorrect passwords', () => {
  const password = 'fictional-test-password-2026';
  const first = hashPassword(password), second = hashPassword(password);
  assert.notEqual(first, second);
  assert.ok(checkPassword(password, first));
  assert.equal(checkPassword('wrong-password', first), false);
  assert.equal(checkPassword(password, 'malformed'), false);
  assert.equal(checkPassword(password, 'salt:too-short'), false);
  assert.equal(checkPassword(password, `${'a'.repeat(32)}:${'z'.repeat(128)}`), false);
  assert.equal(checkPassword(password, `${first}:appended`), false);
});

test('secret comparison accepts equal strings and rejects mismatches or length differences', () => {
  assert.ok(secureEqual('secret-value', 'secret-value'));
  assert.equal(secureEqual('secret-value', 'secret-valuf'), false);
  assert.equal(secureEqual('secret', 'secret-value'), false);
});

test('sessions: signed customer token preserves its own stable ID', () => {
  const secret = 'test-only-32-byte-signing-secret-value';
  const payload = { id: 'session-a', role: 'customer', exp: Date.now() + 60000 };
  const token = signToken(payload, secret);
  assert.deepEqual(verifyToken(token, secret, 'customer'), payload);
  assert.equal(verifyToken(token, secret, 'admin'), null);
});

test('sessions: tampering, wrong signature, expiry, and missing tokens are rejected', () => {
  const secret = 'test-only-32-byte-signing-secret-value';
  const token = signToken({ id: 'session-a', role: 'customer', exp: Date.now() + 60000 }, secret);
  const [body, signature] = token.split('.');
  const tamperedBody = Buffer.from(JSON.stringify({ id: 'session-b', role: 'customer', exp: Date.now() + 60000 })).toString('base64url');
  assert.equal(verifyToken(`${tamperedBody}.${signature}`, secret, 'customer'), null);
  assert.equal(verifyToken(`${body}.bad-signature`, secret, 'customer'), null);
  assert.equal(verifyToken(token, 'different-secret', 'customer'), null);
  assert.equal(verifyToken(signToken({ id: 'session-a', role: 'customer', exp: Date.now() - 1 }, secret), secret, 'customer'), null);
  assert.equal(verifyToken(undefined, secret, 'customer'), null);
  assert.equal(verifyToken(token, undefined, 'customer'), null);
  assert.equal(verifyToken(`${token}.appended`, secret, 'customer'), null);
  assert.equal(verifyToken(signToken({ id: 'session-a', role: 'customer', exp: String(Date.now() + 60000) }, secret), secret, 'customer'), null);
  assert.equal(verifyToken(signToken({ id: '', role: 'customer', exp: Date.now() + 60000 }, secret), secret, 'customer'), null);
  assert.equal(verifyToken(signToken({ id: 'session-a', role: 'customer', exp: Number.MAX_VALUE }, secret), secret, 'customer'), null);
});

test('sessions: independent session IDs remain distinct with a shared signer', () => {
  const secret = 'test-only-secret';
  const first = signToken({ id: 'session-a', role: 'customer', exp: Date.now() + 60000 }, secret);
  const second = signToken({ id: 'session-b', role: 'customer', exp: Date.now() + 60000 }, secret);
  assert.notEqual(first, second);
  assert.notEqual(verifyToken(first, secret, 'customer')?.id, verifyToken(second, secret, 'customer')?.id);
});

test('request protection: same origin allowed, cross origin and cross-site denied', () => {
  assert.doesNotThrow(() => sameOrigin(new Request('http://127.0.0.1:3000/api/leads', { headers: { origin: 'http://127.0.0.1:3000' } })));
  assert.throws(() => sameOrigin(new Request('http://127.0.0.1:3000/api/leads', { headers: { origin: 'https://attacker.example' } })), /Cross-origin/);
  assert.throws(() => sameOrigin(new Request('http://127.0.0.1:3000/api/leads', { headers: { 'sec-fetch-site': 'cross-site' } })), /Cross-site/);
});

test('request protection: browser Host authority overrides Next internal localhost URL', () => {
  const request = new Request('http://localhost:3000/api/settings', { headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' } });
  assert.doesNotThrow(() => sameOrigin(request));
  assert.doesNotThrow(() => localBootstrap(request));
  assert.throws(() => sameOrigin(new Request('http://localhost:3000/api/settings', { headers: { host: '127.0.0.1:3000', origin: 'http://localhost:3000' } })), /Cross-origin/);
  assert.throws(() => sameOrigin(new Request('http://localhost:3000/api/settings', { headers: { host: '127.0.0.1:3000', origin: 'https://attacker.example', 'x-forwarded-host': 'attacker.example' } })), /Cross-origin/);
  for (const host of ['127.0.0.1:3000/path', 'attacker.example@127.0.0.1:3000', '127.0.0.1:3000,attacker.example']) {
    assert.throws(() => sameOrigin(new Request('http://localhost:3000/api/settings', { headers: { host, origin: 'http://127.0.0.1:3000' } })));
  }
});

test('initial setup: requires a loopback URL and matching browser Origin', () => {
  assert.doesNotThrow(() => localBootstrap(new Request('http://127.0.0.1:3000/api/settings', { headers: { origin: 'http://127.0.0.1:3000' } })));
  assert.throws(() => localBootstrap(new Request('http://remote.example/api/settings', { headers: { origin: 'http://remote.example' } })), /only on this computer/);
  assert.throws(() => localBootstrap(new Request('http://127.0.0.1:3000/api/settings')), /local Settings/);
});

test('rate limiting: the first request passes and requests beyond quota fail', () => {
  const request = new Request('http://127.0.0.1:3000/api/chat');
  const bucket = `unit-${Date.now()}-${Math.random()}`;
  assert.doesNotThrow(() => rateLimit(request, bucket, 1));
  assert.throws(() => rateLimit(request, bucket, 1), /Too many requests/);
});
