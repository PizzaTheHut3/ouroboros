// hydra@home: save all the settings-panel settings to a file on the computer,
// and load them back. Used by the footer of the settings panel (Settings.js).
//
// File (JSON):
//   { app: 'ouroboros', kind: 'settings', version: 1, saved: <ISO date>,
//   (files saved before the rename say app: 'hydra@home'; they still load)
//     editor: {...},     // highlighting, colours, font, wrapping, cursor, mouse pointer
//     slideshow: {...},  // slideshow page
//     toolbar: {...} }   // toolbar page: which buttons show, collapsed or not
//
// Saving uses Chrome's save dialog (showSaveFilePicker) so you can choose where
// it goes; other browsers download it to the Downloads folder instead.

export const FILE_VERSION = 1

const today = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function buildSettingsFile ({ editor, slideshow, toolbar }) {
  return {
    app: 'ouroboros',
    kind: 'settings',
    version: FILE_VERSION,
    saved: new Date().toISOString(),
    editor,
    slideshow,
    toolbar,
  }
}

// Returns 'saved', 'downloaded' or 'cancelled'.
export async function saveSettingsFile (data) {
  const text = JSON.stringify(data, null, 2) + '\n'
  const name = `ouroboros-settings-${today()}.json`
  if (window.showSaveFilePicker) {
    let handle
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: 'Ouroboros settings', accept: { 'application/json': ['.json'] } }],
      })
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled'
      handle = null // picker not allowed here: fall back to a download
    }
    if (handle) {
      const w = await handle.createWritable()
      await w.write(text)
      await w.close()
      return 'saved'
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 500)
  return 'downloaded'
}

// Reads a chosen file. Throws an Error with a readable message if it isn't a
// Ouroboros settings file (or an older hydra@home one). Each part is checked again by whoever applies it.
export async function readSettingsFile (file) {
  if (file.size > 1024 * 1024) throw new Error('that file is too big to be a settings file')
  let data
  try {
    data = JSON.parse(await file.text())
  } catch (e) {
    throw new Error('that file isn\'t a settings file (not JSON)')
  }
  if (!data || !['ouroboros', 'hydra@home'].includes(data.app) || data.kind !== 'settings') {
    throw new Error('that file isn\'t an Ouroboros settings file')
  }
  if (!data.editor && !data.slideshow && !data.toolbar) throw new Error('that settings file is empty')
  return data
}
