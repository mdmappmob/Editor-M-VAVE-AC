import { describe, expect, it } from 'vitest'
import { parseIrLibrary, serializeIrLibrary } from './irLibrary'

describe('biblioteca de metadados de IR (JSON)', () => {
  it('serializa por slot (1–8) e volta igual no parse', () => {
    const library = {
      0: { name: 'Taylor 314', source: 'taylor.wav' },
      5: { name: 'Martin D28', source: 'https://exemplo/martin.wav' },
    }
    const json = serializeIrLibrary(library)
    expect(JSON.parse(json)).toEqual({
      app: 'cube-baby-ac-editor',
      version: 1,
      irs: [
        { slot: 1, name: 'Taylor 314', source: 'taylor.wav' },
        { slot: 6, name: 'Martin D28', source: 'https://exemplo/martin.wav' },
      ],
    })
    expect(parseIrLibrary(json)).toEqual({ library, rejected: 0 })
  })

  it('ignora entradas inválidas e informa quantas foram descartadas', () => {
    const json = JSON.stringify({
      irs: [
        { slot: 1, name: 'Ok', source: 'a.wav' },
        { slot: 0, name: 'Slot zero', source: '' },
        { slot: 9, name: 'Fora do range', source: '' },
        { slot: 2, name: '   ', source: 'sem nome' },
        { slot: 'x', name: 'Slot inválido', source: '' },
        null,
      ],
    })
    const parsed = parseIrLibrary(json)
    expect(parsed.library).toEqual({ 0: { name: 'Ok', source: 'a.wav' } })
    expect(parsed.rejected).toBe(5)
  })

  it('limita tamanho do nome e da origem e remove espaços das pontas', () => {
    const parsed = parseIrLibrary(
      JSON.stringify({ irs: [{ slot: 3, name: `  ${'n'.repeat(60)}  `, source: `  ${'s'.repeat(400)}  ` }] }),
    )
    expect(parsed.library[2].name).toHaveLength(32)
    expect(parsed.library[2].source).toHaveLength(200)
    expect(parsed.library[2].name.startsWith('nnn')).toBe(true)
  })

  it('recusa arquivo que não é JSON, de outro app ou sem entradas válidas', () => {
    expect(() => parseIrLibrary('não é json')).toThrow(/JSON válido/)
    expect(() => parseIrLibrary('[]')).toThrow(/esperado um objeto/)
    expect(() => parseIrLibrary(JSON.stringify({ app: 'outro', irs: [] }))).toThrow(/não parece ser a biblioteca/)
    expect(() => parseIrLibrary(JSON.stringify({ app: 'cube-baby-ac-editor', irs: [] }))).toThrow(/Nenhuma entrada válida/)
    expect(() => parseIrLibrary(JSON.stringify({ versao: 2 }))).toThrow(/campo "irs"/)
  })

  it('não inclui amostras/áudio no JSON exportado', () => {
    const json = serializeIrLibrary({ 0: { name: 'X', source: 'x.wav' } })
    expect(json).not.toMatch(/samples|data|distance|base64/i)
  })
})
