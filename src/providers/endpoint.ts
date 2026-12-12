import type { ProviderConfig } from '../types/config'
import { ProviderError } from './errors'

export function providerEndpoint({ baseUrl, path }: Pick<ProviderConfig, 'baseUrl' | 'path'>) {
  let base: URL
  try {
    base = new URL(baseUrl)
  } catch {
    throw new ProviderError('API Base URL 格式不正确。', 'validation')
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (base.protocol !== 'https:' && !(local && base.protocol === 'http:')) {
    throw new ProviderError('仅本地接口可使用 HTTP，其他接口请使用 HTTPS。', 'validation')
  }
  if (base.username || base.password || base.search || base.hash || path.includes('#')) {
    throw new ProviderError('请检查接口地址。查询参数应填写在请求路径中。', 'validation')
  }
  const endpoint = new URL(base.origin + base.pathname.replace(/\/$/, '') + '/' + path.replace(/^\//, ''))
  // URLSearchParams decodes names and iterates duplicate parameters too.
  for (const name of endpoint.searchParams.keys()) {
    const normalized = name.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (/^(?:(?:x|subscription|api|xapi|ocpapimsubscription)?key|.*token|.*secret|authorization|password|sig|signature|credential)$/.test(normalized)) {
      throw new ProviderError('请求路径不能包含密钥或令牌，请使用单独的 API Key 输入框。', 'validation')
    }
  }
  return endpoint
}

export function providerId(config: ProviderConfig) {
  try {
    const origin = providerEndpoint(config).origin
    if (origin === 'https://api.openai.com') return 'openai'
    if (origin === 'https://api.deepseek.com') return 'deepseek'
  } catch { /* Allow partial input in the custom URL field. */ }
  return 'custom'
}
