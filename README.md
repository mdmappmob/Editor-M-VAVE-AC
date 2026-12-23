# Cube Baby AC Editor

Editor visual para o pedal **M-VAVE Cube Baby AC** (violão acústico): uma réplica do painel amarelo do pedal com os 10 controles reais, um canvas de nós estilo BlackboxEdit e comunicação **USB-MIDI (Web MIDI + SysEx)** direto do navegador — com modo simulado para usar sem pedal, relay Wi-Fi para controlar pelo celular e um diagnóstico embutido.

- Produção: <https://editor-m-vave-ac.vercel.app>
- Repositório: <https://github.com/mdmappmob/Editor-M-VAVE-AC>

![Interface do Cube Baby AC Editor no desktop](docs/screenshot-desktop.png)

## Índice

- [O que é](#o-que-é)
- [Recursos](#recursos)
- [Requisitos](#requisitos)
- [Como rodar](#como-rodar)
- [Instalação no Windows](#instalação-no-windows)
- [Como conectar o pedal (USB)](#como-conectar-o-pedal-usb)
- [Relay Wi-Fi (celular ou outro aparelho)](#relay-wifi-celular-ou-outro-aparelho)
- [Usando o editor](#usando-o-editor)
- [Protocolo implementado](#protocolo-implementado)
- [Simulado vs. real](#simulado-vs-real)
- [Segurança](#segurança)
- [Testes](#testes)
- [Publicação](#publicação)
- [Limitações conhecidas](#limitações-conhecidas)
- [Créditos](#créditos)

## O que é

O Cube Baby AC é um pedal multiefeitos para violão com 10 controles: **VOLUME, IR CAB, TIME, SPACE, MOD, ANTI FB, COMP, BASS, MID, TREB**. O CubeSuite (oficial, só Windows) edita o pedal por USB-MIDI usando SysEx proprietário. Este projeto faz o mesmo pelo **navegador**, sem instalar nada no pedal e sem depender do CubeSuite:

- mostra o painel do pedal com knobs de verdade (arrastar, roda do mouse ou teclado);
- mostra a cadeia de efeitos como nós conectados, com cada nó expondo os mesmos valores do painel;
- lê e grava os presets A/B/C;
- grava IRs personalizados (`.wav` em qualquer taxa comum; 44,1 kHz é reamostrado para 48 kHz) nos 8 slots, sempre com backup do slot antes;
- edita ao vivo (o som muda na hora, mas só persiste ao gravar o preset);
- funciona em **modo simulação** (sem pedal) com dois presets reais de exemplo capturados do AC;
- fala **USB-MIDI real** no Chrome/Edge do desktop e pode ser usado pelo **celular via relay Wi-Fi** num PC ligado ao pedal.

## Recursos

- **Painel fiel ao pedal:** 10 knobs com faixas reais do protocolo, LEDs A/B/C, IR personalizado, Distância (%) ajustável também no topo e IR CAB.
- **Cadeia de efeitos:** nós de Volume, IR Cab, Delay, Reverb, Mod, Anti-FB, Comp e EQ 3 bandas, ligados em série, com sliders e toggles sincronizados com o painel. No desktop é um canvas de nós arrastável (a ordem de processamento é fixa); no celular/tablet vira uma lista de cartões em tamanho real, com rolagem natural da página.
- **Presets A/B/C:** "Ler do pedal" e "Gravar no pedal" com confirmação e releitura de verificação.
- **Biblioteca de IRs:** slots 1–8 (IR CAB 0 = sem IR), lista com nome/origem/distância de cada IR, upload de `.wav` (PCM 16/24/32 ou float 32, qualquer taxa de 8 a 384 kHz; taxas diferentes de 48 kHz são reamostradas com sinc janelado) com backup automático do slot em WAV, apagar setor + gravar registro + verificação. Nome e origem ficam guardados por slot neste navegador e podem ser exportados/importados em JSON (só metadados).
- **Modo simulação completo:** sem pedal, tudo funciona (knobs, nós, toggles, presets, IR) num pedal virtual em memória; banner "Modo simulação — nenhum pedal conectado".
- **Diagnóstico:** botão "Testar pedal" executa identify, leitura do chip/firmware, status, os 3 presets e os 8 IRs, mostrando cada passo com ok/falha.
- **Log SysEx em hex:** tudo que entra e sai em tempo real, com botões de copiar e limpar; campo de envio manual de bytes (com travas de segurança).
- **Relay Wi-Fi:** um servidor Node local (`relay/server.mjs`) abre o MIDI no PC, serve o app e o WebSocket para o celular na mesma rede.

## Requisitos

- **Node.js 22.12+** (recomendado 24 LTS) e **pnpm** (`npm install -g pnpm`). Sem pnpm, `npm install` também funciona.
- **Navegador:** Chrome ou Edge no desktop para USB-MIDI (Web MIDI + SysEx). Firefox tem Web MIDI com um complemento de permissão por site e pode não exibir o aviso; Safari não suporta Web MIDI.
- **Para o relay Wi-Fi:** Node no PC e um celular/tablet na mesma rede Wi-Fi (qualquer navegador).
- **No Windows:** feche o **CubeSuite.exe** antes de conectar — ele disputa a porta MIDI.

## Como rodar

```bash
pnpm install
pnpm run dev      # http://localhost:3000
pnpm test         # 40 testes: vetores reais do CubeSuite + cliente contra pedal simulado
pnpm run build    # typecheck + build de produção (dist/)
pnpm run relay    # relay Wi-Fi (precisa de "cd relay && npm install" e do build acima)
```

Os mesmos scripts funcionam com `npm run <script>` (ex.: `npm run relay`, `npm run build`, `npm run dev`) — útil no Windows quando o `pnpm` não é reconhecido no PowerShell.

Abra `http://localhost:3000` no Chrome ou Edge.

## Instalação no Windows

1. Instale o **Node.js 24 LTS** (ou 22 LTS recente) de <https://nodejs.org> — vem com o `npm`.
2. Baixe o ZIP do projeto (ou clone o repositório) e extraia em uma pasta, por exemplo `D:\Músico\cube-baby-ac-editor`. Confirme que o `package.json` está **diretamente** dentro dela.
3. Abra o PowerShell nessa pasta (Shift + clique direito → "Abrir janela do PowerShell aqui") e rode:

   ```powershell
   npm install -g pnpm
   pnpm install
   pnpm run dev
   ```

   - Se o PowerShell bloquear o `pnpm.ps1` ("a execução de scripts foi desabilitada neste sistema"), use `pnpm.cmd install` e `pnpm.cmd run dev`, ou rode uma vez `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.
   - Se aparecer **"pnpm não é reconhecido"**: feche e reabra o PowerShell depois do `npm install -g pnpm` (para recarregar o PATH) ou simplesmente troque por `npm`: `npm install`, `npm run dev`, `npm run build`, `npm run relay`.
   - Alternativa sem pnpm: `npm install` e `npm run dev`.
4. Abra `http://localhost:3000` no Chrome ou Edge. Se o Windows perguntar sobre o firewall, permita em redes privadas.
5. Testes do protocolo (não precisam do pedal): `pnpm test` (40 testes).
6. **Relay Wi-Fi (celular):** uma vez, `cd relay` e `npm install`; depois, na raiz, `pnpm run build` e `pnpm run relay`. Abra no celular o endereço impresso (veja [Relay Wi-Fi](#relay-wifi-celular-ou-outro-aparelho)).

## Como conectar o pedal (USB)

1. **Feche o CubeSuite.exe.** A porta USB-MIDI só pode ser aberta por um programa por vez; se estiver ocupada, o editor mostra "Porta MIDI ocupada".
2. Ligue o Cube Baby AC via cabo USB (**o Bluetooth do pedal é só áudio**; não há MIDI por Bluetooth).
3. Clique em **Conectar via USB-MIDI** e aceite a permissão MIDI **com SysEx**.
   - Chrome/Edge: se a permissão foi negada antes, libere em "Permissões do site" → **Dispositivos MIDI** → Permitir (ou `chrome://settings/content/midi`), recarregue e conecte de novo.
   - Firefox: aceite o aviso de **complemento de permissão do site** que aparece ao conectar. Se ele não aparecer, remova o complemento em `about:addons` → Extensões e tente novamente; se continuar sem aviso, use Chrome ou Edge.
4. As portas aparecem como `USB2.0 Device` (SmartlinkTechnology, USB `301a:5555`) e são detectadas automaticamente; se não forem, selecione entrada/saída manualmente e clique em "Abrir portas".
5. O editor faz o handshake: `identify` (0x11) → informações do dispositivo (banco 0, `0x2100`) → confere o chip `0x4FCE` (Cube Baby AC). O painel direito mostra modelo, firmware, chip e base da área de IR. Outro modelo é recusado.
6. Ao conectar, o preset do slot ativo é lido automaticamente (se não houver alterações locais não gravadas). Depois use "Ler do pedal", "Gravar no pedal" e, se algo falhar, **DIAGNÓSTICO → Testar pedal** + copiar o log.

## Relay Wi-Fi (celular ou outro aparelho)

O pedal não tem MIDI por Bluetooth (o Bluetooth dele é só áudio). Para controlar pelo celular sem cabo no celular, use o relay: o PC fica ligado ao pedal pelo USB, e o celular (ou outro PC/tablet na mesma rede) usa o app servido pelo próprio relay.

1. No PC com o pedal no USB (CubeSuite fechado), instale as dependências do relay uma vez: `cd relay && npm install`.
2. Compile o app: `pnpm run build`.
3. Rode `pnpm run relay` (ou `node relay/server.mjs`). Ele mostra algo como:

   ```
   MIDI aberto: USB2.0 Device MIDI 1 → USB2.0 Device MIDI 1
   Neste PC:    http://localhost:8787/?relay=1
   No celular:  http://192.168.0.10:8787/?relay=1  (mesma rede Wi-Fi)
   WebSocket:   ws://192.168.0.10:8787/ws
   ```

4. No celular (qualquer navegador — o relay não depende de Web MIDI), abra o endereço `http://SEU-IP:8787/?relay=1` e toque em **Conectar via relay** (a seção "Relay Wi-Fi" já abre com o endereço preenchido).
5. Pronto: knobs, presets, diagnóstico, IR e log funcionam pelo relay, com o mesmo protocolo e as mesmas travas de segurança do modo USB.

<img src="docs/screenshot-mobile.png" alt="Editor no celular" width="300" />

No Windows a porta MIDI do pedal aparece como **`USB-Midi`** (no Linux, `USB2.0 Device`); o relay detecta os dois automaticamente. Para ver o que o sistema expõe use `node relay/server.mjs --list`; para forçar um nome, `node relay/server.mjs --midi "USB-Midi"`.

Opções: `node relay/server.mjs --help` (`--port`, `--host`, `--midi "<nome>"`, `--dist`, `--token`), `--list` lista as portas MIDI, `--mock` usa um pedal falso para testes. `RELAY_TOKEN=segredo pnpm run relay` exige `?token=segredo` no endereço do WebSocket.

Observações:

- O app precisa ser aberto pelo endereço **http** do relay: páginas HTTPS (como o domínio da Vercel) não podem abrir `ws://` na rede local (bloqueio de conteúdo misto).
- Vários aparelhos podem ver o mesmo pedal pelo relay, mas as transações do app são serializadas uma por vez.
- Sem cabo nenhum (nem no PC) não é possível: o pedal só fala USB-MIDI.

### E levar só o pedal + celular (sem PC)?

O relay acima depende de um PC ligado ao pedal; ele serve para quem já tem o PC na rede. Sem PC:

- **Celular Android + cabo USB-C OTG:** o pedal é USB class-compliant e pode ser ligado direto no celular com um adaptador OTG. Abra <https://editor-m-vave-ac.vercel.app> no Chrome atual (HTTPS é obrigatório para Web MIDI), toque em **Conectar via USB-MIDI** e permita o MIDI. Isso depende de o Chrome Android expor dispositivos USB-MIDI conectados via OTG — não foi validado neste projeto; se o Chrome não listar a porta, é preciso um app Android nativo com `android.media.midi` (o projeto comunitário CubeControl tem APK para Android).
- **iPhone/iPad:** o Safari não tem Web MIDI; só com app nativo.
- **Sem fio de verdade, sem PC:** o Bluetooth do pedal é só áudio, então não há como falar MIDI com ele sem fio. Seria necessário um adaptador de hardware USB-host ↔ BLE-MIDI (ex.: CME WIDI Uhost) ligado no pedal + um app que fale BLE-MIDI no celular (este editor ainda não fala BLE-MIDI).

## Usando o editor

### Painel superior (amarelo)

- **Knobs:** clique e arraste para cima/baixo (Shift = ajuste fino), use a roda do mouse ou as setas do teclado (PageUp/PageDown, Home/End). Cada knob mostra o valor atual.
- **A / B / C:** escolhe qual preset você está editando (o seletor físico do pedal não muda pelo protocolo).
- **IR PERSONALIZADO / ORIGEM / DISTÂNCIA / IR CAB:** todos refletem o IR selecionado no IR CAB (slot 1–8): nome e origem são metadados locais de cada slot (o pedal não guarda nome; ao reconectar aparecem como "IR gravado"), e a **Distância (%) é por IR** — o slider do topo (`DISTÂNCIA · SLOT N`) ajusta o IR selecionado e é gravado no registro daquele slot; fica desabilitado em "Sem IR" ou slot vazio.

### Lateral esquerda — presets e IRs

- **Preset:** Ler do pedal / Gravar no pedal (pede confirmação; gravar relê e compara). O ponto vermelho indica alterações não gravadas.
- **IR CAB · slots 1–8:** escolhe o IR do preset (0 = sem IR; 1–8 = slot 1–8). A distância (%) aparece ao lado quando conhecida.
- **Metadados dos IRs:** botões **Exportar JSON** / **Importar JSON** ao lado da lista de slots. O JSON contém apenas `{ slot, name, source }` de cada IR (nunca o áudio); a importação mescla (o mesmo slot do arquivo sobrescreve o local) e ignora entradas inválidas. Nome e origem de cada slot ficam salvos no `localStorage` deste navegador e são reaplicados sempre que os slots são lidos do pedal.
- **IR personalizado (upload):** nome, origem e distância são o rascunho do **novo IR** para o slot escolhido em "Slot de destino" — trocar o slot recarrega esses campos com os metadados daquele slot. Arquivo `.wav` (PCM 16/24/32 ou float 32; 44,1 kHz, 48 kHz, 96 kHz… — taxas diferentes de 48 kHz são reamostradas para 48 kHz e o app avisa no preview), slot de destino e "Gravar IR". Antes de sobrescrever, o slot atual é lido e guardado como backup (WAV) — se o backup falhar, a gravação é cancelada. Ao gravar, o preset ativo passa a usar o IR (IR CAB = nº do slot, seção IR ligada), é aplicado ao vivo e salvo no pedal. O pedal guarda as primeiras 512 amostras a 48 kHz (~10,7 ms) do primeiro canal.

### Cadeia de sinal — efeitos

- **No desktop (mouse/trackpad):** canvas de nós; arraste os nós para organizar a visualização (a ordem de processamento é fixa — o protocolo não tem reordenação), use a roda/botões para zoom. As linhas ficam verdes quando o sinal está ativo e apagadas quando a seção está desligada.
- **No celular/tablet (toque):** a cadeia aparece como uma **lista vertical de cartões** em tamanho real, com os mesmos sliders e chaves — não precisa dar zoom nem arrastar o canvas, e a página rola naturalmente entre os efeitos e as demais seções.
- Os toggles ligam/desligam **seções do pedal**: IR (IR CAB), Ambiente (TIME · SPACE · MOD) e Tonalidade (ANTI FB · COMP · EQ). O Volume não tem chave de seção ("sempre ativo").

### Lateral direita — conexão, diagnóstico e log

- **Conexão MIDI:** status, ficha do dispositivo, conectar/desconectar, abertura manual de portas e ajuda de permissão.
- **Relay Wi-Fi:** endereço do WebSocket e botão "Conectar via relay".
- **Diagnóstico:** "Testar pedal" com a lista de passos ok/falha.
- **Log SysEx (hex):** tráfego em tempo real, copiar/limpar e envio de bytes brutos (simulação apenas registra).
- **Segurança:** resumo expansível das garantias do app.

## Protocolo implementado

Reconstruído a partir de engenharia reversa pública do CubeSuite V2.8.10 para o AC — [walbertfreitas/cubebaby-editor](https://github.com/walbertfreitas/cubebaby-editor) (`docs/PROTOCOL.md`, capturas USB + Ghidra, MIT) — e da família Cube Baby — [MrGariZack/cubecontrol](https://github.com/MrGariZack/cubecontrol) (MIT).

- **SysEx:** `F0 <pack7(quadro)> F7` — packing LSB-first de 7 bits (o `F0 00 32 …` das capturas é o resultado do packing; não é manufacturer ID).
- **Quadro:** `00 59 | CMD | LEN u24 LE | DATA | CHK`, `CHK = ~soma(DATA) & 0xFF`.
- **Comandos:** `0x11` identify, `0x12` status, `0x21` apagar setor (timeout 30 s), `0x22` escrever memória, `0x23` ler memória, `0x00` ACK (status 0 = ok).
- **Blocos:** chip `0x4FCE` usa escritas de 128 bytes e leituras de 113 (`bloco − 15`).
- **Presets:** banco 5, endereço 0, 48 bytes (A/B/C, 16 bytes cada). Offsets: `00` TREB, `01` MID, `02` BASS, `03` TIME, `04` MOD, `05` VOLUME, `06` ANTI FB, `07` SPACE, `08` COMP, `09` IR CAB, `0A` IR, `0B` Ambiente (TIME/SPACE/MOD), `0C` Tonalidade (ANTI FB/COMP/EQ).
- **Ao vivo:** escrita de 1 byte em banco 5, endereço `0x80000000 + slot*16 + offset` (RAM; não persiste até "Gravar no pedal").
- **Gravar preset:** lê os 48 bytes, substitui o slot, grava os 48 bytes, relê e compara.
- **Faixas:** VOLUME 0–127, IR CAB 0–8 (0 = sem IR; 1–8 = IRs 1–8), TIME 0–127, SPACE 0–31, MOD 0–15, ANTI FB 0–8, COMP 0–8, BASS/MID/TREB 0–127.
- **IRs:** 8 setores de 4 KB em banco 0 a partir de `irBase` (`0x69000` no AC). Registro de `0x808` bytes: flag `0`, float32 de distância (`% / 100`) em offset 4, 512 amostras float32 em offset 8; resto do setor apagado (`0xFF`). Como a distância fica no registro de cada slot, ela é **por IR**; editá-la pelo slider regrava só esse float32 no setor do slot (lê o registro, troca o campo, apaga o setor, regrava e relê para conferir; se falhar, restaura o registro original). Gravação: backup → apagar setor (`0x21`) → escrever (`0x22`) → reler e comparar → aplicar ao vivo (seção IR ligada + IR CAB = slot + 1) → gravar o preset ativo no banco 5 com esse IR CAB (para o som continuar sendo o novo IR ao trocar de preset ou religar o pedal).
- **Trava de segurança:** o cliente só apaga/escreve flash dentro da área de IRs (`irBase … irBase + 8×0x1000`); o firmware fica na mesma flash. Chip diferente de `0x4FCE` é recusado.

## Simulado vs. real

| Recurso | Modo simulação | Modo real (pedal conectado ou relay) |
|---|---|---|
| Knobs, sliders, toggles de seção, troca A/B/C | Pedal virtual em memória | Edição ao vivo via SysEx (`0x22` em `0x80000000+…`) |
| Ler / Gravar preset | Pedal virtual | `0x23` / `0x22` + releitura de verificação |
| Upload de IR (.wav, qualquer taxa → 48 kHz) + backup automático | Pedal virtual | Apagar setor + gravar `0x808` + verificação; backup antes |
| Metadados de IR (distância) | Sim | Lidos do registro no pedal |
| Handshake, detecção de chip, porta ocupada, desconexão | — | Sim |
| Diagnóstico ("Testar pedal") + copiar log | — | Sim |
| Envio de bytes brutos | Registra no log | Envia para a porta (com a trava de flash) |

Os dados iniciais do modo simulado são os **dois presets reais** do AC (Preset 1 → A, Preset 2 → B; C é uma cópia de A, pois não há dados reais para C).

## Segurança

O app traz uma seção **Segurança** expansível no fim da lateral direita com o resumo destas garantias.

- **Sem servidor:** o app é 100% estático e roda no navegador. Nenhum preset, IR ou log sai da máquina; não há telemetria, contas ou banco de dados.
- **Web MIDI só com permissão explícita:** o acesso a MIDI/SysEx só é pedido quando você clica em "Conectar via USB-MIDI", e o app abre apenas as portas MIDI que você escolher.
- **Trava de hardware:** o cliente só apaga/escreve flash dentro da área de IRs; chip diferente do AC é recusado; backup antes de sobrescrever IR. O envio manual de bytes recusa apagar setor (`0x21`) e escrever na flash fora da área de IRs.
- **Entrada não confiável:** o `.wav` é validado (RIFF/WAVE, bloco `fmt `/`data`, formato suportado, taxa entre 8 e 384 kHz), amostras NaN/Infinity são zeradas e o resultado é limitado a -1..1; texto do pedal é sempre renderizado como texto (sem `innerHTML`/`eval`).
- **Metadados de IR no navegador:** nome e origem de cada slot ficam no `localStorage` apenas deste navegador (nada é enviado). O JSON de exportar/importar contém só `slot`, `name` e `source` — nenhuma amostra de áudio.
- **Relay Wi-Fi é local e opcional:** o `relay/server.mjs` só serve `dist/` (sem travessia de diretório), aceita WebSocket apenas em `/ws`, limita mensagens a 1 MB e pode exigir token (`RELAY_TOKEN`). Ele escuta na rede local (`0.0.0.0`) por padrão — use em rede confiável ou restrinja com `--host 127.0.0.1`. As travas de flash/chip do app continuam valendo no modo relay.
- **Sem terceiros em tempo de execução:** as fontes são servidas pelo próprio app (`public/fonts/`), então a CSP não precisa liberar domínio externo.
- **Cabeçalhos no deploy (`vercel.json`):** CSP (`default-src 'self'`, `script-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Strict-Transport-Security` e `Permissions-Policy` liberando apenas `midi=(self)`.

## Testes

```bash
pnpm test
```

40 testes em Vitest: quadros reais capturados entre o CubeSuite e o AC (identify, status, leitura da flash, escrita ao vivo), codificação/decodificação de presets e registro de IR, reamostragem de WAV para 48 kHz (44,1 kHz e 96 kHz), biblioteca de metadados de IR em JSON (serializar/parsear, entradas inválidas, limites de tamanho, sem áudio), trava do envio manual de bytes e o cliente completo contra um pedal AC simulado (handshake, ler/gravar preset com releitura, escrita ao vivo, upload de IR com erase + verificação, distância por IR regravada sem alterar as amostras dos outros slots, recusa de chip errado). Para testar sem pedal físico, rode também `node relay/server.mjs --mock` e abra `http://localhost:8787/?relay=1`.

## Publicação

- O projeto está ligado ao GitHub `mdmappmob/Editor-M-VAVE-AC` e ao projeto Vercel `editor-m-vave-ac` (equipe `mdmappmob-3070s-projects`): cada push na branch `main` gera um deploy de produção em <https://editor-m-vave-ac.vercel.app>.
- Framework detectado como Vite (`pnpm install` + `pnpm run build`, saída em `dist/`). Cabeçalhos de segurança em `vercel.json`.
- Para publicar manualmente pela CLI: `vercel --prod --yes`.

## Limitações conhecidas

- Validado contra os quadros capturados do CubeSuite (testes) e contra um pedal AC simulado/MIDI mock; a gravação em hardware real foi exercitada pelo autor em testes manuais — faça "Ler do pedal" antes de gravar.
- O protocolo não oferece reordenação da cadeia (`CAPABILITIES.chainReorder = false`); só a posição visual dos nós pode ser arrastada. O canvas segue a ordem do painel, não uma ordem de processamento confirmada.
- Nomes de IR e origem (URL/arquivo) são metadados locais do editor: o registro do pedal não guarda nome. Eles ficam guardados **por slot no `localStorage` deste navegador** (reaplicados ao ler os slots do pedal) e podem ir para outro navegador/aparelho via **Exportar/Importar JSON**; sem isso, em outro navegador os slots aparecem como "IR gravado". A distância (%) fica no registro de cada IR e é editável por slot: ao soltar o slider, o editor regrava só esse campo no setor do slot (com releitura de verificação e restauração do registro original em caso de falha).
- Presets de fábrica, restauração de banco/IRs, reset de fábrica e atualização de firmware não estão implementados (firmware é intencionalmente deixado de fora).
- O seletor A/B/C do pedal não muda pelo protocolo; ele só escolhe qual preset o editor está editando.
- Sem cabo: o pedal não tem MIDI por Bluetooth. Pelo celular, o caminho é o **relay Wi-Fi** (PC ligado ao pedal por USB); USB-C OTG direto no celular depende do navegador/aparelho e não foi validado.
- Web MIDI não funciona no Safari nem em iOS; no Firefox exige o complemento de permissão por site e pode não oferecer o aviso em algumas configurações — Chrome/Edge é o caminho recomendado.
- Se o editor estiver aberto dentro do preview do v0 (iframe), o navegador pode bloquear o Web MIDI. Use o botão "Abrir editor em nova aba" ou o domínio de produção.

## Créditos

- Protocolo do Cube Baby AC: engenharia reversa de [walbertfreitas/cubebaby-editor](https://github.com/walbertfreitas/cubebaby-editor) (MIT) e [MrGariZack/cubecontrol](https://github.com/MrGariZack/cubecontrol) (MIT).
- Inspiração de interface: BlackboxEdit (canvas de nós).
- Este projeto não é afiliado à M-VAVE/Cuvave.
