import * as THREE from 'three';

/**
 * Deeply saturated Cyan & Molten Amber palette for the 3D Keccak-f[1600] prism.
 * Paired with nonlinear emissive saturation in the voxel shader so active bits
 * and transition flares bloom vividly without washing into peach or pastel.
 */
export const SCENE_COLORS = {
  bgDeep: new THREE.Color('#030710'),
  fogColor: new THREE.Color('#030710'),

  // Active bit base colors (pure, jewel-toned saturation)
  rateActive: new THREE.Color('#00d4ff'),
  capActive: new THREE.Color('#ff7b00'),
  squeezeHighlight: new THREE.Color('#5ef6ff'),
  avalancheDiff: new THREE.Color('#ff1f5a'),
  deltaFlip: new THREE.Color('#00f0a8'),
  iotaInject: new THREE.Color('#ffb700'),

  // Dormant zero-bit colors (dark obsidian-tinted glass, zero emissive glow)
  rateZero: new THREE.Color('#061a29'),
  capZero: new THREE.Color('#211104'),
  diffZero: new THREE.Color('#1c0813'),
  deltaZero: new THREE.Color('#061c18'),

  // Saturated flare tints for bit transitions
  flashCyan: new THREE.Color('#38f2ff'),
  flashAmber: new THREE.Color('#ffa200'),
  flashCoral: new THREE.Color('#ff477e'),
  flashMint: new THREE.Color('#38ffca'),

  // Structural accents
  cageSelected: new THREE.Color('#2ce8ff'),
  prismFrame: new THREE.Color('#1b3854'),
  zSliceTint: new THREE.Color('#00dcff'),
} as const;

/**
 * Per-instance HDR emissive intensity fed into the HalfFloat EffectComposer
 * & UnrealBloomPass. Tuned so resting voxels stay deeply saturated while
 * active transitions & selected lanes emit a lush, crisp bloom halo.
 */
export const GLOW_LEVEL = {
  zero: 0.0,
  zeroZSlice: 0.1,
  zeroExtracted: 0.05,
  active: 0.36,
  selectedActive: 0.68,
  zSliceActive: 0.85,
  squeeze: 0.92,
  dimmedOffSlice: 0.1,
  flashBonus: 0.95,
  rotTransitBonus: 0.36,
  piCrossBonus: 0.45,
  iotaBonus: 1.15,
} as const;
