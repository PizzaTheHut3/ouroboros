// Ouroboros (hydra@home): builds the link for the toolbar's request button
// (src/views/RequestPanel.js). The panel never talks to the GitHub API: the app
// is public on GitHub Pages, so no token can live in it. Instead it opens
// GitHub's own "new issue" page with the title, text and label filled in, and
// the user presses "Create" there (signed in to GitHub).

export const REPO = 'PizzaTheHut3/ouroboros'
export const NEW_ISSUE_URL = `https://github.com/${REPO}/issues/new`

// kinds of request -> the repo's labels (GitHub's default label set)
export const KINDS = [
  { id: 'feature', label: 'idea', githubLabel: 'enhancement' },
  { id: 'bug', label: 'bug', githubLabel: 'bug' },
  { id: 'question', label: 'question', githubLabel: 'question' },
]

// GitHub refuses very long links (about 8 KB); stay under this
export const MAX_URL_LENGTH = 7500

const fence = (code) => {
  // a fence longer than any run of backticks in the code
  const runs = code.match(/`+/g) || []
  const n = Math.max(3, ...runs.map((r) => r.length + 1))
  return '`'.repeat(n)
}

// facts that help with a bug report; nothing private (host only, no ?code=)
export function environmentInfo (win = window) {
  const nav = win.navigator || {}
  const scr = win.screen || {}
  const lines = [
    `- Page: ${win.location ? win.location.host + win.location.pathname : 'unknown'}`,
    `- Browser: ${nav.userAgent || 'unknown'}`,
    `- Screen: ${scr.width}×${scr.height}, window ${win.innerWidth}×${win.innerHeight}, pixel ratio ${win.devicePixelRatio || 1}`,
  ]
  return lines.join('\n')
}

// -> { url, codeCut } ; codeCut = the code didn't fit in the link
export function buildIssueUrl ({ kind = 'feature', title = '', description = '', code = '', info = '' }) {
  const k = KINDS.find((x) => x.id === kind) || KINDS[0]
  const parts = (codeText, cut) => {
    const body = [description.trim() || '_(no description)_']
    if (cut) {
      body.push('', '**Code:** too long for a link, so it was copied to the clipboard. Paste it here:', '', '')
    } else if (codeText) {
      const f = fence(codeText)
      body.push('', '**Code:**', '', f + 'js', codeText, f)
    }
    if (info) body.push('', '<details><summary>Browser and app</summary>', '', info, '', '</details>')
    body.push('', '_Sent from the Ouroboros request button._')
    const params = new URLSearchParams()
    params.set('title', title.trim() || `${k.label}: (no title)`)
    params.set('body', body.join('\n'))
    params.set('labels', k.githubLabel)
    return `${NEW_ISSUE_URL}?${params.toString()}`
  }
  const code0 = code.replace(/\s+$/, '')
  let url = parts(code0, false)
  let codeCut = false
  if (code0 && url.length > MAX_URL_LENGTH) {
    url = parts('', true)
    codeCut = true
  }
  if (url.length > MAX_URL_LENGTH) {
    // the description itself is too long: cut it (very rare)
    const over = url.length - MAX_URL_LENGTH
    const d = description.slice(0, Math.max(0, description.length - Math.ceil(over / 3) - 50)) + '\n\n_(cut: too long for a link)_'
    return { url: buildIssueUrl({ kind, title, description: d, code, info }).url, codeCut, descriptionCut: true }
  }
  return { url, codeCut }
}
