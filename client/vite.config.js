import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] })
  ],
  server: {
    host: true,
    allowedHosts: ['moonscape-armless-alumni.ngrok-free.dev'],
    proxy: {
      '/auth': 'http://127.0.0.1:3300',
      '/user': 'http://127.0.0.1:3300',
      '/workspace': 'http://127.0.0.1:3300',
      '/schedule': 'http://127.0.0.1:3300',
      '^/notes/(sync|resources|notebooks|recycle-bin)(/|$)': 'http://127.0.0.1:3300',
      '/uploads': 'http://127.0.0.1:3300',
      '/rooms': 'http://127.0.0.1:3300',
      '/community': 'http://127.0.0.1:3300',
      '/ai': 'http://127.0.0.1:3300',
      '/health': 'http://127.0.0.1:3300',
      '/socket.io': { target: 'http://127.0.0.1:3300', ws: true },
    },
  },
})
