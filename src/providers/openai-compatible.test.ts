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
