import { IR_SAMPLES } from './protocol'

export const REQUIRED_SAMPLE_RATE = 48000

export interface WavInfo {
  sampleRate: number
  channels: number
  bitsPerSample: number
  audioFormat: number
  frames: number
  durationMs: number
  sizeBytes: number
}

export interface DecodedWav {
  info: WavInfo
  /** Primeiras 512 amostras do primeiro canal, em -1..1 (resto preenchido com zeros). */
  samples: Float32Array
  truncated: boolean
}

const ascii = (view: DataView, offset: number) =>
  String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3))

/**
 * Lê o WAV como o CubeSuite faz: primeiras 512 amostras do primeiro canal,
 * sem reamostragem nem normalização (PCM 16/24/32 bits ou float 32 bits).
 */
export function decodeWav(buffer: ArrayBuffer): DecodedWav {
  const view = new DataView(buffer)
  if (buffer.byteLength < 12 || ascii(view, 0) !== 'RIFF' || ascii(view, 8) !== 'WAVE') {
    throw new Error('Arquivo não é um WAV válido (cabeçalho RIFF/WAVE ausente).')
  }

  let offset = 12
  let fmt: { format: number; channels: number; sampleRate: number; blockAlign: number; bits: number } | null = null
  let dataOffset = -1
  let dataSize = 0

  while (offset + 8 <= buffer.byteLength) {
    const id = ascii(view, offset)
    const size = view.getUint32(offset + 4, true)
    const body = offset + 8
    if (id === 'fmt ' && size >= 16 && body + 16 <= buffer.byteLength) {
      let format = view.getUint16(body, true)
      // WAVE_FORMAT_EXTENSIBLE: o formato real está no início do GUID (offset 24 do bloco).
      if (format === 0xfffe && size >= 26 && body + 26 <= buffer.byteLength) format = view.getUint16(body + 24, true)
      fmt = {
        format,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        blockAlign: view.getUint16(body + 12, true),
        bits: view.getUint16(body + 14, true),
      }
    } else if (id === 'data' && dataOffset < 0) {
      dataOffset = body
      dataSize = Math.min(size, Math.max(0, buffer.byteLength - body))
    }
    offset = body + size + (size % 2)
  }

  if (!fmt) throw new Error('WAV sem bloco "fmt ".')
  if (dataOffset < 0) throw new Error('WAV sem bloco "data".')

  const { format, channels, sampleRate, bits } = fmt
  const width = bits / 8
  const blockAlign = fmt.blockAlign || channels * width
  const supported = (format === 1 && (bits === 16 || bits === 24 || bits === 32)) || (format === 3 && bits === 32)
  if (!supported || !Number.isInteger(width) || channels < 1 || blockAlign <= 0) {
    throw new Error(`Formato WAV não suportado (${bits} bits, tipo ${format}). Use PCM 16/24/32 bits ou float 32 bits.`)
  }

  const frames = Math.floor(dataSize / blockAlign)
  if (frames === 0) throw new Error('O WAV não tem amostras.')

  const samples = new Float32Array(IR_SAMPLES)
  const count = Math.min(frames, IR_SAMPLES)
  for (let i = 0; i < count; i++) {
    const at = dataOffset + i * blockAlign
    let value: number
    if (format === 3) {
      value = view.getFloat32(at, true)
    } else if (bits === 16) {
      value = view.getInt16(at, true) / 32767
    } else if (bits === 24) {
      value = (view.getUint8(at) | (view.getUint8(at + 1) << 8) | (view.getInt8(at + 2) << 16)) / 8388608
    } else {
      value = view.getInt32(at, true) / 2147483648
    }
    // WAV float32 pode conter NaN/Infinity; nunca gravar isso no registro do pedal.
    samples[i] = Number.isFinite(value) ? value : 0
  }

  return {
    info: {
      sampleRate,
      channels,
      bitsPerSample: bits,
      audioFormat: format,
      frames,
      durationMs: sampleRate > 0 ? Math.round((frames / sampleRate) * 1000) : 0,
      sizeBytes: buffer.byteLength,
    },
    samples,
    truncated: frames > IR_SAMPLES,
  }
}

/** WAV float32 mono 48 kHz (usado nos backups de IR baixados do pedal). */
export function encodeWavFloat32(samples: Float32Array, sampleRate = REQUIRED_SAMPLE_RATE): ArrayBuffer {
  const dataSize = samples.length * 4
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const writeAscii = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
  }
  writeAscii(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(8, 'WAVE')
  writeAscii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 3, true) // IEEE float
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 32, true)
  writeAscii(36, 'data')
  view.setUint32(40, dataSize, true)
  for (let i = 0; i < samples.length; i++) view.setFloat32(44 + i * 4, samples[i], true)
  return buffer
}
