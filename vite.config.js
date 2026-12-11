import { defineConfig } from 'vite'
import recordingsPlugin from './server/recordings.js' // hydra@home: record button

export default defineConfig({
    //define: { global: {} },
    base: '',
    plugins: [recordingsPlugin()],
    // Local fix: Vite 4 answers every origin with Access-Control-Allow-Origin: *, so any
    // website open in the browser could read files through the dev server while Ouroboros
    // runs. Nothing here needs cross-origin access (the display window is the same origin).
    server: { cors: false },
    define: {
        'process.env': {},
        // 'global.window': 'window'
        // global: {}
    },
    optimizeDeps: {
        esbuildOptions: {
            define: {
                global: 'globalThis'
            }
        }
    }
})