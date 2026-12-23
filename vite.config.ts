import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    // Host do preview do v0; localhost continua liberado por padrão.
    allowedHosts: ['prototipo-editor-m-vave-2baefb9c35debebe.v0.build'],
  },
})
