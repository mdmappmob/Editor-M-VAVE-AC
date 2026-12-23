import { create } from 'zustand'
import {
  DISTANCE_RANGE,
  IR_SLOT_COUNT,
  PARAM_MAP,
  PRESET_SLOTS,
  SAMPLE_PRESETS,
  SECTION_MAP,
  SECTION_OF_MODULE,
  SECTIONS,
  slotToIndex,
  type CustomIrMeta,
  type ModuleId,
  type ParamId,
  type Preset,
  type PresetSlot,
} from '../lib/params'
import { bytesToHex, CubeBabyClient, hexToBytes, isSysEx } from '../lib/sysex'
import { assertSafeRawMessage, decodePresetSlot } from '../lib/protocol'
import {
  autoDetect,
  closePorts,
  isFirefoxBrowser,
  isMidiBlockedByPolicy,
  isPolicyError,
  isWebMidiSupported,
  listPorts,
  midiIO,
  MidiPortBusyError,
  onStateChange,
  openPorts,
  openPortsStillPresent,
  queryMidiPermission,
  requestAccess,
  setOutgoingLogger,
  type MidiIO,
  type MidiStatus,
  type PortInfo,
} from '../lib/midi'
import { loadIrLibrary, parseIrLibrary, saveIrLibrary, serializeIrLibrary, type IrLibrary } from '../lib/irLibrary'
import { openRelay, type RelayConnection } from '../lib/relay'
import { createSimulator, factoryIrSlots } from '../lib/simulator'
import type { DeviceTransport, IrBackup, IrMeta, IrPayload, IrSlot } from '../lib/types'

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

export interface DeviceSummary {
  name: string
  version: number
  chipId: number
  irBase: number
}

export interface DiagnosticStep {
  label: string
  ok: boolean
  detail: string
}

export interface IrUploadRequest {
  slot: number
  name: string
  source: string
  /** 0–100 */
  distance: number
  samples: Float32Array
}

interface EditorState {
  mode: 'simulation' | 'device'
  device: DeviceSummary | null
  activeSlot: PresetSlot
  presets: Record<PresetSlot, Preset>
  dirty: Record<PresetSlot, boolean>
  irSlots: IrSlot[]
  irBackups: IrBackup[]
  busy: string | null
  notice: Notice | null
  diagnostic: DiagnosticStep[] | null
  midi: MidiState
  log: LogEntry[]

  runDiagnostics(): Promise<void>
  selectSlot(slot: PresetSlot): void
  setParam(id: ParamId, value: number): void
  toggleModule(id: ModuleId): void
  setCustomIr(meta: Partial<CustomIrMeta>): void
  /** Ajusta a distância (%) de um IR específico (slot 0–7) e regrava no registro do slot. */
  setIrDistance(slotIndex: number, distance: number): void
  /** JSON com nome/origem de cada slot (só metadados, sem áudio). */
  exportIrLibraryJson(): string
  /** Importa/mescla um JSON da biblioteca de metadados e aplica aos slots atuais. */
  importIrLibrary(text: string): Promise<void>
  readFromDevice(): Promise<void>
  writeToDevice(): Promise<void>
  uploadIr(req: IrUploadRequest): Promise<void>
  connect(): Promise<void>
  connectRelay(url: string): Promise<void>
  openSelectedPorts(): Promise<void>
  selectPorts(inputId: string | null, outputId: string | null): void
  disconnect(): void
  sendRaw(hex: string): void
  clearLog(): void
  dismissNotice(): void
}

let logId = 0
const paramTimers = new Map<string, ReturnType<typeof setTimeout>>()
const distanceTimers = new Map<number, ReturnType<typeof setTimeout>>()
let realtimeWarned = false
let client: CubeBabyClient | null = null
let relayConn: RelayConnection | null = null

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

// crypto.randomUUID só existe em contexto seguro (HTTPS/localhost). O relay Wi-Fi
// serve o app por http://IP-da-rede-local, então precisamos de um fallback.
const newId = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** Nome/origem de cada slot ficam neste navegador (localStorage); o pedal não guarda nomes. */
let irLibrary: IrLibrary = loadIrLibrary()

const resetIrSlots = () => factoryIrSlots(true)

/** Aplica a biblioteca local (nome/origem) sobre uma lista de slots, casando pelo índice. */
const applyLibrary = (slots: IrSlot[]): IrSlot[] =>
  slots.map((slot) => {
    const entry = irLibrary[slot.index]
    if (!entry?.name) return slot
    return { ...slot, name: entry.name, custom: true, customName: entry.name, source: entry.source }
  })

const formatPresetSummary = (preset: Preset) => {
  const v = preset.params
  const sections = SECTIONS.map((s) => `${s.label}:${preset.enabled[s.modules[0]] ? 'ON' : 'OFF'}`).join(' ')
  return `VOL ${v.volume} · IR CAB ${v.irCab} · TIME ${v.time} · SPACE ${v.space} · MOD ${v.mod} · ANTI FB ${v.antiFb} · COMP ${v.comp} · BASS ${v.bass} · MID ${v.mid} · TREB ${v.treb} · ${sections}`
}

export const useEditor = create<EditorState>()((set, get) => {
  const log = (dir: LogDir, text: string, hex?: string) =>
    set((s) => ({ log: [...s.log.slice(-399), { id: ++logId, ts: Date.now(), dir, text, hex }] }))

  setOutgoingLogger((bytes) => log('out', `${bytes.length} bytes`, bytesToHex(bytes)))
  midiIO.onMessage((data) => log('in', `${data.length} bytes${isSysEx(data) ? ' · SysEx' : ''}`, bytesToHex(data)))

  const simulator = createSimulator((text) => log('sim', text))
  const transport = (): DeviceTransport => (get().mode === 'device' && client ? client : simulator)

  const updatePreset = (fn: (p: Preset) => Preset) =>
    set((s) => ({
      presets: { ...s.presets, [s.activeSlot]: fn(s.presets[s.activeSlot]) },
      dirty: { ...s.dirty, [s.activeSlot]: true },
    }))

  const setMidi = (patch: Partial<MidiState>) => set((s) => ({ midi: { ...s.midi, ...patch } }))

  const resetToSimulation = () => {
    const relay = relayConn
    relayConn = null
    relay?.close()
    client = null
    set({ mode: 'simulation', device: null, irSlots: applyLibrary(resetIrSlots()), diagnostic: null })
  }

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

  // Alterações ao vivo passam por um debounce curto; cada uma é uma escrita de 1 byte
  // no endereço 0x80000000 + slot*16 + offset (RAM, não persiste até "Gravar no pedal").
  const pushLiveChange = (key: string, send: () => Promise<void>) => {
    clearTimeout(paramTimers.get(key))
    paramTimers.set(
      key,
      setTimeout(() => {
        send().catch((e) => {
          if (!realtimeWarned) {
            realtimeWarned = true
            log('error', `${errorText(e)} As alterações continuam locais até "Gravar no pedal".`)
          }
        })
      }, 300),
    )
  }

  // Handshake do CubeSuite: identify (0x11) → device info (banco 0, 0x2100) → confere chip AC.
  // Funciona tanto sobre Web MIDI (USB local) quanto sobre o WebSocket do relay Wi-Fi.
  const enterDeviceMode = async (io: MidiIO) => {
    const c = new CubeBabyClient(io)
    const name = await c.identify()
    const info = await c.readDeviceInfo()
    client = c
    set({
      mode: 'device',
      device: { name, version: info.version, chipId: info.chipId, irBase: info.irBase },
    })
    setMidi({ status: 'connected', message: `Conectado: ${name} (Cube Baby AC, chip 0x4FCE). Use "Ler do pedal" para sincronizar.` })
    log(
      'info',
      `Identificado: "${name}" · firmware ${info.version} · chip 0x${info.chipId.toString(16).toUpperCase()} · IR em 0x${info.irBase.toString(16).toUpperCase()}`,
    )
    return info
  }

  const readIrSlotsFromDevice = async (c: CubeBabyClient) => {
    const slots: IrSlot[] = []
    let reached = true
    for (let i = 0; i < IR_SLOT_COUNT; i++) {
      if (reached) {
        try {
          const meta = await c.readIrMeta(i)
          slots.push({
            index: i,
            name: meta.present ? 'IR gravado' : 'vazio',
            custom: false,
            known: true,
            present: meta.present,
            distance: meta.distance,
          })
          continue
        } catch (e) {
          reached = false
          log('error', `Não foi possível ler os metadados dos IRs: ${errorText(e)}`)
        }
      }
      slots.push({ index: i, name: 'não lido', custom: false, known: false, distance: null })
    }
    set({ irSlots: applyLibrary(slots) })
  }

  return {
    mode: 'simulation',
    device: null,
    activeSlot: 'A',
    presets: structuredClone(SAMPLE_PRESETS),
    dirty: { A: false, B: false, C: false },
    irSlots: applyLibrary(resetIrSlots()),
    irBackups: [],
    busy: null,
    notice: null,
    diagnostic: null,
    midi: {
      status: 'idle',
      message: 'Desconectado. Editor rodando com o pedal virtual.',
      ports: [],
      inputId: null,
      outputId: null,
    },
    log: [{ id: ++logId, ts: Date.now(), dir: 'info', text: 'Modo simulação iniciado com os presets reais de exemplo.' }],

    runDiagnostics: () =>
      run('Executando diagnóstico…', async () => {
        const c = client
        if (get().mode !== 'device' || !c) throw new Error('Conecte o pedal antes de rodar o diagnóstico.')
        const steps: DiagnosticStep[] = []
        const push = (label: string, ok: boolean, detail: string) => {
          steps.push({ label, ok, detail })
          set({ diagnostic: [...steps] })
        }
        set({ diagnostic: [] })
        try {
          const name = await c.identify()
          push('Identify (0x11)', name.startsWith('SINCO-CubeBaby'), `"${name}"`)
          const info = await c.readDeviceInfo()
          push(
            'Chip e firmware (banco 0, 0x2100)',
            info.chipId === 0x4fce,
            `firmware ${info.version} · chip 0x${info.chipId.toString(16).toUpperCase()} · flash 0x${info.flashA.toString(16).toUpperCase()}/0x${info.flashB.toString(16).toUpperCase()} · IR base 0x${info.irBase.toString(16).toUpperCase()}`,
          )
          const status = await c.status()
          push('Status (0x12)', true, bytesToHex(status))
          const bank = await c.readMemory(5, 0, 48)
          push('Banco de presets (banco 5, 48 bytes)', true, bytesToHex(bank))
          for (const slot of PRESET_SLOTS) {
            const at = slotToIndex(slot) * 16
            const preset = decodePresetSlot(bank.slice(at, at + 16), slot)
            push(`Preset ${slot}`, true, formatPresetSummary(preset))
          }
          for (let i = 0; i < IR_SLOT_COUNT; i++) {
            try {
              const meta = await c.readIrMeta(i)
              push(`IR slot ${i + 1}`, true, meta.present ? `presente · distância ${meta.distance}%` : 'vazio')
            } catch (e) {
              push(`IR slot ${i + 1}`, false, errorText(e))
            }
          }
          log('info', 'Diagnóstico concluído.')
          set({ notice: { kind: 'success', text: 'Diagnóstico concluído. Se algo falhou, use o botão Copiar no log e envie o texto.' } })
        } catch (e) {
          push('Diagnóstico interrompido', false, errorText(e))
          log('error', `Diagnóstico interrompido: ${errorText(e)}`)
          set({ notice: { kind: 'error', text: `Diagnóstico interrompido: ${errorText(e)}` } })
        }
      }),

    selectSlot(slot) {
      set({ activeSlot: slot })
      log(get().mode === 'simulation' ? 'sim' : 'info', `Preset ${slot} selecionado para edição (o seletor A/B/C do pedal não é alterado pelo protocolo)`)
    },

    setParam(id, value) {
      const def = PARAM_MAP[id]
      const v = Math.min(def.max, Math.max(def.min, Math.round(value)))
      const slot = get().activeSlot
      if (get().presets[slot].params[id] === v) return
      updatePreset((p) => ({ ...p, params: { ...p.params, [id]: v } }))
      pushLiveChange(`p:${slot}:${id}`, () => transport().setLiveParam(slot, id, v))
    },

    toggleModule(id) {
      const slot = get().activeSlot
      const section = SECTION_OF_MODULE[id]
      if (!section) return
      const next = !get().presets[slot].enabled[id]
      const def = SECTION_MAP[section]
      updatePreset((p) => {
        const enabled = { ...p.enabled }
        for (const moduleId of def.modules) enabled[moduleId] = next
        return { ...p, enabled }
      })
      pushLiveChange(`s:${slot}:${section}`, () => transport().setLiveSection(slot, section, next))
    },

    setCustomIr(meta) {
      updatePreset((p) => ({ ...p, customIr: { ...p.customIr, ...meta } }))
    },

    exportIrLibraryJson: () => serializeIrLibrary(irLibrary),

    async importIrLibrary(text) {
      let parsed: ReturnType<typeof parseIrLibrary>
      try {
        parsed = parseIrLibrary(text)
      } catch (e) {
        log('error', `Importar metadados: ${errorText(e)}`)
        throw e
      }
      const count = Object.keys(parsed.library).length
      irLibrary = { ...irLibrary, ...parsed.library }
      saveIrLibrary(irLibrary)
      set((s) => ({ irSlots: applyLibrary(s.irSlots) }))
      const skipped = parsed.rejected > 0 ? ` (${parsed.rejected} entrada(s) inválida(s) ignorada(s))` : ''
      log('info', `Biblioteca de metadados importada: ${count} IR(s)${skipped}.`)
      set({
        notice: {
          kind: 'success',
          text: `Metadados importados: nome e origem de ${count} IR(s) aplicados aos slots${skipped}.`,
        },
      })
    },

    setIrDistance(slotIndex, distance) {
      const value = Math.min(DISTANCE_RANGE.max, Math.max(DISTANCE_RANGE.min, Math.round(distance)))
      const slot = get().irSlots[slotIndex]
      if (!slot || slot.distance === value) return
      set((s) => ({ irSlots: s.irSlots.map((ir) => (ir.index === slotIndex ? { ...ir, distance: value } : ir)) }))
      // Mantém o espelho em customIr.distance quando o preset ativo aponta para esse slot.
      set((s) => {
        const active = s.presets[s.activeSlot]
        if (active.params.irCab !== slotIndex + 1) return {}
        return {
          presets: { ...s.presets, [s.activeSlot]: { ...active, customIr: { ...active.customIr, distance: value } } },
        }
      })

      // Debounce: arrastar o slider não regrava a flash a cada pixel.
      clearTimeout(distanceTimers.get(slotIndex))
      distanceTimers.set(
        slotIndex,
        setTimeout(() => {
          const t = transport()
          const device = get().mode === 'device'
          t.writeIrDistance(slotIndex, value)
            .then(() => {
              log('info', `Distância do IR do slot ${slotIndex + 1} = ${value}% gravada no ${device ? 'pedal' : 'pedal virtual'}.`)
            })
            .catch((e) => {
              log('error', `Distância do slot ${slotIndex + 1}: ${errorText(e)}`)
              set({ notice: { kind: 'error', text: `Não foi possível gravar a distância do slot ${slotIndex + 1}: ${errorText(e)}` } })
            })
        }, 600),
      )
    },

    readFromDevice: () =>
      run('Lendo do pedal…', async () => {
        const slot = get().activeSlot
        const t = transport()
        const preset = await t.readPreset(slot)
        set((s) => {
          const irIndex = preset.params.irCab - 1
          const irSlots =
            irIndex >= 0 && irIndex < s.irSlots.length && typeof preset.customIr.distance === 'number'
              ? s.irSlots.map((ir) =>
                  ir.index === irIndex
                    ? {
                        ...ir,
                        known: true,
                        present: true,
                        distance: preset.customIr.distance,
                        // Preserva o nome/origem local do slot (só define rótulo genérico se não houver).
                        name: ir.custom && ir.customName ? ir.name : 'IR gravado',
                      }
                    : ir,
                )
              : s.irSlots
          return { presets: { ...s.presets, [slot]: preset }, dirty: { ...s.dirty, [slot]: false }, irSlots }
        })
        const from = get().mode === 'device' ? 'pedal' : 'pedal virtual'
        set({ notice: { kind: 'success', text: `Preset ${slot} lido do ${from}.` } })
      }),

    writeToDevice: () =>
      run('Gravando no pedal…', async () => {
        const slot = get().activeSlot
        await transport().writePreset(slot, get().presets[slot])
        set((s) => ({ dirty: { ...s.dirty, [slot]: false } }))
        const where = get().mode === 'device' ? 'gravado e verificado no pedal' : 'gravado no pedal virtual'
        set({ notice: { kind: 'success', text: `Preset ${slot} ${where}.` } })
      }),

    uploadIr: (req) =>
      run(`Gravando IR no slot ${req.slot + 1}…`, async () => {
        const t = transport()
        const presetSlot = get().activeSlot
        const target = get().mode === 'device' ? 'pedal' : 'pedal virtual'
        log('info', `Backup do slot ${req.slot + 1} antes de sobrescrever…`)
        let backup: IrPayload
        try {
          backup = await t.readCustomIR(req.slot)
        } catch (e) {
          throw new Error(`Upload cancelado: não foi possível ler o slot ${req.slot + 1} para backup. ${errorText(e)}`)
        }
        set((s) => ({
          irBackups: [{ ...backup, id: newId(), slot: req.slot, takenAt: Date.now() }, ...s.irBackups],
        }))
        log('info', `Backup do slot ${req.slot + 1} ("${backup.name}") guardado.`)

        await t.uploadCustomIR(req.slot, { name: req.name, distance: req.distance, samples: req.samples })

        let meta: IrMeta | null = null
        try {
          meta = await t.readIrMeta(req.slot)
        } catch {
          // O IR já foi gravado e verificado; a leitura extra é só para exibir a distância.
        }
        const distance = meta?.distance ?? req.distance
        // Guarda nome/origem na biblioteca local deste navegador (o pedal não armazena nomes).
        irLibrary = { ...irLibrary, [req.slot]: { name: req.name, source: req.source } }
        saveIrLibrary(irLibrary)
        set((s) => ({
          irSlots: s.irSlots.map((slot) =>
            slot.index === req.slot
              ? {
                  index: req.slot,
                  name: req.name,
                  custom: true,
                  known: true,
                  present: true,
                  customName: req.name,
                  source: req.source,
                  distance,
                  sampleRate: 48000,
                  sizeBytes: req.samples.length * 4 + 8,
                }
              : slot,
          ),
        }))

        // O registro do IR já está na flash; agora o preset ativo precisa apontar para ele
        // (IR CAB = slot + 1) com a seção IR ligada — e ser gravado. Sem isso, ao trocar de
        // preset/desligar o pedal, o IR CAB volta ao valor antigo e o som não é o novo IR.
        const current = get().presets[presetSlot]
        const updated: Preset = {
          ...current,
          params: { ...current.params, irCab: req.slot + 1 },
          enabled: { ...current.enabled, irCab: true },
          customIr: { name: req.name, source: req.source, distance },
        }

        // Aplica ao vivo para o som mudar na hora (IR CAB + chave da seção IR).
        try {
          await t.setLiveSection(presetSlot, 'ir', true)
          await t.setLiveParam(presetSlot, 'irCab', req.slot + 1)
        } catch (e) {
          log('error', `IR gravado, mas a aplicação ao vivo falhou: ${errorText(e)}`)
        }

        // Persiste o preset (banco 5) para sobreviver a troca de preset/desligar o pedal.
        try {
          await t.writePreset(presetSlot, updated)
        } catch (e) {
          set((s) => ({
            presets: { ...s.presets, [presetSlot]: updated },
            dirty: { ...s.dirty, [presetSlot]: true },
          }))
          throw new Error(
            `IR gravado e verificado no slot ${req.slot + 1}, mas não foi possível salvar o preset ${presetSlot}: ${errorText(e)} Clique em "Gravar no pedal" manualmente.`,
          )
        }

        set((s) => ({
          presets: { ...s.presets, [presetSlot]: updated },
          dirty: { ...s.dirty, [presetSlot]: false },
          notice: {
            kind: 'success',
            text: `IR "${req.name}" gravado e verificado no slot ${req.slot + 1}. Preset ${presetSlot} agora usa IR CAB ${req.slot + 1} (seção IR ligada) e foi gravado no ${target}.`,
          },
        }))
      }),

    async connect() {
      const blockedMessage =
        'Web MIDI bloqueado pelo iframe do preview do v0. Abra o editor em uma nova aba (botão abaixo) e clique em "Conectar via USB-MIDI" por lá.'
      if (!isWebMidiSupported()) {
        setMidi({
          status: 'unsupported',
          message: 'Este navegador não oferece Web MIDI (ou a página não está em HTTPS/localhost). Use Chrome ou Edge no desktop.',
        })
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
        const reason = e instanceof DOMException ? `${e.name}: ${e.message}` : errorText(e)
        const permission = await queryMidiPermission()
        const firefox = isFirefoxBrowser()
        setMidi({
          status: 'denied',
          message: firefox
            ? 'O Firefox só libera MIDI/SysEx com um complemento de permissão do site: ao clicar em "Conectar via USB-MIDI" deve aparecer um aviso no alto do navegador para permitir. Se o aviso não apareceu, veja as instruções abaixo (ou use Chrome/Edge).'
            : permission === 'denied'
              ? 'O navegador está com “Dispositivos MIDI” bloqueado para este site. Libere nas permissões do site (ícone de ajustes ao lado do endereço), recarregue a página e tente de novo.'
              : `A permissão MIDI/SysEx não foi concedida (${reason}). Se o aviso do navegador não apareceu ou foi fechado, libere “Dispositivos MIDI” nas permissões do site e recarregue a página.`,
        })
        log('error', `Permissão Web MIDI (sysex: true) negada — ${reason} (permissão do site: ${permission}).`)
        return
      }
      onStateChange(() => {
        setMidi({ ports: listPorts() })
        if (get().mode === 'device' && !openPortsStillPresent()) {
          closePorts()
          resetToSimulation()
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
          message:
            'Nenhuma porta "USB2.0 Device" / "Cube Baby" detectada. Verifique o cabo, selecione as portas manualmente ou continue simulando.',
        })
        return
      }
      await get().openSelectedPorts()
    },

    async openSelectedPorts() {
      const { inputId, outputId } = get().midi
      if (!inputId || !outputId) return
      set({ busy: 'Identificando o pedal (handshake SysEx)…', notice: null })
      let connected = false
      try {
        await openPorts(inputId, outputId)
        await enterDeviceMode(midiIO)
        connected = true
        await readIrSlotsFromDevice(client!)
      } catch (e) {
        client = null
        closePorts()
        set({ mode: 'simulation', device: null })
        if (e instanceof MidiPortBusyError) {
          setMidi({ status: 'busy', message: errorText(e) })
          log('error', errorText(e))
        } else {
          setMidi({ status: 'error', message: `Handshake falhou: ${errorText(e)}` })
          log('error', `Handshake falhou: ${errorText(e)}`)
        }
      } finally {
        set({ busy: null })
      }
      if (connected && !get().dirty[get().activeSlot]) await get().readFromDevice()
    },

    async connectRelay(url) {
      if (get().busy) return
      set({ busy: 'Conectando ao relay Wi-Fi…', notice: null })
      let connected = false
      try {
        if (get().mode === 'device') {
          closePorts()
          resetToSimulation()
        }
        const conn = await openRelay(url, (bytes) => log('out', `${bytes.length} bytes`, bytesToHex(bytes)))
        relayConn = conn
        conn.io.onMessage((data) => log('in', `${data.length} bytes${isSysEx(data) ? ' · SysEx' : ''}`, bytesToHex(data)))
        conn.onClose(() => {
          if (relayConn !== conn) return
          relayConn = null
          client = null
          set({ mode: 'simulation', device: null, irSlots: resetIrSlots(), diagnostic: null })
          setMidi({ status: 'idle', message: 'Relay Wi-Fi desconectado. Voltando ao modo simulação.' })
          log('error', 'Conexão com o relay Wi-Fi encerrada.')
        })
        log('info', `Relay Wi-Fi conectado em ${conn.url} · porta MIDI no PC: ${conn.port}`)
        await enterDeviceMode(conn.io)
        setMidi({
          status: 'connected-relay',
          message: `Conectado via relay Wi-Fi (${conn.url}) · pedal na porta "${conn.port}" do PC.`,
        })
        connected = true
        await readIrSlotsFromDevice(client!)
      } catch (e) {
        if (relayConn) {
          const r = relayConn
          relayConn = null
          r.close()
        }
        client = null
        set({ mode: 'simulation', device: null })
        setMidi({ status: 'error', message: `Relay Wi-Fi: ${errorText(e)}` })
        log('error', `Relay Wi-Fi: ${errorText(e)}`)
      } finally {
        set({ busy: null })
      }
      if (connected && !get().dirty[get().activeSlot]) await get().readFromDevice()
    },

    selectPorts(inputId, outputId) {
      setMidi({ inputId, outputId })
    },

    disconnect() {
      client = null
      closePorts()
      resetToSimulation()
      setMidi({ status: 'idle', message: 'Desconectado. Editor rodando com o pedal virtual.' })
      log('info', 'Portas MIDI fechadas. Modo simulação ativo.')
    },

    sendRaw(hex) {
      try {
        const bytes = hexToBytes(hex)
        if (bytes[0] === 0xf0 && bytes[bytes.length - 1] !== 0xf7) {
          throw new Error('Mensagem SysEx deve terminar com F7.')
        }
        if (get().mode === 'simulation') {
          log('sim', 'Não enviado (simulação)', bytesToHex(bytes))
          return
        }
        assertSafeRawMessage(bytes, get().device?.irBase ?? null)
        midiIO.send(bytes)
      } catch (e) {
        log('error', errorText(e))
      }
    },

    clearLog: () => set({ log: [] }),
    dismissNotice: () => set({ notice: null }),
  }
})

export const useActivePreset = () => useEditor((s) => s.presets[s.activeSlot])
