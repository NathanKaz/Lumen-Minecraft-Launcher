import { msg } from './i18n'
import { fetchJson } from './http'
import { searchCurseforgeProjects } from './curseforge'
import type {
  CatalogQuery,
  CatalogSourceFilter,
  ModpackSort,
  ModrinthProject,
  WorldProject
} from '@shared/types'

const API = 'https://api.modrinth.com/v2'

/** CurseForge pagination is capped at 50; request enough items to fill a merged page. */
function pageSize(query: CatalogQuery): number {
  return Math.min(50, Math.max(1, query.limit ?? (query.kind === 'mod' || query.kind === 'modpack' ? 24 : 18)))
}

function sortField(query: CatalogQuery): string {
  if (query.sort === 'updated' || query.sort === 'newest') return query.sort
  return query.query.trim() ? 'relevance' : 'downloads'
}

async function searchModrinth(query: CatalogQuery, limit: number): Promise<ModrinthProject[]> {
  // Modrinth has no `world` project type, so those catalogs are CurseForge-only.
  if (query.kind === 'world') return []
  const facets: string[][] = [[`project_type:${query.kind}`]]
  const categories = [...(query.categories ?? []), ...(query.category ? [query.category] : [])]
  for (const category of new Set(categories)) facets.push([`categories:${category}`])
  if (query.loader && query.loader !== 'vanilla' && query.kind !== 'shader') {
    facets.push([`categories:${query.loader}`])
  }
  if (query.gameVersion) facets.push([`versions:${query.gameVersion}`])

  const build = (facetList: string[][]) => new URLSearchParams({
    query: query.query,
    limit: String(limit),
    offset: String(Math.max(0, query.offset ?? 0)),
    index: sortField(query),
    facets: JSON.stringify(facetList)
  })
  try {
    const result = await fetchJson<{ hits: ModrinthProject[] }>(`${API}/search?${build(facets)}`)
    return result.hits.map((hit) => ({ ...hit, source: 'modrinth' }))
  } catch {
    // Too many facets can fail on older proxies; retry with the bare type filter.
    try {
      const fallback = new URLSearchParams({
        query: query.query,
        limit: String(limit),
        offset: String(Math.max(0, query.offset ?? 0)),
        index: sortField(query),
        facets: JSON.stringify([[`project_type:${query.kind}`]])
      })
      const result = await fetchJson<{ hits: ModrinthProject[] }>(`${API}/search?${fallback}`)
      return result.hits.map((hit) => ({ ...hit, source: 'modrinth' }))
    } catch {
      return []
    }
  }
}

/** Merges both catalogs into one relevance-ordered page with a stable paging offset. */
export async function searchCatalog(input: CatalogQuery): Promise<ModrinthProject[]> {
  const query: CatalogQuery = { ...input, source: input.source ?? 'all' }
  const source: CatalogSourceFilter = query.source ?? 'all'
  const limit = pageSize(query)
  const offset = Math.max(0, query.offset ?? 0)
  const fetchLimit = Math.min(50, offset + limit)

  if (source === 'modrinth') return searchModrinth({ ...query, offset, limit }, limit)
  const curseforge = searchCurseforgeProjects({ ...query, offset: source === 'curseforge' ? offset : 0, limit: fetchLimit })
  if (source === 'curseforge') return curseforge

  const [modrinth, cf] = await Promise.all([
    searchModrinth({ ...query, offset: 0, limit: fetchLimit }, fetchLimit),
    curseforge.catch(() => [])
  ])
  return [...modrinth, ...cf]
    .sort((a, b) => b.downloads - a.downloads)
    .slice(offset, offset + limit)
}

/** Mods catalog wrapper, kept for the dedicated instance UI. */
export async function searchMods(
  query: string,
  gameVersion?: string,
  loader?: string,
  offset = 0,
  categories?: string[],
  source?: CatalogSourceFilter
): Promise<ModrinthProject[]> {
  return searchCatalog({ kind: 'mod', query, gameVersion, loader, categories, offset, source })
}

/** Modpack catalog wrapper with the existing sort options. */
export async function searchModpacks(
  query: string,
  offset = 0,
  sort: ModpackSort = 'relevance',
  source?: CatalogSourceFilter
): Promise<ModrinthProject[]> {
  return searchCatalog({ kind: 'modpack', query, offset, sort, source })
}

/** Ready-made worlds are CurseForge-only; Modrinth has no world project type. */
export async function searchWorlds(
  query: string,
  offset = 0,
  source?: CatalogSourceFilter
): Promise<WorldProject[]> {
  const projects = await searchCatalog({ kind: 'world', query, offset, source })
  return projects.map((project) => ({
    ...project,
    source: project.source ?? 'curseforge'
  }))
}

export function catalogUnavailableMessage(): string {
  return msg('Для этого каталога нужен ключ API CurseForge в настройках лаунчера.')
}
