import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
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
