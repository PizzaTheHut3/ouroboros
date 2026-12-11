import { log } from './log.js'
import { fillEmptyArgs } from '../../lib/empty-args.js' // Local change: osc(, 1) keeps defaults

export default {
  eval: (arg, callback) => {
    var self = this
    // Local change: empty arguments (osc(, 1)) become undefined, which keeps the default
    arg = fillEmptyArgs(arg)

    // wrap everything in an async function
  var jsString = `(async() => {
    ${arg}
})().catch(${(err) => log(err.message, "log-error")})`
    var isError = false
    try {
      window.eval(jsString)
      // log(jsString)
      log('')
    } catch (e) {
      isError = true
      console.log("logging", e)
      // var err = e.constructor('Error in Evaled Script: ' + e.message);
      // console.log(err.lineNumber)
      log(e.message, "log-error")
      //console.log('ERROR', JSON.stringify(e))
    }
  //  console.log('callback is', callback)
    if(callback) callback(jsString, isError)
  }
}
