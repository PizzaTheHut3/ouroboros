// hydra@home: thin bar across the top that fills up until the slideshow's next
// sketch. The slideshow store sets the fill's transform every frame, so choo
// must not re-render it (update returns false). Shown by body.slideshow-progress
// (public/css/slideshow.css).

import Component from 'choo/component'

export default class SlideshowBar extends Component {
  createElement () {
    const bar = document.createElement('div')
    bar.id = 'slideshow-bar'
    bar.setAttribute('aria-hidden', 'true')
    const fill = document.createElement('div')
    fill.id = 'slideshow-bar-fill'
    bar.appendChild(fill)
    return bar
  }

  update () {
    return false
  }
}
