import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, loadRepos, type Repo } from '../src/lib/github.ts';

const repo = (name: string, extra: Partial<Repo> = {}): Repo => ({
  name,
  description: null,
  html_url: `https://github.com/x/${name}`,
  homepage: null,
  language: 'Rust',
  pushed_at: '2026-01-01T00:00:00Z',
  fork: false,
  archived: false,
  private: false,
  ...extra,
});

const reply = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test('nunca devuelve repos privados ni forks', async () => {
  const fetcher = reply([repo('a'), repo('secreto', { private: true }), repo('copia', { fork: true })]);
  const result = await loadRepos({ user: 'x', fallback: [], fetcher });
  assert.equal(result.live, true);
  assert.deepEqual(result.repos.map((r) => r.name), ['a']);
});

test('usa la copia guardada si GitHub falla', async () => {
  const fallback = [repo('guardado'), repo('secreto', { private: true })];
  const failures = [
    reply({ message: 'rate limit' }, 403),
    reply([]),
    (async () => {
      throw new Error('sin red');
    }) as typeof fetch,
  ];
  for (const fetcher of failures) {
    const result = await loadRepos({ user: 'x', fallback, fetcher });
    assert.equal(result.live, false);
    assert.deepEqual(result.repos.map((r) => r.name), ['guardado']);
  }
});

test('ordena las principales como se pide y el resto por fecha', () => {
  const repos = [
    repo('viejo'),
    repo('b'),
    repo('nuevo', { pushed_at: '2026-06-01T00:00:00Z' }),
    repo('a'),
    repo('oculto'),
  ];
  const { main, rest } = arrange(repos, ['a', 'b', 'no-existe'], new Set(['oculto']));
  assert.deepEqual(main.map((r) => r.name), ['a', 'b']);
  assert.deepEqual(rest.map((r) => r.name), ['nuevo', 'viejo']);
});
