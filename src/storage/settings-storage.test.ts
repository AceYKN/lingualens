import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROVIDER } from '../types/config'
import { providerEndpoint, providerId } from '../providers/endpoint'
import { clearAllData, defaultAppConfig, initialSettings, loadSavedApiKey, parseImportedConfig, sameEndpoint, saveApiKey, saveSettings } from './settings-storage'

const provider = { ...DEFAULT_PROVIDER, rememberKey: true }

beforeEach(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('provider credentials', () => {
  it('does not import permission to store credentials', () => {
    const config = { ...defaultAppConfig(), provider }
    expect(parseImportedConfig(JSON.stringify(config)).provider.rememberKey).toBe(false)
    expect(() => parseImportedConfig(JSON.stringify({ ...config, provider: { ...provider, baseUrl: 'http://example.org' } }))).toThrow()
  })

  it('only restores a saved key for the matching endpoint', () => {
    saveApiKey(provider, 'test-key')
    const equivalent = { ...provider, baseUrl: provider.baseUrl + '/', path: 'chat/completions' }
    expect(sameEndpoint(provider, equivalent)).toBe(true)
    expect(loadSavedApiKey(equivalent)).toBe('test-key')
    for (const change of [{ baseUrl: 'https://example.org/api.openai.com' }, { path: '/other' }, { baseUrl: 'https://api.openai.com:8443/v1' }]) {
      const next = { ...provider, ...change }
      expect(sameEndpoint(provider, next)).toBe(false)
      expect(loadSavedApiKey(next)).toBe('')
    }
    saveApiKey({ ...provider, rememberKey: false }, 'test-key')
    expect(loadSavedApiKey(provider)).toBe('')
  })

  it('requires consent even if a saved config requests storage without a bound key', () => {
    saveSettings({ ...defaultAppConfig(), provider })
    localStorage.setItem('lingualens:api-key:v1', 'legacy')
    expect(initialSettings().provider.rememberKey).toBe(false)
    expect(loadSavedApiKey(provider)).toBe('')
    clearAllData()
    expect(localStorage.getItem('lingualens:api-key:v1')).toBeNull()
  })

  it('recognizes providers by origin and keeps local development working', () => {
    expect(providerId(provider)).toBe('openai')
    expect(providerId({ ...provider, baseUrl: 'https://example.org/api.deepseek.com' })).toBe('custom')
    expect(providerEndpoint({ baseUrl: 'http://localhost:8080/v1/', path: '/chat?version=1' }).href).toBe('http://localhost:8080/v1/chat?version=1')
  })
})
