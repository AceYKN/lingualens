export type DiffKind = 'equal' | 'removed' | 'added'

export interface DiffPart {
  kind: DiffKind
  text: string
}

const unitPattern = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}\p{M}]+|\s+|./gu

function units(text: string) {
  return text.match(unitPattern) ?? []
}

function append(parts: DiffPart[], kind: DiffKind, text: string) {
  if (!text) return
  const previous = parts.at(-1)
  if (previous?.kind === kind) previous.text += text
  else parts.push({ kind, text })
}

function contiguousDiff(left: string[], right: string[]) {
  let prefixLength = 0
  while (prefixLength < left.length && prefixLength < right.length && left[prefixLength] === right[prefixLength]) prefixLength += 1

  let suffixLength = 0
  while (
    suffixLength < left.length - prefixLength
    && suffixLength < right.length - prefixLength
    && left[left.length - suffixLength - 1] === right[right.length - suffixLength - 1]
  ) suffixLength += 1

  const parts: DiffPart[] = []
  append(parts, 'equal', left.slice(0, prefixLength).join(''))
  append(parts, 'removed', left.slice(prefixLength, left.length - suffixLength).join(''))
  append(parts, 'added', right.slice(prefixLength, right.length - suffixLength).join(''))
  append(parts, 'equal', left.slice(left.length - suffixLength).join(''))
  return parts
}

export function buildTextDiff(original: string, corrected: string): DiffPart[] {
  const left = units(original)
  const right = units(corrected)
  if (left.length * right.length > 1_000_000 || Math.max(left.length, right.length) > 5_000) {
    return contiguousDiff(left, right)
  }
  const rows = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1))

  for (let leftIndex = left.length - 1; leftIndex >= 0; leftIndex -= 1) {
    for (let rightIndex = right.length - 1; rightIndex >= 0; rightIndex -= 1) {
      rows[leftIndex][rightIndex] = left[leftIndex] === right[rightIndex]
        ? rows[leftIndex + 1][rightIndex + 1] + 1
        : Math.max(rows[leftIndex + 1][rightIndex], rows[leftIndex][rightIndex + 1])
    }
  }

  const parts: DiffPart[] = []
  let leftIndex = 0
  let rightIndex = 0
  while (leftIndex < left.length && rightIndex < right.length) {
    if (left[leftIndex] === right[rightIndex]) {
      append(parts, 'equal', left[leftIndex])
      leftIndex += 1
      rightIndex += 1
    } else if (rows[leftIndex + 1][rightIndex] >= rows[leftIndex][rightIndex + 1]) {
      append(parts, 'removed', left[leftIndex])
      leftIndex += 1
    } else {
      append(parts, 'added', right[rightIndex])
      rightIndex += 1
    }
  }
  while (leftIndex < left.length) {
    append(parts, 'removed', left[leftIndex])
    leftIndex += 1
  }
  while (rightIndex < right.length) {
    append(parts, 'added', right[rightIndex])
    rightIndex += 1
  }
  return parts
}
