import { ChevronDown, ShieldCheck } from 'lucide-react'

const ITEMS = [
  {
    title: 'Tudo fica na sua máquina',
    text: 'O app roda só no navegador, sem servidor: presets, IRs e logs não são enviados a lugar nenhum e não há telemetria nem contas.',
  },
  {
    title: 'MIDI só com a sua permissão',
    text: 'O acesso USB-MIDI/SysEx só é pedido quando você clica em “Conectar via USB-MIDI”, e o app abre apenas as portas que você selecionar.',
  },
  {
    title: 'Trava de hardware',
    text: 'Só a área de IRs da flash pode ser apagada ou escrita — o firmware nunca é tocado. Chip diferente do Cube Baby AC (0x4FCE) é recusado, e o slot atual é lido e guardado como backup antes de qualquer IR ser sobrescrito.',
  },
  {
    title: 'Envio manual de bytes é filtrado',
    text: 'O campo de bytes brutos recusa apagar setor de flash (0x21) e escrever na flash fora da área de IRs; escrever presets continua permitido.',
  },
  {
    title: 'Arquivos tratados como não confiáveis',
    text: 'O .wav é validado (RIFF/WAVE, bloco fmt/data, 48 kHz, PCM 16/24/32 ou float 32) e amostras NaN/Infinity viram zero. O texto vindo do pedal é sempre exibido como texto, sem HTML nem scripts.',
  },
  {
    title: 'Metadados de IR ficam só neste navegador',
    text: 'Nome e origem de cada IR são guardados no armazenamento local do navegador (nada sai da máquina); o pedal não armazena nomes. O Exportar/Importar JSON troca apenas esses metadados, sem amostras de áudio.',
  },
  {
    title: 'Relay Wi-Fi é opcional e local',
    text: 'O relay roda no seu PC, dentro da sua rede, só para levar MIDI entre o pedal e o navegador do celular. Use em rede confiável, prefira --host 127.0.0.1 ou defina RELAY_TOKEN, e lembre que páginas HTTPS não falam com ws:// local (conteúdo misto).',
  },
  {
    title: 'Sem terceiros e com cabeçalhos restritivos',
    text: 'Fontes e código são servidos pelo próprio app. No deploy, os cabeçalhos aplicam CSP, anti-clickjacking (frame-ancestors none), nosniff e Permissions-Policy liberando só midi=(self).',
  },
]

export function SecurityPanel() {
  return (
    <details className="group rounded-xl border border-border bg-background/60 open:bg-background">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-foreground outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-pedal [&::-webkit-details-marker]:hidden">
        <ShieldCheck className="size-4 shrink-0 text-active" aria-hidden="true" />
        <span className="flex-1">Segurança</span>
        <span className="text-[10px] font-normal text-muted">como o pedal e seus dados são protegidos</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="flex flex-col gap-2.5 border-t border-border px-3 py-3 text-[11px] leading-relaxed">
        {ITEMS.map((item) => (
          <li key={item.title}>
            <p className="font-semibold text-foreground">{item.title}</p>
            <p className="text-muted">{item.text}</p>
          </li>
        ))}
      </ul>
    </details>
  )
}
