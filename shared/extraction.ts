export type Evidence = {
  materialId: string
  title: string
  revision: number
  speaker: string | null
  quote: string
}
export type Pitch = { title: string; angle: string; quote: string; check: string }

function turns(notes: string) {
  return notes.split(/\r?\n/).flatMap((line) => {
    const match = line.trim().match(/^(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s+)?([^：:\n]{1,48})[：:]\s*(.+)$/u)
    if (!match || !match[1].trim() || /^(?:https?|\d+)$/i.test(match[1].trim()) || !match[2].trim())
      return []
    return [{ name: match[1].trim(), text: match[2].trim() }]
  })
}

export function speakers(notes: string) {
  return [...new Set(turns(notes).map((row) => row.name))]
}

export function ownLines(notes: string, speaker: string | null) {
  return speaker === null
    ? notes
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    : turns(notes)
        .filter((row) => row.name === speaker)
        .map((row) => row.text)
}

export function groundedPitches(lines: string[], pitches: Pitch[]) {
  const quotes = new Set<string>()
  return pitches.filter(({ quote }) => {
    if (quotes.has(quote) || !lines.some((line) => line.includes(quote))) return false
    quotes.add(quote)
    return true
  })
}

export function localPitches(lines: string[]) {
  const candidates = lines.flatMap((s) => s.match(/[^。！？!?]+[。！？!?]?/gu) || [])
  const pitches = [...new Set(candidates.map((s) => s.trim()))]
    .filter((s) => s.length >= 4 && s.length <= 180 && !/^https?:\/\/\S+$/i.test(s))
    .map((quote) => {
      const data = /\d/.test(quote)
      const question = /[？?]$/.test(quote)
      const change = /原来|之前|改成|后来|反而|直到|但是|结果|发现|改了|换了|没想到/.test(quote)
      const angle = question
        ? '先回答这个问题，再写一个答案不成立的场景。'
        : change
          ? '从结果写起，回到改变判断的那一步，交代前后差异。'
          : data
            ? '把数字放回实际场景，说明测量方法和适用条件。'
            : '从这句话里的判断出发，写一个能说明它的具体例子。'
      const check = data ? '补充数据来源、时间和对照条件。' : '核实具体细节和可公开范围。'
      const title = quote.replace(/^[-#*>\s]+/g, '').replace(/[。！!]$/, '') || quote
      return { title, quote, angle, check, score: Number(data) + Number(question) + Number(change) }
    })
  return pitches
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ title, quote, angle, check }) => ({ title, quote, angle, check }))
}
