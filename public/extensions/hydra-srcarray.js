// hydra-srcarray: hydra@home. src() with an array of outputs/sources that it
// switches between on the beat, with a choice of transition and easing.
//
//   src([o0, o1, o2]).out(o3)                       hard switch each beat (like a Hydra array)
//   src([o0, o1, o2], 'blend').out(o3)              crossfade from one to the next
//   src([o0, o1, o2], 'diff', 'easeInOutCubic')     transition style + speed curve
//   src([o0, o1, o2].fast(2), 'add', 'sin', 0.3)    .fast()/.offset() on the array; 0.3 = only the
//                                                   last 30% of each step is spent transitioning
//
// Arguments: src(inputs, mode = 'cut', ease = 'linear', transition = 1)
//   inputs      array of outputs or external sources (o0..o15, s0..s3). Like src(), it takes
//               textures, not chains: render a chain to an output first.
//   mode        how one input turns into the next:
//               'cut'   jump on the beat (default)
//               'blend' crossfade
//               'add'   both added together mid-way (brighter in the middle)
//               'diff'  the difference of the two mid-way
//               'layer' the next one is laid over the current one, which then fades out
//               'mult'  multiplied together mid-way
//               'sub'   the next one subtracted mid-way
//   ease        speed curve of the transition: Hydra's easing names ('linear', 'sin',
//               'easeInQuad', 'easeOutCubic', 'easeInOutCubic', ... 'easeInOutQuint'),
//               or a function t => t. Ignored for 'cut'.
//   transition  fraction of each step spent transitioning, 0..1 (default 1 = always moving),
//               the same as Hydra's array .smooth(amount).
//
// Timing is Hydra's own array timing (hydra-synth array-utils getValue):
//   index = time * speed * bpm / 60 + offset, where speed/offset come from .fast()/.offset()
// with the transition centred on the beat like .smooth()/.ease().
//
// It's one shader: every input is sampled once per pixel, and the current/next
// index and the transition amount are uniforms updated every frame, so switching
// never recompiles. Each array length gets its own helper function (_srcArray2,
// _srcArray3, ...), named with "_" so the reference panel hides it.
//
// src() itself is wrapped through a getter/setter on window.src, so hydra-wrap
// re-defining src (hydraWrap.setMirror() etc.) keeps the array version working.
{
    const hydra = window.hydraSynth;

    // hydra-synth's easing functions (lib/easing-functions.js; not exported globally)
    const EASE = {
        linear: (t) => t,
        easeInQuad: (t) => t * t,
        easeOutQuad: (t) => t * (2 - t),
        easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
        easeInCubic: (t) => t * t * t,
        easeOutCubic: (t) => (--t) * t * t + 1,
        easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
        easeInQuart: (t) => t * t * t * t,
        easeOutQuart: (t) => 1 - (--t) * t * t * t,
        easeInOutQuart: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - 8 * (--t) * t * t * t),
        easeInQuint: (t) => t * t * t * t * t,
        easeOutQuint: (t) => 1 + (--t) * t * t * t * t,
        easeInOutQuint: (t) => (t < 0.5 ? 16 * t * t * t * t * t : 1 + 16 * (--t) * t * t * t * t),
        sin: (t) => (1 + Math.sin(Math.PI * t - Math.PI / 2)) / 2,
    };
    const MODES = ["cut", "blend", "add", "diff", "layer", "mult", "sub"];
    const MAX_INPUTS = 15; // GPUs allow 16 textures per shader

    // GLSL that turns a (current), b (next) and t (0..1) into one colour
    const MIX_GLSL = `
        float ka = min(1.0, 2.0 * (1.0 - t));
        float kb = min(1.0, 2.0 * t);
        if (mode < 0.5) return a;                                   // cut
        if (mode < 1.5) return mix(a, b, t);                        // blend
        if (mode < 2.5) return a * ka + b * kb;                     // add
        if (mode < 3.5) return vec4(abs(a.rgb * ka - b.rgb * kb), max(a.a * ka, b.a * kb)); // diff
        if (mode < 4.5) {                                           // layer
            vec4 under = a * ka;
            float k = b.a * kb;
            return vec4(mix(under.rgb, b.rgb, k), clamp(under.a + k, 0.0, 1.0));
        }
        if (mode < 5.5) return t < 0.5 ? mix(a, a * b, 2.0 * t) : mix(a * b, b, 2.0 * t - 1.0); // mult
        vec4 d = vec4(a.rgb - b.rgb, a.a);                          // sub
        return t < 0.5 ? mix(a, d, 2.0 * t) : mix(d, b, 2.0 * t - 1.0);`;

    const currentWrapper = () =>
        (window.hydraWrap && typeof window.hydraWrap.currentWrapper === "string")
            ? window.hydraWrap.currentWrapper
            : "fract(_st)";

    // defines _srcArrayN for this length and wrap mode (again only if either changed)
    const defined = new Map(); // n -> wrapper it was defined with
    const defineFor = (n) => {
        const wrapper = currentWrapper();
        if (defined.get(n) === wrapper) return `_srcArray${n}`;
        const ks = Array.from({ length: n }, (_, k) => k);
        const pick = (which) => ks
            .map((k) => `c${k} * (1.0 - step(0.5, abs(${which} - ${k}.0)))`)
            .join(" + ");
        const glsl = `
        vec2 uv = ${wrapper.replace(/_st/g, "_st")};
        ${ks.map((k) => `vec4 c${k} = texture2D(tex${k}, uv);`).join("\n        ")}
        vec4 a = ${pick("idx")};
        vec4 b = ${pick("nxt")};
        ${MIX_GLSL}`;
        hydra.synth.setFunction({
            name: `_srcArray${n}`,
            type: "src",
            inputs: [
                ...ks.map((k) => ({ type: "sampler2D", name: `tex${k}`, default: NaN })),
                { type: "float", name: "idx", default: 0 },
                { type: "float", name: "nxt", default: 0 },
                { type: "float", name: "t", default: 0 },
                { type: "float", name: "mode", default: 0 },
            ],
            glsl,
        });
        defined.set(n, wrapper);
        return `_srcArray${n}`;
    };

    const isTexture = (x) => x && typeof x.getTexture === "function";

    const srcArray = (base, list, mode = "cut", ease = "linear", transition = 1) => {
        const n = list.length;
        if (n === 0) throw new Error("src([]): give at least one output, e.g. src([o0, o1])");
        list.forEach((x, k) => {
            if (!isTexture(x)) {
                throw new Error(`src([...]): item ${k + 1} isn't an output or source. Use outputs like o0 or sources like s0; to use a chain, send it to an output first (e.g. noise().out(o1), then src([o0, o1]))`);
            }
        });
        if (n > MAX_INPUTS) throw new Error(`src([...]): at most ${MAX_INPUTS} inputs (the graphics card allows 16 textures per shader)`);
        if (n === 1) return base(list[0]);
        if (!MODES.includes(mode)) throw new Error(`src([...], '${mode}'): unknown mode. Use one of: ${MODES.join(", ")}`);
        const easeFn = typeof ease === "function" ? ease : EASE[ease];
        if (!easeFn) throw new Error(`src([...], '${mode}', '${ease}'): unknown ease. Use one of: ${Object.keys(EASE).join(", ")}`);
        const smooth = Math.min(1, Math.max(0.001, Number(transition) || 1));
        const modeNum = MODES.indexOf(mode);

        // current / next index and transition amount, once per frame
        let cacheKey = null;
        let cache = { i: 0, j: 0, t: 0 };
        const state = ({ time, bpm }) => {
            const key = time + ":" + bpm;
            if (key === cacheKey) return cache;
            cacheKey = key;
            const speed = list._speed ? list._speed : 1;
            const index = time * speed * (bpm / 60) + (list._offset || 0);
            const wrap = (x) => ((x % n) + n) % n;
            if (modeNum === 0) {
                const i = wrap(Math.floor(index));
                cache = { i, j: i, t: 0 };
            } else {
                const _index = index - smooth / 2;
                const i = wrap(Math.floor(_index));
                const frac = _index - Math.floor(_index);
                let t = Math.min(frac / smooth, 1);
                try { t = easeFn(t); } catch (e) { t = 0; }
                if (!Number.isFinite(t)) t = 0;
                cache = { i, j: (i + 1) % n, t };
            }
            return cache;
        };

        const fn = defineFor(n);
        const gen = window[fn] || hydra.synth[fn];
        return gen(
            ...list,
            (p) => state(p).i,
            (p) => state(p).j,
            (p) => state(p).t,
            modeNum,
        );
    };

    // wrap window.src: arrays go to srcArray, everything else to the current src
    let baseSrc = window.src;
    const wrapped = (first, ...rest) =>
        Array.isArray(first) ? srcArray(baseSrc, first, ...rest) : baseSrc(first, ...rest);
    Object.defineProperty(window, "src", {
        configurable: true,
        enumerable: true,
        get: () => wrapped,
        set: (fn) => { if (typeof fn === "function" && fn !== wrapped) baseSrc = fn; },
    });

    window.hydraHomeSrcArray = { modes: MODES.slice(), eases: Object.keys(EASE) };
}
