import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROVIDER } from '../types/config'
import { openAICompatibleProvider } from './openai-compatible'

function abortableFetch() {
  return vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
  }))
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('OpenAI-compatible request cancellation', () => {
  it('does not start a request after cancellation', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const result = await openAICompatibleProvider.testConnection(DEFAULT_PROVIDER, 'test-key', AbortSignal.abort())
    expect(result).toMatchObject({ ok: false, code: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps cancellation active while reading the response body', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => ({
      ok: true, json: () => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      }),
    }))
    const result = openAICompatibleProvider.testConnection(DEFAULT_PROVIDER, 'test-key')
    await vi.advanceTimersByTimeAsync(DEFAULT_PROVIDER.timeoutMs)
    await expect(result).resolves.toMatchObject({ ok: false, code: 'timeout' })
  })

  it('rejects redirects and keeps provider error bodies out of the UI', async () => {
    const fetchMock = vi.fn(async () => new Response('private message', { status: 500 }))
    vi.stubGlobal('fetch', fetchMock)
    const result = await openAICompatibleProvider.testConnection(DEFAULT_PROVIDER, 'test-key')
    expect(fetchMock).toHaveBeenCalledWith('https://api.openai.com/v1/chat/completions', expect.objectContaining({ redirect: 'error' }))
    expect(result.message).not.toContain('private message')
    expect(result.message).toContain('500')
  })

  it('reports an elapsed timeout as a timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', abortableFetch())
    const outcomePromise = openAICompatibleProvider.testConnection({ ...DEFAULT_PROVIDER, timeoutMs: 1000 }, 'test-key')

    await vi.advanceTimersByTimeAsync(1000)

    await expect(outcomePromise).resolves.toMatchObject({ ok: false, code: 'timeout' })
  })

  it('reports an external abort as a user cancellation', async () => {
    vi.stubGlobal('fetch', abortableFetch())
    const controller = new AbortController()
    const outcomePromise = openAICompatibleProvider.testConnection(DEFAULT_PROVIDER, 'test-key', controller.signal)

    controller.abort()

    await expect(outcomePromise).resolves.toMatchObject({ ok: false, code: 'aborted', message: '请求已取消。' })
  })
})
