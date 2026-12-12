// hydra-feeds: Ouroboros (hydra@home). Any number input also takes a feed.
//
//   osc(noise(2).range(5, 60), .1).out()       frequency 5..60, set per pixel by the noise
//   shape(4, o1).out()                          o1's brightness is the radius
//   osc(10).rotate(voronoi(5).range(0, 3.14)).out()
//   src(o0).modulate(noise(3), osc(4))          the amount follows the stripes
//
// Every float input of every shader function (stock, extensions, setFunction) accepts,
// besides a number, a function or an array:
//   - a chain (noise(2), osc(4).kaleid(), ...)
//   - an output or source (o0-o15, s0-s3)
// Its value is the feed's brightness at that pixel (Hydra's luminance, the same weights
// luma() uses), so normally 0..1. `.range(low, high)` maps that brightness to low..high.
// The feed is read at the screen position, not at the coordinates the function sees
// after rotate/scale/modulate (the same way stock Hydra inlines a chain given as an input).
//
// How: stock Hydra already inlines a chain given for a float input, but as a vec4 where
// a float is expected (its conversion step never runs: glsl_return_type is never set),
// so the shader failed to compile, and an output there gave "[object Object]". Here,
// just before a chain is compiled, each such argument is replaced (on a copy: the
// user's chains are never changed) by the feed's chain plus a final step that returns
// _luminance(c.rgb) as a float. Outputs and sources go through src() first.
//
// Cost: patches that pass only numbers, functions and arrays compile to exactly the
// same shader as before (nothing is copied when no input is a feed). A feed costs what
// drawing that chain once more per pixel costs.
{
    const hydra = window.hydraSynth;
    const generator = hydra && hydra.generator;

    if (generator && !generator._feedsInstalled) {
        generator._feedsInstalled = true;
        const proto = generator.sourceClass.prototype;

        // Last step of a feed chain: vec4 -> float. Not a registered function (it has no
        // chain method and isn't listed anywhere); generate-glsl only needs these fields.
        const LUMA_TRANSFORM = {
            name: "_feedValue",
            type: "color",
            inputs: [],
            glsl_return_type: "float", // stops format-arguments from converting it again
            glsl: `
  float _feedValue(vec4 _c0) {
      // grey (e.g. after .range()): the value itself, exactly
      if (_c0.r == _c0.g && _c0.g == _c0.b) return _c0.r;
      return _luminance(_c0.rgb);
  }
`
        };

        const isChain = (v) => !!(v && Array.isArray(v.transforms));
        const isTextureSource = (v) => !!(v && !isChain(v) && typeof v.getTexture === "function");

        // Returns a converted copy of `transforms`, or the same array if nothing changed.
        const convertList = (transforms, synth) => {
            let changed = false;
            const out = transforms.map((t) => {
                const next = convertStep(t, synth);
                if (next !== t) changed = true;
                return next;
            });
            return changed ? out : transforms;
        };

        const convertStep = (t, synth) => {
            const inputs = (t.transform && t.transform.inputs) || [];
            const args = t.userArgs || [];
            let changed = false;
            const newArgs = args.map((arg, index) => {
                const input = inputs[index];
                if (!input) return arg;
                if (input.type === "float") {
                    let chain = null;
                    if (isChain(arg)) chain = arg;
                    else if (isTextureSource(arg)) chain = (synth || t.synth).generators.src(arg);
                    if (!chain) return arg;
                    changed = true;
                    const steps = convertList(chain.transforms, synth || t.synth);
                    return {
                        type: "GlslSource",
                        transforms: steps.concat([{ name: LUMA_TRANSFORM.name, transform: LUMA_TRANSFORM, userArgs: [], synth: t.synth }])
                    };
                }
                // a chain given for a texture input (blend, modulate, ...): convert inside it
                if (isChain(arg)) {
                    const steps = convertList(arg.transforms, synth || t.synth);
                    if (steps === arg.transforms) return arg;
                    changed = true;
                    const copy = Object.create(Object.getPrototypeOf(arg));
                    Object.assign(copy, arg);
                    copy.transforms = steps;
                    return copy;
                }
                return arg;
            });
            return changed ? Object.assign({}, t, { userArgs: newArgs }) : t;
        };

        const compile = proto.compile;
        proto.compile = function (transforms, ...rest) {
            let list = transforms;
            try {
                list = convertList(transforms, this.synth);
            } catch (e) {
                console.warn("[ouroboros] feed inputs: could not convert", e);
                list = transforms;
            }
            return compile.call(this, list, ...rest);
        };

        // .range(low, high): brightness 0..1 -> low..high (grey), for use as a feed.
        if (!generator.glslTransforms.range) {
            generator.setFunction({
                name: "range",
                type: "color",
                inputs: [
                    { type: "float", name: "low", default: 0 },
                    { type: "float", name: "high", default: 1 }
                ],
                glsl: `   float v = mix(low, high, _luminance(_c0.rgb));
   return vec4(v, v, v, _c0.a);`
            });
        }

        window.hydraHomeFeeds = { convertList };
    }
}
