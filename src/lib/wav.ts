export interface WavInfo {
  sampleRate: number
  channels: number
  bitsPerSample: number
  audioFormat: number
  durationMs: number
  sizeBytes: number
}

export const REQUIRED_SAMPLE_RATE = 48000

const ascii = (view: DataView, offset: number) =>
  String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3))

export function parseWav(buffer: ArrayBuffer): WavInfo {
  const view = new DataView(buffer)
  if (buffer.byteLength < 12 || ascii(view, 0) !== 'RIFF' || ascii(view, 8) !== 'WAVE') {
    throw new Error('Arquivo não é um WAV válido (cabeçalho RIFF/WAVE ausente).')
  }

  let offset = 12
  let fmt: Omit<WavInfo, 'durationMs' | 'sizeBytes'> | null = null
  let dataSize = 0

  while (offset + 8 <= buffer.byteLength) {
    const id = ascii(view, offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ') {
      fmt = {
        audioFormat: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      }
    } else if (id === 'data') {
      dataSize = size
    }
    offset = body + size + (size % 2)
  }

  if (!fmt) throw new Error('WAV sem bloco "fmt ".')
  const bytesPerSecond = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8)
  return {
    ...fmt,
    sizeBytes: buffer.byteLength,
    durationMs: bytesPerSecond > 0 ? Math.round((dataSize / bytesPerSecond) * 1000) : 0,
  }
}
