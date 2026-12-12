// hydra-iterate: hydra@home built-in helpers for automatic patches.
// Built-in versions of the patterns in the Hydra guide "Automatic patches"
// (iteration, map/reduce layering, conditionals), plus seedable randomness.
// Plain JavaScript: these build ordinary Hydra chains and add no shader code.
//
//   src.iterate(n, (s, i, t) => s.rotate(i))     apply a step n times (i = 1..n, t = i/n)
//   src.fromText("abc", (s, code, i) => ...)     one step per character code
//   stack(n, (i, t) => source, mode, amount)     build n layers and combine them
//   when(cond, a, b)                             live value: a while cond is true, else b
//   every(beats, v1, v2, ...)                    live value: next value every `beats` beats
//   seed(n) / rand(min, max) / pick(array)       repeatable randomness for generating patches
{
    const hydra = window.hydraSynth;
    const scope = hydra.sandbox.makeGlobal ? window : hydra.synth;
    const proto = hydra.generator.sourceClass.prototype;

    const isSource = (x) => x && typeof x === "object" && Array.isArray(x.transforms);
    const resolve = (v) => (typeof v === "function" ? v() : v);

    const check = (name, value, i) => {
        if (value === undefined) return null; // step returned nothing: keep the chain as it was
        if (!isSource(value)) {
            throw new Error(`${name}: the step must return a Hydra source (step ${i} returned ${typeof value})`);
        }
        return value;
    };

    // ---- array inputs: one shader variant per array value ------------------
    //
    // iterate([2, 4, 6], step) and stack([2, 3], make) / stack(n, make, ['add', 'diff'])
    // change the *structure* of the shader, so each array value needs its own shader.
    // They return a "variants" object: chaining more methods applies them to every
    // variant, and .out() hands all of them to the background loader, which compiles
    // all of them before showing anything, then draws one per frame, stepping on the
    // beat like Hydra's number arrays (respects .fast() and .offset(), bpm and speed).

    // Hydra's own array timing (hydra-synth array-utils getValue):
    //   index = floor(time * speed * bpm / 60 + offset) % length
    const beatIndex = (arr, length) => () => {
        const speed = arr._speed ? arr._speed : 1;
        const index = hydra.synth.time * speed * (hydra.synth.bpm / 60) + (arr._offset || 0);
        return ((Math.floor(index) % length) + length) % length;
    };

    // Hydra chain methods change the chain they're called on, so each variant
    // starts from its own copy of the source.
    const cloneSource = (src) => {
        const c = Object.create(Object.getPrototypeOf(src));
        Object.assign(c, src);
        c.transforms = src.transforms.slice();
        return c;
    };

    let warnedNested = false;
    const makeVariants = (sources, chooser) => new Proxy({}, {
        get (_, prop) {
            if (prop === "__variants") return sources;
            if (prop === "out") return (output) => outVariants(sources, output, chooser);
            if (prop === "transforms") {
                // used as an input to another function (e.g. osc().modulate(iterate([...])))
                if (!warnedNested) {
                    console.warn("[hydra-iterate] array inputs only switch when they are the chain sent to .out(); used inside another source, the first value is used");
                    warnedNested = true;
                }
                return sources[0].transforms;
            }
            const first = sources[0][prop];
            if (typeof first === "function") {
                return (...args) => makeVariants(sources.map((s) => s[prop](...args)), chooser);
            }
            return first;
        }
    });

    const isVariants = (x) => x && typeof x === "object" && Array.isArray(x.__variants);

    // Fallback when the background loader isn't available: compile now (blocking).
    const outVariants = (sources, output, chooser) => {
        const loader = window.hydraHomeLoader;
        if (loader && loader.outVariants) return loader.outVariants(sources, output, chooser);
        output = output || sources[0].defaultOutput;
        const draws = sources.map((s) => {
            const glsl = s.glsl(output);
            s.synth.currentFunctions = [];
            output.render(glsl);
            return output.draw;
        });
        output.draw = (props) => draws[chooser()](props);
    };

    // ---- iteration -------------------------------------------------------

    const iterateOnce = (s, n, step) => {
        const count = Math.max(0, Math.floor(resolve(n)));
        for (let i = 1; i <= count; i++) {
            s = check("iterate", step(s, i, i / count), i) || s;
        }
        return s;
    };

    // Apply `step` n times. i counts from 1 (a 0 often cancels an effect), t = i / n.
    // n can be an array: iterate([2, 4, 6], step) steps through 2, 4, 6 iterations on the beat.
    proto.iterate = function (n = 3, step = (s) => s) {
        if (Array.isArray(n)) {
            if (n.length === 0) return this;
            const variants = n.map((count) => iterateOnce(cloneSource(this), count, step));
            return makeVariants(variants, beatIndex(n, n.length));
        }
        return iterateOnce(this, n, step);
    };

    // One step per character of `str`, passing its character code.
    proto.fromText = function (str = "", step = (s) => s) {
        let s = this;
        [...String(str)].forEach((ch, i) => {
            s = check("fromText", step(s, ch.codePointAt(0), i, ch), i) || s;
        });
        return s;
    };

    // ---- layering (map + reduce) -----------------------------------------

    // Build n layers with make(i, t) (i = 1..n, t = i/n) and combine them with
    // any blend function: "add", "layer", "blend", "mult", "diff", "sub", "mask"...
    // n and mode can be arrays: stack([2, 4], make) or stack(3, make, ['add', 'diff'])
    // step through their values on the beat. With both as arrays they step together,
    // timed by n's array.
    scope.stack = function (n = 3, make, mode = "add", amount) {
        if (typeof make !== "function") throw new Error("stack: second argument must be a function (i, t) => source");
        if (Array.isArray(n) || Array.isArray(mode)) {
            const ns = Array.isArray(n) ? n : [n];
            const modes = Array.isArray(mode) ? mode : [mode];
            const length = Math.max(ns.length, modes.length);
            if (!ns.length || !modes.length) return scope.solid(0, 0, 0, 0);
            const variants = [];
            for (let k = 0; k < length; k++) {
                variants.push(stackOnce(ns[k % ns.length], make, modes[k % modes.length], amount));
            }
            return makeVariants(variants, beatIndex(Array.isArray(n) ? n : mode, length));
        }
        return stackOnce(n, make, mode, amount);
    };

    function stackOnce (n, make, mode, amount) {
        const count = Math.max(1, Math.floor(resolve(n)));
        let result = null;
        for (let i = 1; i <= count; i++) {
            const layer = check("stack", make(i, i / count), i);
            if (!layer) continue;
            if (!result) { result = layer; continue; }
            if (typeof result[mode] !== "function") throw new Error(`stack: unknown blend mode "${mode}"`);
            result = amount === undefined ? result[mode](layer) : result[mode](layer, amount);
        }
        return result || scope.solid(0, 0, 0, 0);
    };

    // ---- live conditionals -----------------------------------------------

    // A value that is re-checked every frame: a while cond() is true, otherwise b.
    // cond, a and b may each be a value or a function.
    scope.when = function (cond, a = 1, b = 0) {
        return () => (resolve(cond) ? resolve(a) : resolve(b));
    };

    // A value that steps through `values` every `beats` beats (uses bpm and speed).
    scope.every = function (beats = 1, ...values) {
        if (!values.length) values = [0, 1];
        return () => {
            const beat = (hydra.synth.time * hydra.synth.bpm) / 60;
            const idx = Math.floor(beat / Math.max(0.0001, resolve(beats)));
            return resolve(values[((idx % values.length) + values.length) % values.length]);
        };
    };

    // ---- seedable randomness (for generating patches) ----------------------

    // mulberry32: small, fast, good enough for visuals
    const makeRng = (a) => () => {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    let rng = Math.random;

    // seed(n): same seed gives the same sequence (and so the same generated patch).
    // seed() with no argument goes back to fully random.
    scope.seed = function (n) {
        rng = n === undefined ? Math.random : makeRng(Math.floor(Number(n) * 1000) || 1);
        return n;
    };
    scope.rand = function (min = 0, max = 1) {
        return min + rng() * (max - min);
    };
    scope.pick = function (arr) {
        return arr[Math.floor(rng() * arr.length)];
    };

    console.log("[hydra-iterate] loaded");
}
