// hydra-wrap by geikha (https://github.com/geikha/hyper-hydra)
// Licence: GPL-3.0, see LICENSE-hyper-hydra.txt in this folder.
// Ouroboros local copy, changed: the scroll functions follow the wrap mode (see the "hydra@home"
// comments below and CLAUDE.md change 4).

// prereq

//reset fbos. make sure they use clamp
//code taken from hydra-outputs.js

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

{
    if (!_hydraScope.oS) {
        const oP = _hydra.o[0].constructor.prototype;
        oP.fboSettings = Array(2).fill({
            mag: "nearest",
            min: "nearest",
            width: width,
            height: height,
            format: "rgba",
        });
        oP.setFbos = function (fbo0, fbo1) {
            var colors = fbo1 ? [fbo0, fbo1] : [fbo0, fbo0];
            this.fboSettings = colors.map((x, i) => {
                return {
                    ...this.fboSettings[i],
                    width: width,
                    height: height,
                    ...x,
                };
            });
            this.fbos = this.fboSettings.map((x) =>
                this.regl.framebuffer({
                    color: this.regl.texture(x),
                    depthStencil: false,
                })
            );
        };
        oP.setClamp = function () {
            this.setFbos({ wrapS: "clamp", wrapT: "clamp" });
        };
        _hydraScope.oS = { outputs: window._hydra.o };
        _hydraScope.oS.setClamp = function () {
            this.outputs.forEach((x) => x.setClamp());
        };
    }
    _hydraScope.oS.setClamp();
}

// set all coord functions to no-wrap
// hydra@home: the scroll functions are NOT installed here any more. Upstream
// makes them never wrap, so a scrolled generator (e.g. shape(2).scrollY(0, .1))
// slides off screen for good, unlike stock Hydra where it wraps around. They
// are now part of hydraWrap.defaultList below and follow the current wrap mode
// (default 'wrap' = identical to stock Hydra). This list is kept for reference.
const hydraWrapScrollFunctions = [
    {
        name: "scroll",
        type: "coord",
        inputs: [
            {
                type: "float",
                name: "scrollX",
                default: 0.5,
            },
            {
                type: "float",
                name: "scrollY",
                default: 0.5,
            },
            {
                type: "float",
                name: "speedX",
                default: 0,
            },
            {
                type: "float",
                name: "speedY",
                default: 0,
            },
        ],
        glsl: `_st.x += scrollX + time*speedX; _st.y += scrollY + time*speedY; return _st;`,
    },
    {
        name: "scrollX",
        type: "coord",
        inputs: [
            {
                type: "float",
                name: "scrollX",
                default: 0.5,
            },
            {
                type: "float",
                name: "speed",
                default: 0,
            },
        ],
        glsl: `_st.x += scrollX + time*speed; return _st;`,
    },
    {
        name: "modulateScrollX",
        type: "combineCoord",
        inputs: [
            {
                type: "float",
                name: "scrollX",
                default: 0.5,
            },
            {
                type: "float",
                name: "speed",
                default: 0,
            },
        ],
        glsl: `_st.x += _c0.r*scrollX + time*speed; return _st;`,
    },
    {
        name: "scrollY",
        type: "coord",
        inputs: [
            {
                type: "float",
                name: "scrollY",
                default: 0.5,
            },
            {
                type: "float",
                name: "speed",
                default: 0,
            },
        ],
        glsl: `_st.y += scrollY + time*speed; return _st;`,
    },
    {
        name: "modulateScrollY",
        type: "combineCoord",
        inputs: [
            {
                type: "float",
                name: "scrollY",
                default: 0.5,
            },
            {
                type: "float",
                name: "speed",
                default: 0,
            },
        ],
        glsl: ` _st.y += _c0.r*scrollY + time*speed; return _st;`,
    },
];

// hydraWrap

window.hydraWrap = {};

hydraWrap.defaultList = [
    {
        name: "prev",
        type: "src",
        inputs: [],
        glsl: ` vec4 c0 = texture2D(prevBuffer, wrap(_st));
            //c0 *= step(abs(_st.x-0.5),0.5);
            //c0 *= step(abs(_st.t-0.5),0.5);
            return c0;`,
    },
    {
        name: "src",
        type: "src",
        inputs: [
            {
                type: "sampler2D",
                name: "tex",
                default: NaN,
            },
        ],
        glsl: ` vec4 c0 = texture2D(tex, wrap(_st));
            //c0 *= step(abs(_st.x-0.5),0.5);
            //c0 *= step(abs(_st.t-0.5),0.5);
            return c0;`,
    },
    {
        name: "wrap",
        type: "coord",
        inputs: [],
        glsl: `return wrap(_st);`,
    },
    // hydra@home: scroll functions follow the wrap mode too (see note above)
    ...hydraWrapScrollFunctions.map((f) => ({
        ...f,
        glsl: f.glsl.replace(/return _st;\s*$/, "return wrap(_st);"),
    })),
];

hydraWrap.void = false;

hydraWrap.generateFunctionListFromWrapper = function (wrapper) {
    return Array.from(hydraWrap.defaultList).map((_f) => {
        let f = Object.assign({}, _f);
        f.glsl = f.glsl.replace("wrap(_st)", wrapper);
        f.glsl = hydraWrap.void ? f.glsl.replaceAll("//c0", "c0") : f.glsl;
        return f;
    });
};

hydraWrap.wrappers = {
    wrap: "fract(_st)",
    nowrap: "_st",
    mirror: "-abs(fract(_st/2.0)*2.0-1.0)+1.0",
};

hydraWrap.currentWrapper = hydraWrap.wrappers.wrap;

hydraWrap.setWrap = function () {
    hydraWrap.void = false;
    hydraWrap.currentWrapper = hydraWrap.wrappers.wrap;
    hydraWrap
        .generateFunctionListFromWrapper(hydraWrap.wrappers.wrap)
        .forEach((x) => _hydra.synth.setFunction(x));
};

hydraWrap.setRepeat = hydraWrap.setWrap;

hydraWrap.setNoWrap = function () {
    hydraWrap.void = false;
    hydraWrap.currentWrapper = hydraWrap.wrappers.nowrap;
    hydraWrap
        .generateFunctionListFromWrapper(hydraWrap.wrappers.nowrap)
        .forEach((x) => _hydra.synth.setFunction(x));
};

hydraWrap.setClamp = hydraWrap.setNoWrap;

hydraWrap.setMirror = function () {
    hydraWrap.void = false;
    hydraWrap.currentWrapper = hydraWrap.wrappers.mirror;
    hydraWrap
        .generateFunctionListFromWrapper(hydraWrap.wrappers.mirror)
        .forEach((x) => _hydra.synth.setFunction(x));
};

hydraWrap.setCustom = function (wrapper = "_st") {
    hydraWrap.void = false;
    hydraWrap.currentWrapper = wrapper;
    hydraWrap
        .generateFunctionListFromWrapper(wrapper)
        .forEach((x) => _hydra.synth.setFunction(x));
};

// setVoid should only be called after setting a wrapping mode
hydraWrap.setVoid = function (to = true) {
    hydraWrap.void = to;
    hydraWrap
        .generateFunctionListFromWrapper(hydraWrap.currentWrapper)
        .forEach((x) => _hydra.synth.setFunction(x));
};

hydraWrap.setWrap();
