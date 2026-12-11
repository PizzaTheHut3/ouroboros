// hydra-text by geikha (https://github.com/geikha/hyper-hydra)
// Licence: GPL-3.0, see LICENSE-hyper-hydra.txt in this folder.
// hydra@home local copy: text methods also accept an array of strings or a function
// (see the "hydra@home" section below).
{
    const getHydra = function () {
        const whereami = window.location?.href?.includes("hydra.ojack.xyz")
            ? "editor"
            : window.atom?.packages
            ? "atom"
            : "idk";
        if (whereami === "editor") {
            return window.hydraSynth;
        }
        if (whereami === "atom") {
            return global.atom.packages.loadedPackages["atom-hydra"]
                .mainModule.main.hydra;
        }
        let _h = [
            window.hydraSynth,
            window._hydra,
            window.hydra,
            window.h,
            window.H,
            window.hy
        ].find(h => h?.regl);
        return _h;
    };
    window._hydra = getHydra();
    window._hydraScope = _hydra.sandbox.makeGlobal ? window : _hydra.synth;
}

_hydraScope.srcRelMask = function (tex) {
    if (!tex.hasOwnProperty("src")) return src(tex);
    const w = () =>
        tex.src?.width
            ? tex.src?.width / tex.src?.height
            : tex.src?.videoWidth
            ? tex.src?.videoWidth / tex.src?.videoHeight
            : 0;
    const h = () =>
        tex.src?.height
            ? tex.src?.height / tex.src?.width
            : tex.src?.videoHeight
            ? tex.src?.videoHeight / tex.src?.videoWidth
            : 0;
    const cw = () => _hydra.canvas.clientWidth / _hydra.canvas.clientHeight;
    const ch = () => _hydra.canvas.clientHeight / _hydra.canvas.clientWidth;
    return _hydraScope
        .src(tex)
        .mask(shape(4, 1, 0))
        .scale(
            1,
            () => {
                const _cw = cw();
                const _w = w();
                return _cw > _w ? _w / _cw : 1;
            },
            () => {
                const _ch = ch();
                const _h = h();
                return _ch > _h ? _h / _ch : 1;
            }
        );
};

{
    const Source = _hydra.s[0].constructor;
    
    // Default settings
    window.hydraText = {
        font: "sans-serif",
        fontStyle: "normal",
        fontSize: "auto",
        textAlign: "center",
        fillStyle: "white",
        strokeStyle: "white",
        lineWidth: "2%",
        lineJoin: "miter",
        canvasResize: 2,
        interpolation: "linear"
    };

    // Utility functions
    function isPercentage(property) {
        return String(property).endsWith("%");
    }
    
    function getPercentage(property) {
        return Number(property.substring(0, property.length - 1)) / 100;
    }

    // Core text rendering function - renders to an existing canvas context
    function renderText(ctx, canvas, str, _config, fill, stroke, fillAfter) {
        const lines = str.split("\n");
        const longestLine = lines.reduce((a, b) => a.length > b.length ? a : b);

        if (typeof _config === "string") _config = { font: _config };

        const config = Object.assign({}, hydraText, _config);
        const font = config.font;
        const fontStyle = config.fontStyle;
        config.textBaseline = "middle";

        const fontWithSize = (size) => `${fontStyle} ${size} ${font}`;

        // Calculate dimensions
        let width = _hydra.width;
        ctx.font = fontWithSize("1px");
        let padding = _hydra.width / 20;
        let textWidth = _hydra.width - padding;
        let fontSize = textWidth / ctx.measureText(longestLine).width;
        let height = fontSize * 1.4 * lines.length;

        if (isPercentage(config.fontSize)) fontSize *= getPercentage(config.fontSize);
        else if (config.fontSize !== "auto") fontSize = Number(config.fontSize.replace(/[^0-9.,]+/, ''));
        if (isPercentage(config.lineWidth)) config.lineWidth = fontSize * getPercentage(config.lineWidth);

        // hydra@home: srcRelMask() fits the text inside the output keeping its
        // aspect, so it never shows more than canvasResize x the output size in
        // either direction. Short words used to make canvases far taller than that
        // ("hi" at 1600x800: 3200x5468, 17.5 Mpx), which were slow to draw, upload
        // and sample. Scale everything down so neither side exceeds that limit.
        let resize = config.canvasResize;
        const limit = Math.min(
            (_hydra.width * resize) / width,
            (_hydra.height * resize) / height
        );
        if (limit < resize) resize = limit;

        fontSize *= resize;
        width *= resize;
        height *= resize;
        textWidth *= resize;
        padding *= resize;
        config.lineWidth *= resize;

        // Setting width/height reallocates (and clears) the canvas: only when needed.
        width = Math.max(1, Math.round(width));
        height = Math.max(1, Math.round(height));
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;

        // Clear and setup context
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        config.font = fontWithSize(String(fontSize) + "px");
        Object.assign(ctx, config);

        let x = 0;
        if (ctx.textAlign === "center") x = canvas.width / 2;
        else if (ctx.textAlign === "left") x = padding / 2;
        else if (ctx.textAlign === "right") x = canvas.width - padding / 2;

        lines.forEach((line, i) => {
            const y = (canvas.height / (lines.length + 1)) * (i + 1);
            if (fill) ctx.fillText(line, x, y, textWidth);
            if (stroke) ctx.strokeText(line, x, y, textWidth);
            if (fillAfter) ctx.fillText(line, x, y, textWidth);
        });

        return config.interpolation;
    }

    // ---------------------------------------------------------------------
    // hydra@home: the text argument can be
    //   - a string (as before; numbers etc. are converted with String())
    //   - an array of strings: shows one element per beat, stepping exactly like
    //     Hydra's number arrays (respects .fast() and .offset(), global bpm and speed)
    //   - a function returning a string, checked every frame
    // Each distinct string is rendered once and cached (see below).
    // ---------------------------------------------------------------------

    const isDynamic = (str) => Array.isArray(str) || typeof str === "function";

    // Same index as hydra-synth's array-utils getValue():
    //   index = time * speed * (bpm / 60) + offset
    // synth.time already includes the global `speed`.
    function currentString(str) {
        if (typeof str === "function") {
            const v = str();
            return v == null ? "" : String(v);
        }
        if (str.length === 0) return "";
        const speed = str._speed ? str._speed : 1;
        const index = _hydra.synth.time * speed * (_hydra.synth.bpm / 60) + (str._offset || 0);
        const i = Math.floor(index % str.length);
        return String(str[(i + str.length) % str.length]);
    }

    function newSource() {
        return new Source({
            regl: _hydra.regl,
            pb: _hydra.pb,
            width: _hydra.width,
            height: _hydra.height,
        });
    }

    // hydra@home: every distinct string gets its own canvas and texture, kept in
    // a per-source cache. Switching words (array steps, a function's new value)
    // just points the source at another cached texture: no drawing, no upload,
    // no reallocation during playback. setText() renders every element of an
    // array up front, so the first pass through the array doesn't stutter either.
    // Before this, each switch redrew and re-uploaded one shared canvas, and
    // reallocated it whenever the size changed ("hi" and "bye" differ): 65-140 ms
    // per switch at 1600x800.
    const MAX_ENTRIES = 16;           // per source
    const MAX_PIXELS = 48e6;          // per source, ~190 MB of RGBA
    const UNUSED_MS = 30000;          // textures of sources not drawn for this long are freed
    const liveStates = new Set();

    function destroyEntry(entry) {
        try { entry.tex.destroy(); } catch (e) {}
    }

    function clearCache(state) {
        state.cache.forEach(destroyEntry);
        state.cache.clear();
        state.pixels = 0;
        state.current = undefined;
        state.drawn = undefined;
    }

    // Returns the cache entry for `s`, rendering it if needed.
    function entryFor(state, s) {
        if (s === "") s = " "; // an empty string would give an infinite font size
        let entry = state.cache.get(s);
        if (entry) {
            // Map keeps insertion order: re-insert so the oldest is least recently used
            state.cache.delete(s);
            state.cache.set(s, entry);
            return entry;
        }
        const canvas = document.createElement("canvas");
        const interpolation = renderText(
            canvas.getContext("2d"), canvas, s, state.config, state.fill, state.stroke, state.fillAfter
        );
        entry = {
            canvas,
            tex: _hydra.regl.texture({ data: canvas, min: interpolation, mag: interpolation }),
            pixels: canvas.width * canvas.height,
        };
        state.cache.set(s, entry);
        state.pixels += entry.pixels;
        state.size = _hydra.width + "x" + _hydra.height;
        // Evict least recently used entries (never the one being shown)
        for (const [key, old] of state.cache) {
            if (state.cache.size <= MAX_ENTRIES && state.pixels <= MAX_PIXELS) break;
            if (old === entry || old === state.current) continue;
            state.cache.delete(key);
            state.pixels -= old.pixels;
            destroyEntry(old);
        }
        return entry;
    }

    function show(state, s) {
        const entry = entryFor(state, s);
        state.current = entry;
        state.drawn = s;
        state.source.src = entry.canvas; // srcRelMask() reads the aspect ratio from src
        state.source.tex = entry.tex;
        state.source.dynamic = false;
    }

    function wantedString(state) {
        if (!isDynamic(state.str)) return String(state.str);
        try {
            return currentString(state.str);
        } catch (e) {
            console.warn("[hydra-text] text function threw:", e);
            return state.drawn === undefined ? "" : state.drawn;
        }
    }

    // Clears the cache, pre-renders an array's distinct elements (as many as the
    // cache holds) and shows the current string.
    function rebuild(state) {
        clearCache(state);
        if (Array.isArray(state.str)) {
            [...new Set(state.str.map((v) => String(v)))]
                .slice(0, MAX_ENTRIES)
                .forEach((v) => entryFor(state, v));
        }
        show(state, wantedString(state));
        state.lastUsed = performance.now();
        liveStates.add(state);
    }

    function setText(state, str, config) {
        state.str = str == null ? "" : str;
        state.config = config;
        rebuild(state);
    }

    // Per-source state. Hydra calls getTexture() on a source every frame it is
    // drawn, so that's where an array/function is checked for a new word.
    function makeState(source) {
        const state = {
            source,
            fill: true,
            stroke: false,
            fillAfter: false,
            str: "",
            config: undefined,
            cache: new Map(),
            pixels: 0,
            current: undefined,
            drawn: undefined,
            size: "",
            lastUsed: 0,
        };
        const baseGetTexture = source.getTexture.bind(source);
        source.getTexture = function () {
            state.lastUsed = performance.now();
            if (!liveStates.has(state) || state.size !== _hydra.width + "x" + _hydra.height) {
                // textures were freed while unused, or the output size changed
                // (window, display window, recording): render again
                rebuild(state);
            } else if (isDynamic(state.str)) {
                const s = wantedString(state);
                if (s !== state.drawn) show(state, s);
            }
            return baseGetTexture();
        };
        return state;
    }

    // Free the textures of text sources that haven't been drawn for a while
    // (old patches). They're rendered again if drawn later.
    setInterval(() => {
        const now = performance.now();
        liveStates.forEach((state) => {
            if (now - state.lastUsed < UNUSED_MS) return;
            liveStates.delete(state);
            // source.src keeps the current canvas so srcRelMask's aspect stays right;
            // the freed texture is replaced on the next getTexture()
            clearCache(state);
        });
    }, 10000);

    // createText factory function - returns a Source with text rendering methods
    _hydraScope.createText = function () {
        const source = newSource();
        const state = makeState(source);

        const createTextMethod = (fill, stroke, fillAfter) =>
            function (str, config) {
                state.fill = fill;
                state.stroke = stroke;
                state.fillAfter = fillAfter;
                setText(state, str, config);
                return source;
            };

        source.text = createTextMethod(true, false, false);
        source.strokeText = createTextMethod(false, true, false);
        source.fillStrokeText = createTextMethod(true, true, false);
        source.strokeFillText = createTextMethod(false, true, true);

        return source;
    };

    // One-shot functions (original API, creates a new canvas each time)
    function createOneShot(str, config, fill, stroke, fillAfter) {
        const source = newSource();
        const state = makeState(source);
        state.fill = fill;
        state.stroke = stroke;
        state.fillAfter = fillAfter;
        setText(state, str, config);
        return _hydraScope.srcRelMask(source);
    }

    _hydraScope.text = function(str, config) {
        return createOneShot(str, config, true, false, false);
    };

    _hydraScope.strokeText = function(str, config) {
        return createOneShot(str, config, false, true, false);
    };

    _hydraScope.fillStrokeText = function(str, config) {
        return createOneShot(str, config, true, true, false);
    };

    _hydraScope.strokeFillText = function(str, config) {
        return createOneShot(str, config, false, true, true);
    };

    console.log("[hydra-text] Extension loaded");
}
