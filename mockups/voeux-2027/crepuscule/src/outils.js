import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
const quad = new FullScreenQuad();
export const VS = "out vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }";
export const passe = (uniforms, corps, plus = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: VS, fragmentShader: "precision highp float; precision highp int; precision highp sampler2D; in vec2 u; layout(location=0) out highp vec4 sortie; " + corps, depthTest: false, depthWrite: false, toneMapped: false, ...plus });
export const tirer = (r, m, cible) => { quad.material = m; r.setRenderTarget(cible); quad.render(r); };
export const lisse = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const alea = (g) => () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ (g >>> 15), 1 | g); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
