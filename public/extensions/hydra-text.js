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
        canvas.width = _hydra.width;
        ctx.font = fontWithSize("1px");
        let padding = _hydra.width / 20;
        let textWidth = _hydra.width - padding;
        let fontSize = textWidth / ctx.measureText(longestLine).width;
        canvas.height = fontSize * 1.4 * lines.length;

        if (isPercentage(config.fontSize)) fontSize *= getPercentage(config.fontSize);
        else if (config.fontSize !== "auto") fontSize = Number(config.fontSize.replace(/[^0-9.,]+/, ''));
        if (isPercentage(config.lineWidth)) config.lineWidth = fontSize * getPercentage(config.lineWidth);

        fontSize *= config.canvasResize;
        canvas.width *= config.canvasResize;
        canvas.height *= config.canvasResize;
        textWidth *= config.canvasResize;
        padding *= config.canvasResize;
        config.lineWidth *= config.canvasResize;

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
    // Arrays and functions only redraw the canvas when the text actually changes.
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

    // Renders `s` into the state's canvas and uploads it to the source's texture.
    function drawInto(state, s) {
        if (s === "") s = " "; // an empty string would give an infinite font size
        const interpolation = renderText(
            state.ctx, state.canvas, s, state.config, state.fill, state.stroke, state.fillAfter
        );
        const source = state.source;
        if (!state.initialized) {
            source.init({ src: state.canvas }, { min: interpolation, mag: interpolation });
            source.dynamic = true;
            state.initialized = true;
        } else if (
            source.tex.width !== state.canvas.width ||
            source.tex.height !== state.canvas.height
        ) {
            // canvas size changed (e.g. different number of lines): reallocate the texture
            source.tex({ data: state.canvas, min: interpolation, mag: interpolation });
        } else {
            source.tex.subimage(state.canvas);
        }
        state.drawn = s;
    }

    function setText(state, str, config) {
        if (str == null) str = "";
        state.str = str;
        state.config = config;
        state.drawn = undefined;
        drawInto(state, isDynamic(str) ? currentString(str) : String(str));
    }

    // Per-source state. Hydra calls getTexture() on a source every frame it is
    // drawn, so that's where an array/function is checked for a new word.
    function makeState(source) {
        const canvas = document.createElement("canvas");
        const state = {
            source,
            canvas,
            ctx: canvas.getContext("2d"),
            fill: true,
            stroke: false,
            fillAfter: false,
            initialized: false,
            str: "",
            config: undefined,
            drawn: undefined,
        };
        const baseGetTexture = source.getTexture.bind(source);
        source.getTexture = function () {
            if (isDynamic(state.str)) {
                let s = state.drawn;
                try {
                    s = currentString(state.str);
                } catch (e) {
                    console.warn("[hydra-text] text function threw:", e);
                }
                if (s !== state.drawn) drawInto(state, s);
            }
            return baseGetTexture();
        };
        return state;
    }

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
