import * as THREE from 'three';
import { Rng } from './core';

const N = 64;
/** Tileable volume: rgb = gradient, a = value of a two-octave gradient noise. One fetch gives relief and value. */
export function noiseVolume(): THREE.Data3DTexture {
  const val = new Float32Array(N * N * N);
  const octave = (period: number, amp: number, seed: number) => {
    const rng = new Rng(seed); const g = new Float32Array(period ** 3 * 3); const v = new THREE.Vector3();
    for (let i = 0; i < period ** 3; i++) { rng.dir(v); g[i * 3] = v.x; g[i * 3 + 1] = v.y; g[i * 3 + 2] = v.z; }
    const cell = N / period; const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const d = (ix: number, iy: number, iz: number, x: number, y: number, z: number) => {
      const i = ((iz % period) * period + (iy % period)) * period + (ix % period);
      return g[i * 3]! * x + g[i * 3 + 1]! * y + g[i * 3 + 2]! * z;
    };
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = x / cell, py = y / cell, pz = z / cell; const ix = px | 0, iy = py | 0, iz = pz | 0;
      const fx = px - ix, fy = py - iy, fz = pz - iz; const u = f(fx), w = f(fy), t = f(fz);
      const a = d(ix, iy, iz, fx, fy, fz), b = d(ix + 1, iy, iz, fx - 1, fy, fz), c = d(ix, iy + 1, iz, fx, fy - 1, fz), e = d(ix + 1, iy + 1, iz, fx - 1, fy - 1, fz);
      const a1 = d(ix, iy, iz + 1, fx, fy, fz - 1), b1 = d(ix + 1, iy, iz + 1, fx - 1, fy, fz - 1), c1 = d(ix, iy + 1, iz + 1, fx, fy - 1, fz - 1), e1 = d(ix + 1, iy + 1, iz + 1, fx - 1, fy - 1, fz - 1);
      const l0 = a + (b - a) * u, l1 = c + (e - c) * u, m0 = a1 + (b1 - a1) * u, m1 = c1 + (e1 - c1) * u;
      const p0 = l0 + (l1 - l0) * w, p1 = m0 + (m1 - m0) * w;
      val[(z * N + y) * N + x]! += (p0 + (p1 - p0) * t) * amp;
    }
  };
  octave(8, 1.35, 11); octave(16, 0.6, 23);
  const out = new Uint16Array(N * N * N * 4); const w = (i: number) => (i + N) % N;
  const at = (x: number, y: number, z: number) => val[(w(z) * N + w(y)) * N + w(x)]!;
  const q = (v: number) => THREE.DataUtils.toHalfFloat(Math.max(0, Math.min(1, v * 0.5 + 0.5))); // 16 bits: eight would terrace into facets once used as relief
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = ((z * N + y) * N + x) * 4;
    out[i] = q((at(x + 1, y, z) - at(x - 1, y, z)) * 1.6); out[i + 1] = q((at(x, y + 1, z) - at(x, y - 1, z)) * 1.6); out[i + 2] = q((at(x, y, z + 1) - at(x, y, z - 1)) * 1.6); out[i + 3] = q(at(x, y, z));
  }
  return tex3(out, THREE.RGBAFormat);
}

/** Tileable cellular volume: r = distance to nearest site, g = distance to the cell wall, b = cell id. */
export function cellVolume(): THREE.Data3DTexture {
  const P = 8, S = N / P; const rng = new Rng(77); const pts = new Float32Array(P ** 3 * 4);
  for (let i = 0; i < P ** 3; i++) { pts[i * 4] = rng.range(0.1, 0.9); pts[i * 4 + 1] = rng.range(0.1, 0.9); pts[i * 4 + 2] = rng.range(0.1, 0.9); pts[i * 4 + 3] = rng.next(); }
  const out = new Uint8Array(N * N * N * 4);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x / S, py = y / S, pz = z / S; const ix = px | 0, iy = py | 0, iz = pz | 0; let f1 = 9, f2 = 9, id = 0;
    for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const c = (((iz + k + P) % P) * P + ((iy + j + P) % P)) * P + ((ix + i + P) % P);
      const dx = ix + i + pts[c * 4]! - px, dy = iy + j + pts[c * 4 + 1]! - py, dz = iz + k + pts[c * 4 + 2]! - pz; const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < f1) { f2 = f1; f1 = d; id = pts[c * 4 + 3]!; } else if (d < f2) f2 = d;
    }
    const o = ((z * N + y) * N + x) * 4; out[o] = Math.min(255, f1 * 220); out[o + 1] = Math.min(255, (f2 - f1) * 255); out[o + 2] = id * 255; out[o + 3] = 255;
  }
  return tex3(out, THREE.RGBAFormat);
}

function tex3(data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, format: THREE.PixelFormat) {
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = format; t.type = data instanceof Uint16Array ? THREE.HalfFloatType : THREE.UnsignedByteType; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
