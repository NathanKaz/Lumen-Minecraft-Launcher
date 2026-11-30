import { t } from './i18n'
import { APP_VERSION } from '@shared/version'
import type {
  Account,
  AccountRecord,
  AppState,
  BackupInfo,
  CatalogQuery,
  CatalogSourceFilter,
  CompatibilityReport,
  CrashAnalysis,
  CrashReportInfo,
  GameMetricsMap,
  GameStatus,
  GameStatusMap,
  ImportCandidate,
  JavaInfo,
  LauncherAPI,
  LauncherInfo,
  LogFileContent,
  LogFileInfo,
  LogPayload,
  LoaderType,
  MigrationPreview,
  GlobalResourcePack,
  ModInfo,
  ModIssue,
  ModUpdateInfo,
  ModVersionInfo,
  ModrinthProject,
  ModrinthProjectDetails,
  PackInfo,
  PackUpdateInfo,
  PackKind,
  ProgressPayload,
  Profile,
  ScreenshotInfo,
  SkinInfo,
  TaskInfo,
  ToastPayload,
  UpdateInfo,
  UpdateAllResult,
  UpdateDownload,
  VerifyReport,
  VersionManifest,
  WorldInfo,
  WorldProject
} from '@shared/types'
import { normalizeIcon, normalizeIconFile, PROFILE_ICON_FILE } from '@shared/icons'
import { offlineUuid } from '@shared/uuid'
import { defaultProfileName } from '@shared/naming'
import { DEFAULT_HOTKEYS } from '@shared/hotkeys'
import { buildSettingsExport, parseSettingsImport } from '@shared/settingsTransfer'

declare global {
  interface Window {
    launcher?: LauncherAPI
  }
}

type Handler<T> = (payload: T) => void

const mockVersions = {
  latest: { release: '1.21.4', snapshot: '25w02a' },
  versions: [
    { id: '25w02a', type: 'snapshot', released: '2025-01-08T12:00:00+00:00' },
    { id: '24w40a', type: 'snapshot', released: '2024-10-02T12:00:00+00:00' },
    { id: '1.21.4', type: 'release', released: '2024-12-10T12:00:00+00:00' },
    { id: '1.21.1', type: 'release', released: '2024-08-08T12:00:00+00:00' },
    { id: '1.20.6', type: 'release', released: '2024-05-22T12:00:00+00:00' },
    { id: '1.20.4', type: 'release', released: '2023-12-19T12:00:00+00:00' },
    { id: '1.20.1', type: 'release', released: '2023-06-07T12:00:00+00:00' },
    { id: '1.19.4', type: 'release', released: '2023-03-15T12:00:00+00:00' },
    { id: '1.18.2', type: 'release', released: '2022-02-28T12:00:00+00:00' },
    { id: '1.16.5', type: 'release', released: '2021-01-20T12:00:00+00:00' },
    { id: '1.12.2', type: 'release', released: '2017-09-18T12:00:00+00:00' },
    { id: 'b1.8.1', type: 'old_beta', released: '2011-04-19T12:00:00+00:00' },
    { id: 'b1.7.3', type: 'old_beta', released: '2011-01-21T12:00:00+00:00' },
    { id: 'a1.2.6', type: 'old_alpha', released: '2010-08-20T12:00:00+00:00' }
  ]
} as unknown as VersionManifest

const mockMods: ModInfo[] = [
  { fileName: 'jei-1.20.1-fabric-15.2.0.jar', name: 'Just Enough Items', version: '15.2.0', description: 'Просмотр рецептов и предметов', loader: 'fabric', enabled: true, size: 3_200_000, projectId: 'jei', versionId: 'jei-15.2.0' },
  { fileName: 'sodium-fabric-mc1.20.1-0.5.3.jar', name: 'Sodium', version: '0.5.3', description: 'Оптимизация производительности', loader: 'fabric', enabled: true, size: 1_800_000, projectId: 'sodium', versionId: 'sodium-0.5.3' },
  { fileName: 'iris-mc1.20.1-1.6.4.jar', name: 'Iris Shaders', version: '1.6.4', description: 'Шейдеры для Fabric', loader: 'fabric', enabled: true, size: 2_400_000, projectId: 'iris', versionId: 'iris-1.6.4' },
  { fileName: 'journeymap-1.20.1.jar', name: 'JourneyMap', version: '5.9.0', description: 'Интерактивная карта', loader: 'fabric', enabled: false, size: 8_100_000, projectId: 'journeymap', versionId: 'journeymap-5.9.0' }
]

const icon = (letter: string, color: string): string =>
  `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="22" fill="${color}"/><text x="48" y="62" font-family="sans-serif" font-size="44" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`)}`

/** Browser-only equivalent of nativeImage resizing for `npm run dev:web`. */
function resizeMockIcon(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error(t('Файл иконки слишком большой (максимум 10 МБ)')))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error(t('Не удалось прочитать изображение')))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error(t('Не удалось прочитать изображение')))
      image.onload = () => {
        const scale = Math.min(128 / image.width, 128 / image.height, 1)
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/png'))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function pickMockIcon(): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp,image/gif'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return resolve(undefined)
      void resizeMockIcon(file).then(resolve, reject)
    }
    input.oncancel = () => resolve(undefined)
    input.click()
  })
}

const mockProjects: ModrinthProject[] = [
  { project_id: 'sodium', slug: 'sodium', title: 'Sodium', description: 'Мощный движок рендеринга, который радикально повышает производительность Minecraft.', icon_url: icon('S', '#16a34a'), downloads: 82_400_000, follow_count: 12_000, categories: ['fabric', 'optimization'], versions: ['1.21.4', '1.20.1', '1.19.4'] },
  { project_id: 'iris', slug: 'iris', title: 'Iris Shaders', description: 'Современный загрузчик шейдеров с поддержкой Fabric и Forge.', icon_url: icon('I', '#7c3aed'), downloads: 41_200_000, follow_count: 8_400, categories: ['fabric', 'forge', 'shaders'], versions: ['1.21.4', '1.20.1'] },
  { project_id: 'jei', slug: 'jei', title: 'Just Enough Items', description: 'Просмотр рецептов и предметов — незаменимый мод для любого модпака.', icon_url: icon('J', '#0ea5e9'), downloads: 96_000_000, follow_count: 15_300, categories: ['fabric', 'forge', 'utility'], versions: ['1.21.4', '1.20.1', '1.18.2'] },
  { project_id: 'journeymap', slug: 'journeymap', title: 'JourneyMap', description: 'Красивая интерактивная карта мира в реальном времени.', icon_url: icon('J', '#f59e0b'), downloads: 22_700_000, follow_count: 5_100, categories: ['fabric', 'forge', 'map'], versions: ['1.20.1', '1.16.5'] },
  { project_id: 'reverb', slug: 'reverb', title: 'Reverb', description: 'Оптимизация звуковой системы и корректная работа аудио в мирах.', icon_url: icon('R', '#ec4899'), downloads: 3_100_000, follow_count: 900, categories: ['fabric', 'optimization'], versions: ['1.20.1'] },
  { project_id: 'lithium', slug: 'lithium', title: 'Lithium', description: 'Общие оптимизации игровой логики без изменения геймплея.', icon_url: icon('L', '#14b8a6'), downloads: 37_500_000, follow_count: 6_200, categories: ['fabric', 'optimization'], versions: ['1.21.4', '1.20.1'] },
  { project_id: 'fabric-api', slug: 'fabric-api', title: 'Fabric API', description: 'Базовая библиотека, необходимая большинству модов Fabric.', icon_url: icon('F', '#dc2626'), downloads: 210_000_000, follow_count: 30_000, categories: ['fabric', 'library'], versions: ['1.21.4', '1.20.1', '1.19.4'] },
  { project_id: 'shaderc', slug: 'shaderc', title: 'Sodium Extra', description: 'Дополнительные настройки графики и отладки для Sodium.', icon_url: icon('E', '#0d9488'), downloads: 12_400_000, follow_count: 2_800, categories: ['fabric', 'optimization'], versions: ['1.20.1'] },
  { project_id: 'indium', slug: 'indium', title: 'Indium', description: 'Слой совместимости Sodium и Fabric Rendering API.', icon_url: icon('In', '#6366f1'), downloads: 9_800_000, follow_count: 2_100, categories: ['fabric', 'optimization'], versions: ['1.20.1'] },
  { project_id: 'emi', slug: 'emi', title: 'EMI', description: 'Современный просмотр рецептов с быстрым поиском.', icon_url: icon('Em', '#f97316'), downloads: 18_600_000, follow_count: 4_400, categories: ['fabric', 'forge', 'utility'], versions: ['1.21.4', '1.20.1'] },
  { project_id: 'waila', slug: 'waila', title: 'WTHIT', description: 'Подсказки о блоках и существах под прицелом.', icon_url: icon('W', '#8b5cf6'), downloads: 14_200_000, follow_count: 3_600, categories: ['fabric', 'forge', 'utility'], versions: ['1.20.1', '1.18.2'] },
  { project_id: 'jade', slug: 'jade', title: 'Jade', description: 'Информативный оверлей о блоках, мобах и их состоянии.', icon_url: icon('Ja', '#22c55e'), downloads: 11_900_000, follow_count: 2_900, categories: ['fabric', 'forge', 'utility'], versions: ['1.21.4', '1.20.1'] },
  { project_id: 'treechopper', slug: 'treechopper', title: 'Tree Chopper', description: 'Срубите дерево одним ударом — никаких лишних блоков.', icon_url: icon('T', '#65a30d'), downloads: 5_600_000, follow_count: 1_200, categories: ['fabric', 'forge', 'utility'], versions: ['1.20.1'] },
  { project_id: 'inventory-hud', slug: 'inventory-hud', title: 'Inventory HUD+', description: 'Отображение содержимого рюкзака, экипировки и контейнеров.', icon_url: icon('IH', '#0891b2'), downloads: 4_300_000, follow_count: 980, categories: ['fabric', 'forge', 'utility'], versions: ['1.20.1'] },
  { project_id: 'roughly-enough-items', slug: 'roughly-enough-items', title: 'Roughly Enough Items', description: 'Лёгкий просмотр рецептов для Forge и NeoForge.', icon_url: icon('REI', '#e11d48'), downloads: 28_700_000, follow_count: 6_800, categories: ['forge', 'neoforge', 'utility'], versions: ['1.20.1', '1.19.4'] },
  { project_id: 'architectury', slug: 'architectury', title: 'Architectury API', description: 'Общий слой для модов, работающих на Forge и Fabric.', icon_url: icon('A', '#7c3aed'), downloads: 19_300_000, follow_count: 3_900, categories: ['forge', 'fabric', 'library'], versions: ['1.20.1'] },
  { project_id: 'ftb-quests', slug: 'ftb-quests', title: 'FTB Quests', description: 'Система заданий и прогресса для модпаков.', icon_url: icon('Q', '#f59e0b'), downloads: 16_800_000, follow_count: 5_400, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'] },
  { project_id: 'twilight-forest', slug: 'twilight-forest', title: 'Twilight Forest', description: 'Новое измерение с биомами, боссами и приключениями.', icon_url: icon('TF', '#15803d'), downloads: 24_100_000, follow_count: 7_200, categories: ['forge', 'fabric', 'adventure'], versions: ['1.20.1', '1.18.2'] },
  { project_id: 'botania', slug: 'botania', title: 'Botania', description: 'Магия цветов: генерация ресурсов и артефакты.', icon_url: icon('B', '#db2777'), downloads: 21_500_000, follow_count: 6_100, categories: ['forge', 'fabric', 'magic'], versions: ['1.20.1'] },
  { project_id: 'create', slug: 'create', title: 'Create', description: 'Механики и автоматизация с красивыми машинами.', icon_url: icon('C', '#b45309'), downloads: 33_900_000, follow_count: 9_700, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1', '1.18.2'] },
  { project_id: 'computercraft', slug: 'cc-tweaked', title: 'CC: Tweaked', description: 'Программируемые компьютеры и роботы внутри игры.', icon_url: icon('CC', '#334155'), downloads: 13_700_000, follow_count: 3_300, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'] },
  { project_id: 'xaeros-minimap', slug: 'xaeros-minimap', title: 'Xaero’s Minimap', description: 'Мини-карта и карта мира с поддержкой серверов.', icon_url: icon('X', '#2563eb'), downloads: 47_200_000, follow_count: 10_400, categories: ['forge', 'fabric', 'map'], versions: ['1.21.4', '1.20.1'] },
  { project_id: 'iron-chests', slug: 'iron-chests', title: 'Iron Chests', description: 'Улучшенные сундуки и хранилища для модпаков.', icon_url: icon('IC', '#64748b'), downloads: 8_400_000, follow_count: 1_900, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'] },
  { project_id: 'applied-energistics', slug: 'applied-energistics-2', title: 'Applied Energistics 2', description: 'Цифровое хранение предметов и автозаводы ME-систем.', icon_url: icon('AE', '#0891b2'), downloads: 26_300_000, follow_count: 8_100, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'] },
  { project_id: 'thermal-series', slug: 'thermal-series', title: 'Thermal Series', description: 'Модульная индустриализация: энергия, генераторы и машины.', icon_url: icon('TS', '#dc2626'), downloads: 19_800_000, follow_count: 4_700, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'] },
  { project_id: '324717', slug: 'sophisticated-backpacks', title: 'Sophisticated Backpacks', description: 'Рюкзаки с улучшениями, автоматизацией и большим хранилищем.', icon_url: icon('SB', '#b45309'), downloads: 31_500_000, follow_count: 7_400, categories: ['forge', 'storage', 'utility'], versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/mc-mods/sophisticated-backpacks', fileId: 4880844 },
  { project_id: '238222', slug: 'jei-curseforge', title: 'Just Enough Items (JEI)', description: 'Просмотр рецептов и предметов из CurseForge.', icon_url: icon('J', '#0284c7'), downloads: 88_000_000, follow_count: 13_600, categories: ['forge', 'fabric', 'utility'], versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/mc-mods/jei', fileId: 4900000 }
]

function screenshotImage(title: string, color: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#0b1020"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><rect y="250" width="640" height="110" fill="#2f5d34"/><circle cx="520" cy="80" r="34" fill="#fde68a" opacity="0.8"/><text x="32" y="52" font-family="sans-serif" font-size="30" font-weight="700" fill="#fff">${title}</text><text x="32" y="86" font-family="sans-serif" font-size="18" fill="#e2e8f0">Minecraft · Lumen Launcher</text></svg>`)}`
}

const mockScreenshots: ScreenshotInfo[] = [
  { fileName: '2026-11-18_12.34.20.png', profileId: 'default', profileName: 'Мой Minecraft', name: '2026-11-18_12.34.20', size: 842_000, createdAt: Date.now() - 3_600_000, dataUrl: screenshotImage('Дом на холме', '#1e3a8a') },
  { fileName: '2026-11-17_19.02.41.png', profileId: 'default', profileName: 'Мой Minecraft', name: '2026-11-17_19.02.41', size: 1_240_000, createdAt: Date.now() - 86_400_000, dataUrl: screenshotImage('Закат в пустыне', '#9a3412') },
  { fileName: '2026-11-16_14.15.08.png', profileId: 'default', profileName: 'Мой Minecraft', name: '2026-11-16_14.15.08', size: 960_000, createdAt: Date.now() - 172_800_000, dataUrl: screenshotImage('Подземная база', '#312e81') },
  { fileName: '2026-11-15_21.40.12.png', profileId: 'adventuria', profileName: 'Adventuria', name: '2026-11-15_21.40.12', size: 1_560_000, createdAt: Date.now() - 259_200_000, dataUrl: screenshotImage('Башня магов', '#4c1d95') }
]

function skinPreview(shirt: string, hair: string): string {
  const skin = '#f1c27d'
  const pants = '#2f3a51'
  const shoe = '#1f2937'
  const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`

  // A minimal 64×64 texture laid out like a real Minecraft skin so the 3D
  // preview can sample the same UV regions as imported PNG skins.
  const pixels = [
    // Head: top/bottom, then right/front/left/back with hair strips.
    rect(8, 0, 8, 8, hair), rect(16, 0, 8, 8, skin),
    rect(0, 8, 8, 8, skin), rect(8, 8, 8, 8, skin), rect(16, 8, 8, 8, skin), rect(24, 8, 8, 8, skin),
    rect(8, 8, 8, 2, hair), rect(0, 8, 8, 2, hair), rect(16, 8, 8, 2, hair), rect(24, 8, 8, 2, hair),
    rect(10, 11, 1, 1, '#ffffff'), rect(13, 11, 1, 1, '#ffffff'),
    rect(10, 12, 1, 1, '#3b2b22'), rect(13, 12, 1, 1, '#3b2b22'),
    rect(11, 14, 2, 1, '#9a6245'),

    // Torso.
    rect(20, 16, 8, 4, shirt), rect(28, 16, 8, 4, pants),
    rect(16, 20, 4, 12, shirt), rect(20, 20, 8, 12, shirt),
    rect(28, 20, 4, 12, shirt), rect(32, 20, 8, 12, shirt),

    // Right arm.
    rect(44, 16, 4, 4, shirt), rect(48, 16, 4, 4, skin),
    rect(40, 20, 4, 12, shirt), rect(44, 20, 4, 10, shirt), rect(44, 30, 4, 2, skin),
    rect(48, 20, 4, 12, shirt), rect(52, 20, 4, 10, shirt), rect(52, 30, 4, 2, skin),

    // Left arm.
    rect(36, 48, 4, 4, shirt), rect(40, 48, 4, 4, skin),
    rect(32, 52, 4, 12, shirt), rect(36, 52, 4, 10, shirt), rect(36, 62, 4, 2, skin),
    rect(40, 52, 4, 12, shirt), rect(44, 52, 4, 10, shirt), rect(44, 62, 4, 2, skin),

    // Right leg.
    rect(4, 16, 4, 4, pants), rect(8, 16, 4, 4, shoe),
    rect(0, 20, 4, 12, pants), rect(4, 20, 4, 10, pants), rect(4, 30, 4, 2, shoe),
    rect(8, 20, 4, 12, pants), rect(12, 20, 4, 10, pants), rect(12, 30, 4, 2, shoe),

    // Left leg.
    rect(20, 48, 4, 4, pants), rect(24, 48, 4, 4, shoe),
    rect(16, 52, 4, 12, pants), rect(20, 52, 4, 10, pants), rect(20, 62, 4, 2, shoe),
    rect(24, 52, 4, 12, pants), rect(28, 52, 4, 10, pants), rect(28, 62, 4, 2, shoe)
  ].join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" shape-rendering="crispEdges">${pixels}</svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

const mockSkins: SkinInfo[] = [
  { id: 'skin-steve', name: 'Steve', model: 'wide', dataUrl: skinPreview('#3b82f6', '#6b4f2a'), size: 4213, addedAt: Date.now() - 86_400_000, active: false },
  { id: 'skin-alex', name: 'Alex', model: 'slim', dataUrl: skinPreview('#ec4899', '#1d4ed8'), size: 3980, addedAt: Date.now() - 172_800_000, active: false }
]

const mockLocalWorlds: WorldInfo[] = [
  { dirName: 'Новый мир', name: 'Новый мир', version: '1.20.1', lastPlayed: Date.now() - 3_600_000, size: 42_000_000, modifiedAt: Date.now() - 3_600_000, iconUrl: icon('Н', '#16a34a') },
  { dirName: 'Hardcore', name: 'Hardcore', version: '1.20.1', lastPlayed: Date.now() - 172_800_000, size: 18_400_000, modifiedAt: Date.now() - 172_800_000, iconUrl: icon('H', '#b45309') },
  { dirName: 'Skyblock', name: 'Skyblock', version: '1.21.4', lastPlayed: Date.now() - 259_200_000, size: 31_200_000, modifiedAt: Date.now() - 259_200_000, iconUrl: icon('S', '#2563eb') }
]

const mockCatalog: ModrinthProject[] = [
  { project_id: 'worldgen-adventure', slug: 'worldgen-adventure', title: 'Adventure Islands', description: 'Карта с островами, храмами и заданиями.', icon_url: icon('A', '#16a34a'), downloads: 840_000, follow_count: 4_200, categories: ['adventure', 'worldgen'], project_type: 'modpack', versions: ['1.20.1'] },
  { project_id: 'datapack-caves', slug: 'datapack-caves', title: 'Caves & Ruins', description: 'Набор данных с новыми пещерами и руинами.', icon_url: icon('C', '#2563eb'), downloads: 1_250_000, follow_count: 7_800, categories: ['worldgen', 'datapack'], project_type: 'datapack', versions: ['1.20.1'] },
  { project_id: 'shader-bs', slug: 'shader-bs', title: 'Beautiful Shaders', description: 'Мягкий свет и реалистичная вода.', icon_url: icon('S', '#7c3aed'), downloads: 3_100_000, follow_count: 15_200, categories: ['shader', 'realistic', 'iris', 'shadows'], project_type: 'shader', versions: ['1.20.1'] },
  { project_id: 'pack-medieval', slug: 'pack-medieval', title: 'Medieval Pack', description: 'Средневековые текстуры для всего мира.', icon_url: icon('M', '#b45309'), downloads: 2_200_000, follow_count: 9_300, categories: ['resourcepack'], project_type: 'resourcepack', versions: ['1.20.1'] },
  { project_id: '322074', slug: 'cf-datapack-towers', title: 'Recipe Towers', description: 'Набор данных с новыми рецептами и башнями крафта.', icon_url: icon('RT', '#0f766e'), downloads: 780_000, follow_count: 3_100, categories: ['datapack', 'utility'], project_type: 'datapack', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/data-packs' },
  { project_id: '308952', slug: 'cf-resourcepack-medieval', title: 'Medieval Craft Bundle', description: 'Текстуры и звуки для средневекового выживания.', icon_url: icon('MC', '#78350f'), downloads: 1_640_000, follow_count: 6_200, categories: ['resourcepack'], project_type: 'resourcepack', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/texture-packs' },
  { project_id: '419772', slug: 'cf-shader-complementary', title: 'Complementary Shaders', description: 'Тёплое освещение, детализированная вода и мягкие тени.', icon_url: icon('CS', '#4c1d95'), downloads: 5_400_000, follow_count: 21_000, categories: ['shader', 'realistic', 'shadows'], project_type: 'shader', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/shader-packs' }
]

const mockModpacks: ModrinthProject[] = [
  { project_id: 'adventuria', slug: 'adventuria', title: 'Adventuria', description: 'Большое приключение с магией, research и исследованием мира.', icon_url: icon('A', '#059669'), downloads: 2_400_000, follow_count: 12_000, categories: ['forge'], project_type: 'modpack', versions: ['1.20.1'] },
  { project_id: 'create-astral', slug: 'create-astral', title: 'Create: Astral', description: 'Инженерный модпак с автоматизацией и космосом.', icon_url: icon('C', '#2563eb'), downloads: 1_800_000, follow_count: 9_300, categories: ['fabric'], project_type: 'modpack', versions: ['1.20.1'] },
  { project_id: 'vl-reforged', slug: 'vl-reforged', title: 'Vault Hunters Reforged', description: 'Модпак с подземельями, задачами и RPG-прогрессией.', icon_url: icon('V', '#dc2626'), downloads: 3_600_000, follow_count: 18_000, categories: ['forge'], project_type: 'modpack', versions: ['1.20.1'] },
  { project_id: '436591', slug: 'all-the-mods-curseforge', title: 'All the Mods 10', description: 'Большой CurseForge-модпак с автоматизацией и приключениями.', icon_url: icon('ATM', '#7c3aed'), downloads: 4_100_000, follow_count: 22_000, categories: ['forge'], project_type: 'modpack', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/modpacks/all-the-mods-10', fileId: 5100000 }
]

const WORLD_PAGE_SIZE = 18

const mockWorlds: WorldProject[] = [
  { project_id: 'wild-village', slug: 'wild-village', title: 'Дикая деревня', description: 'Большая деревня с лесом поблизости и готовыми домами для заселения.', icon_url: icon('Д', '#16a34a'), downloads: 840_000, follow_count: 4_200, categories: ['survival'], project_type: 'world', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/worlds' },
  { project_id: 'skyblock-islands', slug: 'skyblock-islands', title: 'Skyblock Islands', description: 'Архипелаг островов с шахтами и заданиями на выживание.', icon_url: icon('S', '#2563eb'), downloads: 1_250_000, follow_count: 7_800, categories: ['skyblock'], project_type: 'world', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/worlds' },
  { project_id: 'ancient-temple', slug: 'ancient-temple', title: 'Храм древних', description: 'Приключенческая карта с подземельями, ловушками и сокровищами.', icon_url: icon('Х', '#b45309'), downloads: 460_000, follow_count: 2_100, categories: ['adventure'], project_type: 'world', versions: ['1.20.1'], source: 'curseforge', websiteUrl: 'https://www.curseforge.com/minecraft/worlds' }
]

/** Mock catalogs contain both sources; projects without `source` are Modrinth. */
function matchesSource(project: ModrinthProject, source?: CatalogSourceFilter): boolean {
  return !source || source === 'all' || (project.source ?? 'modrinth') === source
}

function mockState(): AppState {
  const now = Date.now()
  const steve: Account = { id: 'steve', name: 'Steve', uuid: '00000000-0000-0000-0000-000000000000', token: 'mock', type: 'offline', createdAt: now - 86_400_000 }
  const alex: Account = { id: 'alex', name: 'Alex', uuid: '11111111-1111-1111-1111-111111111111', token: 'mock', type: 'offline', createdAt: now - 43_200_000 }
  const profiles = [
    { id: 'default', name: 'Мой Minecraft', versionId: '1.20.1', loader: 'fabric' as const, groupId: 'survival', createdAt: now - 8_640_000_00, lastPlayed: now - 3_600_000, playtimeMinutes: 184, favorite: true, tags: ['основная', 'выживание'], notes: 'Основной мир для игры с друзьями.', loaderVersionId: 'fabric-loader-0.15.11-1.20.1' },
    { id: 'adventuria', name: 'Adventuria', versionId: '1.20.1', loader: 'forge' as const, groupId: 'modpacks', createdAt: now - 1_728_000_00, lastPlayed: now - 86_400_000, playtimeMinutes: 512, tags: ['модпак'], modpack: { name: 'Adventuria', version: '3.2.1', source: 'mrpack' as const } }
  ]
  const groups = [
    { id: 'survival', name: 'Выживание' },
    { id: 'modpacks', name: 'Модпаки' }
  ]
  const alexProfiles = [
    { id: 'alex-world', name: "Alex's World", versionId: '1.20.1', loader: 'vanilla' as const, createdAt: now - 43_200_000, lastPlayed: now - 7_200_000, playtimeMinutes: 42 }
  ]
  return {
    schemaVersion: 3,
    profiles,
    groups,
    selectedProfileId: 'default',
    settings: { javaPath: '', memory: 2048, width: 1280, height: 720, fullscreen: false, language: 'ru', closeBehavior: 'exit', checkUpdates: true, instancesView: 'grid', autoBackupBeforeUpdates: true, autoInstallJava: true, onboardingCompleted: true, activeSkinId: 'skin-steve', curseforgeApiKey: '', envVars: '', hotkeys: { ...DEFAULT_HOTKEYS }, theme: 'dark', accent: 'mint', accessibility: { uiScale: 1, compact: false, reducedMotion: false }, profileSort: 'default' },
    account: steve,
    accounts: [
      { ...steve, profiles, groups, selectedProfileId: 'default', activeSkinId: 'skin-steve' },
      { ...alex, profiles: alexProfiles, groups: [], selectedProfileId: 'alex-world', activeSkinId: 'skin-alex' }
    ],
    activeAccountId: steve.id,
    installedVersions: ['1.20.1', 'fabric-loader-0.15.11-1.20.1'],
    templates: []
  }
}

type MockBus = {
  progress: Handler<ProgressPayload>[]
  progressDone: Handler<void>[]
  log: Handler<LogPayload>[]
  gameStatus: Handler<GameStatus>[]
  gameStatuses: Handler<GameStatusMap>[]
  gameMetrics: Handler<GameMetricsMap>[]
  toast: Handler<ToastPayload>[]
  tasks: Handler<TaskInfo[]>[]
}

const bus: MockBus = { progress: [], progressDone: [], log: [], gameStatus: [], gameStatuses: [], gameMetrics: [], toast: [], tasks: [] }
function emit<K extends keyof MockBus>(key: K, payload: Parameters<MockBus[K][number]>[0]): void {
  for (const handler of bus[key]) handler(payload as never)
}

/** Unique IDs are required: React keys and X-to-close both rely on them. */
function nextToastId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `toast-${crypto.randomUUID()}`
    : `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function mockProjectVersions(projectId: string): ModVersionInfo[] {
  const project = mockProjects.find((entry) => entry.project_id === projectId)
  const pack = mockModpacks.find((entry) => entry.project_id === projectId)
  const versions = project?.versions ?? pack?.versions ?? ['1.20.1']
  return versions.flatMap((gameVersion, gameIndex) => [0, 1].map((minor) => ({
    id: `${projectId}-${gameVersion}-${minor}`,
    project_id: projectId,
    version_number: `${1 + minor}.${gameIndex}.0`,
    name: `${project?.title ?? pack?.title ?? projectId} ${1 + minor}.${gameIndex}.0`,
    game_versions: [gameVersion],
    loaders: project?.categories.filter((category) => ['fabric', 'forge', 'neoforge'].includes(category)) ?? ['fabric'],
    files: [{
      hashes: { sha1: '', sha512: '' },
      url: '#',
      primary: true,
      filename: `${projectId}-${gameVersion}-${1 + minor}.${gameIndex}.0.jar`,
      size: 2_000_000
    }]
  })))
}

function mockProgress(label: string, phase: ProgressPayload['phase']): Promise<void> {
  let value = 0
  const total = 100
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      value += 4 + Math.random() * 9
      emit('progress', {
        phase,
        message: `${label} · ${Math.min(total, Math.round(value))}%`,
        percent: Math.min(100, value),
        current: Math.round(value),
        total,
        bytes: Math.round(value * 1_200_000),
        totalBytes: total * 1_200_000,
        speed: 24_000_000 + Math.random() * 8_000_000
      })
      if (value >= total) {
        clearInterval(timer)
        setTimeout(() => {
          emit('progressDone', undefined)
          resolve()
        }, 200)
      }
    }, 90)
  })
}

function createMock(): LauncherAPI {
  let state = mockState()
  let status: GameStatus = 'idle'
  let statuses: GameStatusMap = {}
  let metrics: GameMetricsMap = {}
  const emitGame = (): void => {
    const values = Object.values(statuses)
    status = values.includes('starting') ? 'starting'
      : values.includes('running') ? 'running'
      : status === 'crashed' || status === 'stopped' ? status : 'idle'
    emit('gameStatus', status)
    emit('gameStatuses', { ...statuses })
    emit('gameMetrics', { ...metrics })
  }
  setInterval(() => {
    if (!Object.keys(metrics).length) return
    for (const [id, value] of Object.entries(metrics)) {
      metrics[id] = { ...value, cpuPercent: 2 + Math.round(Math.random() * 12) }
    }
    emit('gameMetrics', { ...metrics })
  }, 2000)
  let logs: LogPayload[] = []
  let screenshots = [...mockScreenshots]
  const skinsByAccount: Record<string, SkinInfo[]> = {
    steve: mockSkins.map((skin) => ({ ...skin, active: skin.id === 'skin-steve' })),
    alex: mockSkins.map((skin) => ({ ...skin, active: skin.id === 'skin-alex' }))
  }
  const skinsFor = (accountId: string): SkinInfo[] => {
    if (!skinsByAccount[accountId]) skinsByAccount[accountId] = []
    return skinsByAccount[accountId]
  }
  const backupsByProfile: Record<string, BackupInfo[]> = {}
  const profileIcons = new Map<string, string>()
  const packsByProfile: Record<string, PackInfo[]> = {
    default: [
      { fileName: 'faithful-32x.zip', name: 'Faithful 32x', kind: 'resource', enabled: true, order: 0, size: 8_400_000, projectId: 'faithful', versionId: 'v1', source: 'modrinth' },
      { fileName: 'lumen-skin.zip', name: 'Lumen Skin', kind: 'resource', enabled: true, order: 1, size: 2_048, system: true },
      { fileName: 'beautiful-shaders.zip', name: 'Beautiful Shaders', kind: 'shader', enabled: false, order: 0, size: 2_100_000, projectId: 'shader-bs' }
    ]
  }
  let globalPacks: GlobalResourcePack[] = [
    {
      fileName: 'global-faithful-64x.zip',
      name: 'Global Faithful 64x',
      enabled: true,
      size: 12_600_000,
      addedAt: Date.now() - 86_400_000,
      excludedProfileIds: ['adventuria']
    }
  ]
  const modsByProfile: Record<string, ModInfo[]> = {
    default: [...mockMods],
    adventuria: [mockMods[1], mockMods[2]]
  }
  const modsFor = (profileId: string): ModInfo[] => {
    if (!modsByProfile[profileId]) modsByProfile[profileId] = []
    return modsByProfile[profileId]
  }

  const snapshot = (current: AppState): AppState => {
    const record: AccountRecord = {
      ...current.account,
      id: current.activeAccountId,
      profiles: current.profiles,
      groups: current.groups,
      selectedProfileId: current.selectedProfileId,
      activeSkinId: current.settings.activeSkinId
    }
    const accounts = (current.accounts.length ? current.accounts : [record]).map((account) =>
      account.id === current.activeAccountId ? { ...account, ...record } : account
    )
    return { ...current, accounts, activeAccountId: current.activeAccountId, account: { ...current.account, id: current.activeAccountId } }
  }
  const commit = (next: AppState): AppState => {
    state = snapshot({
      ...next,
      profiles: next.profiles.map((profile) => ({
        ...profile,
        icon: normalizeIcon(profile.icon),
        iconFile: normalizeIconFile(profile.iconFile)
      })),
      templates: next.templates.map((template) => ({ ...template, icon: normalizeIcon(template.icon) }))
    })
    return state
  }
  const load = (current: AppState, id: string): AppState => {
    const record = current.accounts.find((account) => account.id === id)
    if (!record) throw new Error(t('Профиль не найден'))
    return {
      ...current,
      account: {
        id: record.id, name: record.name, uuid: record.uuid, token: record.token,
        type: record.type, createdAt: record.createdAt,
        expiresAt: record.expiresAt, xuid: record.xuid, userHash: record.userHash
      },
      activeAccountId: record.id,
      profiles: record.profiles.map((profile) => ({ ...profile })),
      groups: record.groups.map((group) => ({ ...group })),
      selectedProfileId: record.selectedProfileId || record.profiles[0]?.id || '',
      settings: { ...current.settings, activeSkinId: record.activeSkinId }
    }
  }
  const rename = (current: AppState, id: string, name: string): AppState => {
    const target = current.accounts.find((account) => account.id === id)
    if (!target) throw new Error(t('Профиль не найден'))
    const clean = name.trim().slice(0, 16) || 'Steve'
    const updated: AccountRecord = {
      ...target,
      name: clean,
      uuid: offlineUuid(clean),
      token: `${Date.now()}`
    }
    const next = { ...current, accounts: current.accounts.map((account) => (account.id === id ? updated : account)) }
    return current.activeAccountId === id ? load(next, id) : next
  }
  const addMockModpackInstance = (title: string, project?: ModrinthProject): Profile => {
    const category = project?.categories.find((entry) => ['fabric', 'forge', 'neoforge'].includes(entry))
    const loader: Profile['loader'] = category === 'forge' || category === 'neoforge' ? category : 'fabric'
    const versionId = project?.versions?.[0] ?? '1.20.1'
    const profile: Profile = {
      id: crypto.randomUUID(),
      name: title,
      versionId,
      loader,
      createdAt: Date.now(),
      playtimeMinutes: 0,
      modpack: { name: title, version: '1.0.0', source: 'mrpack' }
    }
    commit({ ...state, profiles: [...state.profiles, profile], selectedProfileId: profile.id })
    emit('toast', {
      id: nextToastId(),
      type: 'success',
      message: t('Модпак «{name}» установлен в новую сборку', { name: title })
    })
    return profile
  }

  const api: LauncherAPI = {
    isMock: true,
    getState: async () => state,
    setState: async (patch) => commit({ ...state, ...patch }),
    setAccount: async (name) => commit(rename(state, state.activeAccountId, name)),
    addAccount: async (name) => {
      const synced = snapshot(state)
      const clean = name.trim().slice(0, 16) || 'Steve'
      const account: Account = {
        id: `account-${Date.now()}`,
        name: clean,
        uuid: offlineUuid(clean),
        token: 'mock',
        type: 'offline',
        createdAt: Date.now()
      }
      const profile = { id: `profile-${Date.now()}`, name: t('Мой Minecraft'), versionId: '1.20.1', loader: 'vanilla' as const, createdAt: Date.now(), playtimeMinutes: 0 }
      const record: AccountRecord = { ...account, profiles: [profile], groups: [], selectedProfileId: profile.id }
      state = load({ ...synced, accounts: [...synced.accounts, record] }, account.id)
      skinsByAccount[account.id] = []
      return state
    },
    loginMicrosoft: async () => {
      const synced = snapshot(state)
      const account: Account = {
        id: `msa-${Date.now()}`,
        name: 'MicrosoftPlayer',
        uuid: '253541b1e4d840e2b5b7b5a2f4a7e2b9',
        token: 'mock-msa-token',
        type: 'microsoft',
        createdAt: Date.now(),
        expiresAt: Date.now() + 86_400_000,
        xuid: '2535416228373764',
        userHash: 'mock-user-hash'
      }
      const profile = { id: `profile-${Date.now()}`, name: t('Мой Minecraft'), versionId: '1.20.1', loader: 'vanilla' as const, createdAt: Date.now(), playtimeMinutes: 0 }
      const record: AccountRecord = { ...account, profiles: [profile], groups: [], selectedProfileId: profile.id }
      state = load({ ...synced, accounts: [...synced.accounts, record] }, account.id)
      skinsByAccount[account.id] = []
      return state
    },
    refreshMicrosoft: async (id) => commit(load(snapshot(state), id)),
    logoutMicrosoft: async (id) => {
      const synced = snapshot(state)
      const target = synced.accounts.find((account) => account.id === id)
      if (!target || target.type !== 'microsoft') throw new Error(t('Профиль не найден'))
      const updated: AccountRecord = {
        ...target,
        type: 'offline',
        token: `${Date.now()}`,
        expiresAt: undefined,
        xuid: undefined,
        userHash: undefined
      }
      const accounts = synced.accounts.map((account) => (account.id === id ? updated : account))
      state = synced.activeAccountId === id ? load({ ...synced, accounts }, id) : { ...synced, accounts }
      return state
    },
    selectAccount: async (id) => commit(load(snapshot(state), id)),
    renameAccount: async (id, name) => commit(rename(snapshot(state), id, name)),
    deleteAccount: async (id) => {
      const synced = snapshot(state)
      if (synced.accounts.length <= 1) throw new Error(t('Последний профиль нельзя удалить.'))
      const accounts = synced.accounts.filter((account) => account.id !== id)
      state = synced.activeAccountId === id ? load({ ...synced, accounts }, accounts[0].id) : { ...synced, accounts }
      delete skinsByAccount[id]
      return state
    },
    confirmDeleteAccount: async (id) => {
      const account = state.accounts.find((entry) => entry.id === id)
      if (!account || state.accounts.length <= 1) return false
      return window.confirm([
        t('Удалить профиль «{name}»?', { name: account.name }),
        t('Сборки профиля останутся на диске, но станут недоступны из лаунчера.')
      ].join('\n'))
    },
    createProfile: async (profile) => commit({ ...state, profiles: [...state.profiles, profile], selectedProfileId: profile.id }),
    updateProfile: async (id, patch) => commit({ ...state, profiles: state.profiles.map((profile) => (profile.id === id ? { ...profile, ...patch } : profile)) }),
    deleteProfile: async (id) => {
      const profiles = state.profiles.filter((profile) => profile.id !== id)
      screenshots = screenshots.filter((shot) => shot.profileId !== id)
      profileIcons.delete(id)
      return commit({ ...state, profiles, selectedProfileId: profiles[0]?.id ?? '' })
    },
    saveTemplate: async (profileId, name) => {
      const profile = state.profiles.find((entry) => entry.id === profileId)
      if (!profile) throw new Error(t('Сборка не найдена'))
      const template = {
        id: `template-${Date.now()}`,
        name: name.trim() || `${profile.name} — ${t('шаблон')}`,
        versionId: profile.versionId,
        loader: profile.loader,
        loaderVersionId: profile.loaderVersionId,
        memory: profile.memory,
        javaPath: profile.javaPath,
        jvmArgs: profile.jvmArgs,
        envVars: profile.envVars,
        groupId: profile.groupId,
        icon: profile.icon,
        tags: profile.tags ? [...profile.tags] : undefined,
        notes: profile.notes,
        createdAt: Date.now()
      }
      return commit({ ...state, templates: [...state.templates, template] })
    },
    deleteTemplate: async (templateId) => commit({ ...state, templates: state.templates.filter((template) => template.id !== templateId) }),
    applyTemplate: async (templateId) => {
      const template = state.templates.find((entry) => entry.id === templateId)
      if (!template) throw new Error(t('Шаблон не найден'))
      const profile = {
        ...template,
        id: `profile-${Date.now()}`,
        name: `${template.versionId} · ${template.loader}`,
        createdAt: Date.now(),
        playtimeMinutes: 0
      }
      return commit({ ...state, profiles: [...state.profiles, profile], selectedProfileId: profile.id })
    },
    cloneProfile: async (profileId) => {
      const source = state.profiles.find((entry) => entry.id === profileId)
      if (!source) throw new Error(t('Сборка не найдена'))
      const copy = {
        ...source,
        id: `profile-${Date.now()}`,
        name: `${source.name} — ${t('копия')}`.slice(0, 80),
        createdAt: Date.now(),
        lastPlayed: undefined,
        playtimeMinutes: 0,
        favorite: false
      }
      const iconUrl = profileIcons.get(profileId)
      if (iconUrl) profileIcons.set(copy.id, iconUrl)
      return commit({ ...state, profiles: [...state.profiles, copy], selectedProfileId: copy.id })
    },
    getProfileIcon: async (profileId) => profileIcons.get(profileId),
    importProfileIcon: async (profileId) => {
      const profile = state.profiles.find((entry) => entry.id === profileId)
      if (!profile) throw new Error(t('Сборка не найдена'))
      const dataUrl = await pickMockIcon()
      if (!dataUrl) return state
      profileIcons.set(profileId, dataUrl)
      return commit({
        ...state,
        profiles: state.profiles.map((entry) => entry.id === profileId
          ? { ...entry, icon: undefined, iconFile: PROFILE_ICON_FILE }
          : entry)
      })
    },
    clearProfileIcon: async (profileId) => {
      profileIcons.delete(profileId)
      return commit({
        ...state,
        profiles: state.profiles.map((entry) => entry.id === profileId ? { ...entry, iconFile: undefined } : entry)
      })
    },
    confirmDeleteProfile: async (id) => {
      const profile = state.profiles.find((entry) => entry.id === id)
      if (!profile) return false
      const shots = screenshots.filter((shot) => shot.profileId === id).length
      return window.confirm([
        t('Удалить сборку «{name}»?', { name: profile.name }),
        '',
        t('Безвозвратно удалятся:'),
        t('• миры (saves)'),
        t('• моды (mods)'),
        t('• скриншоты (screenshots)'),
        t('• конфиги, ресурс- и шейдерпаки, options.txt'),
        t('• журналы и отчёты об ошибках'),
        t('• запись о сборке в лаунчере'),
        '',
        t('Скриншотов в сборке: {count}', { count: shots }),
        t('Путь: {path}', { path: `<launcher>/instances/${id}` }),
        '',
        t('Отменить это действие нельзя.')
      ].join('\n'))
    },
    getVersions: async () => mockVersions,
    installProfile: async (id) => {
      await mockProgress(t('Подготовка клиента'), 'version')
      await mockProgress(t('Библиотеки'), 'libraries')
      await mockProgress(t('Ассеты'), 'assets')
      const profile = state.profiles.find((entry) => entry.id === id)
      const loaderVersionId = profile && profile.loader !== 'vanilla'
        ? `${profile.loader}-loader-0.15.11-${profile.versionId}`
        : undefined
      const installed = new Set(state.installedVersions)
      if (profile) installed.add(profile.versionId)
      if (loaderVersionId) installed.add(loaderVersionId)
      state = commit({
        ...state,
        installedVersions: [...installed],
        profiles: state.profiles.map((entry) => (entry.id === id ? { ...entry, loaderVersionId } : entry))
      })
      emit('toast', { id: nextToastId(), type: 'success', message: t('Версия установлена (демо-режим)') })
    },
    launch: async (profileId) => {
      statuses = { ...statuses, [profileId]: 'starting' }
      emitGame()
      await wait(800)
      statuses = { ...statuses, [profileId]: 'running' }
      metrics = {
        ...metrics,
        [profileId]: { pid: 4200 + Object.keys(metrics).length, cpuPercent: 4, memoryMb: 960, startedAt: Date.now() }
      }
      emitGame()
      emit('log', { level: 'game', message: t('[info] Демо-режим: игра не запускается по-настоящему'), time: Date.now() })
      emit('log', { level: 'game', message: t('[info] Переключитесь на Electron-приложение для реального запуска'), time: Date.now() })
    },
    createProfileShortcut: async (profileId) => {
      const name = state.profiles.find((profile) => profile.id === profileId)?.name ?? profileId
      return `~/Applications/Lumen ${name}.desktop`
    },
    removeProfileShortcut: async () => undefined,
    launchIntoWorld: async (profileId, world) => {
      emit('log', { level: 'info', message: t('Демо-режим: быстрый запуск мира {world}', { world }), time: Date.now() })
      emit('toast', {
        id: nextToastId(),
        type: 'info',
        message: t('Демо-режим: мир {world} сборки {name} был бы открыт', {
          world,
          name: state.profiles.find((profile) => profile.id === profileId)?.name ?? profileId
        })
      })
      await api.launch(profileId)
    },
    stopGame: async () => {
      statuses = {}
      metrics = {}
      status = 'stopped'
      emitGame()
    },
    stopProfile: async (profileId) => {
      const next = { ...statuses }
      delete next[profileId]
      statuses = next
      const nextMetrics = { ...metrics }
      delete nextMetrics[profileId]
      metrics = nextMetrics
      status = 'stopped'
      emitGame()
    },
    getGameStatus: async () => status,
    getGameStatuses: async () => ({ ...statuses }),
    getGameMetrics: async () => ({ ...metrics }),
    listMods: async (profileId) => [...modsFor(profileId)],
    installLocalMod: async (profileId) => {
      await mockProgress(t('Установка мода'), 'mod')
      modsByProfile[profileId] = [
        ...modsFor(profileId),
        { fileName: `local-mod-${Date.now()}.jar`, name: t('Новый мод'), version: '1.0.0', loader: 'fabric', enabled: true, size: 1_200_000 }
      ]
    },
    installModFile: async () => undefined,
    toggleMod: async (profileId, fileName) => {
      modsByProfile[profileId] = modsFor(profileId).map((mod) => (mod.fileName === fileName ? { ...mod, enabled: !mod.enabled } : mod))
    },
    deleteMod: async (profileId, fileName) => {
      modsByProfile[profileId] = modsFor(profileId).filter((mod) => mod.fileName !== fileName)
    },
    searchMods: async (query, gameVersion, loader, offset = 0, categories = [], source) => {
      await wait(260)
      const normalized = query.trim().toLowerCase()
      let result = mockProjects.filter((project) => matchesSource(project, source))
      if (normalized) {
        result = result.filter((project) =>
          `${project.title} ${project.description} ${project.categories.join(' ')}`.toLowerCase().includes(normalized)
        )
      }
      if (gameVersion) result = result.filter((project) => project.versions?.includes(gameVersion))
      if (loader && loader !== 'vanilla') result = result.filter((project) => project.categories.includes(loader))
      if (categories.length) {
        result = result.filter((project) => categories.every((category) => project.categories.includes(category)))
      }
      return result.slice(offset, offset + 24)
    },
    installMod: async (id, projectId, versionId) => {
      const project = mockProjects.find((entry) => entry.project_id === projectId)
      await mockProgress(t('Установка {name}', { name: project?.title ?? t('мод') }), 'mod')
      const selectedVersion = versionId ? mockProjectVersions(projectId).find((item) => item.id === versionId) : null
      modsByProfile[id] = [
        ...modsFor(id),
        {
          fileName: `${projectId}-${versionId ?? 'latest'}-${Date.now()}.jar`,
          name: project?.title ?? projectId,
          version: selectedVersion?.version_number ?? '1.0.0',
          loader: 'fabric',
          enabled: true,
          size: 2_000_000,
          projectId,
          versionId
        }
      ]
      emit('toast', { id: nextToastId(), type: 'success', message: t('{name} установлен', { name: project?.title ?? t('Мод') }) })
    },
    getProjectVersions: async (projectId): Promise<ModVersionInfo[]> => {
      await wait(180)
      return mockProjectVersions(projectId)
    },
    searchModpacks: async (query, offset = 0, sort = 'relevance', source) => {
      await wait(220)
      const normalized = query.trim().toLowerCase()
      const bySource = mockModpacks.filter((pack) => matchesSource(pack, source))
      const filtered = normalized
        ? bySource.filter((pack) => `${pack.title} ${pack.description}`.toLowerCase().includes(normalized))
        : bySource
      const ordered = sort === 'downloads' || sort === 'relevance'
        ? [...filtered].sort((a, b) => b.downloads - a.downloads)
        : filtered
      return ordered.slice(Math.max(0, offset), Math.max(0, offset) + 24)
    },
    searchWorlds: async (query, offset = 0, source) => {
      await wait(220)
      const normalized = query.trim().toLowerCase()
      const bySource = mockWorlds.filter((world) => matchesSource(world, source))
      const filtered = normalized
        ? bySource.filter((world) => `${world.title} ${world.description}`.toLowerCase().includes(normalized))
        : bySource
      return filtered.slice(Math.max(0, offset), Math.max(0, offset) + WORLD_PAGE_SIZE)
    },
    installWorld: async (_profileId, projectId) => {
      const world = mockWorlds.find((entry) => entry.project_id === projectId)
      await mockProgress(t('Скачивание мира'), 'world')
      emit('toast', {
        id: nextToastId(),
        type: 'success',
        message: t('Мир «{name}» установлен (демо-режим)', { name: world?.title ?? projectId })
      })
    },
    getProjectDetails: async (projectId): Promise<ModrinthProjectDetails> => {
      await wait(220)
      const base = mockProjects.find((project) => project.project_id === projectId)
      const pack = !base ? mockModpacks.find((item) => item.project_id === projectId) : null
      const world = !base && !pack ? mockWorlds.find((item) => item.project_id === projectId) : null
      const project = base ?? pack ?? world
      if (!project) throw new Error(t('Проект не найден'))
      return {
        ...project,
        body: [
          '## ' + t('О проекте'),
          '',
          t(project.description),
          '',
          '### ' + t('Возможности'),
          '- ' + t('Подробное описание и скриншоты прямо в лаунчере'),
          '- ' + t('Установка создаёт отдельную сборку'),
          '- ' + t('Совместимость и версии отображаются в панели деталей'),
          '',
          '### ' + t('Примечание'),
          t('Это демонстрационные данные, показанные в режиме предпросмотра.')
        ].join('\n'),
        gallery: [
          { url: screenshotImage(project.title, '#1e3a8a'), featured: true, title: t('Главный экран'), description: t(project.description), ordering: 0 },
          { url: screenshotImage(t('{name} · Мир', { name: project.title }), '#312e81'), featured: false, title: t('Игровой процесс'), description: t('Пример скриншота проекта'), ordering: 1 },
          { url: screenshotImage(t('{name} · Детали', { name: project.title }), '#065f46'), featured: false, title: t('Интерфейс'), description: t('Дополнительный вид'), ordering: 2 }
        ],
        game_versions: project.versions ?? ['1.21.4', '1.20.1', '1.19.4'],
        loaders: project.categories.filter((category) => ['fabric', 'forge', 'neoforge', 'quilt'].includes(category)),
        source_url: 'https://example.com/source',
        issues_url: 'https://example.com/issues',
        wiki_url: 'https://example.com/wiki'
      }
    },
    installModpack: async () => {
      await mockProgress(t('Установка модпака'), 'modpack')
      addMockModpackInstance('Локальный модпак')
    },
    installModpackFilePath: async (filePath) => {
      await mockProgress(t('Установка модпака'), 'modpack')
      addMockModpackInstance(filePath.split(/[\\/]/).pop()?.replace(/\.(mrpack|zip)$/i, '') || 'Локальный модпак')
    },
    installModpackFromModrinth: async (projectId) => {
      await mockProgress(t('Скачивание модпака'), 'modpack')
      await mockProgress(t('Установка модов'), 'mod')
      const project = mockModpacks.find((entry) => entry.project_id === projectId)
      addMockModpackInstance(project?.title ?? projectId, project)
    },
    installModpackFromUrl: async (url) => {
      const parsed = new URL(url)
      const segments = parsed.pathname.split('/').filter(Boolean)
      const index = segments.indexOf('modpack')
      const slug = index >= 0 ? decodeURIComponent(segments[index + 1] ?? '') : ''
      const project = mockModpacks.find((entry) => entry.slug === slug || entry.project_id === slug)
      if (parsed.hostname.includes('modrinth.com') && !project) {
        throw new Error(t('Модпак не найден в демо-каталоге. Проверьте ссылку.'))
      }
      await api.installModpackFromModrinth(project?.project_id ?? (slug || parsed.pathname.split('/').pop() || 'Модпак'))
    },
    listScreenshots: async (profileId) => {
      const result = profileId ? screenshots.filter((shot) => shot.profileId === profileId) : screenshots
      return [...result].sort((a, b) => b.createdAt - a.createdAt)
    },
    deleteScreenshot: async (profileId, fileName) => {
      screenshots = screenshots.filter((shot) => !(shot.profileId === profileId && shot.fileName === fileName))
    },
    windowAction: async () => undefined,
    getJavaInfo: async (): Promise<JavaInfo> => ({ path: '/usr/lib/jvm/java-17-openjdk/bin/java', version: '17.0.12', major: 17, valid: true }),
    detectJava: async (): Promise<JavaInfo> => ({ path: '/usr/lib/jvm/java-17-openjdk/bin/java', version: '17.0.12', major: 17, valid: true }),
    ensureJava: async (major = 17, profileId, explicit): Promise<JavaInfo> => {
      if (!explicit && state.settings.autoInstallJava === false) {
        throw new Error(t('Требуется Java {major} или новее', { major }))
      }
      await mockProgress(t('Загрузка Java {version}...', { version: major }), 'java')
      const info: JavaInfo = {
        path: `${state.settings.javaPath || '/usr/lib/jvm'}/java-${major}/bin/java`,
        version: `${major}.0.12`,
        major,
        valid: true
      }
      if (profileId) {
        state = commit({ ...state, profiles: state.profiles.map((entry) => entry.id === profileId ? { ...entry, javaPath: info.path } : entry) })
      }
      emit('toast', { id: nextToastId(), type: 'success', message: t('Java {version} установлена: {path}', { version: major, path: info.path }) })
      return info
    },
    openFolder: async () => undefined,
    getLogs: async () => logs,
    clearLogs: async () => {
      logs = []
    },
    onProgress: (cb) => {
      bus.progress.push(cb)
      return () => {
        bus.progress = bus.progress.filter((handler) => handler !== cb)
      }
    },
    onProgressDone: (cb) => {
      const handler = () => cb()
      bus.progressDone.push(handler)
      return () => {
        bus.progressDone = bus.progressDone.filter((entry) => entry !== handler)
      }
    },
    onLog: (cb) => {
      bus.log.push(cb)
      return () => {
        bus.log = bus.log.filter((handler) => handler !== cb)
      }
    },
    onGameStatus: (cb) => {
      bus.gameStatus.push(cb)
      return () => {
        bus.gameStatus = bus.gameStatus.filter((handler) => handler !== cb)
      }
    },
    onGameStatuses: (cb) => {
      bus.gameStatuses.push(cb)
      return () => { bus.gameStatuses = bus.gameStatuses.filter((handler) => handler !== cb) }
    },
    onGameMetrics: (cb) => {
      bus.gameMetrics.push(cb)
      return () => { bus.gameMetrics = bus.gameMetrics.filter((handler) => handler !== cb) }
    },
    onToast: (cb) => {
      bus.toast.push(cb)
      return () => {
        bus.toast = bus.toast.filter((handler) => handler !== cb)
      }
    },
    onTasks: (cb) => {
      bus.tasks.push(cb)
      cb([])
      return () => {
        bus.tasks = bus.tasks.filter((handler) => handler !== cb)
      }
    },
    listTasks: async () => [],
    cancelTask: async () => undefined,
    pauseTask: async () => undefined,
    resumeTask: async () => undefined,
    clearFinishedTasks: async () => undefined,

    listSkins: async () => [...skinsFor(state.activeAccountId)].map((skin) => ({ ...skin, active: skin.id === state.settings.activeSkinId })),
    importSkin: async () => {
      const id = `skin-${Date.now()}`
      const skin: SkinInfo = {
        id,
        name: t('Новый скин'),
        model: 'wide',
        dataUrl: skinPreview('#14b8a6', '#7c3aed'),
        size: 4096 + Math.floor(Math.random() * 2000),
        addedAt: Date.now(),
        active: false
      }
      skinsByAccount[state.activeAccountId] = [skin, ...skinsFor(state.activeAccountId)]
      emit('toast', { id: nextToastId(), type: 'success', message: t('Скин загружен') })
      return skin
    },
    deleteSkin: async (id) => {
      skinsByAccount[state.activeAccountId] = skinsFor(state.activeAccountId).filter((skin) => skin.id !== id)
      if (state.settings.activeSkinId === id) {
        state = commit({ ...state, settings: { ...state.settings, activeSkinId: undefined } })
      }
    },
    selectSkin: async (id) => {
      state = commit({ ...state, settings: { ...state.settings, activeSkinId: id ?? undefined } })
    },
    setSkinModel: async (id, model) => {
      skinsByAccount[state.activeAccountId] = skinsFor(state.activeAccountId).map((skin) => (skin.id === id ? { ...skin, model } : skin))
    },

    checkUpdates: async (): Promise<UpdateInfo> => ({
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      url: 'https://github.com/NathanKaz/Lumen-Minecraft-Launcher/releases/latest',
      updateAvailable: false,
      asset: undefined
    }),
    downloadUpdate: async (): Promise<UpdateDownload> => {
      throw new Error(t('Демо-режим: скачивание обновлений недоступно.'))
    },
    installUpdate: async () => {
      emit('toast', {
        id: nextToastId(),
        type: 'info',
        message: t('Демо-режим: установка обновлений недоступна.')
      })
    },
    getLauncherInfo: async (): Promise<LauncherInfo> => ({
      name: 'Lumen Launcher',
      version: APP_VERSION,
      license: 'MIT',
      author: 'NathanKaz',
      repository: 'https://github.com/NathanKaz/Lumen-Minecraft-Launcher',
      homepage: 'https://github.com/NathanKaz/Lumen-Minecraft-Launcher',
      electron: '—',
      chrome: '—',
      node: '—',
      platform: 'browser',
      arch: '—',
      dataDir: '—',
      totalMemoryMb: 16384,
      freeMemoryMb: 6144,
      packaged: false
    }),
    exportSettings: async () => {
      const json = buildSettingsExport(state.settings)
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'lumen-settings.json'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      return json
    },
    importSettings: async () => {
      const text = await new Promise<string>((resolve, reject) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = '.json,application/json'
        input.onchange = () => {
          const file = input.files?.[0]
          if (!file) return reject(new Error(t('Файл не выбран')))
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result ?? ''))
          reader.onerror = () => reject(new Error(t('Не удалось прочитать файл настроек')))
          reader.readAsText(file)
        }
        input.click()
      })
      const safe = parseSettingsImport(text)
      state = commit({
        ...state,
        settings: {
          ...state.settings,
          ...safe,
          msaClientId: state.settings.msaClientId,
          curseforgeApiKey: state.settings.curseforgeApiKey
        }
      })
      emit('toast', { id: nextToastId(), type: 'success', message: t('Настройки импортированы') })
      return state
    },
    openExternal: async (url) => {
      window.open(url, '_blank', 'noopener,noreferrer')
    },
    offlineUuid: async (name) => offlineUuid(name.trim().slice(0, 16) || 'Steve'),
    verifyProfile: async (id, repair): Promise<VerifyReport> => {
      await mockProgress(t(repair ? 'Восстановление файлов' : 'Проверка файлов'), 'version')
      return { profileId: id, checked: 128, missing: [], invalid: [], ok: true }
    },
    checkCompatibility: async (profileId): Promise<CompatibilityReport> => {
      await wait(280)
      const issues: CompatibilityReport['issues'] = []
      const mods = modsFor(profileId)
      const shaders = (packsByProfile[profileId] ?? []).filter((pack) => pack.kind === 'shader')
      const hasShaderLoader = mods.some((mod) => mod.enabled && /iris|oculus|optifine/i.test(`${mod.name} ${mod.fileName}`))
      if (shaders.length && !hasShaderLoader) {
        issues.push({
          id: 'shader:loader',
          severity: 'warning',
          message: t('Шейдерпаки установлены, но загрузчик шейдеров (Iris, Oculus или OptiFine) не найден.')
        })
      }
      const allocated = state.profiles.find((entry) => entry.id === profileId)?.memory ?? state.settings.memory
      if (allocated > 16384 * 0.75) {
        issues.push({
          id: 'memory:allocation',
          severity: 'warning',
          message: t('Сборке выделено {allocated} МБ из {total} МБ ОЗУ. Слишком большой объём может замедлить игру и систему.', {
            allocated,
            total: 16384
          })
        })
      }
      return {
        profileId,
        checkedAt: Date.now(),
        ok: issues.length === 0,
        issues,
        summary: issues.length
          ? t('Найдено замечаний: {count}', { count: issues.length })
          : t('Проблем не найдено')
      }
    },

    previewMigration: async (profileId, loader: LoaderType, versionId): Promise<MigrationPreview> => {
      await wait(280)
      const profile = state.profiles.find((entry) => entry.id === profileId)
      const mods = modsFor(profileId).map((mod) => {
        const detected = mod.loaders ?? (mod.loader !== 'unknown' ? [mod.loader] : [])
        return {
          fileName: mod.fileName,
          name: mod.name,
          loaders: detected,
          enabled: mod.enabled,
          compatible: detected.length === 0 || detected.includes(loader) || (loader === 'fabric' && detected.includes('quilt'))
        }
      })
      const incompatibleCount = mods.filter((mod) => mod.enabled && !mod.compatible).length
      return {
        profileId,
        fromLoader: profile?.loader ?? 'vanilla',
        toLoader: loader,
        fromVersion: profile?.versionId ?? versionId,
        toVersion: versionId,
        mods,
        incompatibleCount,
        worldCount: 0,
        summary: t('Несовместимых включённых модов: {count}. Миров: {worlds}.', { count: incompatibleCount, worlds: 0 })
      }
    },
    applyMigration: async (profileId, loader, versionId) => {
      await mockProgress(t('Смена загрузчика'), 'version')
      await api.createBackup(profileId)
      const preview = await api.previewMigration(profileId, loader, versionId)
      const disabled = preview.mods.filter((mod) => mod.enabled && !mod.compatible).map((mod) => mod.fileName)
      if (disabled.length) await api.setModsEnabled(profileId, disabled, false)
      return commit({
        ...state,
        profiles: state.profiles.map((profile) => profile.id === profileId
          ? { ...profile, loader, versionId, loaderVersionId: undefined }
          : profile)
      })
    },

    listBackups: async (profileId) => [...(backupsByProfile[profileId] ?? [])],
    createBackup: async (profileId) => {
      const backup: BackupInfo = {
        fileName: `worlds-${Date.now()}.zip`,
        name: t('Миры') + ` ${new Date().toLocaleString()}`,
        size: 12_400_000,
        createdAt: Date.now()
      }
      backupsByProfile[profileId] = [backup, ...(backupsByProfile[profileId] ?? [])]
      emit('toast', { id: nextToastId(), type: 'success', message: t('Резервная копия создана') })
      return backup
    },
    restoreBackup: async () => {
      await wait(300)
      emit('toast', { id: nextToastId(), type: 'success', message: t('Миры восстановлены') })
    },
    deleteBackup: async (profileId, fileName) => {
      backupsByProfile[profileId] = (backupsByProfile[profileId] ?? []).filter((backup) => backup.fileName !== fileName)
    },
    backupAllProfiles: async () => {
      for (const profile of state.profiles) await api.createBackup(profile.id)
      return state.profiles.length
    },
    exportProfiles: async (profileIds) => {
      if (profileIds.length === 0) return null
      await wait(300)
      return `demo://lumen-instances-${profileIds.length}.zip`
    },
    importProfiles: async () => {
      await wait(300)
      const source = state.profiles[0]
      if (!source) return 0
      const copy = { ...source, id: `imported-${Date.now()}`, name: `${source.name} (import)`, createdAt: Date.now(), playtimeMinutes: 0, lastPlayed: undefined }
      state = commit({ ...state, profiles: [...state.profiles, copy], selectedProfileId: copy.id })
      return 1
    },

    listPacks: async (profileId, kind) => {
      const packs = (packsByProfile[profileId] ?? [])
        .filter((pack) => pack.kind === kind)
        .map((pack) => ({ ...pack }))
      if (kind === 'resource') {
        for (const pack of globalPacks) {
          if (!pack.enabled || pack.excludedProfileIds.includes(profileId)) continue
          packs.push({
            fileName: pack.fileName,
            name: pack.name,
            kind: 'resource',
            enabled: true,
            order: packs.length,
            size: pack.size,
            global: true
          })
        }
      }
      return packs
    },
    installPack: async (profileId, kind) => {
      const pack: PackInfo = {
        fileName: `new-${kind}-${Date.now()}.zip`,
        name: t(kind === 'resource' ? 'Новый набор ресурсов' : 'Новый набор шейдеров'),
        kind,
        enabled: false,
        order: (packsByProfile[profileId] ?? []).filter((entry) => entry.kind === kind).length,
        size: 3_200_000
      }
      packsByProfile[profileId] = [...(packsByProfile[profileId] ?? []), pack]
      emit('toast', { id: nextToastId(), type: 'success', message: t(kind === 'resource' ? 'Набор ресурсов установлен' : 'Набор шейдеров установлен') })
    },
    togglePack: async (profileId, kind, fileName, enabled) => {
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).map((pack) =>
        pack.fileName === fileName && pack.kind === kind ? { ...pack, enabled } : pack
      )
    },
    deletePack: async (profileId, kind, fileName) => {
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).filter(
        (pack) => !(pack.fileName === fileName && pack.kind === kind)
      )
    },
    setPacksEnabled: async (profileId, kind, fileNames, enabled) => {
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).map((pack) =>
        pack.kind === kind && fileNames.includes(pack.fileName) && !pack.system ? { ...pack, enabled } : pack
      )
    },
    deletePacks: async (profileId, kind, fileNames) => {
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).filter(
        (pack) => !(pack.kind === kind && fileNames.includes(pack.fileName) && !pack.system)
      )
    },
    reorderPacks: async (profileId, kind, fileNames) => {
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).map((pack) =>
        pack.kind === kind ? { ...pack, order: fileNames.indexOf(pack.fileName) } : pack
      )
    },
    checkPackUpdates: async (profileId, kind): Promise<PackUpdateInfo[]> => {
      await wait(250)
      return (packsByProfile[profileId] ?? [])
        .filter((pack) => pack.kind === kind && pack.projectId)
        .map((pack) => ({
          fileName: pack.fileName,
          name: pack.name,
          kind,
          currentVersion: pack.versionId ?? '1.0',
          latestVersion: '2.0',
          projectId: pack.projectId!,
          source: pack.source ?? 'modrinth'
        }))
    },
    updatePack: async (profileId, kind, fileName) => {
      await mockProgress(t('Обновление пака'), 'mod')
      packsByProfile[profileId] = (packsByProfile[profileId] ?? []).map((pack) =>
        pack.fileName === fileName ? { ...pack, versionId: '2.0' } : pack
      )
      emit('toast', { id: nextToastId(), type: 'success', message: t('Пак обновлён') })
    },
    updateAllPacks: async (profileId, kind) => {
      const updates = await api.checkPackUpdates(profileId, kind)
      for (const update of updates) await api.updatePack(profileId, kind, update.fileName)
      return updates.length
    },

    listGlobalPacks: async () => globalPacks.map((pack) => ({
      ...pack,
      excludedProfileIds: [...pack.excludedProfileIds]
    })),
    addGlobalPack: async () => {
      await wait(200)
      globalPacks = [...globalPacks, {
        fileName: `global-resource-${Date.now()}.zip`,
        name: t('Новый набор ресурсов'),
        enabled: true,
        size: 6_400_000,
        addedAt: Date.now(),
        excludedProfileIds: []
      }]
      emit('toast', { id: nextToastId(), type: 'success', message: t('Общий набор ресурсов добавлен') })
    },
    toggleGlobalPack: async (fileName, enabled) => {
      globalPacks = globalPacks.map((pack) => pack.fileName === fileName ? { ...pack, enabled } : pack)
    },
    deleteGlobalPack: async (fileName) => {
      globalPacks = globalPacks.filter((pack) => pack.fileName !== fileName)
      emit('toast', { id: nextToastId(), type: 'success', message: t('Общий набор ресурсов удалён') })
    },
    setGlobalPackExclusions: async (fileName, profileIds) => {
      globalPacks = globalPacks.map((pack) =>
        pack.fileName === fileName ? { ...pack, excludedProfileIds: [...new Set(profileIds)] } : pack
      )
    },

    checkModUpdates: async (profileId): Promise<ModUpdateInfo[]> => {
      await wait(300)
      return modsFor(profileId).slice(0, 1).map((mod) => ({
        fileName: mod.fileName,
        name: mod.name,
        currentVersion: mod.version,
        latestVersion: `${mod.version.split('.')[0]}.${Number.parseInt(mod.version.split('.')[1] ?? '0', 10) + 1}.0`,
        projectId: mod.fileName.split('-')[0]
      }))
    },
    updateMod: async (profileId, fileName, versionId) => {
      await mockProgress(t('Обновление мода'), 'mod')
      modsByProfile[profileId] = modsFor(profileId).map((mod) =>
        mod.fileName === fileName ? { ...mod, version: versionId, fileName: `${mod.name.replace(/\s+/g, '-').toLowerCase()}-${versionId}.jar` } : mod
      )
      emit('toast', { id: nextToastId(), type: 'success', message: t('Мод обновлён') })
    },

    listWorlds: async () => mockLocalWorlds.map((world) => ({ ...world })),
    listAllWorlds: async () => {
      const profiles = state.profiles
      if (!profiles.length) return []
      return mockLocalWorlds.map((world, index) => {
        const profile = profiles[index % profiles.length]
        return { ...world, profileId: profile.id, profileName: profile.name }
      })
    },
    importWorldFile: async () => {
      emit('toast', { id: nextToastId(), type: 'success', message: t('Мир установлен') })
    },
    exportWorld: async () => {
      emit('toast', { id: nextToastId(), type: 'success', message: t('Мир экспортирован') })
    },
    copyWorld: async () => {
      emit('toast', { id: nextToastId(), type: 'success', message: t('Мир скопирован') })
    },
    renameWorld: async (profileId, dirName, name) => {
      const index = mockLocalWorlds.findIndex((world) => world.dirName === dirName)
      if (index >= 0) mockLocalWorlds[index] = { ...mockLocalWorlds[index], dirName: name, name }
    },
    deleteWorld: async (_profileId, dirName) => {
      const index = mockLocalWorlds.findIndex((world) => world.dirName === dirName)
      if (index >= 0) mockLocalWorlds.splice(index, 1)
    },

    searchCatalog: async (query: CatalogQuery) => {
      await wait(220)
      const normalized = query.query.trim().toLowerCase()
      const filtered = mockCatalog.filter((project) => {
        if (!matchesSource(project, query.source)) return false
        const kind = query.kind === 'modpack' ? 'modpack' : query.kind === 'datapack' ? 'datapack' : query.kind
        if (project.project_type !== kind) return false
        const categories = [...(query.categories ?? []), ...(query.category ? [query.category] : [])]
        if (categories.some((category) => !project.categories.includes(category))) return false
        return !normalized || `${project.title} ${project.description}`.toLowerCase().includes(normalized)
      })
      const offset = Math.max(0, query.offset ?? 0)
      return filtered.slice(offset, offset + (query.limit ?? 18))
    },
    installCatalogProject: async (profileId, kind, projectId, versionId) => {
      await mockProgress(t(kind === 'datapack' ? 'Установка набора данных' : 'Установка проекта'), kind === 'shader' ? 'mod' : 'modpack')
      if (kind === 'modpack') {
        const project = mockModpacks.find((entry) => entry.project_id === projectId)
        addMockModpackInstance(project?.title ?? projectId, project)
        return
      }
      if (kind === 'shader' || kind === 'resourcepack') {
        const project = mockCatalog.find((entry) => entry.project_id === projectId)
        const pack: PackInfo = {
          fileName: `${projectId}-${versionId ?? 'latest'}.zip`,
          name: project?.title ?? projectId,
          kind: kind === 'shader' ? 'shader' : 'resource',
          enabled: true,
          order: (packsByProfile[profileId] ?? []).filter((entry) => entry.kind === kind).length,
          size: 2_100_000,
          projectId,
          versionId,
          source: 'modrinth'
        }
        packsByProfile[profileId] = [
          ...(packsByProfile[profileId] ?? []).filter((entry) => entry.projectId !== projectId),
          pack
        ]
      }
      emit('toast', { id: nextToastId(), type: 'success', message: t('Проект установлен') })
    },

    setModsEnabled: async (profileId, fileNames, enabled) => {
      modsByProfile[profileId] = modsFor(profileId).map((mod) =>
        fileNames.includes(mod.fileName) ? { ...mod, enabled } : mod
      )
    },
    exportModList: async () => {
      emit('toast', { id: nextToastId(), type: 'success', message: t('Список модов экспортирован') })
    },
    importModList: async (profileId) => {
      await wait(200)
      modsByProfile[profileId] = [...modsFor(profileId), {
        fileName: 'imported-mod.jar', name: 'Imported Mod', version: '1.0.0', loader: 'fabric', enabled: true, size: 120_000
      }]
      emit('toast', { id: nextToastId(), type: 'success', message: t('Список модов импортирован') })
    },
    analyzeMods: async (): Promise<ModIssue[]> => [],
    updateAllMods: async (): Promise<UpdateAllResult> => ({ updated: [], failed: [] }),

    getLogFiles: async (): Promise<LogFileInfo[]> => {
      const now = Date.now()
      return [
        { name: 'latest.log', size: 24_000, modifiedAt: now },
        { name: 'debug.log', size: 180_000, modifiedAt: now }
      ]
    },
    readLogFile: async (): Promise<LogFileContent> => ({ name: 'latest.log', text: '[info] Демонстрационный лог' }),
    listCrashReports: async (): Promise<CrashReportInfo[]> => [],

    detectImportSources: async (): Promise<ImportCandidate[]> => [],
    importLauncherProfile: async () => false,

    importDroppedFile: async () => {
      emit('toast', { id: nextToastId(), type: 'info', message: t('Файл принят (демо)') })
    },

    analyzeCrash: async (profileId): Promise<CrashAnalysis> => ({
      profileId,
      detected: false,
      cause: 'unknown',
      summary: t('Причина сбоя не определена автоматически. Проверьте файлы сборки.'),
      details: [],
      suggestions: [
        {
          id: 'verify',
          title: t('Проверить файлы сборки'),
          description: t('Восстановите клиент, библиотеки и ассеты по контрольным суммам.'),
          action: 'verifyFiles'
        }
      ]
    })
  }
  return api
}

export const api: LauncherAPI = window.launcher ?? createMock()
export const isMock = api.isMock
