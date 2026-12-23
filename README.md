# Cube Baby AC Editor

Editor visual para o pedal **M-VAVE Cube Baby AC** (violão): réplica do painel amarelo com os 10 knobs reais, canvas de nós (React Flow) e comunicação USB-MIDI via Web MIDI API + SysEx do Cube Baby AC.

- Produção: <https://editor-m-vave-ac.vercel.app>
- Repositório: <https://github.com/mdmappmob/Editor-M-VAVE-AC>

## Publicação

O projeto está ligado ao GitHub `mdmappmob/Editor-M-VAVE-AC` e ao projeto Vercel `editor-m-vave-ac` (equipe `mdmappmob-3070s-projects`): cada push na branch `main` gera um deploy de produção. O framework é detectado como Vite (`pnpm install` + `pnpm run build`, saída em `dist/`). Os cabeçalhos de segurança vêm de `vercel.json`.

Para publicar manualmente pela CLI: `vercel --prod --yes`.

## Como rodar

```bash
pnpm install
pnpm run dev    # http://localhost:3000
pnpm test       # vetores reais do CubeSuite + cliente contra pedal simulado
pnpm run build  # typecheck + build de produção
```

Abra `http://localhost:3000` no **Chrome ou Edge (desktop)**. O Firefox também tem Web MIDI, mas exige um complemento de permissão por site e é mais restritivo com SysEx; se ele não oferecer o aviso de permissão, use Chrome/Edge. Safari e navegadores móveis não suportam Web MIDI.

## Instalação no Windows

1. Instale o **Node.js 24 LTS** (ou 22 LTS recente) de <https://nodejs.org> — vem com o `npm`.
2. Extraia o ZIP em uma pasta, por exemplo `D:\Músico\cube-baby-ac-editor`. Confirme que o `package.json` está **diretamente** dentro dela.
3. Abra o PowerShell nessa pasta (Shift + clique direito → "Abrir janela do PowerShell aqui") e rode:

   ```powershell
   npm install -g pnpm
   pnpm install
   pnpm run dev
   ```

   - Se o PowerShell bloquear o `pnpm.ps1` ("a execução de scripts foi desabilitada neste sistema"), use `pnpm.cmd install` e `pnpm.cmd run dev`, ou rode uma vez `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
   - Alternativa sem pnpm: `npm install` e `npm run dev` (o npm ignora o `pnpm-lock.yaml`).
4. Abra `http://localhost:3000` no Chrome ou Edge. Se o Windows perguntar sobre o firewall, permita em redes privadas.
5. Testes do protocolo (não precisam do pedal): `pnpm test`.

## Como conectar o pedal

1. **Feche o CubeSuite.exe.** A porta USB-MIDI só pode ser aberta por um programa por vez; se estiver ocupado, o editor mostra "Porta MIDI ocupada".
2. Ligue o Cube Baby AC via cabo USB (**o Bluetooth não é usado**; a conexão é USB-MIDI).
3. Clique em **Conectar via USB-MIDI** e aceite a permissão MIDI **com SysEx**.
   - Chrome/Edge: se a permissão foi negada antes, libere em "Permissões do site" → **Dispositivos MIDI** → Permitir (ou `chrome://settings/content/midi`), recarregue e conecte de novo.
   - Firefox: aceite o aviso de **complemento de permissão do site** que aparece ao conectar. Se ele não aparecer, remova o complemento em `about:addons` → Extensões e tente novamente.
4. As portas aparecem como `USB2.0 Device` (SmartlinkTechnology, USB `301a:5555`) e são detectadas automaticamente; se não forem, selecione manualmente.
5. O editor faz o handshake: `identify` (0x11) → informações do dispositivo (banco 0, `0x2100`) → confere o chip `0x4FCE` (Cube Baby AC). O painel direito mostra modelo, firmware, chip e base da área de IR.
6. Ao conectar, o preset do slot ativo é lido automaticamente (se não houver alterações locais não gravadas). "Ler do pedal" e "Gravar no pedal" leem/gravam sob demanda; "Gravar no pedal" confere por releitura.
7. **DIAGNÓSTICO → Testar pedal** executa identify, chip, status, os 3 presets e os 8 IRs, e mostra o resultado; o botão de copiar no log exporta o texto em hex para relatar problemas.

## Protocolo implementado

Reconstruído a partir de engenharia reversa pública do CubeSuite V2.8.10 para o AC — [walbertfreitas/cubebaby-editor](https://github.com/walbertfreitas/cubebaby-editor) (`docs/PROTOCOL.md`, capturas USB + Ghidra, MIT) e da família Cube Baby — [MrGariZack/cubecontrol](https://github.com/MrGariZack/cubecontrol) (MIT).

- **SysEx:** `F0 <pack7(quadro)> F7` — packing LSB-first de 7 bits (o `F0 00 32 …` das capturas é o resultado do packing; não é manufacturer ID).
- **Quadro:** `00 59 | CMD | LEN u24 LE | DATA | CHK`, `CHK = ~soma(DATA) & 0xFF`.
- **Comandos:** `0x11` identify, `0x12` status, `0x21` apagar setor (timeout 30 s), `0x22` escrever memória, `0x23` ler memória, `0x00` ACK (status 0 = ok).
- **Blocos:** chip `0x4FCE` usa escritas de 128 bytes e leituras de 113 (`bloco − 15`).
- **Presets:** banco 5, endereço 0, 48 bytes (A/B/C, 16 bytes cada). Offsets: `00` TREB, `01` MID, `02` BASS, `03` TIME, `04` MOD, `05` VOLUME, `06` ANTI FB, `07` SPACE, `08` COMP, `09` IR CAB, `0A` IR, `0B` Ambiente (TIME/SPACE/MOD), `0C` Tonalidade (ANTI FB/COMP/EQ).
- **Ao vivo:** escrita de 1 byte em banco 5, endereço `0x80000000 + slot*16 + offset` (RAM; não persiste até "Gravar no pedal").
- **Gravar preset:** lê os 48 bytes, substitui o slot, grava os 48 bytes, relê e compara.
- **Faixas:** VOLUME 0–127, IR CAB 0–8 (0 = sem IR; 1–8 = IRs 1–8), TIME 0–127, SPACE 0–31, MOD 0–15, ANTI FB 0–8, COMP 0–8, BASS/MID/TREB 0–127.
- **Seções:** o pedal tem 3 chaves de seção, não bypass por módulo. Os toggles dos nós controlam a seção inteira (IR, Ambiente, Tonalidade). VOLUME não tem chave (nó "sempre ativo").
- **IRs:** 8 setores de 4 KB em banco 0 a partir de `irBase` (`0x69000` no AC). Registro de `0x808` bytes: flag `0`, float32 de distância (`% / 100`) em offset 4, 512 amostras float32 em offset 8; resto do setor apagado (`0xFF`). Gravação: backup (leitura do registro anterior) → apagar setor (`0x21`) → escrever (`0x22`) → reler e comparar. WAVs aceitos: 48 kHz, PCM 16/24/32 ou float 32; usa as primeiras 512 amostras do primeiro canal, sem reamostragem nem normalização (como o CubeSuite).
- **Trava de segurança:** o cliente só apaga/escreve flash dentro da área de IRs (`irBase … irBase + 8×0x1000`); o firmware fica na mesma flash. Chip diferente de `0x4FCE` é recusado.

## Segurança

O app traz uma seção **Segurança** expansível no fim da lateral direita com o resumo destas garantias.

- **Sem servidor:** o app é 100% estático e roda no navegador. Nenhum preset, IR ou log sai da máquina; não há telemetria, contas ou banco de dados.
- **Web MIDI só com permissão explícita:** o acesso a MIDI/SysEx só é pedido quando você clica em "Conectar via USB-MIDI", e o app abre apenas as portas MIDI que você escolher.
- **Trava de hardware:** além do bloqueio da área de IRs no cliente, o envio manual de bytes ("Enviar bytes brutos") recusa comandos que apagariam setor de flash (`0x21`) ou escreveriam na flash fora da área de IRs; modelos com chip diferente do AC são recusados antes de qualquer leitura/gravação.
- **Backup antes de sobrescrever IR:** o slot é lido e guardado antes do apagamento; se a leitura falhar, a gravação é cancelada.
- **Entrada não confiável:** o `.wav` é validado (RIFF/WAVE, bloco `fmt `/`data`, formato suportado, 48 kHz) e qualquer amostra NaN/Infinity é zerada; o texto do log e dos presets é renderizado como texto (sem `innerHTML`/`eval`). O editor não executa nada vindo do pedal.
- **Cabeçalhos no deploy (`vercel.json`):** CSP restritiva (`script-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security` e `Permissions-Policy` liberando apenas `midi=(self)`.
- **Sem terceiros em tempo de execução:** as fontes são servidas pelo próprio app (`public/fonts/`), então a CSP não precisa liberar nenhum domínio externo. No dev local, o Vite só aceita hosts permitidos (`server.allowedHosts`).
- Dependências: `pnpm audit` deve ser rodado periodicamente; não há dependências de servidor.

## Simulado vs. real

| Recurso | Modo simulação | Modo real (pedal conectado) |
|---|---|---|
| Knobs, sliders, toggles de seção, troca A/B/C | ✅ pedal virtual em memória | ✅ edição ao vivo via SysEx (`0x22` em `0x80000000+…`) |
| Ler / Gravar preset | ✅ pedal virtual | ✅ `0x23` / `0x22` + releitura de verificação |
| Upload de IR (.wav 48 kHz) + backup automático | ✅ pedal virtual | ✅ apagar setor + gravar `0x808` + verificação; backup antes |
| Metadados de IR (distância) | ✅ | ✅ lidos do registro no pedal |
| Handshake, detecção de chip, porta ocupada, desconexão | — | ✅ |
| Diagnóstico ("Testar pedal") + copiar log | — | ✅ |
| Envio de bytes brutos | registra no log | ✅ envia para a porta (com a trava de flash) |

Os dados iniciais do modo simulado são os **dois presets reais** do AC (Preset 1 → A, Preset 2 → B; C é uma cópia de A, pois não há dados reais para C).

## Limitações conhecidas

- Validado contra os quadros capturados do CubeSuite (testes) e contra um pedal AC simulado nos testes; a gravação em hardware real foi exercitada pelo autor em testes manuais — faça "Ler do pedal" antes de gravar.
- O protocolo não oferece reordenação da cadeia (`CAPABILITIES.chainReorder = false`); só a posição visual dos nós pode ser arrastada. O canvas segue a ordem do painel, não uma ordem de processamento confirmada.
- Nomes de IR e origem (URL/arquivo) são metadados locais do editor (o registro do pedal não guarda nome); a distância (%) fica gravada no registro de cada IR e só é reenviada ao pedal ao gravar o IR.
- Presets de fábrica, restauração de banco/IRs, reset de fábrica e atualização de firmware não estão implementados (firmware é intencionalmente deixado de fora).
- O seletor A/B/C do pedal não muda pelo protocolo; ele só escolhe qual preset o editor está editando.
- Web MIDI não funciona no Safari nem em iOS; no Firefox exige o complemento de permissão por site e pode não oferecer o aviso em algumas configurações — Chrome/Edge é o caminho recomendado.
- Se o editor estiver aberto dentro do preview do v0 (iframe), o navegador pode bloquear o Web MIDI. Use o botão "Abrir editor em nova aba".
