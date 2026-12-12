import { z } from 'zod'
import type { AppConfig, ProviderConfig } from '../types/config'
import { providerEndpoint } from '../providers/endpoint'
import { DEFAULT_PROVIDER } from '../types/config'
import { ANALYSIS_MODULE_IDS } from '../analysis/modules'
import { DEFAULT_ANALYSIS, cloneAnalysisConfig, normalizeAnalysisConfig } from '../analysis/presets'
import type { ConnectionMode } from '../public-service/types'

const SETTINGS_KEY = 'lingualens:settings:v1'
const LEGACY_API_KEY = 'lingualens:api-key:v1'
const API_KEY = 'lingualens:api-key:v2'
const CONNECTION_MODE = 'lingualens:connection-mode:v1'

export const defaultAppConfig = (): AppConfig => ({ version: 1, provider: { ...DEFAULT_PROVIDER }, analysis: cloneAnalysisConfig(DEFAULT_ANALYSIS) })

const importedSchema = z.object({
  version: z.literal(1),
  provider: z.object({
    baseUrl: z.string().url(), path: z.string(), model: z.string(), temperature: z.number().min(0).max(2), maxTokens: z.number().int().min(1).max(200000),
    topP: z.number().min(0).max(1), timeoutMs: z.number().int().min(1000).max(300000), rememberKey: z.boolean(),
  }).strict(),
  analysis: z.object({
    sourceLanguage: z.string(), explanationLanguage: z.string(), translationLanguage: z.string(), preset: z.enum(['quick', 'standard', 'deep', 'custom']),
    detail: z.enum(['minimal', 'concise', 'standard', 'detailed', 'expert']), learnerLevel: z.enum(['beginner-zero', 'beginner', 'intermediate', 'advanced', 'linguist']),
    terminology: z.enum(['plain', 'explained', 'professional']),
    modules: z.record(z.string(), z.boolean()).refine((value) => Object.keys(value).every((id) => ANALYSIS_MODULE_IDS.includes(id))),
    moduleDepths: z.record(z.string(), z.enum(['minimal', 'concise', 'standard', 'detailed', 'expert'])).refine((value) => Object.keys(value).every((id) => ANALYSIS_MODULE_IDS.includes(id))),
    customInstructions: z.string().max(10000), promptTemplate: z.string().max(30000), outputFormat: z.enum(['cards', 'markdown', 'json', 'text']),
    maxInputLength: z.number().int().min(1).max(50000), exampleCount: z.number().int().min(0).max(10),
  }).strict(),
}).strict()

function normalizeAppConfig(config: AppConfig): AppConfig {
  return { ...config, analysis: normalizeAnalysisConfig(config.analysis) }
}

export function loadSettings(): AppConfig {
  try { const raw = localStorage.getItem(SETTINGS_KEY); return raw ? normalizeAppConfig(importedSchema.parse(JSON.parse(raw))) : defaultAppConfig() } catch { return defaultAppConfig() }
}

export function saveSettings(config: AppConfig) {
  providerEndpoint(config.provider)
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(config))
}

export function loadSavedApiKey(provider: ProviderConfig): string {
  try {
    const saved = JSON.parse(localStorage.getItem(API_KEY) ?? 'null')
    return saved?.endpoint === providerEndpoint(provider).href && typeof saved.key === 'string' ? saved.key : ''
  } catch { return '' }
}

export function clearSavedApiKey() {
  localStorage.removeItem(LEGACY_API_KEY)
  localStorage.removeItem(API_KEY)
}

export function saveApiKey(provider: ProviderConfig, key: string) {
  if (!provider.rememberKey || !key) return clearSavedApiKey()
  const endpoint = providerEndpoint(provider).href
  localStorage.setItem(API_KEY, JSON.stringify({ endpoint, key }))
  localStorage.removeItem(LEGACY_API_KEY)
}

export function sameEndpoint(current: ProviderConfig, next: ProviderConfig) {
  try { return providerEndpoint(current).href === providerEndpoint(next).href }
  catch { return false }
}

export function initialSettings() {
  const config = loadSettings()
  config.provider.rememberKey = Boolean(loadSavedApiKey(config.provider))
  return config
}

function readOptional(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
export function hasLegacyKey() { return Boolean(readOptional(LEGACY_API_KEY)) }
export function loadConnectionMode(): ConnectionMode { return readOptional(CONNECTION_MODE) === 'byok' ? 'byok' : 'public' }
export function saveConnectionMode(mode: ConnectionMode) { localStorage.setItem(CONNECTION_MODE, mode) }
export function clearAllData() { localStorage.removeItem(SETTINGS_KEY); clearSavedApiKey(); localStorage.removeItem(CONNECTION_MODE) }
export function parseImportedConfig(raw: string): AppConfig {
  const config = normalizeAppConfig(importedSchema.parse(JSON.parse(raw)))
  providerEndpoint(config.provider)
  config.provider.rememberKey = false
  return config
}
