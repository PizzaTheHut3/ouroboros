import { fillEmptyArgs } from '../lib/empty-args.js' // Local change: osc(, 1) keeps defaults

export default {
  eval: (arg, callback = () => {}) => {
    const info = {
      isError: false,
      codeString: '',
      errorMessage: ''
    }

    // Local change: empty arguments (osc(, 1)) become undefined, which keeps the default
    arg = fillEmptyArgs(arg)

    // wrap everything in an async function
    var jsString = `(async() => {
    ${arg}
})().catch(${(err) => { window._reportError(err) }})`
    try {
      window.eval(jsString)
    } catch (err) {
      info.errorMessage = err.message
    }
    info.codeString = jsString
    if (info.errorMessage.length > 0) info.isError = true
    callback(info)
  }
}
