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
      <div className="summary-top"><span className="language-pill">句子纠错</span>{usage && <span className="usage-pill">实际 · {usage.totalTokens.toLocaleString()} tokens</span>}</div>
      <div className="correction-title">{result.isCorrect ? <CircleCheck size={26} /> : <CircleAlert size={26} />}<h2>{result.issues.length ? `建议修改 ${result.issues.length} 处` : result.isCorrect ? '未发现明显错误' : '检查结果'}</h2></div>
    </div>

    <div className="task-toolbar"><h3>{changed ? '修改对照' : '原句'}</h3><CopyButton value={result.corrected} /></div>
    {changed ? <div className="diff-board">
      <DiffLine kind="removed" text={result.original} parts={diffParts} />
      <div className="diff-arrow"><ArrowDown size={18} />修改为</div>
      <DiffLine kind="added" text={result.corrected} parts={diffParts} />
    </div> : <p className="source-display" dir="auto">{result.original}</p>}
    {result.naturalVersion?.trim() && result.naturalVersion.trim() !== result.corrected.trim() && <div className="natural-version"><span>另一种说法</span><p>{result.naturalVersion}</p><CopyButton value={result.naturalVersion} /></div>}

    {result.issues.length > 0 && <>
      <div className="task-toolbar issue-heading"><h3>修改说明</h3></div>
      <div className="issue-list">{result.issues.map((issue, index) => <article key={`${issue.category}-${issue.original}-${index}`}>
        <header><span className={`issue-category ${issue.category}`}>{categoryLabels[issue.category]}</span>{issue.range && <small>位置 {issue.range[0] + 1}–{issue.range[1]}</small>}</header>
        <div className="issue-change"><code>{issue.original || '—'}</code>{issue.replacement && <><ArrowDown size={15} /><code>{issue.replacement}</code></>}</div>
        <p>{issue.explanation}</p>
      </article>)}</div>
    </>}
  </section>
}

export function ComparisonResultView({ result, usage }: { result: ComparisonResult; usage?: TokenUsage }) {
  return <section className="task-results" aria-live="polite">
    <div className="comparison-summary"><div className="summary-top"><span className="language-pill">表达对比</span>{usage && <span className="usage-pill">实际 · {usage.totalTokens.toLocaleString()} tokens</span>}</div><div className="correction-title"><GitCompare size={26} /><h2>{result.verdict || '对比结果'}</h2></div></div>
    <div className="comparison-expressions"><div><span>表达 A</span><p>{result.original}</p><CopyButton value={result.original} /></div><div><span>表达 B</span><p>{result.comparison}</p><CopyButton value={result.comparison} /></div></div>
    {result.differences.length > 0 && <div className="task-toolbar issue-heading"><h3>用法差异</h3></div>}
    <div className="issue-list comparison-list">{result.differences.map((item, index) => <article key={`${item.aspect}-${index}`}><header><span className="issue-category register">{item.aspect}</span></header><div className="comparison-row"><div><small>A</small><p>{item.original}</p></div><div><small>B</small><p>{item.comparison}</p></div></div><p>{item.explanation}</p></article>)}</div>
  </section>
}
