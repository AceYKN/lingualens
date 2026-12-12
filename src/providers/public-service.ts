import { z } from 'zod'
import { parseAnalysisResult, parseComparisonResult, parseCorrectionResult } from '../analysis/schemas'
import type { PublicAnalysisOptions, PublicAnalysisResponse, PublicServiceConfig, PublicTaskOptions } from '../public-service/types'
import { ProviderError, friendlyError } from './errors'

export function toPublicAnalysisOptions(analysis: PublicAnalysisOptions): PublicAnalysisOptions {
  const {
    sourceLanguage,
    explanationLanguage,
    translationLanguage,
    preset,
    detail,
    learnerLevel,
    terminology,
    modules,
    moduleDepths,
    exampleCount,
  } = analysis

  return {
    sourceLanguage,
    explanationLanguage,
    translationLanguage,
    preset,
    detail,
    learnerLevel,
    terminology,
    modules: { ...modules },
    moduleDepths: { ...moduleDepths },
    exampleCount,
  }
}

const limit = z.number().int().positive()
const count = z.number().int().nonnegative()
const serviceConfig = z.object({
  available: z.boolean(), model: z.string(), turnstileSiteKey: z.string(),
  inputLimit: limit, maxOutputTokens: limit, minuteLimit: limit, dailyLimit: limit,
  message: z.string().optional(),
}).refine((value) => !value.available || Boolean(value.turnstileSiteKey.trim()))
const analysisEnvelope = z.object({
  result: z.record(z.string(), z.unknown()),
  quota: z.object({ minuteRemaining: count, dailyRemaining: count }),
  usage: z.object({ promptTokens: count, completionTokens: count, totalTokens: count }).optional(),
})
const serviceError = z.object({ error: z.object({ message: z.string().optional(), code: z.string().optional() }) })

async function jsonOrThrow<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const data: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = serviceError.safeParse(data).data?.error
    throw new ProviderError(error?.message ?? `公共服务暂时不可用 (${response.status})。`, error?.code ?? 'public_service_error', response.status)
  }
  // Static hosts can return the app's HTML shell with status 200 for a missing API.
  const parsed = schema.safeParse(data)
  if (!parsed.success) throw new ProviderError('公共服务返回的数据格式不正确，请稍后重试或使用自备 Key。', 'invalid_public_response', response.status)
  return parsed.data
}

export async function loadPublicServiceConfig(signal?: AbortSignal): Promise<PublicServiceConfig> {
  const response = await fetch('/api/config', { signal, headers: { Accept: 'application/json' } })
  return jsonOrThrow(response, serviceConfig)
}

export async function analyzeWithPublicService(
  text: string,
  analysis: PublicAnalysisOptions,
  turnstileToken: string,
  task: PublicTaskOptions = { mode: 'analyze' },
  signal?: AbortSignal,
): Promise<PublicAnalysisResponse> {
  try {
    const response = await fetch('/api/analyze', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        text, analysis: toPublicAnalysisOptions(analysis), turnstileToken, mode: task.mode,
        comparisonText: task.mode === 'compare' ? task.comparisonText : undefined,
      }),
    })
    const data = await jsonOrThrow(response, analysisEnvelope)
    const raw = JSON.stringify(data.result)
    const result = task.mode === 'correct' ? parseCorrectionResult(raw, text)
      : task.mode === 'compare' ? parseComparisonResult(raw, text, task.comparisonText ?? '')
        : parseAnalysisResult(raw, text)
    return { ...data, result }
  } catch (error) {
    throw friendlyError(error)
  }
}
