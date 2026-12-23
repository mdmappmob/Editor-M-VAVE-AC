import { IR_SLOT_COUNT, SAMPLE_PRESETS, type Preset, type PresetSlot } from './params'
import type { DeviceTransport, IrPayload, IrWriteRequest } from './types'
import { encodeWavFloat32 } from './wav'

export const factoryIrSlots = (known: boolean) =>
  Array.from({ length: IR_SLOT_COUNT }, (_, index) => ({
    index,
    name: known ? 'IR de fábrica' : 'não lido',
    custom: false,
    known,
    present: true,
    distance: null as number | null,
  }))

interface SimIr {
  name: string
  distance: number
  samples: Float32Array
}

/** Pedal virtual em memória: espelha o que o cliente real faz no Cube Baby AC. */
export function createSimulator(log: (text: string) => void): DeviceTransport {
  const memory = {
    presets: structuredClone(SAMPLE_PRESETS),
    irs: Array.from<SimIr | null>({ length: IR_SLOT_COUNT }).fill(null),
    // O pedal guarda a distância no registro de cada IR (float32 no offset 4);
    // aqui cada slot (inclusive os de fábrica) tem a sua.
    distances: Array.from<number | null>({ length: IR_SLOT_COUNT }).fill(null),
  }
  const latency = () => new Promise((r) => setTimeout(r, 250 + Math.random() * 300))

  return {
    kind: 'simulation',

    async identify() {
      log('identify → "SINCO-CubeBaby" (pedal virtual)')
      await latency()
      return 'SINCO-CubeBaby'
    },

    async readPreset(slot: PresetSlot): Promise<Preset> {
      log(`readPreset(${slot}) → 16 bytes do banco 5 no pedal virtual`)
      await latency()
      return structuredClone(memory.presets[slot])
    },

    async writePreset(slot, preset) {
      log(`writePreset(${slot}) → 48 bytes no banco 5 + releitura de verificação (pedal virtual)`)
      await latency()
      memory.presets[slot] = structuredClone(preset)
    },

    async readCustomIR(slot): Promise<IrPayload> {
      log(`readCustomIR(slot ${slot + 1}) → backup do registro de 0x808 bytes (pedal virtual)`)
      await latency()
      const ir = memory.irs[slot]
      if (!ir) {
        return {
          name: `Slot ${slot + 1} (IR de fábrica)`,
          data: null,
          sampleRate: 48000,
          distance: memory.distances[slot] ?? undefined,
        }
      }
      return { name: `Slot ${slot + 1}`, data: encodeWavFloat32(ir.samples), sampleRate: 48000, distance: memory.distances[slot] ?? ir.distance }
    },

    async uploadCustomIR(slot: number, req: IrWriteRequest) {
      log(`uploadCustomIR(slot ${slot + 1}) "${req.name}" · 512 amostras · distância ${req.distance}% → apagar setor, gravar 0x808 bytes, verificar (pedal virtual)`)
      await latency()
      memory.irs[slot] = { name: req.name, distance: req.distance, samples: req.samples.slice() }
      memory.distances[slot] = req.distance
    },

    async readIrMeta(slot) {
      // No simulador todos os slots existem (8 de fábrica); o do pedal real pode estar vazio.
      return { present: true, distance: memory.distances[slot] }
    },

    async writeIrDistance(slot, distance) {
      log(`writeIrDistance(slot ${slot + 1}) = ${distance}% → troca só o float32 do registro (pedal virtual)`)
      await latency()
      const value = Math.min(100, Math.max(0, Math.round(distance)))
      memory.distances[slot] = value
      const ir = memory.irs[slot]
      if (ir) ir.distance = value
    },

    async setLiveParam(slot, param, value) {
      log(`live: ${param} = ${value} no preset ${slot} (pedal virtual)`)
    },

    async setLiveSection(slot, section, enabled) {
      log(`live: seção ${section} ${enabled ? 'ON' : 'OFF'} no preset ${slot} (pedal virtual)`)
    },
  }
}
