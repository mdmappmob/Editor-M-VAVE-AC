import { describe, expect, it } from 'vitest'
import * as proto from './protocol'
import { SAMPLE_PRESETS, type Preset } from './params'

// Vetores reais capturados entre o CubeSuite V2.8.10 e um Cube Baby AC
// (walbertfreitas/cubebaby-editor, tests/test_protocol.py).
const hex = (text: string) => Uint8Array.from(proto.hexToBytes(text))

describe('quadros capturados do CubeSuite', () => {
  it('identify (0x11)', () => {
    expect(proto.bytesToHex(proto.buildIdentifyFrame())).toBe('F0 00 32 45 00 00 00 40 7F F7')
  })

  it('status (0x12)', () => {
    expect(proto.bytesToHex(proto.buildStatusFrame())).toBe('F0 00 32 49 00 00 00 40 7F F7')
  })

  it('leitura das informações da flash (banco 0, 0x2100, 20 bytes)', () => {
    expect(proto.bytesToHex(proto.buildReadFrame(0, 0x2100, 0x14))).toBe('F0 00 32 0D 41 00 00 00 00 00 42 00 00 40 02 00 00 4A 01 F7')
  })

  it('resposta de identify', () => {
    const sysex = hex(
      'F0 00 32 45 58 01 00 40 29 49 1C 0D 7A 54 65 50 3A 62 4A 09 0A 26 2C 1E 10 20 40 00 01 12 60 04 0A 15 2C 5C 40 11 43 07 F7',
    )
    const frame = proto.parseFrame(sysex)
    expect(frame.cmd).toBe(proto.CMD.IDENTIFY)
    expect(proto.decodeAscii(frame.data).startsWith('SINCO-CubeBaby')).toBe(true)
    expect(proto.parseIdentityName(frame.data)).toBe('SINCO-CubeBaby')
  })

  it('resposta das informações da flash: chip 0x4FCE e IR em 0x69000', () => {
    const sysex = hex(
      'F0 00 32 0D 61 01 00 00 00 00 42 00 00 40 02 00 00 01 00 00 00 60 79 13 00 00 00 00 18 00 00 00 00 06 00 00 00 69 00 40 06 F7',
    )
    const frame = proto.parseFrame(sysex)
    expect(frame.cmd).toBe(proto.CMD.READ)
    const payload = frame.data.slice(8)
    expect(proto.readU32LE(payload, 0)).toBe(1)
    expect(proto.readU32LE(payload, 4)).toBe(0x4fce)
    expect(proto.readU32LE(payload, 16)).toBe(0x69000)
    expect(proto.matchesReadResponse(frame.data, 0, 0x2100, 0x14)).toBe(true)
  })

  it('escrita ao vivo de VOLUME (preset A = 97) tem o formato do CubeSuite', () => {
    const sysex = proto.buildWriteFrame(proto.PRESET_BANK, proto.liveAddress('A', proto.PARAM_OFFSET.volume), [0x61])
    const frame = proto.parseFrame(sysex)
    expect(frame.cmd).toBe(proto.CMD.WRITE)
    expect(proto.bytesToHex(frame.data)).toBe('05 05 00 00 80 01 00 00 61')
  })

  it('rejeita checksum inválido', () => {
    const good = proto.buildIdentifyFrame()
    const bad = good.slice()
    bad[bad.length - 2] ^= 0x01
    expect(() => proto.parseFrame(bad)).toThrow(proto.ProtocolError)
  })

  it('pack7/unpack7 é reversível e gera só bytes de 7 bits', () => {
    const data = Uint8Array.from({ length: 256 }, (_, i) => i)
    const packed = proto.pack7(data)
    expect(proto.unpack7(packed).slice(0, 256)).toEqual(data)
    expect(Array.from(packed).every((b) => b < 0x80)).toBe(true)
  })

  it('tamanho de bloco por chip', () => {
    expect(proto.blockSize(0x4fce)).toBe(0x80)
    expect(proto.blockSize(0x2733)).toBe(0x200)
    expect(proto.blockSize(0x1234)).toBe(0x400)
  })
})

describe('presets de 16 bytes', () => {
  it('codifica o Preset 1 real nos offsets do AC', () => {
    const bytes = proto.encodePresetSlot(SAMPLE_PRESETS.A)
    expect(proto.bytesToHex(bytes)).toBe('2D 1F 3C 22 06 5F 02 04 02 00 01 01 01 00 00 00')
  })

  it('decodifica de volta para os mesmos parâmetros e seções', () => {
    const preset = proto.decodePresetSlot(proto.encodePresetSlot(SAMPLE_PRESETS.B), 'B')
    expect(preset.params).toEqual(SAMPLE_PRESETS.B.params)
    expect(Object.values(preset.enabled).every(Boolean)).toBe(true)
  })

  it('chave de seção desliga todos os módulos da seção', () => {
    const raw = proto.encodePresetSlot(SAMPLE_PRESETS.A)
    raw[proto.SECTION_OFFSET.ambience] = 0
    const preset = proto.decodePresetSlot(raw, 'A')
    expect(preset.enabled.delay).toBe(false)
    expect(preset.enabled.reverb).toBe(false)
    expect(preset.enabled.mod).toBe(false)
    expect(preset.enabled.antiFb).toBe(true)
    expect(preset.enabled.eq).toBe(true)
    expect(preset.enabled.irCab).toBe(true)
  })

  it('endereço ao vivo = 0x80000000 + slot*16 + offset', () => {
    expect(proto.liveAddress('A', proto.PARAM_OFFSET.volume) >>> 0).toBe(0x80000005)
    expect(proto.liveAddress('C', proto.SECTION_OFFSET.tone) >>> 0).toBe(0x8000002c)
  })
})

describe('registro de IR', () => {
  const samples = new Float32Array(proto.IR_SAMPLES)
  samples[0] = 0.5
  samples[1] = -0.25

  it('layout 0x808: flag, distância float32 em %/100 e 512 amostras', () => {
    const record = proto.buildIrRecord(samples, 85)
    expect(record.length).toBe(0x808)
    expect(record[0]).toBe(0)
    const view = new DataView(record.buffer)
    expect(view.getFloat32(4, true)).toBeCloseTo(0.85, 6)
    expect(view.getFloat32(8, true)).toBeCloseTo(0.5, 6)
    expect(proto.parseIrHeader(record)).toEqual({ present: true, distance: 85 })
    const parsed = proto.parseIrRecord(record)
    expect(parsed.distancePercent).toBe(85)
    expect(parsed.samples[1]).toBeCloseTo(-0.25, 6)
  })

  it('setor apagado (0xFF) não é um IR; registro zerado é um IR válido de distância 0%', () => {
    expect(proto.parseIrHeader(new Uint8Array(8).fill(0xff))).toEqual({ present: false, distance: null })
    expect(proto.parseIrHeader(new Uint8Array(8))).toEqual({ present: true, distance: 0 })
  })
})

describe('trava do envio manual de bytes', () => {
  const IR_BASE = 0x69000

  it('bloqueia apagar setor de flash', () => {
    expect(() => proto.assertSafeRawMessage(proto.buildEraseFrame(0, IR_BASE), IR_BASE)).toThrow(/bloqueado/i)
  })

  it('bloqueia escrita na flash fora da área de IRs e quando a base é desconhecida', () => {
    expect(() => proto.assertSafeRawMessage(proto.buildWriteFrame(0, 0x1000, [1, 2, 3]), IR_BASE)).toThrow(/bloqueado/i)
    const inside = proto.buildWriteFrame(0, IR_BASE, [1, 2, 3])
    expect(() => proto.assertSafeRawMessage(inside, null)).toThrow(/bloqueado/i)
    expect(() => proto.assertSafeRawMessage(inside, IR_BASE)).not.toThrow()
  })

  it('permite escrita de preset e mensagens que não são do protocolo', () => {
    const preset = proto.buildWriteFrame(5, 0, new Uint8Array(16))
    expect(() => proto.assertSafeRawMessage(preset, IR_BASE)).not.toThrow()
    expect(() => proto.assertSafeRawMessage([0xf0, 0x7e, 0xf7], IR_BASE)).not.toThrow()
    expect(() => proto.assertSafeRawMessage([0xb0, 0x07, 0x64], IR_BASE)).not.toThrow()
  })
})

describe('ensure test preset type export', () => {
  it('SAMPLE_PRESETS.A is a Preset', () => {
    const p: Preset = SAMPLE_PRESETS.A
    expect(p.params.volume).toBe(95)
  })
})
