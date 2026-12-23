# Cube Baby AC Editor (protótipo)

Editor visual para o pedal **M-VAVE Cube Baby AC** (violão): réplica do painel amarelo com os 10 knobs reais, canvas de nós estilo BlackboxEdit (React Flow) e comunicação USB-MIDI via Web MIDI API + SysEx.

## Como rodar

```bash
npm install
npm run dev
```

Abra `http://localhost:3000` no **Chrome ou Edge (desktop)** — são os navegadores com Web MIDI + SysEx.

## Como conectar o pedal

1. **Feche o CubeSuite.exe.** A porta USB-MIDI só pode ser aberta por um programa por vez; se estiver aberto, o editor mostra "Porta MIDI ocupada".
2. Ligue o Cube Baby AC via USB.
3. Clique em **Conectar via USB-MIDI** e aceite a permissão MIDI **com SysEx**.
4. As portas com nome `Cube`/`M-VAVE` são detectadas automaticamente; se não forem, selecione manualmente.
5. Todo tráfego aparece no log SysEx (hex) à direita.

## Simulado vs. real

| Recurso | Modo simulação | Modo real (pedal conectado) |
|---|---|---|
| Knobs, sliders, toggles, troca A/B/C | ✅ pedal virtual em memória | ✅ local; envio ao vivo é stub |
| Ler / Gravar preset | ✅ pedal virtual | ⛔ stub `readPreset` / `writePreset` |
| Upload de IR (.wav 48 kHz) + backup automático | ✅ pedal virtual | ⛔ stub `readCustomIR` / `uploadCustomIR` (upload é cancelado se o backup falhar) |
| Detecção de porta / porta ocupada / desconexão | — | ✅ Web MIDI real |
| Envio de bytes brutos | registra no log | ✅ envia para a porta |

Os dados iniciais são os **dois presets reais** do AC (Preset 1 → A, Preset 2 → B; C é uma cópia de A, pois não há dados reais para C).

## Onde plugar o protocolo

`src/lib/sysex.ts` contém os stubs `readPreset`, `writePreset`, `uploadCustomIR`, `readCustomIR`, `sendParameterChange` e `sendModuleEnable`, todos marcados com `// TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe`. Nenhum comando SysEx do pedal foi inventado. Use o projeto **cubecontrol** e capturas USB (USBPcap + Wireshark) do CubeSuite.exe como referência. O BlackboxEdit é apenas referência visual.

## Limitações conhecidas

- Protocolo SysEx do AC não implementado (stubs).
- Faixas dos knobs (`src/lib/params.ts`) são provisórias: cobrem os valores observados nos presets reais e precisam ser confirmadas.
- A ordem dos nós no canvas segue o painel físico; a ordem real de processamento não é confirmada. Reordenação está desabilitada (`CAPABILITIES.chainReorder = false`) — só a posição visual dos nós pode ser arrastada.
- Toggles on/off por módulo funcionam no simulador; não se sabe se o AC expõe bypass por módulo.
- Web MIDI não funciona no Safari/Firefox nem em iOS.
- O Bluetooth do pedal não é usado: a conexão é exclusivamente USB-MIDI (nada de Web Bluetooth). Mantenha o cabo USB conectado.
- Se o editor estiver aberto dentro do preview do v0 (iframe), o navegador pode bloquear o Web MIDI. Use o botão "Abrir editor em nova aba".
