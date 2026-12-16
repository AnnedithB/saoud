/**
 * GLSL for the four layers, all seen by one camera: the engraved plate (the page), strata shelves,
 * the land, and a screen pass (vignette, impact, grain). Palette: basalt, verdigris, copper, ember, bone.
 */

import { TH, TW } from '@/world/town/map';

/** World units are CSS px: x right, y down, z toward the viewer. At tilt 0 the plane z = camZ - f maps 1:1 to the screen. */
const CAMERA = `
uniform vec3 uCam;
uniform vec2 uVp;
uniform float uF, uTilt, uRoll, uPivot, uKick;
vec4 project(vec3 p) {
  vec3 r = p - vec3(uCam.xy, uCam.z - uPivot);
  float c = cos(uTilt), s = sin(uTilt);
  r = vec3(r.x, c * r.y - s * r.z, s * r.y + c * r.z);
  float cr = cos(uRoll), sr = sin(uRoll);
  r.xy = mat2(cr, sr, -sr, cr) * r.xy;
  float zc = uPivot - r.z;
  float n = uF * 0.04, far = uF * 16.0;
  vec4 o = vec4(2.0 * uF * r.x / uVp.x, -2.0 * uF * r.y / uVp.y, (zc * (far + n) - 2.0 * far * n) / (far - n), zc);
  o.y += uKick * 2.0 / uVp.y * zc;
  return o;
}`;

const PALETTE = `
const vec3 BASALT = vec3(0.043, 0.051, 0.051);
const vec3 SLATE = vec3(0.092, 0.110, 0.108);
const vec3 PATINA = vec3(0.070, 0.268, 0.242);
const vec3 VERDIGRIS = vec3(0.180, 0.612, 0.557);
const vec3 COPPER = vec3(0.784, 0.455, 0.227);
const vec3 EMBER = vec3(1.000, 0.470, 0.150);
const vec3 BONE = vec3(0.937, 0.902, 0.824);
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

export const PLATE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in float aEdge;
layout(location = 2) in vec2 aNormal;
layout(location = 3) in vec2 aKindSlab;
layout(location = 4) in float aRiver;
${CAMERA}
uniform vec4 uSlabT[48];
uniform vec4 uSlabR[48];
uniform vec4 uSlabC[48];
uniform float uFold, uThick, uGap;
out vec3 vW;
out vec2 vPage;
out vec2 vNormal;
out float vEdge, vKind, vRiver, vDepth, vSlab;
vec3 rotate(vec3 v, vec3 k, float a) {
  return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - cos(a));
}
void main() {
  int id = int(aKindSlab.y + 0.5);
  vec3 p = vec3(aPos.xy, aPos.z * uThick);
  vPage = aPos.xy / uVp;
  // the plate creases along the river: a valley deepens there and draws both halves in toward it
  float reach = uVp.x * 0.20;
  float pull = exp(-abs(aRiver) / reach);
  p.x -= aRiver * uFold * 0.46 * pull;
  p.z -= uFold * uVp.y * 0.52 * pull;
  p.z += uFold * abs(aRiver) * 0.17;
  p.y += uFold * (uVp.y * 0.5 - aPos.y) * 0.10 * pull;
  // then each slab hinges away on its own
  vec3 c = vec3(uSlabC[id].xy, p.z);
  vec3 axis = normalize(uSlabR[id].xyz);
  float ang = uSlabR[id].w;
  p = c + rotate(p - c, axis, ang) + uSlabT[id].xyz;
  p.xy += (uSlabC[id].xy - uVp * 0.5) * uGap;
  vec3 n = rotate(vec3(aNormal, aKindSlab.x < 0.5 ? 1.0 : 0.0), axis, ang);
  vNormal = n.xy;
  vW = p;
  vEdge = aEdge;
  vKind = aKindSlab.x;
  vSlab = aKindSlab.y;
  vRiver = aRiver;
  vDepth = n.z;
  gl_Position = project(p);
}`;

export const PLATE_FS = `#version 300 es
precision highp float;
in vec3 vW;
in vec2 vPage;
in vec2 vNormal;
in float vEdge, vKind, vRiver, vDepth, vSlab;
uniform sampler2D uPage;
uniform vec2 uVp, uClick;
uniform float uGrade, uCrack, uRiverCrack, uHeat, uTime, uFold, uRune;
out vec4 o;
${PALETTE}
// a ring of runes: cells round the circle, each a few strokes picked by hash
float runes(vec2 p, vec2 c, float r, float width) {
  vec2 d = p - c;
  float rad = length(d);
  float ang = atan(d.y, d.x);
  float band = 1.0 - smoothstep(width * 0.5 - 1.5, width * 0.5, abs(rad - r));
  float n = floor(r * 0.19);
  float cell = ang / 6.2831853 * n;
  vec2 g = vec2(fract(cell), (rad - (r - width * 0.5)) / width);
  float id = floor(cell);
  float h1 = hash(vec2(id, 1.7)), h2 = hash(vec2(id, 4.1)), h3 = hash(vec2(id, 9.3));
  float v = step(abs(g.x - 0.5), 0.045) * step(0.12, g.y) * step(g.y, 0.88) * step(0.25, h1);
  v = max(v, step(abs(g.y - mix(0.25, 0.75, h2)), 0.07) * step(abs(g.x - 0.5), 0.26 * (0.6 + h3 * 0.8)));
  v = max(v, step(abs(g.y - 0.5 - (g.x - 0.5) * (h3 - 0.5) * 2.4), 0.06) * step(abs(g.x - 0.5), 0.3) * step(0.55, h1));
  float edge = (1.0 - smoothstep(0.0, 1.6, abs(rad - (r - width * 0.5)))) + (1.0 - smoothstep(0.0, 1.6, abs(rad - (r + width * 0.5))));
  float tick = step(0.92, fract(cell * 1.0)) * step(abs(rad - (r + width * 0.5 + 5.0)), 4.0);
  return band * v + edge * 0.9 + tick * 0.7;
}
void main() {
  vec3 L = normalize(vec3(-0.55, -0.65, 0.52));
  if (vKind > 0.5) {
    // the side of a block: dressed stone, warm grey, with copper where the seam light touches it
    vec3 n = normalize(vec3(vNormal, vDepth + 0.001));
    float d = max(dot(n, L), 0.0);
    float w = noise(vW.xy * 0.05 + vW.z * 0.09 + vSlab * 3.0);
    vec3 wall = mix(vec3(0.33, 0.30, 0.26), vec3(0.22, 0.25, 0.23), smoothstep(0.35, 0.75, w));
    wall *= 0.36 + 0.95 * d;
    wall = mix(wall, wall * COPPER * 2.0, 0.25 * uHeat);
    wall += EMBER * uHeat * 0.55 * smoothstep(0.5, 1.0, noise(vW.xy * 0.02 - uTime));
    o = vec4(wall, 1.0);
    return;
  }
  vec3 page = texture(uPage, vPage).rgb;
  float l = dot(page, vec3(0.299, 0.587, 0.114));
  // engraving: a gradient map from basalt through patina and copper to bone
  // carved stone: each block has its own tone and grain, and the page's light is the inlay in it
  float tone = hash(vec2(vSlab, 5.0));
  float grain = noise(vPage * uVp * 0.09 + vSlab * 7.0) * 0.6 + noise(vPage * uVp * 0.31) * 0.4;
  vec3 stone = mix(vec3(0.075, 0.082, 0.080), vec3(0.135, 0.130, 0.115), tone) * (0.7 + 0.6 * grain);
  vec3 cut = mix(stone, SLATE * 1.25, smoothstep(0.03, 0.12, l));
  cut = mix(cut, PATINA * 1.2, smoothstep(0.12, 0.30, l));
  cut = mix(cut, COPPER, smoothstep(0.32, 0.62, l));
  cut = mix(cut, BONE, smoothstep(0.66, 0.92, l));
  // a chamfer on the arris of each block, lit from the upper left
  vec2 toward = -vec2(dFdx(vEdge), dFdy(vEdge));
  float chamfer = 1.0 - smoothstep(1.5, 7.0, vEdge);
  float lit = dot(normalize(toward + 1e-4), normalize(vec2(-0.6, -0.8)));
  cut *= 1.0 + chamfer * lit * 0.55;
  cut *= 1.0 - 0.30 * (1.0 - smoothstep(0.0, 2.2, vEdge));
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (n.z < 0.0) n = -n;
  float diff = max(dot(n, L), 0.0);
  float spec = pow(max(reflect(-L, n).z, 0.0), 18.0);
  float bent = smoothstep(0.0, 0.25, uFold);
  cut *= mix(1.0, 0.45 + 1.05 * diff, bent);
  cut += COPPER * spec * 0.55 * bent;
  vec3 col = mix(page, cut, uGrade);
  // cracks: the river first, then the rest, spreading from the click
  float fromClick = distance(vPage * uVp, uClick);
  float open = smoothstep(0.0, 90.0, uCrack - fromClick);
  float river = smoothstep(0.0, 60.0, uRiverCrack - abs(vPage.y * uVp.y - uClick.y)) * (1.0 - smoothstep(14.0, 60.0, abs(vRiver)));
  float show = max(open, river);
  float major = 1.0 - smoothstep(10.0, 110.0, abs(vRiver));
  float line = (1.0 - smoothstep(0.4, 1.3 + 0.7 * uHeat + 2.6 * major, vEdge)) * show;
  float halo = exp(-vEdge / (3.0 + 7.0 * uHeat + 20.0 * major)) * show * (0.55 + 0.75 * major);
  col = mix(col, mix(EMBER, BONE, 0.35 * uHeat), line);
  col += EMBER * halo * (0.16 + 0.40 * uHeat);
  // runes etched outward from the blow: bright at the front of the ring, settling to a glow in the stone
  if (uRune > 0.0) {
    float r = uRune * length(uVp) * 0.62;
    vec2 px = vPage * uVp;
    float front = 1.0 - smoothstep(0.0, 120.0, abs(distance(px, uClick) - r));
    float behind = smoothstep(0.0, 220.0, r - distance(px, uClick));
    float ink = max(runes(px, uClick, r, 46.0), runes(px, uClick, r * 0.62, 34.0) * behind);
    float pulse = 0.65 + 0.35 * sin(uTime * 6.0 + distance(px, uClick) * 0.03);
    col += mix(EMBER, BONE, 0.45 + 0.3 * front) * ink * (0.35 + 0.9 * front) * pulse * uRune * (1.0 - smoothstep(0.85, 1.0, uRune));
    col += EMBER * front * 0.05 * (1.0 - smoothstep(0.85, 1.0, uRune));
  }
  o = vec4(col, 1.0);
}`;

export const LAND_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aTile;
${CAMERA}
uniform sampler2D uHeight;
uniform vec2 uOrigin;
uniform float uPpt, uGround, uRelief, uTerrace;
out vec3 vW;
out vec2 vTile;
out float vH, vWater, vZc;
void main() {
  vec2 uv = aTile / vec2(${TW}.0, ${TH}.0);
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec2 s = textureLod(uHeight, clamp(uv, 0.0, 1.0), 0.0).rg;
  float h = mix(-0.6, s.r, inside);
  float water = mix(1.0, s.g, inside);
  if (water > 0.5) h = -0.3;
  // stepped like a cut topographic model: flat terraces with steep faces
  float step_ = 0.42;
  float t = h / step_;
  float terraced = (floor(t) + smoothstep(0.72, 1.0, fract(t))) * step_;
  float z = mix(h, terraced, uTerrace) * uPpt * uRelief * 2.6;
  vec3 p = vec3(uOrigin + aTile * uPpt, uGround + z);
  vW = p;
  vTile = aTile;
  vH = h;
  vWater = water;
  gl_Position = project(p);
  vZc = gl_Position.w;
}`;

export const LAND_FS = `#version 300 es
precision highp float;
in vec3 vW;
in vec2 vTile;
in float vH, vWater, vZc;
uniform sampler2D uWorld, uLive, uHeight;
uniform vec4 uRect;       // tiles the live town canvas shows: x, y, w, h
uniform vec2 uTarget;     // tile the colour spreads from
uniform float uPpt, uRelief, uBloom, uDrape, uFog, uF, uTime;
out vec4 o;
${PALETTE}
void main() {
  vec2 uv = vTile / vec2(${TW}.0, ${TH}.0);
  vec2 s = texture(uHeight, clamp(uv, 0.0, 1.0)).rg;
  bool inside = uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0;
  float h = inside ? s.r : -0.6;
  float water = inside ? s.g : 1.0;
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
  if (n.z < 0.0) n = -n;
  vec3 L = normalize(vec3(-0.55, -0.6, 0.58));
  float diff = max(dot(n, L), 0.0);
  float wall = 1.0 - smoothstep(0.55, 0.9, n.z);

  // the engraved state: patina land with copper contour lines, hatched water, bone coastline
  vec3 eng = mix(SLATE, PATINA * 1.15, smoothstep(0.0, 1.7, h));
  float c = h * 4.0;
  float fc = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 0.001);
  eng = mix(eng, COPPER, (1.0 - smoothstep(0.4, 1.4, fc)) * 0.85);
  float hatch = smoothstep(0.55, 0.95, sin(vTile.y * 17.0 + noise(vTile * 1.7) * 2.4));
  vec3 sea = mix(BASALT, PATINA * 0.75, hatch * 0.8);
  eng = mix(eng, sea, step(0.5, water));
  float coast = 1.0 - smoothstep(0.5, 1.8, abs(water - 0.5) / max(fwidth(water), 0.001));
  eng = mix(eng, BONE, coast * 0.8 * float(inside));
  vec3 strata = mix(COPPER * 0.95, PATINA * 1.6, step(0.62, fract(vH * 7.0 + noise(vTile * 0.6))));
  eng = mix(eng, strata, wall);

  // colour returns like oxide giving way to life, spreading from where you will stand
  vec3 town = inside ? texture(uWorld, uv).rgb : vec3(0.22, 0.60, 0.86) * (0.92 + 0.08 * hatch);
  town = mix(town, town * vec3(0.82, 0.62, 0.45), wall * 0.8);
  float d = distance(vTile, uTarget) + noise(vTile * 0.35) * 5.0;
  float k = 1.0 - smoothstep(uBloom - 3.0, uBloom, d);
  vec3 col = mix(eng, town, k);
  col += EMBER * (1.0 - smoothstep(0.0, 2.2, abs(d - uBloom + 1.2))) * 0.55 * step(0.01, uBloom) * step(uBloom, 90.0);

  // lantern light while it still has relief; flat at landing, so the colours are exactly the town's
  float shade = 0.50 + 0.78 * diff + 0.14 * clamp(h, 0.0, 2.0);
  shade = mix(0.94 + 0.10 * clamp(h, 0.0, 2.0), shade, smoothstep(0.06, 0.45, 1.0 - n.z));
  col *= mix(1.0, shade, clamp(uRelief * 1.4, 0.0, 1.0));
  col += COPPER * pow(max(1.0 - n.z, 0.0), 2.0) * 0.18 * uRelief;

  // the live town, laid exactly over the tiles it shows
  vec2 q = (vTile - uRect.xy) / uRect.zw;
  if (uDrape > 0.0 && q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0) col = mix(col, texture(uLive, q).rgb, uDrape);

  float fog = smoothstep(uF * 2.2, uF * 6.5, vZc) * uFog;
  col = mix(col, BASALT, fog);
  o = vec4(col, 1.0);
}`;

export const SHELF_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
${CAMERA}
uniform float uZ;
uniform vec2 uHalf;
out vec2 vP;
out float vZc;
void main() {
  vP = uVp * 0.5 + aCorner * uHalf;
  gl_Position = project(vec3(vP, uZ));
  vZc = gl_Position.w;
}`;

export const SHELF_FS = `#version 300 es
precision highp float;
in vec2 vP;
in float vZc;
uniform sampler2D uHeight;
uniform vec2 uVp, uHole, uHoleR, uMapAt;
uniform float uMapScale, uSlice, uAlpha, uF, uTime, uSeed;
out vec4 o;
${PALETTE}
void main() {
  // this stratum is cut to a piece of the town: its opening follows that valley, not a circle
  vec2 uv = (vP - uMapAt) / uMapScale / vec2(${TW}.0, ${TH}.0);
  vec2 s = texture(uHeight, 1.0 - abs(fract(uv * 0.5) * 2.0 - 1.0)).rg;
  float ragged = noise(vP / (uF * 0.16) + uSeed) * 0.9 + noise(vP / (uF * 0.047) - uSeed) * 0.35;
  float d = length((vP - uHole) / uHoleR) + (s.r - 0.7) * 0.42 - s.g * 0.5 + (ragged - 0.62) * 0.75;
  if (d < 1.0) discard;
  float lip = 1.0 - smoothstep(1.0, 1.075, d);
  vec3 col;
  if (uSlice > 0.5) {
    // the thickness of the stratum: banded copper and patina
    float band = step(0.5, fract(uSlice * 0.5 + noise(vP * 0.012) * 0.6));
    col = mix(COPPER * 0.55, PATINA * 0.9, band) * (1.05 - uSlice * 0.13);
    col *= 0.62 + 0.75 * noise(vec2(vP.x * 0.055 + uSlice * 9.0, vP.y * 0.055));
    col += EMBER * lip * 0.25;
    if (d > 1.2) discard;
  } else {
    float c = s.r * 6.0 + ragged * 7.0 + noise(vP / (uF * 0.31) + uSeed * 2.0) * 5.0;
    float fc = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 0.001);
    col = mix(SLATE, PATINA * 0.85, smoothstep(0.2, 1.6, s.r) * 0.8);
    col = mix(col, VERDIGRIS * 0.75, (1.0 - smoothstep(0.4, 1.4, fc)) * 0.8);
    col *= 0.8 + 0.3 * noise(vP * 0.02);
    // index contours in copper, a survey grid, and graver hatching in the hollows
    float ci = abs(fract(c / 4.0 - 0.5) - 0.5) / max(fwidth(c / 4.0), 0.001);
    col = mix(col, COPPER, (1.0 - smoothstep(0.6, 1.8, ci)) * 0.75);
    vec2 g = abs(fract(vP / (uF * 0.22) - 0.5) - 0.5) / max(fwidth(vP / (uF * 0.22)), vec2(0.001));
    col = mix(col, BONE * 0.55, (1.0 - smoothstep(0.3, 1.0, min(g.x, g.y))) * 0.22);
    float hatch = smoothstep(0.6, 0.95, sin((vP.x + vP.y) / (uF * 0.0042)));
    col = mix(col, BASALT, hatch * step(noise(vP / (uF * 0.12) + 7.0), 0.44) * 0.6);
    // lit lip around the opening
    col = mix(col, mix(COPPER, BONE, 0.25) * (0.55 + 0.7 * noise(vP * 0.07)), lip);
    col += EMBER * (1.0 - smoothstep(1.0, 1.35, d)) * 0.16;
  }
  float fog = smoothstep(uF * 1.2, uF * 4.2, vZc);
  col = mix(col, BASALT, fog * 0.85);
  o = vec4(col, uAlpha);
}`;

export const SCREEN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
out vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}`;

export const SCREEN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uVp, uImpactAt, uClick;
uniform float uVignette, uImpact, uSpeed, uTime, uSparks;
out vec4 o;
${PALETTE}
void main() {
  vec2 p = vUv * uVp;
  p.y = uVp.y - p.y;
  vec2 c = p - uVp * 0.5;
  float r = length(c / uVp) * 1.42;
  vec3 col = BASALT;
  float a = smoothstep(0.35, 1.05, r) * uVignette;
  // rushing air at the fastest part of the fall: a few thin copper streaks near the edges only
  float ang = atan(c.y, c.x);
  float lane = floor(ang * 38.0);
  float run = fract(hash(vec2(lane, 3.0)) + length(c) / uVp.y * 0.9 - uTime * (1.7 + hash(vec2(lane, 9.0))));
  float streak = smoothstep(0.86, 1.0, run) * step(0.78, hash(vec2(lane, 1.0))) * smoothstep(0.45, 0.95, r) * uSpeed;
  col = mix(col, mix(COPPER, BONE, 0.4), clamp(streak * 2.0, 0.0, 1.0));
  a = max(a, streak * 0.55);
  // light spilling through the parted wall: a warm haze round the opening
  if (uSparks > 0.0) {
    float haze = exp(-distance(p, uClick) / (uVp.x * 0.34)) * uSparks * 0.34;
    col = mix(col, mix(EMBER, BONE, 0.18), clamp(haze * 2.0, 0.0, 1.0));
    a = max(a, haze);
  }
  // sparks lifted off the seam as the wall parts: gold motes, drifting up and thinning out
  if (uSparks > 0.0) {
    for (int k = 0; k < 2; k++) {
      float sc = k == 0 ? 26.0 : 47.0;
      vec2 q = vec2(p.x, p.y + uTime * (k == 0 ? 38.0 : 64.0));
      vec2 cell = floor(q / sc);
      vec2 f = fract(q / sc);
      float hh = hash(cell + float(k) * 17.0);
      vec2 dot_ = vec2(0.2 + 0.6 * hash(cell + 3.1), 0.2 + 0.6 * hh);
      float dd = length((f - dot_) * sc);
      float reach = smoothstep(uVp.x * 0.62, 0.0, distance(p, uClick)) * (0.4 + 0.6 * hash(cell + 8.0));
      float tw = 0.5 + 0.5 * sin(uTime * (3.0 + hh * 5.0) + hh * 40.0);
      float spark = (1.0 - smoothstep(0.0, 1.8 + 1.6 * hh, dd)) * step(0.55, hh) * reach * tw * uSparks;
      col = mix(col, mix(EMBER, BONE, 0.55), clamp(spark * 1.4, 0.0, 1.0));
      a = max(a, spark * 0.9);
    }
  }
  // impact: one warm shockwave along the ground, never a white flash
  if (uImpact > 0.0 && uImpact < 1.0) {
    float ring = 1.0 - smoothstep(0.0, 26.0 + 60.0 * uImpact, abs(distance(p, uImpactAt) - uImpact * length(uVp) * 0.62));
    float w = ring * (1.0 - uImpact) * 0.6;
    col = mix(col, mix(EMBER, BONE, 0.5), clamp(w * 2.0, 0.0, 1.0));
    a = max(a, w);
  }
  o = vec4(col, a);
}`;
