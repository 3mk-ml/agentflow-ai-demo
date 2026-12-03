import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postgresConnectionOptions, databaseUrlFromPassword } from '../lib/postgres';

test('PostgreSQL TLS: hosted connections always verify certificates', () => {
  const options = postgresConnectionOptions('postgresql://demo:fictional@project.pooler.supabase.com:5432/postgres');
  assert.deepEqual(options.ssl, { rejectUnauthorized: true, servername: 'project.pooler.supabase.com' });
});

test('PostgreSQL TLS: URL options cannot disable certificate validation', () => {
  const options = postgresConnectionOptions('postgresql://demo:fictional@db.example.test/postgres?sslmode=no-verify&ssl=false&uselibpqcompat=true&application_name=agentflow');
  const parsed = new URL(options.connectionString);
  assert.deepEqual(options.ssl, { rejectUnauthorized: true, servername: 'db.example.test' });
  assert.equal(parsed.searchParams.get('sslmode'), null);
  assert.equal(parsed.searchParams.get('ssl'), null);
  assert.equal(parsed.searchParams.get('uselibpqcompat'), null);
  assert.equal(parsed.searchParams.get('application_name'), 'agentflow');
});

test('PostgreSQL TLS: only actual loopback hosts permit plaintext local testing', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) assert.equal(postgresConnectionOptions(`postgresql://${host}/demo`).ssl, false);
  assert.notEqual(postgresConnectionOptions('postgresql://localhost.evil.example/demo').ssl, false);
});

test('PostgreSQL TLS: query host override cannot bypass the loopback exception', () => {
  const options = postgresConnectionOptions('postgresql://localhost/demo?host=evil.example&hostaddr=203.0.113.1&sslmode=disable');
  const parsed = new URL(options.connectionString);
  assert.equal(parsed.hostname, 'localhost');
  assert.equal(parsed.searchParams.get('host'), null);
  assert.equal(parsed.searchParams.get('hostaddr'), null);
  assert.equal(options.ssl, false);
});

test('PostgreSQL TLS: non-PostgreSQL URLs and missing hosts are rejected', () => {
  assert.throws(() => postgresConnectionOptions('https://example.test/postgres'), /PostgreSQL/);
  assert.throws(() => postgresConnectionOptions('postgresql:///postgres'), /hostname/);
});

test('PostgreSQL password setup: reserved characters round-trip without weakening TLS', () => {
  const password = 'fictional-test-@:/?#% +';
  const user = 'postgres.fictional-project';
  const connection = databaseUrlFromPassword({ host: 'project.pooler.supabase.com', user, port: '5432', database: 'postgres' }, password);
  const parsed = new URL(connection);
  assert.equal(decodeURIComponent(parsed.username), user);
  assert.equal(decodeURIComponent(parsed.password), password);
  assert.equal(decodeURIComponent(parsed.pathname.slice(1)), 'postgres');
  assert.equal(parsed.hostname, 'project.pooler.supabase.com');
  assert.deepEqual(postgresConnectionOptions(connection).ssl, { rejectUnauthorized: true, servername: 'project.pooler.supabase.com' });
});
