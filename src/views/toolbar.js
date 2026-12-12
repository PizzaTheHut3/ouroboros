import html from 'choo/html'

// hydra@home: record button (src/lib/recorder.js)
function recordIcon (state, icon) {
    const phase = state.recorder && state.recorder.phase
    if (phase === 'recording') return icon("record", "fa-stop recording", 'stop recording (keeps what was recorded)', 'recorder: toggle')
    if (phase === 'countdown') return icon("record", "fa-stop recording", 'cancel recording', 'recorder: toggle')
    if (phase === 'setup') return icon("record", "fa-circle", 'close the recording options', 'recorder: toggle')
    return icon("record", "fa-circle", "record a video (choose length, sound and size first)", 'recorder: toggle')
}

export default function toolbar(state, emit) {
    const hidden = state.showInfo ? 'hidden' : ''

    const { t } = state.translation

    const dispatch = (eventName) => (e) => emit(eventName, e)

    const icon = (id, className, title, event) => html`
        <i id="${id}-icon" class="fas icon ${className}" title="${title}" onclick=${dispatch(event)} aria-hidden="true"></i>`

    

    const toggleInfo = state.showInfo ? icon("close", "fa-times", t('toolbar.hide-info'), 'ui: toggle info') : icon("close", "fa-question-circle", t('toolbar.show-info'), 'ui: toggle info') 
    
    const toggleExtensions = !state.showExtensions ? icon("add", "fa-solid fa-puzzle-piece", t('toolbar.load-extension'), 'ui: show extensions') : icon("close", "fa-question-circle", t('toolbar.show-info'), 'ui: hide extensions')  

    // hydra@home: buttons can be hidden from the settings panel's "toolbar" page
    // (src/stores/toolbar-store.js). A button whose window is open stays, so
    // that window can still be closed.
    const tb = state.toolbar || { hidden: {}, collapsed: false }
    const show = (id, forced = false) => forced || !tb.hidden[id]

    // hydra@home: the » button collapses everything else (public/css/toolbar.css)
    const collapseButton = html`
        <i id="toolbar-toggle-icon" class="fas icon fa-angle-double-right${tb.collapsed ? ' collapsed' : ''}"
           title="${tb.collapsed ? 'show the buttons' : 'hide the buttons'}" onclick=${dispatch('toolbar: toggle collapsed')} aria-hidden="true"></i>`

    return html`<div id="toolbar-container">
        <div id="toolbar-items" class="${tb.collapsed ? 'collapsed' : ''}">
        <div class="toolbar-items-inner">
        ${show('run') ? icon("run", `fa-play-circle ${hidden}`, t('toolbar.run'), 'editor: eval all') : ''}
        ${show('clear') ? icon("clear", `fa fa-trash ${hidden}`, t('toolbar.clear'), 'clear all') : ''}
        ${show('add', state.showExtensions) ? toggleExtensions : ''}
        ${show('shuffle') ? icon("shuffle", `fa-random`, t('toolbar.shuffle'), 'gallery:showExample') : ''}
        ${show('slideshow', state.slideshow && state.slideshow.playing) ? icon("slideshow", "fa-images" + (state.slideshow && state.slideshow.playing ? ' icon-on' : ''), state.slideshow && state.slideshow.playing ? 'stop slideshow (Esc)' : 'start slideshow of your sketches', 'slideshow: toggle') : ''}
        ${show('mutator') ? icon("mutator", `fa-dice ${hidden}`, t('toolbar.random'), 'editor: randomize') : ''}
        ${'' /* Ouroboros: the "share to gallery" button was removed at Joel's request (2026-12-12) */}
        ${show('record', state.recorder && ['setup', 'countdown', 'recording'].includes(state.recorder.phase)) ? recordIcon(state, icon) : ''}
        ${show('display', state.displayOpen) ? icon("display", "fa-tv" + (state.displayOpen ? ' icon-on' : ''), state.displayOpen ? 'close display window' : 'open display window', 'display: toggle') : ''}
        ${state.displayOpen ? icon("display-code", "fa-code" + (state.displayShowCode ? ' icon-on' : ' icon-off'), state.displayShowCode ? 'hide code on display' : 'show code on display', 'display: toggle code') : ''}
        ${icon("settings", "fa-cog" + (state.showSettings ? ' icon-on' : ''), state.showSettings ? 'close settings' : 'settings: editor, slideshow, toolbar', 'ui: toggle settings')}
        ${show('reference', state.showReference) ? icon("reference", "fa-book", state.showReference ? 'hide function reference' : 'show function reference', 'ui: toggle reference') : ''}
        ${show('request', state.showRequest) ? icon("request", "fa-ticket-alt" + (state.showRequest ? ' icon-on' : ''), state.showRequest ? 'close the request form' : 'send a request or bug report (opens a GitHub issue)', 'ui: toggle request') : ''}
        ${show('info', state.showInfo) ? toggleInfo : ''}
        </div>
        </div>
        ${collapseButton}
    </div>`

    //        ${icon("share", `fa-upload ${hidden}`, t('toolbar.upload'), 'gallery:shareSketch')}

}