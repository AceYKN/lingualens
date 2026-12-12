import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ComparisonResultView, CorrectionResultView } from './TaskResultView'

describe('task results', () => {
  it('shows an unchanged sentence once without suggesting a missing edit', () => {
    const sentence = { original: 'I like it.', corrected: 'I like it.', isCorrect: true, issues: [] }
    const html = renderToStaticMarkup(<CorrectionResultView result={sentence} />)
    expect(html.match(/I like it\./g)).toHaveLength(1)
    expect(html).not.toMatch(/修改对照|修改说明|另一种说法/)
    const alternative = renderToStaticMarkup(<CorrectionResultView result={{ ...sentence, naturalVersion: 'I’m into it.' }} />)
    expect(alternative).toContain('I’m into it.')
    expect(alternative).not.toContain('修改对照')
  })

  it('keeps the diff and explanation for a correction', () => {
    const html = renderToStaticMarkup(<CorrectionResultView result={{
      original: 'She walk.', corrected: 'She walks.', isCorrect: false,
      issues: [{ category: 'grammar', original: 'walk', replacement: 'walks', explanation: '主语是第三人称单数。' }],
    }} />)
    expect(html).toContain('修改对照')
    expect(html).toContain('主语是第三人称单数。')
  })

  it('omits an empty comparison section', () => {
    const html = renderToStaticMarkup(<ComparisonResultView result={{
      original: 'Hello.', comparison: 'Hello.', verdict: '两句相同。', differences: [],
    }} />)
    expect(html).toContain('两句相同。')
    expect(html).not.toContain('用法差异')
  })
})
