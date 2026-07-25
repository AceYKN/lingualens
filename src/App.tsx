import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Check, CircleStop, Download, ExternalLink, FileUp, Languages, LoaderCircle, LockKeyhole, Menu, Settings2, SlidersHorizontal, X } from 'lucide-react'
import { isComparisonResult, isCorrectionResult, type Segment, type TaskMode, type TaskResult, type TestResult, type TokenUsage } from './types/analysis'
import type { AnalysisConfig, AppConfig, PresetId, ProviderConfig } from './types/config'
import { PRESETS, applyPreset } from './analysis/presets'
import { EXPLANATION_LANGUAGES, LANGUAGES, detectLanguageLocally, isRtlLanguage } from './analysis/languages'
import { buildPrompt } from './analysis/prompt-builder'
import { openAICompatibleProvider } from './providers/openai-compatible'
import { friendlyError } from './providers/errors'
import { clearAllData, defaultAppConfig, loadConnectionMode, loadSavedApiKey, loadSettings, loadTaskMode, parseImportedConfig, saveApiKey, saveConnectionMode, saveSettings, saveTaskMode } from './storage/settings-storage'
import { exportConfig } from './utils/export'
import { ProviderDrawer } from './components/ProviderDrawer'
import { AdvancedSettings } from './components/AdvancedSettings'
import { SourceHighlight } from './components/SourceHighlight'
import { ResultView } from './components/ResultView'
import { compactTokens, estimateAnalysisTokens } from './utils/token-estimate'
import { analyzeWithPublicService, loadPublicServiceConfig } from './providers/public-service'
import type { ConnectionMode, PublicQuota, PublicServiceConfig } from './public-service/types'
import { PUBLIC_INPUT_LIMIT } from './public-service/types'
import { TurnstileWidget } from './components/TurnstileWidget'
import { PrivacyDrawer } from './components/PrivacyDrawer'
import { ComparisonResultView, CorrectionResultView } from './components/TaskResultView'
import './index.css'

const samples = [
  { label: '日语', text: '忙しいのに、彼は時間を作って来てくれた。' },
  { label: '英语', text: 'Had I known about the delay, I would have taken a different route.' },
  { label: '西语', text: 'Aunque hubiera tenido más tiempo, no habría cambiado de opinión.' },
]

const correctionSamples = [
  { label: '英语纠错', text: 'I very like it.' },
  { label: '日语纠错', text: '私は昨日学校に行きます。' },
]

const comparisonSamples = [
  { label: '英语语气', text: 'Could you open the window?', comparisonText: 'Open the window, please.' },
  { label: '日语礼貌度', text: 'ちょっと待って。', comparisonText: '少々お待ちください。' },
  { label: '中文语感', text: '我差点迟到了。', comparisonText: '我几乎迟到了。' },
]

function validProvider(config: ProviderConfig, apiKey: string) {
  if (!apiKey.trim()) return '请先在模型设置中输入 API Key。'
  if (!config.model.trim()) return '请填写模型名称。'
  try {
    const url = new URL(config.baseUrl)
    const local = ['localhost', '127.0.0.1'].includes(url.hostname)
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return '出于安全考虑，只允许 HTTPS 接口；本地开发可使用 localhost。'
  } catch { return 'API Base URL 格式不正确。' }
  return null
}

function App() {
  const [appConfig, setAppConfig] = useState<AppConfig>(() => loadSettings())
  const [apiKey, setApiKey] = useState(() => loadSavedApiKey())
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() => loadConnectionMode())
  const [publicConfig, setPublicConfig] = useState<PublicServiceConfig | null>(null)
  const [publicQuota, setPublicQuota] = useState<PublicQuota | null>(null)
  const [turnstileToken, setTurnstileToken] = useState('')
  const [turnstileResetKey, setTurnstileResetKey] = useState(0)
  const [text, setText] = useState('')
  const [comparisonText, setComparisonText] = useState('')
  const [taskMode, setTaskMode] = useState<TaskMode>(() => loadTaskMode())
  const [result, setResult] = useState<TaskResult | null>(null)
  const [resultModules, setResultModules] = useState<Record<string, boolean> | null>(null)
  const [lastUsage, setLastUsage] = useState<TokenUsage | undefined>()
  const [activeSegment, setActiveSegment] = useState<Segment | null>(null)
  const [providerOpen, setProviderOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [privacyDetailsOpen, setPrivacyDetailsOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const importRef = useRef<HTMLInputElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null)
  const requestController = useRef<AbortController | null>(null)
  const analysis = appConfig.analysis
  const provider = appConfig.provider
  const detectedLanguage = useMemo(() => detectLanguageLocally(text), [text])
  const detectedComparisonLanguage = useMemo(() => detectLanguageLocally(comparisonText), [comparisonText])
  const direction = isRtlLanguage(analysis.sourceLanguage === 'auto' ? detectedLanguage : analysis.sourceLanguage) ? 'rtl' : 'ltr'
  const comparisonDirection = isRtlLanguage(analysis.sourceLanguage === 'auto' ? detectedComparisonLanguage : analysis.sourceLanguage) ? 'rtl' : 'ltr'
  const publicMode = connectionMode === 'public'
  const inputLimit = publicMode ? (publicConfig?.inputLimit ?? PUBLIC_INPUT_LIMIT) : analysis.maxInputLength
  const outputLimit = publicMode ? (publicConfig?.maxOutputTokens ?? 16000) : provider.maxTokens
  const effectiveAnalysis = useMemo(() => analysis.sourceLanguage === 'auto' ? { ...analysis, sourceLanguage: detectedLanguage === 'auto' ? 'auto' : detectedLanguage } : analysis, [analysis, detectedLanguage])
  const tokenEstimate = useMemo(
    () => estimateAnalysisTokens(text.trim(), effectiveAnalysis, outputLimit, taskMode, comparisonText.trim()),
    [text, effectiveAnalysis, outputLimit, taskMode, comparisonText],
  )
  const publicServiceStatus = !publicConfig
    ? '检查中'
    : publicConfig.available
      ? '公共服务可用'
      : '公共服务不可用'

  useEffect(() => {
    const controller = new AbortController()
    loadPublicServiceConfig(controller.signal).then(setPublicConfig).catch(() => setPublicConfig({
      available: false, model: 'deepseek-v4-flash', turnstileSiteKey: '', inputLimit: PUBLIC_INPUT_LIMIT,
      maxOutputTokens: 16000, minuteLimit: 10, dailyLimit: 50, message: '无法连接公共服务接口，请使用自备 Key 模式。',
    }))
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (provider.rememberKey) saveApiKey(apiKey)
    else saveApiKey('')
  }, [apiKey, provider.rememberKey])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (!loading) return
    const startedAt = performance.now()
    const timer = window.setInterval(() => setElapsedSeconds(Math.floor((performance.now() - startedAt) / 1000)), 250)
    return () => window.clearInterval(timer)
  }, [loading])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setMobileMenuOpen(false)
      window.requestAnimationFrame(() => mobileMenuButtonRef.current?.focus())
    }
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (mobileMenuRef.current?.contains(event.target as Node)) return
      setMobileMenuOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => {
      document.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOnOutsideClick)
    }
  }, [mobileMenuOpen])

  const updateProvider = (providerConfig: ProviderConfig) => setAppConfig((current) => {
    const next = { ...current, provider: providerConfig }
    saveSettings(next)
    return next
  })
  const updateAnalysis = (analysisConfig: AnalysisConfig) => setAppConfig((current) => {
    const next = { ...current, analysis: analysisConfig }
    saveSettings(next)
    return next
  })
  const changeConnectionMode = (mode: ConnectionMode) => {
    setConnectionMode(mode); saveConnectionMode(mode); setError(''); setTurnstileToken(''); setTurnstileResetKey((value) => value + 1)
  }
  const handleTurnstileToken = useCallback((token: string) => setTurnstileToken(token), [])
  const handleTurnstileError = useCallback((message: string) => setError(message), [])

  const testConnection = async () => {
    const invalid = validProvider(provider, apiKey)
    if (invalid) { setTestResult({ ok: false, message: invalid, code: 'validation' }); return }
    setTesting(true); setTestResult(null)
    const controller = new AbortController()
    const outcome = await openAICompatibleProvider.testConnection(provider, apiKey, controller.signal)
    setTestResult(outcome); setTesting(false)
  }

  const analyze = async () => {
    if (loading) return
    const trimmed = text.trim()
    if (!trimmed) { setError(taskMode === 'correct' ? '请输入需要检查的句子。' : '请输入需要分析的句子或短文本。'); return }
    if (trimmed.length > inputLimit) { setError(`文本超过 ${inputLimit.toLocaleString()} 字符限制，请缩短后重试。`); return }
    const trimmedComparison = comparisonText.trim()
    if (taskMode === 'compare' && !trimmedComparison) { setError('请填写要比较的另一种表达。'); return }
    if (taskMode === 'compare' && trimmedComparison.length > inputLimit) { setError(`比较表达超过 ${inputLimit.toLocaleString()} 字符限制，请缩短后重试。`); return }
    if (publicMode) {
      if (!publicConfig?.available) { setError(publicConfig?.message ?? '公共服务尚未就绪。'); setProviderOpen(true); return }
      if (!turnstileToken) { setError('请先完成按钮上方的安全验证。'); return }
    } else {
      const invalid = validProvider(provider, apiKey)
      if (invalid) { setError(invalid); setProviderOpen(true); return }
    }
    setError(''); setResult(null); setResultModules(null); setLastUsage(undefined); setActiveSegment(null); setElapsedSeconds(0); setLoading(true)
    const controller = new AbortController(); requestController.current = controller
    try {
      if (publicMode) {
        const response = await analyzeWithPublicService(trimmed, effectiveAnalysis, turnstileToken, { mode: taskMode, comparisonText: trimmedComparison || undefined }, controller.signal)
        setResult(response.result); setResultModules(taskMode === 'analyze' ? { ...effectiveAnalysis.modules } : null); setLastUsage(response.usage); setPublicQuota(response.quota)
      } else {
        const response = await openAICompatibleProvider.analyze({ text: trimmed, prompt: buildPrompt(trimmed, effectiveAnalysis, taskMode), mode: taskMode, comparisonText: trimmedComparison || undefined }, provider, apiKey, controller.signal)
        setResult(response.result); setResultModules(taskMode === 'analyze' ? { ...effectiveAnalysis.modules } : null); setLastUsage(response.usage)
      }
    } catch (caught) {
      const parsed = friendlyError(caught)
      if (parsed.code === 'aborted') setNotice('请求已取消')
      else setError(parsed.message)
    }
    finally {
      if (publicMode) { setTurnstileToken(''); setTurnstileResetKey((value) => value + 1) }
      setLoading(false); requestController.current = null
    }
  }

  const clearEverything = () => {
    if (!window.confirm('确定清除 API Key、已保存配置及当前页面数据吗？')) return
    clearAllData(); setAppConfig(defaultAppConfig()); setApiKey(''); setConnectionMode('public'); setText(''); setComparisonText(''); setTaskMode('analyze'); setResult(null); setResultModules(null); setLastUsage(undefined); setTestResult(null); setProviderOpen(false); setNotice('本地应用数据已清除')
  }

  const handleImport = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => { try { const imported = parseImportedConfig(String(reader.result)); setAppConfig(imported); setNotice('配置已导入（不含 API Key）') } catch { setError('配置文件结构无效，已拒绝导入。') } }
    reader.readAsText(file)
  }

  const selectPreset = (preset: PresetId) => updateAnalysis(applyPreset(analysis, preset))
  const changeTaskMode = (mode: TaskMode) => {
    setTaskMode(mode); saveTaskMode(mode); setResult(null); setResultModules(null); setLastUsage(undefined); setActiveSegment(null); setError('')
  }
  const sourceLabel = LANGUAGES.find(([code]) => code === detectedLanguage)?.[1] ?? '未知'
  const errorAction = error.includes('安全验证')
    ? { label: '前往验证', onClick: () => document.querySelector('.verification-flow')?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }
    : error.includes('比较')
      ? { label: '编辑表达 B', onClick: () => document.querySelector<HTMLTextAreaElement>('.comparison-input')?.focus() }
      : error.includes('请输入')
        ? { label: '输入文本', onClick: () => document.querySelector<HTMLTextAreaElement>('.sentence-input')?.focus() }
    : error.includes('超过')
      ? { label: '缩短文本', onClick: () => document.querySelector<HTMLTextAreaElement>('.sentence-input')?.focus() }
      : publicMode
        ? { label: '更换服务', onClick: () => setProviderOpen(true) }
        : { label: '检查模型设置', onClick: () => setProviderOpen(true) }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#top" aria-label="语镜首页"><span className="brand-mark"><Languages size={22} /></span><span><strong>语镜</strong><small>LINGUALENS</small></span></a>
      <nav className="top-actions" aria-label="应用操作">
        <details className="config-menu mobile-hide">
          <summary className="nav-button"><Settings2 size={16} />配置</summary>
          <div className="config-menu-panel">
            <button onClick={() => exportConfig(appConfig)}><Download size={16} />导出配置</button>
            <button onClick={() => importRef.current?.click()}><FileUp size={16} />导入配置</button>
          </div>
        </details>
        <button className={`model-button ${(publicMode && publicConfig?.available) || (!publicMode && apiKey) ? 'connected' : ''}`} onClick={() => setProviderOpen(true)}><span className="status-dot" />{publicMode ? '公共服务' : apiKey ? provider.model : '配置模型'}<Settings2 size={16} /></button>
        <div className="mobile-menu-wrap mobile-only" ref={mobileMenuRef}>
          <button ref={mobileMenuButtonRef} className="icon-button" onClick={() => setMobileMenuOpen((open) => !open)} aria-label={mobileMenuOpen ? '关闭应用菜单' : '打开应用菜单'} aria-expanded={mobileMenuOpen} aria-controls="mobile-app-menu"><Menu size={20} /></button>
          {mobileMenuOpen && <div className="mobile-menu-panel" id="mobile-app-menu" role="menu">
            <section><span>模型连接</span><button role="menuitem" onClick={() => { setProviderOpen(true); setMobileMenuOpen(false) }}><Settings2 size={16} />服务与模型</button></section>
            <section><span>配置</span><button role="menuitem" onClick={() => { exportConfig(appConfig); setMobileMenuOpen(false) }}><Download size={16} />导出配置</button><button role="menuitem" onClick={() => { importRef.current?.click(); setMobileMenuOpen(false) }}><FileUp size={16} />导入配置</button></section>
          </div>}
        </div>
        <input ref={importRef} type="file" accept="application/json,.json" hidden onChange={(e) => handleImport(e.target.files?.[0])} />
      </nav>
    </header>

    <main id="top">
      <section className="intro-bar compact"><h1>句子分析</h1></section>

      <section className="workspace-grid compact-workspace">
        <div className="composer-card">
          <div className="composer-heading"><h2>{taskMode === 'analyze' ? '输入文本' : taskMode === 'correct' ? '输入待检查文本' : '输入两种表达'}</h2><span className="char-count">{taskMode === 'compare' ? `A ${text.length.toLocaleString()} · B ${comparisonText.length.toLocaleString()} / ${inputLimit.toLocaleString()}` : `${text.length.toLocaleString()} / ${inputLimit.toLocaleString()}`}</span></div>
          <div className="task-mode-tabs" role="tablist" aria-label="任务模式"><button className={taskMode === 'analyze' ? 'active' : ''} onClick={() => changeTaskMode('analyze')} role="tab" aria-selected={taskMode === 'analyze'}>分析</button><button className={taskMode === 'correct' ? 'active' : ''} onClick={() => changeTaskMode('correct')} role="tab" aria-selected={taskMode === 'correct'}>纠错</button><button className={taskMode === 'compare' ? 'active' : ''} onClick={() => changeTaskMode('compare')} role="tab" aria-selected={taskMode === 'compare'}>对比</button></div>
          <textarea className="sentence-input" dir={direction} value={text} onChange={(e) => { setText(e.target.value); setError(''); setResult(null); setResultModules(null); setLastUsage(undefined); setActiveSegment(null) }} onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); void analyze() } }} maxLength={inputLimit + 1000} placeholder={taskMode === 'correct' ? '输入文本…' : taskMode === 'compare' ? '表达 A…' : '粘贴或输入文本…'} aria-label={taskMode === 'compare' ? '表达 A' : '待处理文本'} />
          {taskMode === 'compare' && <textarea className="sentence-input comparison-input" dir={comparisonDirection} value={comparisonText} onChange={(e) => { setComparisonText(e.target.value); setError(''); setResult(null); setResultModules(null); setLastUsage(undefined) }} onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); void analyze() } }} maxLength={inputLimit + 1000} placeholder="表达 B…" aria-label="表达 B" />}

          <details className="sample-menu"><summary>示例</summary><div className="sample-row">{(taskMode === 'correct' ? correctionSamples : taskMode === 'compare' ? comparisonSamples : samples).map((sample) => <button key={sample.label} onClick={() => { setText(sample.text); setComparisonText('comparisonText' in sample && typeof sample.comparisonText === 'string' ? sample.comparisonText : ''); setResult(null); setResultModules(null); setLastUsage(undefined); setActiveSegment(null) }}>{sample.label}</button>)}</div></details>

          <div className="composer-options">
            <label><span>原文</span><select value={analysis.sourceLanguage} onChange={(e) => updateAnalysis({ ...analysis, sourceLanguage: e.target.value })}>{LANGUAGES.map(([code, label]) => <option value={code} key={code}>{label}</option>)}</select></label>
            <label><span>输出</span><select value={analysis.explanationLanguage} onChange={(e) => updateAnalysis({ ...analysis, explanationLanguage: e.target.value, translationLanguage: e.target.value })}>{EXPLANATION_LANGUAGES.map(([code, label]) => <option value={code} key={code}>{label}</option>)}</select></label>
            {taskMode === 'analyze' && <label><span>范围</span><select value={analysis.preset} onChange={(e) => { const preset = e.target.value as PresetId; if (preset === 'custom') setAdvancedOpen(true); else selectPreset(preset) }}><option value="quick">{PRESETS.quick.label}</option><option value="standard">{PRESETS.standard.label}</option><option value="deep">{PRESETS.deep.label}</option>{analysis.preset === 'custom' && <option value="custom">自定义</option>}</select></label>}
            {taskMode === 'analyze' && <button className="options-button" onClick={() => setAdvancedOpen(true)}><SlidersHorizontal size={16} />调整</button>}
          </div>
          {analysis.sourceLanguage === 'auto' && text && <p className="detection">识别为 {sourceLabel}</p>}

          <div className="request-bar">
            <button className={`connection-status ${(publicMode && publicConfig?.available) || (!publicMode && apiKey) ? 'connected' : ''}`} onClick={() => setProviderOpen(true)}><span className="status-dot" />{publicMode ? publicServiceStatus : apiKey ? provider.model : '配置模型'}</button>
            {text.trim() && <details className="request-details"><summary>请求详情</summary><div className="token-estimate"><div><span>Token 预估</span><strong>≈ {compactTokens(tokenEstimate.totalLow)}–{compactTokens(tokenEstimate.totalHigh)}</strong></div><p><span>输入约 {compactTokens(tokenEstimate.input)}</span><i /><span>输出约 {compactTokens(tokenEstimate.outputLow)}–{compactTokens(tokenEstimate.outputHigh)}</span></p></div></details>}
          </div>

          {publicMode && publicConfig?.available && <div className={`verification-flow compact-verification ${turnstileToken ? 'verified' : ''}`}><div><strong>{turnstileToken ? '验证完成' : '安全验证'}</strong><small>{turnstileToken ? '可以提交' : '免费服务需要验证'}</small></div><TurnstileWidget siteKey={publicConfig.turnstileSiteKey} resetKey={turnstileResetKey} onToken={handleTurnstileToken} onError={handleTurnstileError} /></div>}
          {error && <div className="error-banner compact" role="alert"><AlertTriangle size={18} /><div><strong>{error}</strong></div><button onClick={errorAction.onClick}>{errorAction.label}</button><button className="error-close" onClick={() => setError('')} aria-label="关闭提示"><X size={16} /></button></div>}

          <div className="submit-row">
            <p className="cost-note"><LockKeyhole size={13} />{publicMode ? `每分钟 ${publicConfig?.minuteLimit ?? 10} 次 · 每天 ${publicConfig?.dailyLimit ?? 50} 次` : '用量取决于文本长度和输出范围'}</p>
            {loading ? <button className="analyze-button stop" onClick={() => requestController.current?.abort()}><CircleStop size={18} />取消</button> : <button className="analyze-button" onClick={() => void analyze()}>{taskMode === 'correct' ? '检查' : taskMode === 'compare' ? '对比' : '分析'}<kbd>⌘↵</kbd></button>}
          </div>
        </div>
      </section>

      {loading && <section className="loading-state result-skeleton" aria-live="polite"><div className="loading-state-head"><div className="analysis-loader"><LoaderCircle className="spin" size={28} /></div><div className="loading-copy"><h3>{taskMode === 'correct' ? '检查中' : taskMode === 'compare' ? '对比中' : '分析中'}</h3><p>{publicMode ? '公共服务' : provider.baseUrl.replace(/^https?:\/\//, '').split('/')[0]}</p></div><time className="elapsed-time" aria-label={`已等待 ${elapsedSeconds} 秒`}>{elapsedSeconds}s</time></div><div className="skeleton-copy"><i /><i /><i /></div></section>}

      {taskMode === 'analyze' && result && <section className="source-panel"><div className="source-panel-label"><span>原文</span>{activeSegment && <small>正在定位：{activeSegment.text}</small>}</div><SourceHighlight text={text} active={activeSegment} direction={direction} /></section>}
      {result && isCorrectionResult(result) && <CorrectionResultView result={result} usage={lastUsage} />}
      {result && isComparisonResult(result) && <ComparisonResultView result={result} usage={lastUsage} />}
      {result && !isCorrectionResult(result) && !isComparisonResult(result) && <ResultView result={result} enabled={resultModules ?? analysis.modules} usage={lastUsage} onSegmentHover={setActiveSegment} />}

    </main>

    <footer>
      <nav className="footer-links" aria-label="页脚链接"><button onClick={() => setPrivacyDetailsOpen(true)}>隐私与安全</button><a href="https://github.com/AceYKN/lingualens" target="_blank" rel="noreferrer"><ExternalLink size={13} />GitHub</a></nav>
      <span>LinguaLens · Open source</span>
    </footer>
    {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
    <ProviderDrawer open={providerOpen} mode={connectionMode} publicConfig={publicConfig} publicQuota={publicQuota} config={provider} apiKey={apiKey} testing={testing} testResult={testResult} onClose={() => setProviderOpen(false)} onModeChange={changeConnectionMode} onConfigChange={updateProvider} onApiKeyChange={setApiKey} onTest={testConnection} onClearKey={() => { setApiKey(''); saveApiKey(''); setTestResult(null); setNotice('API Key 已清除') }} onClearAll={clearEverything} />
    <AdvancedSettings open={advancedOpen} publicMode={publicMode} config={analysis} onClose={() => setAdvancedOpen(false)} onApply={(next) => { updateAnalysis(next); setAdvancedOpen(false); setNotice('输出设置已应用') }} />
    <PrivacyDrawer open={privacyDetailsOpen} mode={connectionMode} onClose={() => setPrivacyDetailsOpen(false)} />
  </div>
}

export default App
