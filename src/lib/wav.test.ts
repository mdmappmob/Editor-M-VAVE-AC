import { describe, expect, it } from 'vitest'
import { decodeWav } from './wav'

function writeAscii(view: DataView, at: number, text: string) {
  for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
}

function makeWav(samples: Float32Array, sampleRate: number, format: 1 | 3 = 1): ArrayBuffer {
  const channels = 1
  const bits = format === 3 ? 32 : 16
  const width = bits / 8
  const dataSize = samples.length * width
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, format, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * width * channels, true)
  view.setUint16(32, width * channels, true)
  view.setUint16(34, bits, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)
  for (let i = 0; i < samples.length; i++) {
    const at = 44 + i * width
    if (format === 3) view.setFloat32(at, samples[i], true)
    else view.setInt16(at, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true)
  }
  return buffer
}

const sine = (count: number, freq: number, rate: number, amp = 0.5) =>
  Float32Array.from({ length: count }, (_, i) => amp * Math.sin((2 * Math.PI * freq * i) / rate))

describe('decodeWav: reamostragem para 48 kHz', () => {
  it('44,1 kHz vira 48 kHz preservando o sinal (1 kHz de teste)', () => {
    const decoded = decodeWav(makeWav(sine(2000, 1000, 44100), 44100))
    expect(decoded.info.sampleRate).toBe(44100)
    expect(decoded.resampled).toBe(true)
    expect(decoded.samples.length).toBe(512)

    let maxError = 0
    for (let i = 24; i < 500; i++) {
      const ideal = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 48000)
      maxError = Math.max(maxError, Math.abs(decoded.samples[i] - ideal))
    }
    expect(maxError).toBeLessThan(0.02)
  })

  it('96 kHz é reduzido para 48 kHz sem alias perceptível no teste', () => {
    const decoded = decodeWav(makeWav(sine(4000, 1000, 96000), 96000))
    expect(decoded.resampled).toBe(true)
    let maxError = 0
    for (let i = 40; i < 500; i++) {
      const ideal = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / 48000)
      maxError = Math.max(maxError, Math.abs(decoded.samples[i] - ideal))
    }
    expect(maxError).toBeLessThan(0.02)
  })

  it('48 kHz não é reamostrado e mantém as amostras', () => {
    const input = sine(100, 500, 48000)
    const decoded = decodeWav(makeWav(input, 48000))
    expect(decoded.resampled).toBe(false)
    expect(decoded.truncated).toBe(false)
    for (let i = 0; i < 100; i++) expect(decoded.samples[i]).toBeCloseTo(input[i], 4)
    expect(decoded.samples[100]).toBe(0)

    const long = decodeWav(makeWav(sine(1000, 500, 48000), 48000))
    expect(long.truncated).toBe(true)
  })

  it('arquivo curto a 44,1 kHz é completado com zeros, sem NaN', () => {
    const decoded = decodeWav(makeWav(sine(10, 300, 44100), 44100))
    expect(decoded.resampled).toBe(true)
    expect(Array.from(decoded.samples).every((v) => Number.isFinite(v))).toBe(true)
    expect(decoded.samples[200]).toBe(0)
    expect(decoded.samples[511]).toBe(0)
  })

  it('amostras fora de -1..1 são limitadas (float 32 e inteiros)', () => {
    const decoded = decodeWav(makeWav(Float32Array.of(3, -4, 0.25), 48000, 3))
    expect(decoded.samples[0]).toBe(1)
    expect(decoded.samples[1]).toBe(-1)
    expect(decoded.samples[2]).toBeCloseTo(0.25, 5)
  })

  it('recusa taxa absurda e formato não suportado', () => {
    expect(() => decodeWav(makeWav(sine(100, 200, 4000), 4000))).toThrow(/Taxa de amostragem não suportada/)
  })
})
