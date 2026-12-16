import { TH, TW } from '@/world/town/map';
import { LAND_FS, LAND_VS, PLATE_FS, PLATE_VS, SCREEN_FS, SCREEN_VS, SHELF_FS, SHELF_VS } from './shaders';
import { STRIDE, type Shatter } from './shatter';
import type { TerrainData } from './terrain';
import { cameraAt, lookAt, slabProgress } from './timeline';

/** Where the live town sits on screen and which tiles it shows: the landing must match it exactly. */
export type Landing = { left: number; top: number; width: number; height: number; x0: number; y0: number; ppt: number };

export type FrameInput = { te: number; clock: number; click: { x: number; y: number }; landing: Landing; kick: boolean; impact: number };

export type Forge = {
  setSize(w: number, h: number, dpr: number): void;
  setShatter(s: Shatter): void;
  setPage(c: HTMLCanvasElement | null): void;
  setLive(c: HTMLCanvasElement | null): void;
  setTerrain(t: TerrainData): void;
  setAerial(c: HTMLCanvasElement): void;
  readonly hasTerrain: boolean;
  readonly hasPage: boolean;
  readonly hasLive: boolean;
  draw(f: FrameInput): void;
  clear(): void;
  lost(): boolean;
};

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`rift shader: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`rift program: ${gl.getProgramInfoLog(p)}`);
  const cache = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
  return { p, u };
}

export function createForge(canvas: HTMLCanvasElement, small: boolean): Forge | null {
  // on software rendering this returns nothing, and the veil is used instead of a slideshow
  const gl = canvas.getContext('webgl2', { antialias: !small, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true });
  if (!gl) return null;
  const plate = program(gl, PLATE_VS, PLATE_FS);
  const land = program(gl, LAND_VS, LAND_FS);
  const shelf = program(gl, SHELF_VS, SHELF_FS);
  const screen = program(gl, SCREEN_VS, SCREEN_FS);

  let W = 1;
  let H = 1;
  let f = 1;

  const texture = (filter: number) => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const tex = { page: texture(gl.LINEAR), world: texture(gl.LINEAR), height: texture(gl.LINEAR), live: texture(gl.LINEAR) };
  const have = { page: false, terrain: false, live: false };
  const image = (t: WebGLTexture, src: HTMLCanvasElement) => {
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  };
  // a basalt pixel, so the plate has something to show before the page picture arrives
  gl.bindTexture(gl.TEXTURE_2D, tex.page);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 17, 39, 255]));
  gl.bindTexture(gl.TEXTURE_2D, tex.live);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

  // meshes
  const plateVao = gl.createVertexArray()!;
  const plateBuf = gl.createBuffer()!;
  gl.bindVertexArray(plateVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, plateBuf);
  for (const [loc, size, off] of [[0, 3, 0], [1, 1, 3], [2, 2, 4], [3, 2, 6], [4, 1, 8]]) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4);
  }
  let shatter: Shatter | null = null;

  const step = small ? 1 : 0.5;
  const X0 = -40;
  const Y0 = -26;
  // the land mesh covers the map plus the same margin as before (40 tiles west, 26 north, 40 east, 26 south)
  const nx = Math.round((TW + 80) / step);
  const ny = Math.round((TH + 52) / step);
  const grid = new Float32Array((nx + 1) * (ny + 1) * 2);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      grid[(j * (nx + 1) + i) * 2] = X0 + i * step;
      grid[(j * (nx + 1) + i) * 2 + 1] = Y0 + j * step;
    }
  const index = new Uint32Array(nx * ny * 6);
  let n = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      index.set([a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1], n);
      n += 6;
    }
  const landVao = gl.createVertexArray()!;
  gl.bindVertexArray(landVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);

  const quad = gl.createVertexArray()!;
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  const slabT = new Float32Array(48 * 4);
  const slabR = new Float32Array(48 * 4);
  const slabC = new Float32Array(48 * 4);

  const bind = (unit: number, t: WebGLTexture) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  };

  return {
    setSize(w, h, dpr) {
      W = w;
      H = h;
      f = h / 2 / Math.tan((46 * Math.PI) / 360);
      const cw = Math.round(w * dpr);
      const ch = Math.round(h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
    },
    setShatter(s) {
      shatter = s;
      gl.bindBuffer(gl.ARRAY_BUFFER, plateBuf);
      gl.bufferData(gl.ARRAY_BUFFER, s.verts, gl.DYNAMIC_DRAW);
    },
    setPage(c) {
      have.page = !!c;
      if (c) image(tex.page, c);
    },
    setLive(c) {
      have.live = !!c;
      if (c) image(tex.live, c);
    },
    setTerrain(t) {
      gl.bindTexture(gl.TEXTURE_2D, tex.height);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, t.heightW, t.heightH, 0, gl.RGBA, gl.FLOAT, t.height);
      image(tex.world, t.world);
      have.terrain = true;
    },
    setAerial(c) {
      image(tex.world, c);
      // crisp when seen close (it is pixel art), smooth when seen from high up
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    },
    get hasTerrain() {
      return have.terrain;
    },
    get hasPage() {
      return have.page;
    },
    get hasLive() {
      return have.live;
    },
    lost: () => gl.isContextLost(),
    clear() {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    draw({ te, clock, click, landing, kick, impact }) {
      const cam = cameraAt(te, f, W, H);
      const look = lookAt(te);
      const camera = (u: (n: string) => WebGLUniformLocation | null) => {
        gl.uniform3f(u('uCam'), cam.x, cam.y, cam.z);
        gl.uniform2f(u('uVp'), W, H);
        gl.uniform1f(u('uF'), f);
        gl.uniform1f(u('uTilt'), cam.tilt);
        gl.uniform1f(u('uRoll'), cam.roll);
        gl.uniform1f(u('uPivot'), cam.pivot);
        gl.uniform1f(u('uKick'), kick ? 3 * Math.sin(Math.min(1, impact * 6) * Math.PI) : 0);
      };
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.043, 0.051, 0.051, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      // the land, far below
      if (have.terrain) {
        gl.useProgram(land.p);
        camera(land.u);
        const { ppt } = landing;
        const rw = landing.width / ppt;
        const rh = landing.height / ppt;
        bind(0, tex.height);
        bind(1, tex.world);
        bind(2, tex.live);
        gl.uniform1i(land.u('uHeight'), 0);
        gl.uniform1i(land.u('uWorld'), 1);
        gl.uniform1i(land.u('uLive'), 2);
        gl.uniform2f(land.u('uOrigin'), landing.left - landing.x0 * ppt, landing.top - landing.y0 * ppt);
        gl.uniform1f(land.u('uPpt'), ppt);
        gl.uniform1f(land.u('uGround'), cam.ground);
        gl.uniform1f(land.u('uRelief'), look.relief);
        gl.uniform1f(land.u('uTerrace'), 1);
        gl.uniform4f(land.u('uRect'), landing.x0, landing.y0, rw, rh);
        gl.uniform2f(land.u('uTarget'), landing.x0 + rw / 2, landing.y0 + rh / 2);
        gl.uniform1f(land.u('uBloom'), look.bloom);
        gl.uniform1f(land.u('uDrape'), have.live ? look.drape : 0);
        gl.uniform1f(land.u('uFog'), look.fog);
        gl.uniform1f(land.u('uTime'), clock);
        gl.bindVertexArray(landVao);
        gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0);
      }

      // the strata, farthest first
      if (have.terrain && look.shelves) {
        gl.useProgram(shelf.p);
        camera(shelf.u);
        bind(0, tex.height);
        gl.uniform1i(shelf.u('uHeight'), 0);
        gl.uniform2f(shelf.u('uHalf'), W * 2.6, H * 2.6);
        gl.uniform1f(shelf.u('uTime'), clock);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quad);
        const unit = Math.max(W, H);
        // depth, opening centre, opening half-size, where its piece of the town sits, texture seed
        const shelves = [
          [-2.35, 0.47, 0.5, 0.78, 0.74, 0.62, 41],
          [-1.45, 0.66, 0.39, 0.56, 0.6, 0.45, 17],
          [-0.55, 0.4, 0.6, 0.72, 0.68, 0.36, 3],
        ];
        for (const [depth, hx, hy, rx, ry, map, seed] of shelves) {
          const z = depth * f;
          // a stratum is left behind before it gets close enough to blur into a smear
          if (cam.z - z < f * (H > W ? 0.46 : 0.3)) continue;
          // the opening widens as you reach a stratum, so you go through it instead of into it
          const near = (cam.z - z) / f;
          const open = 1 + 4.5 * Math.pow(Math.max(0, Math.min(1, (1.15 - near) / 0.8)), 1.7);
          gl.uniform2f(shelf.u('uHole'), W * hx, H * hy);
          gl.uniform2f(shelf.u('uHoleR'), W * rx * open, H * ry * open);
          gl.uniform2f(shelf.u('uMapAt'), W * (hx - map), H * (hy - map));
          gl.uniform1f(shelf.u('uMapScale'), (unit / TW) * (0.9 + map));
          gl.uniform1f(shelf.u('uSeed'), seed);
          gl.uniform1f(shelf.u('uAlpha'), 1);
          for (let s = small ? 2 : 4; s >= 0; s--) {
            gl.uniform1f(shelf.u('uSlice'), s);
            gl.uniform1f(shelf.u('uZ'), z - s * f * (small ? 0.022 : 0.012));
            gl.drawArrays(gl.TRIANGLES, 0, 6);
          }
        }
        gl.disable(gl.BLEND);
      }

      // the plate that was the page
      if (shatter && look.plate) {
        gl.useProgram(plate.p);
        camera(plate.u);
        for (let i = 0; i < shatter.slabs.length && i < 48; i++) {
          const s = shatter.slabs[i];
          const p = slabProgress(te, s.delay);
          const e = p * p * (1.6 - 0.6 * p);
          slabT.set([s.drift[0] * e, s.drift[1] * e, s.drift[2] * e + f * 0.55 * Math.pow(p, 3), 0], i * 4);
          slabR.set([s.axis[0], s.axis[1], s.axis[2], s.spin * e * 1.7], i * 4);
          slabC.set([s.x, s.y, 0, 0], i * 4);
        }
        gl.uniform4fv(plate.u('uSlabT[0]'), slabT);
        gl.uniform4fv(plate.u('uSlabR[0]'), slabR);
        gl.uniform4fv(plate.u('uSlabC[0]'), slabC);
        gl.uniform1f(plate.u('uFold'), look.fold);
        gl.uniform1f(plate.u('uThick'), Math.max(18, Math.min(44, W * 0.026)) * look.grade);
        gl.uniform1f(plate.u('uGap'), look.gap);
        bind(0, tex.page);
        gl.uniform1i(plate.u('uPage'), 0);
        gl.uniform2f(plate.u('uClick'), click.x, click.y);
        const reach = Math.hypot(W, H) * 1.15;
        gl.uniform1f(plate.u('uGrade'), look.grade);
        gl.uniform1f(plate.u('uCrack'), look.crack * reach);
        gl.uniform1f(plate.u('uRiverCrack'), look.riverCrack * H * 1.3);
        gl.uniform1f(plate.u('uHeat'), look.heat);
        gl.uniform1f(plate.u('uRune'), look.rune);
        gl.uniform1f(plate.u('uTime'), clock);
        gl.bindVertexArray(plateVao);
        gl.drawArrays(gl.TRIANGLES, 0, shatter.count);
      }

      // screen: tunnel-vision, rushing air, the landing ring
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(screen.p);
      gl.uniform2f(screen.u('uVp'), W, H);
      gl.uniform2f(screen.u('uImpactAt'), landing.left + landing.width / 2, landing.top + landing.height / 2);
      gl.uniform1f(screen.u('uVignette'), look.vignette);
      gl.uniform1f(screen.u('uImpact'), impact);
      gl.uniform1f(screen.u('uSpeed'), look.speed);
      gl.uniform1f(screen.u('uSparks'), look.sparks);
      gl.uniform2f(screen.u('uClick'), click.x, click.y);
      gl.uniform1f(screen.u('uTime'), clock);
      gl.bindVertexArray(quad);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);
    },
  };
}
