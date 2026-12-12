import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_ANALYSIS } from '../analysis/presets'
import { loadPublicServiceConfig, analyzeWithPublicService, toPublicAnalysisOptions } from './public-service'

afterEach(() => vi.unstubAllGlobals())

describe('public service request serialization', () => {
  it.each(['analyze', 'correct', 'compare'] as const)('sends B only in comparison mode (%s)', async (mode) => {
    const fetchMock = vi.fn(async (_url: string, _options: RequestInit) => Response.json({
      result: {}, quota: { minuteRemaining: 9, dailyRemaining: 49 },
    }))
    vi.stubGlobal('fetch', fetchMock)
    await analyzeWithPublicService('A', DEFAULT_ANALYSIS, 'token', { mode, comparisonText: 'B' })
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body))
    expect(body.mode).toBe(mode)
    if (mode === 'compare') expect(body.comparisonText).toBe('B')
    else expect(body).not.toHaveProperty('comparisonText')
  })

  it('removes private-mode configuration fields from the public request', () => {
    const serialized = toPublicAnalysisOptions(DEFAULT_ANALYSIS)

    expect(Object.keys(serialized)).toEqual([
      'sourceLanguage',
      'explanationLanguage',
      'translationLanguage',
      'preset',
      'detail',
      'learnerLevel',
      'terminology',
      'modules',
      'moduleDepths',
      'exampleCount',
    ])
    expect(serialized).not.toHaveProperty('customInstructions')
    expect(serialized).not.toHaveProperty('promptTemplate')
    expect(serialized).not.toHaveProperty('outputFormat')
    expect(serialized).not.toHaveProperty('maxInputLength')
  })

  it('sends only the public allowlist through the actual fetch boundary', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { analysis: Record<string, unknown> }
      expect(Object.keys(body.analysis)).toEqual(Object.keys(toPublicAnalysisOptions(DEFAULT_ANALYSIS)))
      expect(body.analysis).not.toHaveProperty('customInstructions')
      return new Response(JSON.stringify({
        result: { metadata: { detectedLanguage: 'English' }, summary: { meaning: '测试' } },
        quota: { minuteRemaining: 9, dailyRemaining: 49 },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    const response = await analyzeWithPublicService('Test.', DEFAULT_ANALYSIS, 'turnstile-token')

    expect(fetchMock).toHaveBeenCalledOnce()
    expect(response.result).toMatchObject({ summary: { meaning: '测试' } })
  })
})

describe('public endpoint failures', () => {
  it.each(['<html>fallback</html>', 'null', '{}', '{"available":true}'])('rejects an unusable config response: %s', async (body) => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body)))
    await expect(loadPublicServiceConfig()).rejects.toMatchObject({ code: 'invalid_public_response' })
  })

  it('keeps a valid unavailable status and its explanation', async () => {
    const config = { available: false, model: 'model', turnstileSiteKey: '', inputLimit: 500, maxOutputTokens: 4096, minuteLimit: 10, dailyLimit: 50, message: 'Offline' }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(config)))
    await expect(loadPublicServiceConfig()).resolves.toEqual(config)
  })

  it('preserves structured server failures and the HTTP status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: { code: 'rate_limit', message: 'Later' } }, { status: 429 })))
    await expect(loadPublicServiceConfig()).rejects.toMatchObject({ code: 'rate_limit', status: 429, message: 'Later' })
  })

  it('reports invalid analysis payloads instead of reading result on null', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not json')))
    await expect(analyzeWithPublicService('Test', DEFAULT_ANALYSIS, 'example')).rejects.toMatchObject({ code: 'invalid_public_response' })
  })
})
