import { defineConfig } from 'vite'
import recordingsPlugin from './server/recordings.js' // hydra@home: record button

export default defineConfig({
    //define: { global: {} },
    base: '',
    plugins: [recordingsPlugin()],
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