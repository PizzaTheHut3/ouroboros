// hydra-instance: written for hydra@home.
// Instancing: draw a source in every cell of a grid and give each copy its own
// position and its own inputs, in a single shader pass.
//
//   shape(3).instance(cols, rows, x, y, reach = 0, blend = 'add')
//   shape(3).instance(cols, rows, (i, j) => rotate(0, i + j), x, y, reach, blend)
//
// i = column from the left, j = row from the top, n = i + j * cols, all from 0.
//
// x and y move each copy, in cells (1 = one cell). Right and down are positive.
// They loop: values can grow forever (time * 0.5), and the grid wraps at its edges.
// Each can be
//   - a number: the same for every copy
//   - a function (i, j, n) => number, called for every copy each frame
//   - a Hydra array, e.g. [0, 0.5].fast(2): steps on the beat, the same for every copy
//
// Per-copy steps: a function (i, j, n) => steps, where steps are written like a
// chain without a source: rotate(i), scale(1 + j * 0.2).color(i / 3, 0, 1),
// modulate(noise(j + 1), 0.1) ... They're added to the end of the chain for each
// copy. Every copy must use the same functions in the same order; only their inputs
// differ. Inputs can be numbers or functions (() => time * i), checked every frame.
// Those inputs are stored per copy in a data texture, so it's still one shader pass.
//
// Why it's fast: layering N copies by hand evaluates the whole chain N times for
// every pixel. Here each pixel works out which cell it's in and evaluates the chain
// once (like repeat), reading that cell's values from small data textures that are
// refreshed from JavaScript each frame. Grid size doesn't change the cost.
//
// reach: how far a copy may move into its neighbours.
//   0 (default)  each copy stays in its own cell and wraps around inside it. 1 evaluation.
//   1            a copy is drawn while it's within 1 cell of its own (around the edges),
//                so it can overlap its neighbours. 9 evaluations.
//   2            within 2 cells. 25 evaluations.
// blend (reach 1 or 2): how overlapping copies combine: 'add' (default), 'layer',
//   'blend', 'mult', 'diff', 'sub', or any other combine method.

{
    const hydra = window.hydraSynth;
    const synth = hydra.synth;
    const regl = hydra.regl;
    const gl = regl._gl;
    const generators = hydra.generator.generators;
    const transforms = hydra.generator.glslTransforms;
    const proto = hydra.generator.sourceClass.prototype;

    const MAX_REACH = 4;
    const MAX_CELLS = 256 * 256;

    // ---- shader helpers -----------------------------------------------------

    // Offsets loop: the grid wraps around at its edges, so a copy that moves off one
    // edge comes back on the opposite one, and x / y can grow forever (time * 0.5).
    // Each offset is stored modulo the grid size, as a 16-bit fraction of it, packed
    // into 8-bit RGBA (x in R,G and y in B,A), and decoded into -grid/2 .. grid/2.
    // Decoded with highp: mediump can lose the low byte on some GPUs.
    // st -> the local 0..1 coordinates of the copy from the cell (ox, oy) away, where
    // that cell index wraps around the grid. It also records the copy's own cell in
    // the global _instCell, which per-copy inputs read (GLSL evaluates arguments left
    // to right, and this is always the innermost one).
    synth.setFunction({
        name: "_instanceCell",
        type: "coord",
        inputs: [
            { type: "sampler2D", name: "instData", default: NaN },
            { type: "float", name: "cols", default: 4 },
            { type: "float", name: "rows", default: 4 },
            { type: "float", name: "ox", default: 0 },
            { type: "float", name: "oy", default: 0 },
            { type: "float", name: "wrap", default: 1 },
        ],
        glsl: `
        vec2 _grid = vec2(cols, rows);
        vec2 _cell = floor(_st * _grid) - vec2(ox, oy);   // may be outside the grid
        vec2 _home = mod(_cell, _grid);                    // the copy that lives there
        _instCell = _home;
        highp vec4 _d = texture2D(instData, (_home + 0.5) / _grid);
        highp vec2 _off = vec2(_d.r * 65280.0 + _d.g * 255.0, _d.b * 65280.0 + _d.a * 255.0) / 65536.0 * _grid;
        _off -= _grid * step(_grid * 0.5, _off);
        vec2 _local = _st * _grid - _cell - _off;
        return wrap > 0.5 ? fract(_local) : _local;`,
    });

    // 1 inside a copy's own 0..1 box, else 0 (evaluated in the copy's local coordinates)
    synth.setFunction({
        name: "_instanceBox",
        type: "src",
        inputs: [],
        glsl: `
        return vec4(step(0.0, _st.x) * step(_st.x, 1.0) * step(0.0, _st.y) * step(_st.y, 1.0));`,
    });

    // Per-copy inputs: one float per (cell, slot), stored as IEEE 754 bytes in RGBA8
    // (little endian), in a texture (cols * slots) wide and rows high.
    const GLOBALS = `
  vec2 _instCell;
`;
    const PARAM_GLSL = `
  highp float _instP(sampler2D t, float slot, float slots, float cols, float rows) {
    highp vec4 b = floor(texture2D(t, vec2((_instCell.x * slots + slot + 0.5) / (cols * slots), (_instCell.y + 0.5) / rows)) * 255.0 + 0.5);
    highp float e = mod(b.a, 128.0) * 2.0 + floor(b.b / 128.0);
    if (e == 0.0) return 0.0;
    highp float m = mod(b.b, 128.0) * 65536.0 + b.g * 256.0 + b.r;
    highp float v = exp2(e - 127.0) * (1.0 + m / 8388608.0);
    return b.a >= 128.0 ? -v : v;
  }
`;
    const paramTextures = new Map(); // id -> entry, looked up when a shader is compiled
    let nextParamId = 1;

    // Hydra gives every texture *use* its own sampler uniform: src(o0) written 20
    // times is 20 textures (tex0, tex3, ...), and a shader may only use 16 ("texture
    // image units count exceeds MAX_TEXTURE_IMAGE_UNITS(16)"). That hits loops that
    // layer src(o0), instance(..., reach) copies (9 or 25), stack/iterate, and every
    // _instanceCell's data texture. So for every patch, uniforms that show the same
    // texture are merged into one. (Grouped by what each returns right now: the same
    // output or source returns the same texture; prevBuffer is left alone.)
    // Also declares the global and per-copy input textures used above.
    const compile = proto.compile;
    proto.compile = function (...args) {
        const pass = compile.apply(this, args);
        try {
            const declared = new Set((pass.frag.match(/uniform\s+sampler2D\s+(\w+)\s*;/g) || []).map((d) => d.replace(/uniform\s+sampler2D\s+|\s*;/g, "")));
            const names = Object.keys(pass.uniforms).filter((n) => n !== "prevBuffer" && declared.has(n));
            const keep = new Map(); // texture -> uniform name kept
            names.forEach((name) => {
                const value = pass.uniforms[name];
                let tex = null;
                try { tex = typeof value === "function" ? value() : value; } catch (e) {}
                if (!tex || (typeof tex !== "object" && typeof tex !== "function")) return; // unknown: leave it as it is (regl framebuffers are functions)
                if (!keep.has(tex)) { keep.set(tex, name); return; }
                const kept = keep.get(tex);
                delete pass.uniforms[name];
                pass.frag = pass.frag
                    .replace(new RegExp("\\s*uniform sampler2D " + name + ";"), "")
                    .replace(new RegExp("\\b" + name + "\\b", "g"), kept);
            });

            if (pass.frag.includes("_instanceCell(")) {
                let extra = GLOBALS;
                const ids = new Set();
                (pass.frag.match(/_instParams\d+/g) || []).forEach((n) => ids.add(n));
                if (ids.size) {
                    ids.forEach((name) => {
                        const entry = paramTextures.get(Number(name.slice("_instParams".length)));
                        if (!entry) return;
                        extra += `  uniform sampler2D ${name};\n`;
                        pass.uniforms[name] = () => entry.getTexture();
                    });
                    extra += PARAM_GLSL;
                }
                // right after the precision line, before Hydra's functions
                pass.frag = pass.frag.replace(/(precision \w+ float;)/, `$1\n${extra}`);
            }
        } catch (e) {
            console.warn("[hydra-instance] could not prepare the shader", e);
        }
        return pass;
    };

    // ---- values -------------------------------------------------------------

    // Hydra's own array values (hydra-synth src/lib/array-utils.js getValue), including
    // .fast(), .offset(), .smooth() and .ease():
    //   index = time * speed * bpm / 60 + offset
    // With smoothing it eases from each value to the next over `smooth` of a step.
    const arrayValue = (arr) => {
        const len = arr.length;
        if (!len) return 0;
        const at = (k) => arr[((Math.floor(k) % len) + len) % len]; // stock gives NaN for negative time; wrap instead
        const speed = arr._speed ? arr._speed : 1;
        const smooth = arr._smooth ? arr._smooth : 0;
        const index = synth.time * speed * (synth.bpm / 60) + (arr._offset || 0);
        let v;
        if (smooth !== 0) {
            const ease = arr._ease ? arr._ease : (t) => t;
            const _index = index - smooth / 2;
            const curr = at(_index);
            const next = at(_index + 1);
            const t = Math.min((((_index % 1) + 1) % 1) / smooth, 1);
            v = ease(t) * (next - curr) + curr;
        } else {
            v = at(index);
        }
        return typeof v === "number" && isFinite(v) ? v : 0;
    };

    // Problems are shown once per run in the editor's bottom line (and the console).
    // Nothing called while drawing may throw: an exception inside Hydra's draw
    // stops the frame, so the picture would freeze.
    // Each .instance() call has its own reporter, so an old patch that's still on
    // screen while the new one loads doesn't repeat its messages over the new ones.
    const makeReporter = () => {
        const reported = new Set();
        return (msg) => {
        if (reported.has(msg)) return;
        reported.add(msg);
        console.warn("[hydra-instance] " + msg);
        // after the current run: the editor clears its bottom line when a run finishes
        setTimeout(() => {
            try { if (window._reportError) window._reportError({ message: msg }); } catch (e) {}
        }, 0);
        };
    };

    const isSource = (v) => v && typeof v === "object" && Array.isArray(v.transforms);
    const finite = (v, which, report) => {
        if (typeof v === "number" && isFinite(v)) return v;
        if (isSource(v) || isSteps(v)) report(`instance: ${which} must return a number (how far to move, in cells), not a Hydra function; using 0`);
        else report(`instance: ${which} must return a number, got ${v === null ? "null" : typeof v}; using 0`);
        return 0;
    };

    const valueFor = (input, which, report) => {
        if (typeof input === "function") {
            return (i, j, n) => {
                try {
                    return finite(input(i, j, n), which, report);
                } catch (e) {
                    report(`instance: error in ${which}: ${e.message}; using 0`);
                    return 0;
                }
            };
        }
        if (Array.isArray(input)) return () => arrayValue(input);
        if (isSource(input)) report(`instance: ${which} must be a number or a function returning one, not a Hydra source; using 0`);
        const v = Number(input) || 0;
        return () => v;
    };

    // ---- data textures ------------------------------------------------------

    // Textures are filled lazily (getTexture is called by regl for each draw) and
    // refreshed at most once per frame. Unused ones are freed after 30 s and
    // recreated if they're needed again.
    const live = new Set();
    const dataTexture = (width, height, fill, dynamic = true) => {
        const data = new Uint8Array(width * height * 4);
        const entry = {
            texture: null,
            lastTime: NaN,
            lastUsed: 0,
            getTexture() {
                entry.lastUsed = performance.now();
                if (!entry.texture) {
                    entry.texture = regl.texture({ width, height, format: "rgba", type: "uint8", min: "nearest", mag: "nearest" });
                    entry.lastTime = NaN;
                    live.add(entry);
                }
                if (synth.time !== entry.lastTime && (dynamic || Number.isNaN(entry.lastTime))) {
                    entry.lastTime = synth.time;
                    fill(data);
                    entry.texture.subimage(data);
                }
                return entry.texture;
            },
        };
        return entry;
    };
    setInterval(() => {
        const now = performance.now();
        live.forEach((e) => {
            if (now - e.lastUsed > 30000) {
                e.texture.destroy();
                e.texture = null;
                live.delete(e);
            }
        });
    }, 10000);

    const makeOffsets = (cols, rows, x, y, report) => {
        const fx = valueFor(x, "x", report);
        const fy = valueFor(y, "y", report);
        const store = (data, k, v, size) => {
            // modulo the grid size, as a 16-bit fraction of it (0 is stored exactly, so
            // unmoved copies match repeat() pixel for pixel)
            const f = v / size - Math.floor(v / size);
            const q = Math.round(f * 65536) % 65536;
            data[k] = q >> 8;
            data[k + 1] = q & 255;
        };
        return dataTexture(cols, rows, (data) => {
            for (let j = 0; j < rows; j++) {
                const row = (rows - 1 - j) * cols; // texture rows go bottom to top
                for (let i = 0; i < cols; i++) {
                    const n = i + j * cols;
                    const k = (row + i) * 4;
                    store(data, k, fx(i, j, n), cols);
                    store(data, k + 2, -fy(i, j, n), rows); // down is positive
                }
            }
        });
    };

    // ---- per-copy steps -----------------------------------------------------

    // While a per-copy function runs, every non-source Hydra function (rotate,
    // scale, color, modulate, ...) is available on its own and records a step
    // instead of drawing anything.
    class Steps {
        constructor (list) { this.list = list; }
    }
    const refreshStepMethods = () => {
        Object.values(transforms).forEach((t) => {
            if (t.type === "src" || Steps.prototype[t.name]) return;
            Steps.prototype[t.name] = function (...args) { return new Steps([...this.list, { name: t.name, args }]); };
        });
    };
    refreshStepMethods();
    const isSteps = (v) => v instanceof Steps;

    // Runs fn with the step starters installed as globals. Names the browser already
    // uses (window.scroll, scrollX, scrollY) are covered for the moment and put back
    // afterwards; only Hydra's audio object `a` is left alone.
    const KEEP = new Set(["a"]);
    const withStepGlobals = (fn) => {
        refreshStepMethods();
        const saved = [];
        Object.values(transforms).forEach((t) => {
            if (t.type === "src" || KEEP.has(t.name)) return;
            const desc = Object.getOwnPropertyDescriptor(window, t.name);
            if (desc && !desc.configurable) return;
            saved.push([t.name, desc]);
            const starter = (...args) => new Steps([{ name: t.name, args }]);
            Object.defineProperty(window, t.name, { value: starter, configurable: true, writable: true, enumerable: false });
        });
        try {
            return fn();
        } finally {
            saved.forEach(([name, desc]) => {
                if (desc) Object.defineProperty(window, name, desc);
                else delete window[name];
            });
        }
    };

    // Describes a value as a tree so copies can be compared: numbers, functions and
    // arrays are inputs that may differ per copy; Hydra sources and steps are walked.
    const describe = (v) => {
        if (typeof v === "number") return { kind: "num", v };
        if (typeof v === "function") return { kind: "fn", v };
        if (Array.isArray(v) && v.every((x) => typeof x === "number")) return { kind: "arr", v };
        if (isSteps(v)) return { kind: "steps", list: v.list.map((s) => ({ name: s.name, args: s.args.map(describe) })) };
        if (isSource(v)) return { kind: "src", list: v.transforms.map((t) => ({ name: t.name, args: (t.userArgs || []).map(describe) })) };
        return { kind: "const", v };
    };

    const shapeError = (where) => {
        throw new Error(`instance: every copy must use the same functions in the same order; only their inputs may differ (${where})`);
    };

    // Merges the descriptions of all copies into one template. Inputs that are the
    // same number everywhere stay constants; the rest become slots (one per input).
    const merge = (descs, slots, report, where = "steps") => {
        const first = descs[0];
        descs.forEach((d) => {
            const leaf = (k) => k === "num" || k === "fn" || k === "arr";
            if (!(d.kind === first.kind || (leaf(d.kind) && leaf(first.kind)))) shapeError(where);
        });
        if (first.kind === "steps" || first.kind === "src") {
            if (descs.some((d) => d.list.length !== first.list.length)) shapeError(where);
            return {
                kind: first.kind,
                list: first.list.map((step, k) => {
                    descs.forEach((d) => {
                        if (d.list[k].name !== step.name || d.list[k].args.length !== step.args.length) shapeError(step.name);
                    });
                    return {
                        name: step.name,
                        args: step.args.map((_, a) => merge(descs.map((d) => d.list[k].args[a]), slots, report, step.name)),
                    };
                }),
            };
        }
        if (first.kind === "const") {
            if (descs.some((d) => d.v !== first.v)) shapeError(where);
            return first;
        }
        if (descs.every((d) => d.kind === "num" && d.v === first.v)) return first;
        // differs per copy, or changes over time: one slot
        const getters = descs.map((d) => {
            if (d.kind === "num") return () => d.v;
            if (d.kind === "arr") return () => arrayValue(d.v);
            return () => {
                try {
                    const v = d.v({ time: synth.time, bpm: synth.bpm });
                    if (typeof v === "number" && isFinite(v)) return v;
                    report(`instance: an input function must return a number (${where}); using 0`);
                } catch (e) {
                    report(`instance: error in an input of ${where}: ${e.message}; using 0`);
                }
                return 0;
            };
        });
        const dynamic = descs.some((d) => d.kind !== "num");
        slots.push({ getters, dynamic });
        return { kind: "slot", index: slots.length - 1 };
    };

    // Turns the template back into Hydra arguments: slots become GLSL that reads
    // the current copy's value.
    const build = (node, slotGlsl) => {
        if (node.kind === "num" || node.kind === "fn" || node.kind === "arr" || node.kind === "const") return node.v;
        if (node.kind === "slot") return slotGlsl(node.index);
        if (node.kind === "src") {
            let s = null;
            node.list.forEach((t) => {
                const args = t.args.map((a) => build(a, slotGlsl));
                s = s ? s[t.name](...args) : generators[t.name](...args);
            });
            return s;
        }
        return node; // steps are applied by applySteps
    };
    const applySteps = (source, template, slotGlsl) => {
        let s = source;
        template.list.forEach((t) => { s = s[t.name](...t.args.map((a) => build(a, slotGlsl))); });
        return s;
    };

    // Calls the per-copy function for every copy and returns { template, params }.
    const prepareSteps = (stepsFn, cols, rows, report) => {
        const descs = [];
        withStepGlobals(() => {
            for (let j = 0; j < rows; j++) {
                for (let i = 0; i < cols; i++) {
                    const v = stepsFn(i, j, i + j * cols);
                    if (!isSteps(v)) throw new Error("instance: the per-copy function must return steps like rotate(i) or scale(j).color(1, 0, i / 3) for every copy");
                    descs.push({ i, j, d: describe(v) });
                }
            }
        });
        const slots = [];
        const template = merge(descs.map((x) => x.d), slots, report);
        if (!slots.length) return { template, slotGlsl: () => 0 };

        const width = cols * slots.length;
        if (width > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error("instance: too many columns × per-copy inputs");
        const bytes = new Float32Array(1);
        const view = new Uint8Array(bytes.buffer); // little endian on every platform browsers run on
        const fill = (data) => {
            descs.forEach(({ i, j }, c) => {
                const row = rows - 1 - j; // texture rows go bottom to top
                slots.forEach((slot, s) => {
                    bytes[0] = slot.getters[c]();
                    data.set(view, ((row * width) + i * slots.length + s) * 4);
                });
            });
        };
        const entry = dataTexture(width, rows, fill, slots.some((s) => s.dynamic));
        const id = nextParamId++;
        paramTextures.set(id, entry);
        const slotGlsl = (s) => `_instP(_instParams${id}, ${s}.0, ${slots.length}.0, ${cols}.0, ${rows}.0)`;
        return { template, slotGlsl };
    };

    // ---- instance ------------------------------------------------------------

    const cloneSource = (src) => {
        const c = Object.create(Object.getPrototypeOf(src));
        Object.assign(c, src);
        c.transforms = src.transforms.slice();
        return c;
    };

    // Is the function a per-copy steps function? Called once for the first copy
    // with the step globals installed: steps come back, x functions return numbers.
    const returnsSteps = (fn) => {
        if (typeof fn !== "function") return false;
        try {
            return isSteps(withStepGlobals(() => fn(0, 0, 0)));
        } catch (e) {
            return false; // a broken x function is reported when it runs
        }
    };

    proto.instance = function (cols = 4, rows = 4, ...rest) {
        const report = makeReporter();
        if (typeof cols !== "number" || typeof rows !== "number") {
            throw new Error("instance: cols and rows must be plain numbers (the grid can't change size while it runs)");
        }
        cols = Math.max(1, Math.floor(cols));
        rows = Math.max(1, Math.floor(rows));
        if (cols * rows > MAX_CELLS) throw new Error(`instance: at most ${MAX_CELLS} cells`);

        const stepsFn = returnsSteps(rest[0]) ? rest.shift() : null;
        let [x = 0, y = 0, reach = 0, blend = "add"] = rest;
        reach = Math.min(Math.max(Math.floor(Number(reach) || 0), 0), MAX_REACH);
        if (reach > 0 && typeof proto[blend] !== "function") throw new Error(`instance: unknown blend '${blend}'`);

        const steps = stepsFn ? prepareSteps(stepsFn, cols, rows, report) : null;
        const offsets = makeOffsets(cols, rows, x, y, report);
        const withSteps = (s) => (steps ? applySteps(s, steps.template, steps.slotGlsl) : s);

        if (reach === 0) return withSteps(this)._instanceCell(offsets, cols, rows, 0, 0, 1);

        let out = null;
        for (let oy = -reach; oy <= reach; oy++) {
            for (let ox = -reach; ox <= reach; ox++) {
                // the box mask comes before the coord step in the chain, so it's
                // evaluated in the copy's own coordinates, like the source
                const copy = withSteps(cloneSource(this))
                    .mult(generators._instanceBox())
                    ._instanceCell(offsets, cols, rows, ox, oy, 0);
                out = out ? out[blend](copy) : copy;
            }
        }
        return out;
    };

}
