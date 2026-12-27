import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync } from 'node:fs'
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'pdfjs-offline',
      writeBundle() {
        for (const name of ['cmaps', 'standard_fonts', 'LICENSE', 'wasm', 'iccs'])
          cpSync('node_modules/pdfjs-dist/' + name, 'dist/pdfjs/' + name, {
            recursive: true,
            filter: (f) => !f.includes('quickjs'),
          })
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          graph: ['@dagrejs/dagre'],
          validation: ['zod'],
          react: ['react', 'react-dom/client'],
          math: ['katex', 'rehype-katex', 'remark-math'],
          markdown: ['react-markdown'],
        },
      },
    },
  },
})
