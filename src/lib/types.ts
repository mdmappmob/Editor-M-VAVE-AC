import type { ParamId, Preset, PresetSlot, SectionId } from './params'

export interface IrSlot {
  index: number
  /** Rótulo curto do conteúdo: "IR de fábrica", "IR gravado", "vazio"… */
  name: string
  custom: boolean
  known: boolean
  /** Se o slot tem um registro de IR gravado (lido do cabeçalho na flash). */
  present?: boolean
  /** Distância (%) deste IR — cada slot tem a sua, gravada no próprio registro. */
  distance?: number | null
  /** Nome e origem são metadados locais por slot (o registro do pedal não guarda nome). */
  customName?: string
  source?: string
  sampleRate?: number
  sizeBytes?: number
}

export interface IrMeta {
  present: boolean
  /** Distância em % (0–100) ou null se não foi possível ler. */
  distance: number | null
}

export interface IrPayload {
  name: string
  /** WAV (float32, 48 kHz mono) para download do backup; null se o slot estava vazio. */
  data: ArrayBuffer | null
  sampleRate?: number
  distance?: number
}

export interface IrWriteRequest {
  name: string
  /** 0–100 */
  distance: number
  /** Exatamente 512 amostras, primeiro canal. */
  samples: Float32Array
}

export interface IrBackup extends IrPayload {
  id: string
  slot: number
  takenAt: number
}

/** Interface comum entre o pedal real (CubeBabyClient) e o modo simulado (simulator.ts). */
export interface DeviceTransport {
  kind: 'device' | 'simulation'
  identify(): Promise<string>
  readPreset(slot: PresetSlot): Promise<Preset>
  writePreset(slot: PresetSlot, preset: Preset): Promise<void>
  readCustomIR(slot: number): Promise<IrPayload>
  uploadCustomIR(slot: number, req: IrWriteRequest): Promise<void>
  readIrMeta(slot: number): Promise<IrMeta>
  /** Regrava só o float32 de distância no registro do IR do slot (amostras preservadas). */
  writeIrDistance(slot: number, distance: number): Promise<void>
  setLiveParam(slot: PresetSlot, param: ParamId, value: number): Promise<void>
  setLiveSection(slot: PresetSlot, section: SectionId, enabled: boolean): Promise<void>
}
