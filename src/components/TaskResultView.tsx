import { ArrowDown, Check, CircleAlert, CircleCheck, Copy, GitCompare } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ComparisonResult, CorrectionResult, CorrectionCategory, TokenUsage } from '../types/analysis'
import { buildTextDiff, type DiffPart } from '../utils/text-diff'

const categoryLabels: Record<CorrectionCategory, string> = {
  grammar: '语法', 'word-choice': '用词', spelling: '拼写', register: '语域',
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1500) }
  return <button className="secondary-button small" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? '已复制' : '复制'}</button>
}

function DiffLine({ kind, text, parts }: { kind: 'removed' | 'added'; text: string; parts: DiffPart[] }) {
  const visibleKinds = kind === 'removed' ? new Set(['equal', 'removed']) : new Set(['equal', 'added'])
  return <div className={`diff-line ${kind}`} aria-label={`${kind === 'removed' ? '原句' : '修改后'}：${text}`}><span aria-hidden="true">{kind === 'removed' ? '−' : '+'}</span><code aria-hidden="true">{parts.filter((part) => visibleKinds.has(part.kind)).map((part, index) => <span className={part.kind === kind ? 'diff-change' : undefined} key={`${part.kind}-${index}`}>{part.text}</span>)}</code></div>
}

export function CorrectionResultView({ result, usage }: { result: CorrectionResult; usage?: TokenUsage }) {
  const changed = result.corrected.trim() !== result.original.trim()
  const diffParts = useMemo(() => buildTextDiff(result.original, result.corrected), [result.original, result.corrected])
  return <section className="task-results" aria-live="polite">
    <div className={`correction-summary ${result.isCorrect ? 'correct' : ''}`}>
      <div className="summary-top"><span className="language-pill">纠错</span></div>
      <div className="correction-title">{result.isCorrect ? <CircleCheck size={26} /> : <CircleAlert size={26} />}<div><h2>{result.isCorrect ? '未发现需要修改的错误' : `${result.issues.length} 处修改`}</h2></div></div>
    </div>

    <div className="task-toolbar"><div><h3>修改后</h3></div><CopyButton value={result.corrected} /></div>
    <div className="diff-board">
      <DiffLine kind="removed" text={result.original} parts={diffParts} />
      {changed && <div className="diff-arrow"><ArrowDown size={18} />修改为</div>}
      <DiffLine kind="added" text={result.corrected} parts={diffParts} />
    </div>
    {result.naturalVersion && result.naturalVersion.trim() !== result.corrected.trim() && <div className="natural-version"><span>更自然的说法</span><p>{result.naturalVersion}</p><CopyButton value={result.naturalVersion} /></div>}

    <div className="task-toolbar issue-heading"><div><h3>说明</h3></div></div>
    {result.issues.length ? <div className="issue-list">{result.issues.map((issue, index) => <article key={`${issue.category}-${issue.original}-${index}`}>
      <header><span className={`issue-category ${issue.category}`}>{categoryLabels[issue.category]}</span>{issue.range && <small>位置 {issue.range[0] + 1}–{issue.range[1]}</small>}</header>
      <div className="issue-change"><code>{issue.original || '—'}</code>{issue.replacement && <><ArrowDown size={15} /><code>{issue.replacement}</code></>}</div>
      <p>{issue.explanation}</p>
    </article>)}</div> : <div className="no-issues"><CircleCheck size={19} />语法、拼写、用词和语域未见明显问题。</div>}
    {usage && <details className="result-meta-details"><summary>结果详情</summary><div><span>用量：{usage.totalTokens.toLocaleString()} tokens</span></div></details>}
    <p className="task-accuracy-note">模型输出可能有误，重要内容请核对。</p>
  </section>
}

export function ComparisonResultView({ result, usage }: { result: ComparisonResult; usage?: TokenUsage }) {
  return <section className="task-results" aria-live="polite">
    <div className="comparison-summary"><div className="summary-top"><span className="language-pill">对比</span></div><div className="correction-title"><GitCompare size={26} /><div><h2>{result.verdict || '未发现明显差异'}</h2></div></div></div>
    <div className="comparison-expressions"><div><span>表达 A</span><p>{result.original}</p><CopyButton value={result.original} /></div><div><span>表达 B</span><p>{result.comparison}</p><CopyButton value={result.comparison} /></div></div>
    <div className="task-toolbar issue-heading"><div><h3>差异</h3></div></div>
    <div className="issue-list comparison-list">{result.differences.map((item, index) => <article key={`${item.aspect}-${index}`}><header><span className="issue-category register">{item.aspect}</span></header><div className="comparison-row"><div><small>A</small><p>{item.original}</p></div><div><small>B</small><p>{item.comparison}</p></div></div><p>{item.explanation}</p></article>)}</div>
    {usage && <details className="result-meta-details"><summary>结果详情</summary><div><span>用量：{usage.totalTokens.toLocaleString()} tokens</span></div></details>}
    <p className="task-accuracy-note">模型输出可能有误，重要内容请核对。</p>
  </section>
}
