export interface Repo {
  name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  pushed_at: string;
  fork: boolean;
  archived: boolean;
  private: boolean;
}

export interface RepoResult {
  repos: Repo[];
  live: boolean;
}

interface Options {
  user: string;
  fallback: Repo[];
  token?: string;
  fetcher?: typeof fetch;
}

/** Lee los repos públicos. Si GitHub falla o tarda, devuelve la copia guardada. */
export async function loadRepos({ user, fallback, token, fetcher = fetch }: Options): Promise<RepoResult> {
  try {
    const response = await fetcher(
      `https://api.github.com/users/${user}/repos?per_page=100&sort=pushed`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'portfolio-site',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!response.ok) throw new Error(`GitHub respondió ${response.status}`);
    const repos = (await response.json()) as Repo[];
    if (!Array.isArray(repos) || repos.length === 0) throw new Error('GitHub no devolvió repos');
    return { repos: onlyPublic(repos), live: true };
  } catch (error) {
    console.warn('Usando la copia guardada de los repos:', error);
    return { repos: onlyPublic(fallback), live: false };
  }
}

const onlyPublic = (repos: Repo[]) => repos.filter((repo) => !repo.private && !repo.fork);

/** Separa las estaciones principales (en el orden pedido) del resto (por fecha). */
export function arrange(repos: Repo[], featured: readonly string[], hidden: ReadonlySet<string>) {
  const visible = repos.filter((repo) => !hidden.has(repo.name));
  const main = featured.flatMap((name) => visible.find((repo) => repo.name === name) ?? []);
  const rest = visible
    .filter((repo) => !featured.includes(repo.name))
    .sort((a, b) => b.pushed_at.localeCompare(a.pushed_at));
  return { main, rest };
}
