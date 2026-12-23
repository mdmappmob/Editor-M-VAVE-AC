import { IR_SLOT_COUNT, SAMPLE_PRESETS, type Preset, type PresetSlot } from './params'
import type { DeviceTransport, IrPayload, IrSlot } from './types'

export const factoryIrSlots = (known: boolean): IrSlot[] =>
  Array.from({ length: IR_SLOT_COUNT }, (_, index) => ({
    index,
    name: known ? `Slot ${index} · fábrica` : `Slot ${index} · não lido`,
    custom: false,
    known,
  }))

/** Pedal virtual em memória. Tudo que o editor faz no modo real é espelhado aqui. */
export function createSimulator(log: (text: string) => void): DeviceTransport {
  const memory = {
    presets: structuredClone(SAMPLE_PRESETS),
    irs: factoryIrSlots(true).map<IrPayload>((s) => ({ name: s.name, data: null })),
  }
  const latency = () => new Promise((r) => setTimeout(r, 250 + Math.random() * 300))

  return {
    kind: 'simulation',
    async readPreset(slot: PresetSlot): Promise<Preset> {
      log(`readPreset(${slot}) → pedal virtual`)
      await latency()
      return structuredClone(memory.presets[slot])
    },
    async writePreset(slot, preset) {
      log(`writePreset(${slot}) → pedal virtual`)
      await latency()
      memory.presets[slot] = structuredClone(preset)
    },
    async readCustomIR(slot) {
      log(`readCustomIR(${slot}) → backup do slot no pedal virtual`)
      await latency()
      const ir = memory.irs[slot]
      return { ...ir, data: ir.data ? ir.data.slice(0) : null }
    },
    async uploadCustomIR(slot, payload) {
      const size = payload.data?.byteLength ?? 0
      log(`uploadCustomIR(${slot}) "${payload.name}" (${size} bytes) → pedal virtual`)
      await latency()
      memory.irs[slot] = { ...payload, data: payload.data ? payload.data.slice(0) : null }
    },
  }
}
