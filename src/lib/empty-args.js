// Local change (Ouroboros): empty arguments keep the default input.
//
// `osc(, 1)` means "osc with its default frequency and sync 1", the same as `osc(60, 1)`.
// That's a syntax error in JavaScript, so two pieces make it work:
//
//  1. fillEmptyArgs(code): before the editor runs code, every empty slot in a call's
//     argument list becomes `undefined`: `osc(, 1)` → `osc(undefined, 1)`,
//     `shape(4, , .1)` → `shape(4, undefined, .1)`. Only code that doesn't parse is
//     touched, and only the spots that made it fail (inside parentheses, `,` right after
//     `(` or after another `,`), so valid code is never changed. Array holes `[1, , 2]`
//     are valid JavaScript and are left alone. Strings, template literals, comments and
//     regular expressions are skipped.
//
//  2. installDefaultForUndefined(hydra): stock Hydra uses whatever is passed, even
//     `undefined` (format-arguments.js only checks `userArgs.length > index`), which gives
//     a broken shader. Every shader function now swaps an `undefined` input for that
//     input's default when the step is added to a chain, for stock and extension functions
//     alike (they all go through the generator's source class and `transforms.push`).
//
// Plain JavaScript functions (render, iterate, instance, ...) need nothing extra: their
// default parameters already apply to `undefined`.

const REGEX_AFTER_WORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'case', 'do', 'else', 'yield', 'await'
])
const WORD_CHAR = /[A-Za-z0-9_$\u0080-￿]/
const SPACE = /\s/

function parses (code) {
  try {
    // Parsed, never run. The editor runs code inside an async function the same way.
    // eslint-disable-next-line no-new-func
    new Function('return (async () => {\n' + code + '\n})')
    return true
  } catch (e) {
    return false
  }
}

export function fillEmptyArgs (code) {
  if (typeof code !== 'string' || code.indexOf(',') < 0) return code
  if (parses(code)) return code

  const n = code.length
  const pieces = []
  let copied = 0
  const insertAt = (pos) => {
    pieces.push(code.slice(copied, pos), 'undefined')
    copied = pos
  }

  const stack = [] // '(', '[', '{' or '${' (a template literal substitution)
  let prev = '' // last significant token: a punctuator, or 'word' / 'kw' / 'str' / 'regex'
  let empty = false // inside (...) with nothing but space/comments since '(' or ','
  let i = 0

  const top = () => stack[stack.length - 1]
  const regexAllowed = () =>
    prev === '' || prev === 'kw' ||
    !(prev === 'word' || prev === 'str' || prev === 'regex' || prev === ')' || prev === ']')

  // Scans template text from j (just after '`' or after a substitution's '}').
  // Returns the index after the closing '`', or after '${' (pushing '${').
  const scanTemplate = (j) => {
    while (j < n) {
      const c = code[j]
      if (c === '\\') { j += 2; continue }
      if (c === '`') { prev = 'str'; return j + 1 }
      if (c === '$' && code[j + 1] === '{') { stack.push('${'); prev = '{'; return j + 2 }
      j++
    }
    return n
  }

  while (i < n) {
    const c = code[i]
    if (SPACE.test(c)) { i++; continue }
    if (c === '/' && code[i + 1] === '/') {
      const end = code.indexOf('\n', i)
      i = end < 0 ? n : end
      continue
    }
    if (c === '/' && code[i + 1] === '*') {
      const end = code.indexOf('*/', i + 2)
      i = end < 0 ? n : end + 2
      continue
    }

    if (c === ',') {
      if (top() === '(' && empty) insertAt(i)
      empty = top() === '('
      prev = ','
      i++
      continue
    }
    empty = false

    if (c === '(' || c === '[' || c === '{') {
      stack.push(c)
      prev = c
      empty = c === '('
      i++
    } else if (c === ')' || c === ']') {
      stack.pop()
      prev = c
      i++
    } else if (c === '}') {
      if (stack.pop() === '${') {
        i = scanTemplate(i + 1)
      } else {
        prev = '}'
        i++
      }
    } else if (c === '"' || c === "'") {
      let j = i + 1
      while (j < n && code[j] !== c && code[j] !== '\n') j += code[j] === '\\' ? 2 : 1
      i = j + 1
      prev = 'str'
    } else if (c === '`') {
      i = scanTemplate(i + 1)
    } else if (c === '/' && regexAllowed()) {
      let j = i + 1
      let inClass = false
      while (j < n && code[j] !== '\n') {
        const d = code[j]
        if (d === '\\') { j += 2; continue }
        if (d === '[') inClass = true
        else if (d === ']') inClass = false
        else if (d === '/' && !inClass) break
        j++
      }
      j++
      while (j < n && WORD_CHAR.test(code[j])) j++ // flags
      i = j
      prev = 'regex'
    } else if (WORD_CHAR.test(c)) {
      let j = i + 1
      while (j < n && WORD_CHAR.test(code[j])) j++
      prev = REGEX_AFTER_WORDS.has(code.slice(i, j)) ? 'kw' : 'word'
      i = j
    } else {
      prev = c
      i++
    }
  }

  if (!pieces.length) return code
  pieces.push(code.slice(copied))
  return pieces.join('')
}

// Swaps `undefined` inputs of a chain step for the input's default, in place.
function fillStep (step) {
  const inputs = step && step.transform && step.transform.inputs
  const args = step && step.userArgs
  if (!Array.isArray(inputs) || !Array.isArray(args)) return step
  for (let k = 0; k < args.length && k < inputs.length; k++) {
    if (args[k] === undefined) args[k] = inputs[k].default
  }
  return step
}

class TransformList extends Array {
  push (...steps) {
    steps.forEach(fillStep)
    return super.push(...steps)
  }
}

export function installDefaultForUndefined (hydra) {
  const generator = hydra && hydra.generator
  if (!generator || typeof generator.sourceClass !== 'function') return false
  const Base = generator.sourceClass
  // Generators look up `generator.sourceClass` on every call (`new this.sourceClass(...)`)
  // and setFunction adds methods to its prototype, so a subclass covers everything.
  // Methods already on Base.prototype (stock functions, extensions) are inherited.
  generator.sourceClass = class extends Base {
    constructor (obj) {
      super(obj)
      const list = new TransformList()
      this.transforms.forEach((t) => list.push(t))
      this.transforms = list
    }
  }
  return true
}
