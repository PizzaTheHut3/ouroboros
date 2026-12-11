import { defineConfig } from 'vite'
import recordingsPlugin from './server/recordings.js' // hydra@home: record button
import { readFileSync } from 'fs'

// hydra@home: GitHub Pages build. index.html loads the engine from /node_modules as a plain script (change 1),
// which `vite build` can't bundle and leaves pointing at a folder the built site doesn't have.
// For the build, copy hydra-synth.js next to index.html and point the tag at it.
const ENGINE_TAG = '/node_modules/hydra-synth/dist/hydra-synth.js'
function engineForBuild() {
    return {
        name: 'ouroboros-engine-for-build',
        apply: 'build',
        transformIndexHtml(html) {
            return html.replace(`src="${ENGINE_TAG}"`, 'src="./hydra-synth.js"')
        },
        generateBundle() {
            this.emitFile({
                type: 'asset',
                fileName: 'hydra-synth.js',
                source: readFileSync(new URL('./node_modules/hydra-synth/dist/hydra-synth.js', import.meta.url))
            })
        }
    }
}

export default defineConfig({
    //define: { global: {} },
    base: '',
    plugins: [recordingsPlugin(), engineForBuild()],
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