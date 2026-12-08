// hydra@home: the parts of the cursor settings that CodeMirror itself has to
// apply (the CSS parts are in public/css/cursor.css, set by applySettings).
//   - block / underline: the `cm-fat-cursor` class on the editor makes CodeMirror
//     size the cursor to the character under it
//   - blink: CodeMirror's cursorBlinkRate (0 = solid)
//   - line highlight: a background class on the cursor's line

const LINE_CLASS = 'hh-cursor-line'
const BLINK_RATE = 530 // CodeMirror's default

const hooked = new WeakSet()
let current = null // the cursor settings in use

function markLine (cm) {
  if (cm._hhCursorLine) {
    cm.removeLineClass(cm._hhCursorLine, 'background', LINE_CLASS)
    cm._hhCursorLine = null
  }
  if (!current || !current.lineHighlight) return
  const handle = cm.getLineHandleVisualStart(cm.getCursor().line)
  cm.addLineClass(handle, 'background', LINE_CLASS)
  cm._hhCursorLine = handle
}

export function applyCursorToEditor (cm, cursor) {
  if (!cm || !cursor) return
  current = cursor
  const wrapper = cm.getWrapperElement()
  wrapper.classList.toggle('cm-fat-cursor', cursor.style !== 'line')
  cm.setOption('cursorBlinkRate', cursor.blink ? BLINK_RATE : 0)
  if (!hooked.has(cm)) {
    hooked.add(cm)
    cm.on('cursorActivity', () => markLine(cm))
  }
  cm.operation(() => markLine(cm))
  cm.refresh() // redraw the cursor at its new size
}
