export type ParamId =
  | 'volume'
  | 'irCab'
  | 'time'
  | 'space'
  | 'mod'
  | 'antiFb'
  | 'comp'
  | 'bass'
  | 'mid'
  | 'treb'

export type ModuleId = 'volume' | 'irCab' | 'delay' | 'reverb' | 'mod' | 'antiFb' | 'comp' | 'eq'

export type PresetSlot = 'A' | 'B' | 'C'

export interface ParamDef {
  id: ParamId
  label: string
  min: number
  max: number
  module: ModuleId
}

/**
 * Os 10 controles reais do painel do Cube Baby AC, na ordem física.
 * As faixas (min/max) são PROVISÓRIAS: cobrem os valores observados nos presets
 * reais, mas precisam ser confirmadas pelo protocolo (cubecontrol / CubeSuite).
 */
export const PARAMS: ParamDef[] = [
  { id: 'volume', label: 'VOLUME', min: 0, max: 100, module: 'volume' },
  { id: 'irCab', label: 'IR CAB', min: 0, max: 7, module: 'irCab' },
  { id: 'time', label: 'TIME', min: 0, max: 127, module: 'delay' },
  { id: 'space', label: 'SPACE', min: 0, max: 15, module: 'reverb' },
  { id: 'mod', label: 'MOD', min: 0, max: 15, module: 'mod' },
  { id: 'antiFb', label: 'ANTI FB', min: 0, max: 7, module: 'antiFb' },
  { id: 'comp', label: 'COMP', min: 0, max: 7, module: 'comp' },
  { id: 'bass', label: 'BASS', min: 0, max: 100, module: 'eq' },
  { id: 'mid', label: 'MID', min: 0, max: 100, module: 'eq' },
  { id: 'treb', label: 'TREB', min: 0, max: 100, module: 'eq' },
]

export const PARAM_MAP = Object.fromEntries(PARAMS.map((p) => [p.id, p])) as Record<ParamId, ParamDef>

export interface ModuleDef {
  id: ModuleId
  title: string
  subtitle: string
  params: ParamId[]
}

export const MODULES: ModuleDef[] = [
  { id: 'volume', title: 'Volume', subtitle: 'VOLUME', params: ['volume'] },
  { id: 'irCab', title: 'IR Cab', subtitle: 'IR CAB · slot', params: ['irCab'] },
  { id: 'delay', title: 'Delay', subtitle: 'TIME', params: ['time'] },
  { id: 'reverb', title: 'Reverb', subtitle: 'SPACE', params: ['space'] },
  { id: 'mod', title: 'Mod', subtitle: 'MOD', params: ['mod'] },
  { id: 'antiFb', title: 'Anti-FB', subtitle: 'ANTI FB', params: ['antiFb'] },
  { id: 'comp', title: 'Comp', subtitle: 'COMP', params: ['comp'] },
  { id: 'eq', title: 'EQ 3 bandas', subtitle: 'BASS · MID · TREB', params: ['bass', 'mid', 'treb'] },
]

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m])) as Record<ModuleId, ModuleDef>

export const IR_SLOT_COUNT = 8
export const DISTANCE_RANGE = { min: 0, max: 10 } as const

export interface CustomIrMeta {
  name: string
  source: string
  distance: number | null
}

export interface Preset {
  name: string
  params: Record<ParamId, number>
  enabled: Record<ModuleId, boolean>
  customIr: CustomIrMeta
}

const allEnabled = (): Record<ModuleId, boolean> =>
  Object.fromEntries(MODULES.map((m) => [m.id, true])) as Record<ModuleId, boolean>

/** Presets reais capturados de um Cube Baby AC. Não adicionar valores inventados. */
const PRESET_1: Preset = {
  name: 'Preset 1 (exemplo real)',
  params: { volume: 95, irCab: 0, time: 34, space: 4, mod: 6, antiFb: 2, comp: 2, bass: 60, mid: 31, treb: 45 },
  enabled: allEnabled(),
  customIr: { name: '', source: '', distance: 5 },
}

const PRESET_2: Preset = {
  name: 'Preset 2 (exemplo real)',
  params: { volume: 46, irCab: 6, time: 118, space: 8, mod: 11, antiFb: 1, comp: 3, bass: 23, mid: 63, treb: 95 },
  enabled: allEnabled(),
  customIr: { name: '', source: '', distance: null },
}

export const SAMPLE_PRESETS: Record<PresetSlot, Preset> = {
  A: PRESET_1,
  B: PRESET_2,
  C: { ...structuredClone(PRESET_1), name: 'Cópia do Preset 1 (sem dados reais para C)' },
}

export const PRESET_SLOTS: PresetSlot[] = ['A', 'B', 'C']
