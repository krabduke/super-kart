/** Shared GLSL: HSV, hashing, and the star shape the rails are built from. */
const COMMON = `
vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hash11(float n) { return fract(sin(n) * 43758.5453123); }
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

/** Signed distance to a regular star. Negative inside. */
float starSdf(vec2 p, float points, float outer, float inner) {
  float a = atan(p.x, p.y) / 6.2831853 + 0.5;
  float f = abs(fract(a * points) - 0.5) * 2.0;
  return length(p) - mix(outer, inner, f);
}
`

export const SKY_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vNdc;
void main() { vNdc = aPos; gl_Position = vec4(aPos, 1.0, 1.0); }`

export const SKY_FRAG = `#version 300 es
precision highp float;
${COMMON}
in vec2 vNdc;
uniform vec3 uForward;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uTanHalf;
uniform float uTime;
out vec4 outColor;

void main() {
  vec3 dir = normalize(uForward + uRight * vNdc.x * uTanHalf.x + uUp * vNdc.y * uTanHalf.y);

  // Deep space, with a faint rainbow nebula so the sky is not a flat void.
  float band = dir.y * 0.5 + 0.5;
  vec3 sky = mix(vec3(0.016, 0.012, 0.075), vec3(0.045, 0.02, 0.13), band);
  float neb = pow(max(0.0, 1.0 - abs(dir.y) * 2.2), 3.0);
  sky += hsv2rgb(vec3(fract(atan(dir.z, dir.x) * 0.159 + 0.6), 0.75, 0.10)) * neb;

  // Stars: two octaves of hashed cells, round rather than blocky.
  float stars = 0.0;
  for (int o = 0; o < 2; o++) {
    float scaleF = o == 0 ? 34.0 : 76.0;
    vec3 p = dir * scaleF;
    vec3 cell = floor(p);
    vec3 frac = fract(p);
    float h = hash31(cell);
    if (h > 0.972) {
      float tw = 0.65 + 0.35 * sin(uTime * 2.2 + h * 40.0);
      stars += smoothstep(0.34, 0.0, length(frac - 0.5)) * tw * (o == 0 ? 1.0 : 0.6);
    }
  }
  outColor = vec4(sky + vec3(stars), 1.0);
}`

export const TRACK_VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aAcross;
layout(location = 3) in float aAlong;
layout(location = 4) in float aKind;

uniform mat4 uViewProj;
uniform vec3 uEye;

out vec3 vNormal;
out float vAcross;
out float vAlong;
out float vKind;
out float vDist;

void main() {
  vNormal = aNormal;
  vAcross = aAcross;
  vAlong  = aAlong;
  vKind   = aKind;
  vDist   = distance(aPos, uEye);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`

export const TRACK_FRAG = `#version 300 es
precision highp float;
${COMMON}
in vec3 vNormal;
in float vAcross;
in float vAlong;
in float vKind;
in float vDist;

uniform float uTime;
uniform float uFogStart;
uniform float uFogEnd;
uniform vec3  uFogColor;
uniform float uStartLineS;
uniform float uTrackLength;

out vec4 outColor;

vec3 roadColour() {
  float t = vAcross * 0.5 + 0.5;              // 0 at the left edge, 1 at the right

  // The rainbow runs ALONG the road, not across it. Bands across the direction
  // of travel read as a colour wheel; bands along it read as Rainbow Road.
  float hue = 0.88 - t * 0.74;
  float sat = 0.66 + 0.32 * abs(vAcross);      // a little washed down the middle, not bleached
  vec3 base = hsv2rgb(vec3(hue, sat, 1.0));

  // Tile grid. This is the only motion cue on a surface whose colours do not
  // move, so it is what makes speed legible.
  float cell = 17.0;
  float a = mod(vAlong, cell);
  float b = mod(t * 150.0, cell);
  float checker = mod(floor(vAlong / cell) + floor((t * 150.0) / cell), 2.0);
  base *= mix(0.90, 1.07, checker);

  float seam = min(min(a, cell - a), min(b, cell - b));
  base *= mix(0.66, 1.0, smoothstep(0.0, 1.6, seam));

  // Bright lip along each edge, which is what sells the road as luminous.
  float edge = smoothstep(0.80, 0.99, abs(vAcross));
  base = mix(base, vec3(1.0, 0.98, 0.9), edge * 0.85);

  // Start/finish chequer.
  float ds = abs(mod(vAlong - uStartLineS + uTrackLength * 1.5, uTrackLength) - uTrackLength * 0.5);
  if (ds < 9.0) {
    float sq = mod(floor(t * 10.0) + floor(vAlong / 4.5), 2.0);
    base = mix(vec3(0.06), vec3(0.97), sq);
  }
  return base;
}

vec3 railColour(out float keep) {
  float up = clamp(vKind - 1.0, 0.0, 1.0);

  // Solid bars top and bottom, star links between: the fence from Rainbow Road.
  if (up > 0.90 || up < 0.10) { keep = 1.0; return vec3(1.0, 0.92, 0.45); }

  float cellLen = 21.0;
  vec2 p = vec2(mod(vAlong, cellLen) / cellLen - 0.5, up - 0.5);
  float d = starSdf(p * 2.4, 5.0, 0.60, 0.25);

  keep = d < 0.0 ? 1.0 : 0.0;
  float glow = smoothstep(0.0, -0.5, d);
  return mix(vec3(0.95, 0.72, 0.10), vec3(1.0, 0.98, 0.7), glow);
}

void main() {
  vec3 colour;
  if (vKind < 0.5) {
    colour = roadColour();
    // A soft top light so banking and hills are readable as shape.
    float lambert = 0.72 + 0.28 * clamp(vNormal.y, 0.0, 1.0);
    colour *= lambert;
  } else {
    float keep = 0.0;
    colour = railColour(keep);
    if (keep < 0.5) discard;
  }

  float fog = smoothstep(uFogStart, uFogEnd, vDist);
  outColor = vec4(mix(colour, uFogColor, fog * 0.85), 1.0);
}`

export const SPRITE_VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aUv;
uniform mat4 uViewProj;
out vec2 vUv;
void main() { vUv = aUv; gl_Position = uViewProj * vec4(aPos, 1.0); }`

export const SPRITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 outColor;
void main() {
  vec4 c = texture(uTex, vUv);
  if (c.a < 0.5) discard;      // sprite alpha stays binary
  outColor = vec4(c.rgb, 1.0);
}`
