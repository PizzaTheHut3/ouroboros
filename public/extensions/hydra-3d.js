// hydra-3d: Ouroboros (hydra@home). 3D shapes that wrap an output or source around them.
//
//   cube(o1).out()                                  a slowly spinning cube with o1 on every face
//   sphere(o1, 0.6, 0, () => time * 0.5).out()      a globe, turned by a function
//   torus(o1, 0.5, 0.2, [0, 1, 2].smooth()).out()   a ring, tilted by an array on the beat
//   plane(o0, 1, () => Math.sin(time) * 0.4, 0, 0, 0).out(o0)   feedback on a swinging card
//
// Every shape is an ordinary Hydra source: one shader function, drawn per pixel by
// casting a ray from a fixed camera and finding where it hits the shape. So the
// result chains like osc() or shape(): .scroll()/.scale()/.kaleid() move or repeat
// it, .modulate() bends it, .layer() puts it over something else (the background is
// transparent), and it can feed back into the output it samples.
//
// Arguments (all numbers can be functions or Hydra arrays, like any Hydra input):
//   cube    (tex, size = 0.5, rotX = 0.5, rotY = 0.6, rotZ = 0, spin = 0.2, shade = 0.4)
//   sphere  (tex, size = 0.6, rotX = 0,   rotY = 0,   rotZ = 0, spin = 0.2, shade = 0.4)
//   plane   (tex, size = 0.6, rotX = 0.3, rotY = 0.5, rotZ = 0, spin = 0.2, shade = 0.4)
//   cylinder(tex, size = 0.4, height = 1, rotX = 0.4, rotY = 0, rotZ = 0, spin = 0.2, shade = 0.4)
//   torus   (tex, size = 0.5, thickness = 0.2, rotX = 0.9, rotY = 0, rotZ = 0, spin = 0.2, shade = 0.4)
//
//   tex     an output or external source (o0..o15, s0..s3), like src(). Default o0.
//           A chain can't be used directly: send it to an output first.
//   size    half the width of the cube / plane height, the sphere and cylinder radius,
//           the torus ring radius. 1 = the full screen height.
//   rotX/Y/Z  rotation in radians around each axis (applied X, then Y, then Z)
//   spin    extra turn around the vertical axis, radians per second (0 = still)
//   shade   0 = flat (the feed's own colours), 1 = full light-and-shadow
//
// How the feed is laid on each shape:
//   plane     the whole feed, at the feed's own aspect ratio; plane(o0, 1, 0, 0, 0, 0)
//             covers the screen exactly
//   cube      the whole feed on each face
//   sphere    once around (like a world map); the seam is at the back
//   cylinder  once around the side; each cap gets the whole feed
//   torus     once around the ring and once around the tube
//
// Limits: one shape per call, so two shapes layered with .layer()/.add() don't hide
// each other by depth. The camera is fixed (3 units away, looking at the centre).
{
    const hydra = window.hydraSynth;

    // Shared GLSL: ray from the camera, turned into the shape's own space.
    // GLSL mat3() takes columns. v * R is transpose(R) * v, the inverse rotation.
    const RAY = `
        vec2 _p = (_st - 0.5) * 2.0;
        float _aspect = resolution.x / resolution.y;
        _p.x *= _aspect;
        float _ry = rotY + time * spin;
        float _cx = cos(rotX), _sx = sin(rotX);
        float _cy = cos(_ry), _sy = sin(_ry);
        float _cz = cos(rotZ), _sz = sin(rotZ);
        mat3 _R = mat3(_cz, _sz, 0.0, -_sz, _cz, 0.0, 0.0, 0.0, 1.0)
                * mat3(_cy, 0.0, -_sy, 0.0, 1.0, 0.0, _sy, 0.0, _cy)
                * mat3(1.0, 0.0, 0.0, 0.0, _cx, _sx, 0.0, -_sx, _cx);
        vec3 _rdw = normalize(vec3(_p, -3.0));
        vec3 ro = vec3(0.0, 0.0, 3.0) * _R;
        vec3 rd = _rdw * _R;
        rd = mix(rd, vec3(1e-6), step(abs(rd), vec3(1e-6)));
        vec3 n = vec3(0.0, 0.0, 1.0);
        vec2 uv = vec2(0.0);
        const float _TAU = 6.28318530718;
        const float _PI = 3.14159265359;`;

    // Shared GLSL: sample the feed and light it
    const SHADE = `
        vec3 _nw = normalize(_R * n);
        if (dot(_nw, _rdw) > 0.0) _nw = -_nw;
        float _diff = max(dot(_nw, normalize(vec3(0.5, 0.7, 1.0))), 0.0);
        vec4 _col = texture2D(tex, fract(uv));
        _col.rgb *= mix(1.0, 0.25 + 0.75 * _diff, clamp(shade, 0.0, 1.0));
        return _col;`;

    const SHAPES = {
        cube: {
            extra: [],
            defaults: { size: 0.5, rotX: 0.5, rotY: 0.6 },
            hit: `
        vec3 _m = 1.0 / rd;
        vec3 _k = abs(_m) * size;
        vec3 _t1 = -_m * ro - _k;
        vec3 _t2 = -_m * ro + _k;
        float _tn = max(max(_t1.x, _t1.y), _t1.z);
        float _tf = min(min(_t2.x, _t2.y), _t2.z);
        if (_tn > _tf || _tf < 0.0) return vec4(0.0);
        vec3 _q = (ro + rd * max(_tn, 0.0)) / size;
        n = -sign(rd) * step(_t1.yzx, _t1.xyz) * step(_t1.zxy, _t1.xyz);
        if (abs(n.x) > 0.5) uv = vec2(-_q.z * n.x, _q.y);
        else if (abs(n.y) > 0.5) uv = vec2(_q.x, -_q.z * n.y);
        else uv = vec2(_q.x * n.z, _q.y);
        uv = clamp(uv * 0.5 + 0.5, 0.0, 0.9999);`,
        },
        sphere: {
            extra: [],
            defaults: { size: 0.6, rotX: 0, rotY: 0 },
            hit: `
        float _b = dot(ro, rd);
        float _c = dot(ro, ro) - size * size;
        float _h = _b * _b - _c;
        if (_h < 0.0) return vec4(0.0);
        float _t = -_b - sqrt(_h);
        if (_t < 0.0) _t = -_b + sqrt(_h);
        if (_t < 0.0) return vec4(0.0);
        n = (ro + rd * _t) / size;
        uv = vec2(atan(n.x, n.z) / _TAU + 0.5, asin(clamp(n.y, -1.0, 1.0)) / _PI + 0.5);
        uv.x = min(uv.x, 0.9999);`,
        },
        plane: {
            extra: [],
            defaults: { size: 0.6, rotX: 0.3, rotY: 0.5 },
            hit: `
        float _t = -ro.z / rd.z;
        if (_t < 0.0) return vec4(0.0);
        vec3 _q = ro + rd * _t;
        vec2 _half = vec2(size * _aspect, size);
        if (abs(_q.x) > _half.x || abs(_q.y) > _half.y) return vec4(0.0);
        uv = clamp(_q.xy / _half * 0.5 + 0.5, 0.0, 0.9999);`,
        },
        cylinder: {
            extra: [{ type: "float", name: "height", default: 1 }],
            defaults: { size: 0.4, rotX: 0.4, rotY: 0 },
            hit: `
        float _hh = height * 0.5;
        float _best = 1e9;
        float _a = dot(rd.xz, rd.xz);
        float _b = dot(ro.xz, rd.xz);
        float _c = dot(ro.xz, ro.xz) - size * size;
        float _h = _b * _b - _a * _c;
        if (_h >= 0.0) {
            float _t = (-_b - sqrt(_h)) / _a;
            vec3 _q = ro + rd * _t;
            if (_t > 0.0 && abs(_q.y) <= _hh) {
                _best = _t;
                n = vec3(_q.x, 0.0, _q.z) / size;
                uv = vec2(min(atan(_q.x, _q.z) / _TAU + 0.5, 0.9999), _q.y / max(height, 1e-4) + 0.5);
            }
        }
        for (int _i = 0; _i < 2; _i++) {
            float _sg = _i == 0 ? 1.0 : -1.0;
            float _t = (_sg * _hh - ro.y) / rd.y;
            vec3 _q = ro + rd * _t;
            if (_t > 0.0 && _t < _best && dot(_q.xz, _q.xz) <= size * size) {
                _best = _t;
                n = vec3(0.0, _sg, 0.0);
                uv = clamp(vec2(_q.x, -_q.z * _sg) / size * 0.5 + 0.5, 0.0, 0.9999);
            }
        }
        if (_best > 1e8) return vec4(0.0);`,
        },
        torus: {
            extra: [{ type: "float", name: "thickness", default: 0.2 }],
            defaults: { size: 0.5, rotX: 0.9, rotY: 0 },
            hit: `
        float _R0 = abs(size), _r0 = abs(thickness);
        float _bb = _R0 + _r0;
        float _b = dot(ro, rd);
        float _h = _b * _b - (dot(ro, ro) - _bb * _bb);
        if (_h < 0.0) return vec4(0.0);
        float _t = max(-_b - sqrt(_h), 0.0);
        float _tend = -_b + sqrt(_h);
        bool _hit = false;
        for (int _i = 0; _i < 96; _i++) {
            vec3 _q = ro + rd * _t;
            float _d = length(vec2(length(_q.xz) - _R0, _q.y)) - _r0;
            if (_d < 0.0005) { _hit = true; break; }
            _t += _d;
            if (_t > _tend) break;
        }
        if (!_hit) return vec4(0.0);
        vec3 _q = ro + rd * _t;
        vec3 _ring = _R0 * normalize(vec3(_q.x, 0.0, _q.z) + vec3(1e-6, 0.0, 0.0));
        n = normalize(_q - _ring);
        uv = vec2(atan(_q.x, _q.z) / _TAU + 0.5, atan(_q.y, length(_q.xz) - _R0) / _TAU + 0.5);
        uv = min(uv, 0.9999);`,
        },
    };

    const isTexture = (x) => x && typeof x.getTexture === "function";

    Object.keys(SHAPES).forEach((name) => {
        const shape = SHAPES[name];
        const d = shape.defaults;
        hydra.synth.setFunction({
            name,
            type: "src",
            inputs: [
                { type: "sampler2D", name: "tex", default: NaN },
                { type: "float", name: "size", default: d.size },
                ...shape.extra,
                { type: "float", name: "rotX", default: d.rotX },
                { type: "float", name: "rotY", default: d.rotY },
                { type: "float", name: "rotZ", default: 0 },
                { type: "float", name: "spin", default: 0.2 },
                { type: "float", name: "shade", default: 0.4 },
            ],
            glsl: RAY + shape.hit + SHADE,
        });

        // check the feed argument (default o0): Hydra would otherwise build a broken
        // shader from a chain, with an unhelpful GLSL error
        const base = window[name] || hydra.synth[name];
        const wrapped = (tex, ...rest) => {
            if (tex === undefined) tex = window.o0;
            if (!isTexture(tex)) {
                throw new Error(`${name}(): the first input must be an output or source, like ${name}(o1) or ${name}(s0). To wrap a chain, send it to an output first: osc().out(o1), then ${name}(o1)`);
            }
            return base(tex, ...rest);
        };
        window[name] = wrapped;
        hydra.synth[name] = wrapped;
    });

    window.hydraHome3d = { shapes: Object.keys(SHAPES) };
}
