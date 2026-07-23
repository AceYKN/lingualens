import { describe, expect, it } from 'vitest'
import { buildTextDiff } from './text-diff'

describe('buildTextDiff', () => {
  it('highlights only the changed English phrase', () => {
    expect(buildTextDiff('I very like it.', 'I like it.')).toEqual([
      { kind: 'equal', text: 'I ' },
      { kind: 'removed', text: 'very ' },
      { kind: 'equal', text: 'like it.' },
    ])
  })

  it('keeps CJK changes local instead of replacing the whole sentence', () => {
    expect(buildTextDiff('私は昨日学校に行きます。', '私は昨日学校に行きました。')).toEqual([
      { kind: 'equal', text: '私は昨日学校に行きま' },
      { kind: 'removed', text: 'す' },
      { kind: 'added', text: 'した' },
      { kind: 'equal', text: '。' },
    ])
  })

  it('handles a fully inserted suffix', () => {
    expect(buildTextDiff('Hello', 'Hello!')).toEqual([
      { kind: 'equal', text: 'Hello' },
      { kind: 'added', text: '!' },
    ])
  })

  it('uses a bounded fallback for very long inputs', () => {
    const prefix = '汉'.repeat(6000)
    expect(buildTextDiff(`${prefix} old ending`, `${prefix} new ending`)).toEqual([
      { kind: 'equal', text: `${prefix} ` },
      { kind: 'removed', text: 'old' },
      { kind: 'added', text: 'new' },
      { kind: 'equal', text: ' ending' },
    ])
  })
})
