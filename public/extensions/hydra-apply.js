// hydra-apply: Ouroboros (hydra@home). Masked versions of every color function.
//
//   osc(10).applyShift(noise(1), .1).out()
//       shift(.1) only where noise(1) is bright: none where it's black, the full .1 where
//       it's white, and a share in between (half of it where the noise is mid grey).
//   osc(10).applyInvert(shape(4)).out()          invert inside the square only
//   src(o0).applyHue(o1, .3).out()               hue(.3) wherever o1 is bright
//
// For every color-type function X (stock, extensions, and anything added later with
// setFunction) there is applyX(mask, ...X's own inputs, same defaults). The mask is any
// source or output; its brightness (Hydra's luminance, clamped to 0..1) chooses how much
// of X is used per pixel:
//
//   result = mix(image, image.X(...), brightness(mask))
//
// For X that just adds or scales (shift, brightness, color, ...) that is the same as
// scaling X's amount by the mask, which is what modulate functions do with theirs.
//
// The apply functions are Hydra 'combine' functions (like blend or mult), so chains work
// as masks and the reference panel, highlighting and autocomplete file them under
// Modulate (the transform carries refType: 'combineCoord').
//
// GLSL: applyX's definition carries a renamed copy of X's own function
// (_applyBase_X), so it doesn't depend on X being in the chain.
{
    const hydra = window.hydraSynth;
    const generator = hydra && hydra.generator;

    if (generator && !generator._applyInstalled) {
        generator._applyInstalled = true;

        const applyName = (name) => 'apply' + name[0].toUpperCase() + name.slice(1);
        const made = new Set(); // names of apply functions this file defined
        // stock sum() doesn't compile (its GLSL uses an undeclared 's' and returns a float),
        // so it gets no apply version; range() (hydra-feeds) only maps brightness for feeds
        const SKIP = new Set(['sum', 'range']);

        const define = (base) => {
            const name = base.name;
            if (!name || name.startsWith('_') || base.type !== 'color' || SKIP.has(name)) return;
            const apply = applyName(name);
            const existing = generator.glslTransforms[apply];
            if (existing && !made.has(apply)) {
                console.warn(`[ouroboros] hydra-apply: ${apply} already exists, not replaced`);
                return;
            }
            const helper = `_applyBase_${name}`;
            // X's full GLSL function, renamed
            const re = new RegExp(`(vec4\\s+)${name}(\\s*\\()`);
            if (!re.test(base.glsl)) {
                console.warn(`[ouroboros] hydra-apply: could not read ${name}'s GLSL, ${apply} skipped`);
                return;
            }
            const baseGlsl = base.glsl.replace(re, `$1${helper}$2`);
            const inputs = base.inputs.map((i) => Object.assign({}, i));
            const args = ['_c0'].concat(inputs.map((i) => i.name)).join(', ');
            generator.setFunction({
                name: apply,
                type: 'combine',
                inputs,
                glsl: `
      float _applyAmount = clamp(_luminance(_c1.rgb), 0.0, 1.0);
      return mix(_c0, ${helper}(${args}), _applyAmount);`,
            });
            const t = generator.glslTransforms[apply];
            if (!t) return;
            t.glsl = baseGlsl + t.glsl;
            t.refType = 'combineCoord'; // listed / highlighted with the modulate functions
            t.applyOf = name;
            t.blurb = `Applies ${name}() through a mask: none where the mask is black, ` +
                `the full ${name}() where it's white, a share of it in between.`;
            made.add(apply);
        };

        // every color function that exists now (call this file after the other extensions)
        Object.values(generator.glslTransforms).forEach(define);

        // and any color function defined later (setFunction, loadScript, re-definitions)
        const setFunction = generator.setFunction.bind(generator);
        generator.setFunction = function (obj) {
            const result = setFunction(obj);
            if (obj && obj.type === 'color' && obj.name) {
                const t = generator.glslTransforms[obj.name];
                if (t) define(t);
            }
            return result;
        };
        hydra.synth.setFunction = generator.setFunction;
        if (window.setFunction) window.setFunction = generator.setFunction;
    }
}
