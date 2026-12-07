import * as THREE from 'three';

/**
 * Custom post-processing shader combining:
 * 1. Subtle radial chromatic aberration (zero at screen center, delicate fringe near edges)
 * 2. Cinematic cyan-shadow / warm-amber-highlight split grade + subtle vibrance lift
 * 3. Soft optical vignette + subtle dithering to prevent dark gradient banding
 */
export const CinematicChromaticShader = {
  name: 'CinematicChromaticShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uCaStrength: { value: 0.0024 },
    uVignetteStrength: { value: 0.30 },
    uGradeIntensity: { value: 0.14 },
    uVibrance: { value: 0.16 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uCaStrength;
    uniform float uVignetteStrength;
    uniform float uGradeIntensity;
    uniform float uVibrance;
    uniform float uTime;

    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      vec2 dir = dist > 0.0001 ? centered / dist : vec2(0.0);

      // Quadratic radial falloff keeps the prism center razor sharp
      float offset = uCaStrength * (dist * dist * 2.2);

      float r = texture2D(tDiffuse, clamp(vUv + dir * offset, 0.0, 1.0)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - dir * offset, 0.0, 1.0)).b;
      float a = texture2D(tDiffuse, vUv).a;

      vec3 col = vec3(r, g, b);

      // Subtle vibrance boost preserves rich saturated cyan & amber hues
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC - minC;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, 1.0 + uVibrance * (1.0 - sat));

      // Subtle cinematic cyan-shadow / warm-amber-highlight split grade
      vec3 shadowTint = vec3(0.93, 1.03, 1.08);
      vec3 highlightTint = vec3(1.04, 1.01, 0.95);
      vec3 graded = col * mix(shadowTint, highlightTint, smoothstep(0.18, 0.85, luma));
      col = mix(col, graded, uGradeIntensity);

      // Gentle optical edge vignette
      float vig = 1.0 - smoothstep(0.45, 1.12, dist) * uVignetteStrength;
      col *= vig;

      // Tiny anti-banding dither in deep shadows
      float noise = (hash12(vUv * 1024.0 + fract(uTime)) - 0.5) / 255.0;
      col += noise;

      gl_FragColor = vec4(max(col, 0.0), a);
    }
  `,
};
