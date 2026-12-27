// A number must introduce a line of text, not be a page footer or a decimal in a formula.
// Never fill gaps by counting to the largest number we see.
function exercises(pages) {
  const body = pages
    .join('\n')
    .replace(/\r\n?/g, '\n')
    .replace(/([\uF8EB-\uF8FE])[ \t]+(?=\d{1,4}\.[ \t]+\p{L})/gu, '$1\n')
  if (body.length > 200000 || !body.trim()) return []
  const rows = [
    ...body.matchAll(
      /^[ \t]*(?:(?:#{1,4}|[-*•])[ \t]+)?(?:(?:задача|задание|упражнение|problem|exercise|task)[ \t]*№?[ \t]*(\d{1,4})[.):]?|(\d{1,4})[.)])[ \t]+(?=\S)/gimu,
    ),
  ]
  if (!rows.length || rows.length > 500) return []
  const first = Number(rows[0][1] || rows[0][2])
  if (!first || rows.some((r, i) => Number(r[1] || r[2]) !== first + i)) return []
  return rows.map((r, i) => ({
    n: first + i,
    body: body
      .slice(r.index + r[0].length, rows[i + 1]?.index)
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 900),
  }))
}
module.exports = { exercises }
