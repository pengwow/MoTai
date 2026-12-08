/**
 * Word counting for Chinese-first manuscripts: CJK characters count one each,
 * Latin/number runs count as one word. Pure and browser-safe (no Node built-ins).
 */
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g
const CJK_GLOBAL = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff]/g
const LATIN_WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g

export function countWords(text: string): number {
  if (!text) return 0
  const cjk = text.match(CJK)?.length ?? 0
  const latin = text.replace(CJK_GLOBAL, ' ').match(LATIN_WORD)?.length ?? 0
  return cjk + latin
}

export function formatCount(value: number): string {
  if (value < 10000) return String(value)
  const wan = value / 10000
  return `${wan >= 100 ? Math.round(wan) : wan.toFixed(1)}w`
}
