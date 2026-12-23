import { create } from 'zustand'
import {
  PARAM_MAP,
  SAMPLE_PRESETS,
  type CustomIrMeta,
  type ModuleId,
  type ParamId,
  type Preset,
  type PresetSlot,
} from '../lib/params'
import * as sysex from '../lib/sysex'
import {
  autoDetect,
  closePorts,
  isMidiBlockedByPolicy,
  isPolicyError,
  isWebMidiSupported,
  listPorts,
  midiIO,
  MidiPortBusyError,
  onStateChange,
  openPorts,
  openPortsStillPresent,
  requestAccess,
  setOutgoingLogger,
  type MidiStatus,
  type PortInfo,
} from '../lib/midi'
import { createSimulator, factoryIrSlots } from '../lib/simulator'
import type { DeviceTransport, IrBackup, IrPayload, IrSlot } from '../lib/types'

export type LogDir = 'out' | 'in' | 'sim' | 'info' | 'error'

export interface LogEntry {
  id: number
  ts: number
  dir: LogDir
  text: string
  hex?: string
}

export interface Notice {
  kind: 'success' | 'error' | 'info'
  text: string
}

interface MidiState {
  status: MidiStatus
  message: string
  ports: PortInfo[]
  inputId: string | null
  outputId: string | null
}

export interface IrUploadRequest {
  slot: number
  name: string
  source: string
  distance: number | null
  data: ArrayBuffer | null
  sampleRate?: number
}

interface EditorState {
  mode: 'simulation' | 'device'
  activeSlot: PresetSlot
  presets: Record<PresetSlot, Preset>
  dirty: Record<PresetSlot, boolean>
  irSlots: IrSlot[]
  irBackups: IrBackup[]
  busy: string | null
  notice: Notice | null
  midi: MidiState
  log: LogEntry[]

  selectSlot(slot: PresetSlot): void
  setParam(id: ParamId, value: number): void
  toggleModule(id: ModuleId): void
  setCustomIr(meta: Partial<CustomIrMeta>): void
  readFromDevice(): Promise<void>
  writeToDevice(): Promise<void>
  uploadIr(req: IrUploadRequest): Promise<void>
  connect(): Promise<void>
  openSelectedPorts(): Promise<void>
  selectPorts(inputId: string | null, outputId: string | null): void
  disconnect(): void
  sendRaw(hex: string): void
  clearLog(): void
  dismissNotice(): void
}

let logId = 0
const paramTimers = new Map<string, ReturnType<typeof setTimeout>>()
let realtimeWarned = false

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export const useEditor = create<EditorState>()((set, get) => {
  const log = (dir: LogDir, text: string, hex?: string) =>
    set((s) => ({ log: [...s.log.slice(-399), { id: ++logId, ts: Date.now(), dir, text, hex }] }))

  setOutgoingLogger((bytes) => log('out', `${bytes.length} bytes`, sysex.bytesToHex(bytes)))
  midiIO.onMessage((data) => log('in', `${data.length} bytes${sysex.isSysEx(data) ? ' · SysEx' : ''}`, sysex.bytesToHex(data)))

  const simulator = createSimulator((text) => log('sim', text))
  const device: DeviceTransport = {
    kind: 'device',
    readPreset: (slot) => sysex.readPreset(midiIO, slot),
    writePreset: (slot, preset) => sysex.writePreset(midiIO, slot, preset),
    readCustomIR: (slot) => sysex.readCustomIR(midiIO, slot),
    uploadCustomIR: (slot, payload) => sysex.uploadCustomIR(midiIO, slot, payload),
  }
  const transport = () => (get().mode === 'device' ? device : simulator)

  const updatePreset = (fn: (p: Preset) => Preset) =>
    set((s) => ({
      presets: { ...s.presets, [s.activeSlot]: fn(s.presets[s.activeSlot]) },
      dirty: { ...s.dirty, [s.activeSlot]: true },
    }))

  const setMidi = (patch: Partial<MidiState>) => set((s) => ({ midi: { ...s.midi, ...patch } }))

  const run = async (label: string, fn: () => Promise<void>) => {
    if (get().busy) return
    set({ busy: label, notice: null })
    try {
      await fn()
    } catch (e) {
      log('error', errorText(e))
      set({ notice: { kind: 'error', text: errorText(e) } })
    } finally {
      set({ busy: null })
    }
  }

  const pushLiveChange = (key: string, describe: string, send: () => Promise<void>) => {
    clearTimeout(paramTimers.get(key))
    paramTimers.set(
      key,
      setTimeout(() => {
        if (get().mode === 'simulation') {
          log('sim', `${describe} (buffer de edição)`)
          return
        }
        send().catch((e) => {
          if (!realtimeWarned) {
            realtimeWarned = true
            log('error', `${errorText(e)} Alterações ficam locais até "Gravar no pedal".`)
          }
        })
      }, 350),
    )
  }

  return {
    mode: 'simulation',
    activeSlot: 'A',
    presets: structuredClone(SAMPLE_PRESETS),
    dirty: { A: false, B: false, C: false },
    irSlots: factoryIrSlots(true),
    irBackups: [],
    busy: null,
    notice: null,
    midi: {
      status: 'idle',
      message: 'Desconectado. Editor rodando com o pedal virtual.',
      ports: [],
      inputId: null,
      outputId: null,
    },
    log: [{ id: ++logId, ts: Date.now(), dir: 'info', text: 'Modo simulação iniciado com os presets reais de exemplo.' }],

    selectSlot(slot) {
      set({ activeSlot: slot })
      log(get().mode === 'simulation' ? 'sim' : 'info', `Preset ${slot} selecionado`)
    },

    setParam(id, value) {
      const def = PARAM_MAP[id]
      const v = Math.min(def.max, Math.max(def.min, Math.round(value)))
      if (get().presets[get().activeSlot].params[id] === v) return
      updatePreset((p) => ({ ...p, params: { ...p.params, [id]: v } }))
      pushLiveChange(`p:${id}`, `${def.label} = ${v}`, () => sysex.sendParameterChange(midiIO, id, v))
    },

    toggleModule(id) {
      const next = !get().presets[get().activeSlot].enabled[id]
      updatePreset((p) => ({ ...p, enabled: { ...p.enabled, [id]: next } }))
      pushLiveChange(`m:${id}`, `Módulo ${id} ${next ? 'ON' : 'OFF'}`, () => sysex.sendModuleEnable(midiIO, id, next))
    },

    setCustomIr(meta) {
      updatePreset((p) => ({ ...p, customIr: { ...p.customIr, ...meta } }))
    },

    readFromDevice: () =>
      run('Lendo do pedal…', async () => {
        const slot = get().activeSlot
        const preset = await transport().readPreset(slot)
        set((s) => ({ presets: { ...s.presets, [slot]: preset }, dirty: { ...s.dirty, [slot]: false } }))
        set({ notice: { kind: 'success', text: `Preset ${slot} lido do ${get().mode === 'device' ? 'pedal' : 'pedal virtual'}.` } })
      }),

    writeToDevice: () =>
      run('Gravando no pedal…', async () => {
        const slot = get().activeSlot
        await transport().writePreset(slot, get().presets[slot])
        set((s) => ({ dirty: { ...s.dirty, [slot]: false } }))
        set({ notice: { kind: 'success', text: `Preset ${slot} gravado no ${get().mode === 'device' ? 'pedal' : 'pedal virtual'}.` } })
      }),

    uploadIr: (req) =>
      run(`Enviando IR para slot ${req.slot}…`, async () => {
        const t = transport()
        log('info', `Fazendo backup do slot ${req.slot} antes de sobrescrever…`)
        let backup: IrPayload
        try {
          backup = await t.readCustomIR(req.slot)
        } catch (e) {
          throw new Error(`Upload cancelado: não foi possível fazer backup do slot ${req.slot}. ${errorText(e)}`)
        }
        set((s) => ({
          irBackups: [{ ...backup, id: crypto.randomUUID(), slot: req.slot, takenAt: Date.now() }, ...s.irBackups],
        }))
        log('info', `Backup do slot ${req.slot} ("${backup.name}") salvo.`)

        await t.uploadCustomIR(req.slot, { name: req.name, data: req.data, sampleRate: req.sampleRate })

        set((s) => ({
          irSlots: s.irSlots.map((slot) =>
            slot.index === req.slot
              ? { index: req.slot, name: req.name, custom: true, known: true, sampleRate: req.sampleRate, sizeBytes: req.data?.byteLength }
              : slot,
          ),
        }))
        updatePreset((p) => ({
          ...p,
          params: { ...p.params, irCab: req.slot },
          customIr: { name: req.name, source: req.source, distance: req.distance },
        }))
        set({ notice: { kind: 'success', text: `IR "${req.name}" enviado para o slot ${req.slot}. Backup disponível abaixo.` } })
      }),

    async connect() {
      const blockedMessage =
        'Web MIDI bloqueado pelo iframe do preview do v0. Abra o editor em uma nova aba (botão abaixo) e clique em "Conectar via USB-MIDI" por lá.'
      if (!isWebMidiSupported()) {
        setMidi({ status: 'unsupported', message: 'Este navegador não suporta Web MIDI. Use Chrome ou Edge no desktop.' })
        return
      }
      if (isMidiBlockedByPolicy()) {
        setMidi({ status: 'blocked', message: blockedMessage })
        log('error', 'Web MIDI bloqueado pela Permissions Policy do iframe.')
        return
      }
      setMidi({ status: 'requesting', message: 'Solicitando permissão MIDI com SysEx…' })
      try {
        await requestAccess()
      } catch (e) {
        if (isMidiBlockedByPolicy() || isPolicyError(e)) {
          setMidi({ status: 'blocked', message: blockedMessage })
          log('error', 'Web MIDI bloqueado pela Permissions Policy do iframe.')
          return
        }
        setMidi({
          status: 'denied',
          message: `Permissão MIDI/SysEx negada ou dispensada. Recarregue a página, clique em "Conectar via USB-MIDI" e escolha "Permitir". (${errorText(e)})`,
        })
        log('error', 'Permissão Web MIDI (sysex: true) negada.')
        return
      }
      onStateChange(() => {
        setMidi({ ports: listPorts() })
        if (get().mode === 'device' && !openPortsStillPresent()) {
          closePorts()
          set({ mode: 'simulation' })
          setMidi({ status: 'no-device', message: 'Pedal desconectado. Voltando ao modo simulação.' })
          log('error', 'Pedal desconectado do USB.')
        }
      })
      const ports = listPorts()
      const detected = autoDetect(ports)
      setMidi({ ports, ...detected })
      log('info', `${ports.length} porta(s) MIDI encontrada(s).`)
      if (!detected.inputId || !detected.outputId) {
        setMidi({
          status: 'no-device',
          message: 'Nenhuma porta "Cube Baby" detectada. Selecione as portas manualmente ou continue simulando.',
        })
        return
      }
      await get().openSelectedPorts()
    },

    async openSelectedPorts() {
      const { inputId, outputId } = get().midi
      if (!inputId || !outputId) return
      try {
        await openPorts(inputId, outputId)
        set({ mode: 'device' })
        setMidi({ status: 'connected', message: 'Conectado via USB-MIDI. Use "Ler do pedal" para sincronizar.' })
        log('info', 'Portas MIDI abertas. Modo real ativo (comandos SysEx ainda são stubs).')
      } catch (e) {
        closePorts()
        set({ mode: 'simulation' })
        const busy = e instanceof MidiPortBusyError
        setMidi({ status: busy ? 'busy' : 'error', message: errorText(e) })
        log('error', errorText(e))
      }
    },

    selectPorts(inputId, outputId) {
      setMidi({ inputId, outputId })
    },

    disconnect() {
      closePorts()
      set({ mode: 'simulation' })
      setMidi({ status: 'idle', message: 'Desconectado. Editor rodando com o pedal virtual.' })
      log('info', 'Portas MIDI fechadas. Modo simulação ativo.')
    },

    sendRaw(hex) {
      try {
        const bytes = hexToBytesChecked(hex)
        if (get().mode === 'simulation') {
          log('sim', 'Não enviado (simulação)', sysex.bytesToHex(bytes))
          return
        }
        midiIO.send(bytes)
      } catch (e) {
        log('error', errorText(e))
      }
    },

    clearLog: () => set({ log: [] }),
    dismissNotice: () => set({ notice: null }),
  }
})

function hexToBytesChecked(hex: string) {
  const bytes = sysex.hexToBytes(hex)
  if (bytes[0] === sysex.SYSEX_START && bytes[bytes.length - 1] !== sysex.SYSEX_END) {
    throw new Error('Mensagem SysEx deve terminar com F7.')
  }
  return bytes
}

export const useActivePreset = () => useEditor((s) => s.presets[s.activeSlot])
