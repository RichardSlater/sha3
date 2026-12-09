import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RC, RHO_OFFSETS, VARIANTS } from '../crypto/constants';
import type { StepType } from '../crypto/types';
import type { AppStore } from '../state/store';
import { GLOW_LEVEL, SCENE_COLORS } from './palette';
import { isBitExtractedOnSqueeze, resolveVoxelHit, type VoxelHitInfo } from './picking';
import { CinematicChromaticShader } from './shaders';

export type { VoxelHitInfo } from './picking';
export type CameraPreset = 'iso' | 'xy' | 'xz' | 'yz' | 'reset';

interface VoxelTargetVisual {
  scale: number;
  glow: number;
}

const SPACING_XY = 1.38;
const SPACING_Z = 0.43;
const VOXEL_COUNT = 1600;

const ISO_CAMERA_POS = new THREE.Vector3(20.5, 14.0, 31.5);
const ISO_CAMERA_TARGET = new THREE.Vector3(0, -1.2, 4.0);

function lanePosXY(x: number, y: number): { px: number; py: number } {
  return {
    px: (x - 2) * SPACING_XY,
    py: (2 - y) * SPACING_XY,
  };
}

function bitPosZ(z: number): number {
  return (z - 31.5) * SPACING_Z;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function createAxisLabelSprite(text: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(6, 12, 24, 0.78)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(10, 10, 236, 44, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = colorHex;
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    opacity: 0.88,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.8, 1);
  return sprite;
}

/**
 * Generates a lightweight procedural cyan/amber studio PMREM environment map so
 * reflective/metallic voxel facets catch crisp colored specular glints rather
 * than reflecting pitch black.
 */
function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#040a16');

  const panelGeo = new THREE.PlaneGeometry(14, 14);

  const cyanSoftbox = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#4be8ff').multiplyScalar(1.25), side: THREE.DoubleSide })
  );
  cyanSoftbox.position.set(16, 14, 14);
  cyanSoftbox.lookAt(0, 0, 0);
  envScene.add(cyanSoftbox);

  const amberRimPanel = new THREE.Mesh(
    panelGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8c1a').multiplyScalar(1.25), side: THREE.DoubleSide })
  );
  amberRimPanel.position.set(-16, -8, -14);
  amberRimPanel.lookAt(0, 0, 0);
  envScene.add(amberRimPanel);

  const overheadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8f6ff').multiplyScalar(0.85), side: THREE.DoubleSide })
  );
  overheadStrip.position.set(0, 20, 4);
  overheadStrip.lookAt(0, 0, 0);
  envScene.add(overheadStrip);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Creates a MeshStandardMaterial augmented with a per-instance `aGlow` float attribute
 * that drives true HDR self-emission (`totalEmissiveRadiance += instanceColor * aGlow`).
 */
function createGlowingVoxelMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.18,
    envMapIntensity: 0.65,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGlow;
        varying float vGlow;
        varying vec2 vVoxelUv;
        varying vec3 vObjNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGlow = aGlow;
        vVoxelUv = uv;
        vObjNormal = normal;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vGlow;
        varying vec2 vVoxelUv;
        varying vec3 vObjNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 vEdge = min(vVoxelUv, 1.0 - vVoxelUv);
        float vMinEdge = min(vEdge.x, vEdge.y);
        float vSeam = smoothstep(0.0, 0.12, vMinEdge);
        float vBevelRim = smoothstep(0.04, 0.11, vMinEdge) * (1.0 - smoothstep(0.11, 0.20, vMinEdge));
        vec3 vN = normalize(vObjNormal);
        float vFaceShade =
          max(vN.y, 0.0) * 1.24 +
          max(-vN.y, 0.0) * 0.38 +
          max(vN.z, 0.0) * 0.92 +
          max(-vN.z, 0.0) * 0.52 +
          max(vN.x, 0.0) * 0.62 +
          max(-vN.x, 0.0) * 0.48;
        diffuseColor.rgb *= mix(0.24, 1.0, vSeam) * vFaceShade;
        diffuseColor.rgb += diffuseColor.rgb * vBevelRim * 0.32;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec2 eEdge = min(vVoxelUv, 1.0 - vVoxelUv);
        float eSeam = smoothstep(0.02, 0.15, min(eEdge.x, eEdge.y));
        vec3 eN = normalize(vObjNormal);
        float eFace =
          max(eN.y, 0.0) * 1.20 +
          max(-eN.y, 0.0) * 0.35 +
          max(eN.z, 0.0) * 0.90 +
          max(-eN.z, 0.0) * 0.50 +
          max(eN.x, 0.0) * 0.58 +
          max(-eN.x, 0.0) * 0.44;
        vec3 saturatedEmit = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.16));
        totalEmissiveRadiance += saturatedEmit * vGlow * (0.20 + 0.80 * eSeam) * eFace;`
      );
  };

  mat.customProgramCacheKey = () => 'keccak-glow-voxel-v3';
  return mat;
}

export class VoxelPrismScene {
  private readonly container: HTMLElement;
  private readonly store: AppStore;
  private readonly onHoverVoxel: (hit: VoxelHitInfo | null) => void;

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly envTexture: THREE.Texture;

  // HDR Post-processing pipeline
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly chromaticPass: ShaderPass;

  // Scene objects
  private readonly voxelMesh: THREE.InstancedMesh;
  private readonly glowArray = new Float32Array(VOXEL_COUNT);
  private readonly glowAttr: THREE.InstancedBufferAttribute;
  private readonly selectionCage: THREE.LineSegments;
  private readonly zSliceGroup: THREE.Group;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  // Reusable math temporaries
  private readonly dummy = new THREE.Object3D();
  private readonly colorA = new THREE.Color();
  private readonly colorB = new THREE.Color();
  private readonly colorOut = new THREE.Color();
  private readonly visualA: VoxelTargetVisual = { scale: 1, glow: 0 };
  private readonly visualB: VoxelTargetVisual = { scale: 1, glow: 0 };
  private readonly cageTargetPos = new THREE.Vector3();

  // Smooth camera preset interpolation
  private camAnimActive = false;
  private camAnimStart = 0;
  private readonly camAnimDuration = 520;
  private readonly camStartPos = new THREE.Vector3();
  private readonly camEndPos = new THREE.Vector3();
  private readonly camStartTarget = new THREE.Vector3();
  private readonly camEndTarget = new THREE.Vector3();

  // Step transition animation state
  private animActive = false;
  private animStartTime = 0;
  private animDuration = 460;
  private animKind: 'none' | 'rho' | 'pi' | 'crossfade' = 'none';
  private animStepType: StepType = 'init';
  private animDirection: 1 | -1 = 1;
  private animFromStep = 0;
  private lastTransitionId = -1;

  // Mode / toggle smooth crossfade (eliminates any snap on view switches)
  private viewFadeActive = false;
  private viewFadeStart = 0;
  private readonly viewFadeDuration = 240;
  private readonly prevColors = new Float32Array(VOXEL_COUNT * 3);
  private readonly prevScales = new Float32Array(VOXEL_COUNT);
  private readonly prevGlows = new Float32Array(VOXEL_COUNT);
  private readonly currColors = new Float32Array(VOXEL_COUNT * 3);
  private readonly currScales = new Float32Array(VOXEL_COUNT);
  private readonly currGlows = new Float32Array(VOXEL_COUNT);
  private hasRenderedOnce = false;

  // Pointer tracking so tooltips refresh cleanly when a spatial animation settles
  private lastPointerPos: { clientX: number; clientY: number } | null = null;

  // Playback loop
  private rafId = 0;
  private lastPlayTick = 0;
  private resizeObserver: ResizeObserver;
  private readonly unsubscribe: () => void;

  constructor(
    container: HTMLElement,
    store: AppStore,
    onHoverVoxel: (hit: VoxelHitInfo | null) => void
  ) {
    this.container = container;
    this.store = store;
    this.onHoverVoxel = onHoverVoxel;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);

    this.scene = new THREE.Scene();
    this.scene.background = SCENE_COLORS.bgDeep.clone();
    this.scene.fog = new THREE.FogExp2(SCENE_COLORS.fogColor.getHex(), 0.0105);

    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 220);
    this.camera.position.copy(ISO_CAMERA_POS);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // NeutralToneMapping preserves rich saturated cyan & amber without ACES pastel desaturation
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    // Procedural cyan/amber studio reflections for crisp specular glints
    this.envTexture = createStudioEnvironment(this.renderer);
    this.scene.environment = this.envTexture;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(ISO_CAMERA_TARGET);
    this.controls.update();
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 68;
    this.controls.addEventListener('start', () => {
      this.camAnimActive = false;
    });

    // High-contrast 3-point lighting so top, front, and side cube facets read cleanly
    const ambient = new THREE.AmbientLight(0x8bb6db, 0.14);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xeefaff, 1.45);
    keyLight.position.set(16, 30, 18);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x52c8ff, 0.38);
    fillLight.position.set(-22, 6, 20);
    this.scene.add(fillLight);

    const amberRim = new THREE.DirectionalLight(0xff9420, 0.62);
    amberRim.position.set(-18, -16, -22);
    this.scene.add(amberRim);

    // Subtle atmospheric prism wireframe + axis ticks
    this.buildPrismFrame();

    // 1,600 voxels via InstancedMesh with crisp micro-gaps & per-instance HDR `aGlow`
    const boxGeo = new THREE.BoxGeometry(0.78, 0.78, 0.26);
    this.glowAttr = new THREE.InstancedBufferAttribute(this.glowArray, 1);
    this.glowAttr.setUsage(THREE.DynamicDrawUsage);
    boxGeo.setAttribute('aGlow', this.glowAttr);

    const boxMat = createGlowingVoxelMaterial();
    this.voxelMesh = new THREE.InstancedMesh(boxGeo, boxMat, VOXEL_COUNT);
    this.voxelMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.voxelMesh);

    // Selected lane cage
    const cageGeo = new THREE.BoxGeometry(
      SPACING_XY * 0.97,
      SPACING_XY * 0.97,
      64 * SPACING_Z + 0.55
    );
    const cageEdges = new THREE.EdgesGeometry(cageGeo);
    this.selectionCage = new THREE.LineSegments(
      cageEdges,
      new THREE.LineBasicMaterial({
        color: SCENE_COLORS.cageSelected,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.scene.add(this.selectionCage);

    // Z-Slice highlighter plane + frame
    this.zSliceGroup = new THREE.Group();
    const sliceW = 5 * SPACING_XY + 0.95;
    const sliceGeo = new THREE.PlaneGeometry(sliceW, sliceW);
    const sliceMat = new THREE.MeshBasicMaterial({
      color: SCENE_COLORS.zSliceTint,
      transparent: true,
      opacity: 0.11,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const slicePlane = new THREE.Mesh(sliceGeo, sliceMat);
    const sliceEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(sliceGeo),
      new THREE.LineBasicMaterial({
        color: SCENE_COLORS.zSliceTint,
        transparent: true,
        opacity: 0.68,
      })
    );
    this.zSliceGroup.add(slicePlane, sliceEdge);
    this.zSliceGroup.visible = false;
    this.scene.add(this.zSliceGroup);

    // True 16-bit HalfFloat HDR RenderTarget (preserves HDR emissive values > 1.0 for UnrealBloomPass!)
    const pixelRatio = this.renderer.getPixelRatio();
    const hdrTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(w * pixelRatio)),
      Math.max(1, Math.floor(h * pixelRatio)),
      {
        type: THREE.HalfFloatType,
        samples: 4,
      }
    );

    this.composer = new EffectComposer(this.renderer, hdrTarget);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.46, 0.56, 0.62);
    const outputPass = new OutputPass();
    this.chromaticPass = new ShaderPass(CinematicChromaticShader);

    this.composer.addPass(renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(outputPass);
    this.composer.addPass(this.chromaticPass);

    // Bind pointer events
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('click', this.handleClick);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Subscribe to store
    this.unsubscribe = this.store.subscribe((topics) => {
      const now = performance.now();
      const s = this.store.getState();

      if (topics.has('selection')) {
        this.updateCageTarget();
        this.captureViewFadeSnapshot(now);
      }
      if (topics.has('view')) {
        this.zSliceGroup.visible = s.zSliceEnabled;
        this.captureViewFadeSnapshot(now);
      }
      if (topics.has('crypto')) {
        this.animActive = false;
        if (!s.resultA) {
          this.store.setHoveredLane(null);
          this.onHoverVoxel(null);
        }
        this.captureViewFadeSnapshot(now);
      }
      if (topics.has('step')) {
        this.onStepChanged(now);
      }
      if (topics.has('playback')) {
        this.lastPlayTick = now;
      }
    });

    // Initialize positions & initial render
    this.updateCageTarget(true);
    this.updateVoxels(performance.now());
    this.hasRenderedOnce = true;
    this.rafId = requestAnimationFrame(this.animateLoop);
  }

  private buildPrismFrame(): void {
    const halfXY = (5 * SPACING_XY) / 2 + 0.25;
    const halfZ = (64 * SPACING_Z) / 2 + 0.25;

    const boundGeo = new THREE.BoxGeometry(halfXY * 2, halfXY * 2, halfZ * 2);
    const boundEdges = new THREE.EdgesGeometry(boundGeo);
    const boundLine = new THREE.LineSegments(
      boundEdges,
      new THREE.LineBasicMaterial({
        color: SCENE_COLORS.prismFrame,
        transparent: true,
        opacity: 0.55,
      })
    );
    this.scene.add(boundLine);

    const makeAxisLine = (a: THREE.Vector3, b: THREE.Vector3, hex: number) => {
      const g = new THREE.BufferGeometry().setFromPoints([a, b]);
      return new THREE.Line(
        g,
        new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity: 0.7 })
      );
    };

    this.scene.add(
      makeAxisLine(
        new THREE.Vector3(-halfXY, halfXY + 0.25, halfZ),
        new THREE.Vector3(halfXY, halfXY + 0.25, halfZ),
        0x00dcff
      )
    );
    this.scene.add(
      makeAxisLine(
        new THREE.Vector3(-halfXY - 0.25, halfXY, halfZ),
        new THREE.Vector3(-halfXY - 0.25, -halfXY, halfZ),
        0xff9b1a
      )
    );
    this.scene.add(
      makeAxisLine(
        new THREE.Vector3(halfXY + 0.25, -halfXY, -halfZ),
        new THREE.Vector3(halfXY + 0.25, -halfXY, halfZ),
        0x94a3b8
      )
    );

    const xLabel = createAxisLabelSprite('X (0 → 4)', '#2ce8ff');
    xLabel.position.set(0, halfXY + 0.85, halfZ + 0.15);
    this.scene.add(xLabel);

    const yLabel = createAxisLabelSprite('Y (0 → 4)', '#ffaa2b');
    yLabel.position.set(-halfXY - 1.1, 0, halfZ + 0.15);
    this.scene.add(yLabel);

    const zLabel = createAxisLabelSprite('Z (0 → 63)', '#cbd5e1');
    zLabel.position.set(halfXY + 1.15, -halfXY - 0.55, 0);
    this.scene.add(zLabel);
  }

  private captureViewFadeSnapshot(now: number): void {
    if (!this.hasRenderedOnce) return;
    this.prevColors.set(this.currColors);
    this.prevScales.set(this.currScales);
    this.prevGlows.set(this.currGlows);
    this.viewFadeActive = true;
    this.viewFadeStart = now;
  }

  private onStepChanged(now: number): void {
    const s = this.store.getState();
    if (!s.resultA) {
      this.animActive = false;
      return;
    }
    if (s.stepTransitionId === this.lastTransitionId) return;
    this.lastTransitionId = s.stepTransitionId;

    if (!s.animateNextStep || Math.abs(s.currentStep - s.prevStep) !== 1) {
      this.animActive = false;
      this.captureViewFadeSnapshot(now);
      return;
    }

    const currSnap = s.resultA.snapshots[s.currentStep]!;
    const prevSnap = s.resultA.snapshots[s.prevStep]!;

    const activeOpSnap = s.stepDirection === 1 ? currSnap : prevSnap;
    const isSpatialStep = activeOpSnap.type === 'rho' || activeOpSnap.type === 'pi';

    if (isSpatialStep && s.mode !== 'delta') {
      this.animKind = activeOpSnap.type as 'rho' | 'pi';
      this.animDuration = activeOpSnap.type === 'rho' ? 860 : 540;
    } else {
      this.animKind = 'crossfade';
      this.animDuration =
        currSnap.type === 'absorb' || currSnap.type === 'squeeze' ? 460 : 380;
    }

    this.animActive = true;
    this.animStartTime = now;
    this.animStepType = activeOpSnap.type;
    this.animDirection = s.stepDirection;
    this.animFromStep = s.prevStep;
    this.viewFadeActive = false;
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.camStartPos.copy(this.camera.position);
    this.camStartTarget.copy(this.controls.target);
    this.camEndTarget.set(0, 0, 0);

    switch (preset) {
      case 'iso':
      case 'reset':
        this.camEndPos.copy(ISO_CAMERA_POS);
        this.camEndTarget.copy(ISO_CAMERA_TARGET);
        break;
      case 'xy':
        this.camEndPos.set(0, 0, 32);
        this.camEndTarget.set(0, 0, 0);
        break;
      case 'xz':
        this.camEndPos.set(0, 34, 0.01);
        this.camEndTarget.set(0, 0, 0);
        break;
      case 'yz':
        this.camEndPos.set(34, 0, 0);
        this.camEndTarget.set(0, 0, 0);
        break;
    }

    this.camAnimStart = performance.now();
    this.camAnimActive = true;
  }

  private updateCageTarget(immediate = false): void {
    const { x, y } = this.store.getState().selectedLane;
    const { px, py } = lanePosXY(x, y);
    this.cageTargetPos.set(px, py, 0);
    if (immediate) {
      this.selectionCage.position.copy(this.cageTargetPos);
    }
  }

  private computeVoxelVisual(
    outColor: THREE.Color,
    outVisual: VoxelTargetVisual,
    z: number,
    isOn: boolean,
    isRate: boolean,
    isSelected: boolean,
    isExtracted: boolean,
    mode: 'raw' | 'avalanche' | 'delta',
    showZeroBits: boolean,
    zSliceEnabled: boolean,
    zSliceIndex: number
  ): void {
    const onZSlice = zSliceEnabled && z === zSliceIndex;

    if (isOn) {
      if (mode === 'avalanche') {
        outColor.copy(SCENE_COLORS.avalancheDiff);
      } else if (mode === 'delta') {
        outColor.copy(SCENE_COLORS.deltaFlip);
      } else if (isExtracted) {
        outColor.copy(SCENE_COLORS.squeezeHighlight);
      } else {
        outColor.copy(isRate ? SCENE_COLORS.rateActive : SCENE_COLORS.capActive);
      }

      let glow: number = isExtracted
        ? GLOW_LEVEL.squeeze
        : isSelected
          ? GLOW_LEVEL.selectedActive
          : GLOW_LEVEL.active;
      if (onZSlice) glow = Math.max(glow, GLOW_LEVEL.zSliceActive);
      if (zSliceEnabled && !onZSlice) glow = GLOW_LEVEL.dimmedOffSlice;

      let scale = isExtracted ? 1.07 : 1.0;
      if (onZSlice) scale = 1.24;
      else if (zSliceEnabled) scale *= 0.72;

      outVisual.scale = scale;
      outVisual.glow = glow;
      return;
    }

    // Dormant zero bit
    if (mode === 'avalanche') {
      outColor.copy(SCENE_COLORS.diffZero);
    } else if (mode === 'delta') {
      outColor.copy(SCENE_COLORS.deltaZero);
    } else {
      outColor.copy(isRate ? SCENE_COLORS.rateZero : SCENE_COLORS.capZero);
    }
    if (isExtracted && mode === 'raw') {
      outColor.lerp(SCENE_COLORS.rateActive, 0.24);
    }

    let scale = isExtracted && mode === 'raw' ? 0.44 : 0.31;
    if (!showZeroBits && !onZSlice) scale = 0.0001;
    else if (onZSlice) scale = 0.56;
    else if (zSliceEnabled) scale = 0.22;

    outVisual.scale = scale;
    outVisual.glow = onZSlice
      ? GLOW_LEVEL.zeroZSlice
      : isExtracted && mode === 'raw'
        ? GLOW_LEVEL.zeroExtracted
        : GLOW_LEVEL.zero;
  }

  private updateVoxels(now: number): void {
    const s = this.store.getState();
    const cfg = VARIANTS[s.variant];

    // Advance view/mode crossfade
    let viewFadeT = 1;
    if (this.viewFadeActive) {
      viewFadeT = clamp01((now - this.viewFadeStart) / this.viewFadeDuration);
      if (viewFadeT >= 1) {
        this.viewFadeActive = false;
      }
    }
    const viewEase = easeOutCubic(viewFadeT);

    // Smoothly slide Z-Slice plane & Selection Cage
    if (s.zSliceEnabled) {
      const targetZ = bitPosZ(s.zSliceIndex);
      this.zSliceGroup.position.z += (targetZ - this.zSliceGroup.position.z) * 0.24;
    }
    this.selectionCage.position.lerp(this.cageTargetPos, 0.2);

    // When input is invalid (no result), render all 1,600 voxels dormant & dimmed
    if (!s.resultA || s.resultA.snapshots.length === 0) {
      this.animActive = false;
      this.chromaticPass.uniforms.uCaStrength!.value = 0.0018;
      this.chromaticPass.uniforms.uTime!.value = now * 0.001;

      let idx = 0;
      for (let y = 0; y < 5; y++) {
        for (let x = 0; x < 5; x++) {
          const laneIdx = x + 5 * y;
          const isRate = laneIdx < cfg.rateLanes;
          const { px, py } = lanePosXY(x, y);
          for (let z = 0; z < 64; z++) {
            this.colorOut.copy(isRate ? SCENE_COLORS.rateZero : SCENE_COLORS.capZero);
            let finalScale = s.showZeroBits ? 0.24 : 0.0001;
            let finalGlow = 0;
            if (this.viewFadeActive) {
              const cOff = idx * 3;
              this.colorA.setRGB(
                this.prevColors[cOff]!,
                this.prevColors[cOff + 1]!,
                this.prevColors[cOff + 2]!
              );
              this.colorOut.lerpColors(this.colorA, this.colorOut, viewEase);
              finalScale = this.prevScales[idx]! + (finalScale - this.prevScales[idx]!) * viewEase;
              finalGlow = this.prevGlows[idx]! + (finalGlow - this.prevGlows[idx]!) * viewEase;
            }
            const cOff = idx * 3;
            this.currColors[cOff] = this.colorOut.r;
            this.currColors[cOff + 1] = this.colorOut.g;
            this.currColors[cOff + 2] = this.colorOut.b;
            this.currScales[idx] = finalScale;
            this.currGlows[idx] = finalGlow;
            this.glowArray[idx] = finalGlow;

            this.dummy.position.set(px, py, bitPosZ(z));
            this.dummy.scale.set(finalScale, finalScale, finalScale);
            this.dummy.updateMatrix();
            this.voxelMesh.setMatrixAt(idx, this.dummy.matrix);
            this.voxelMesh.setColorAt(idx, this.colorOut);
            idx++;
          }
        }
      }
      this.voxelMesh.instanceMatrix.needsUpdate = true;
      if (this.voxelMesh.instanceColor) this.voxelMesh.instanceColor.needsUpdate = true;
      this.glowAttr.needsUpdate = true;
      return;
    }

    const currSnap = s.resultA.snapshots[s.currentStep]!;
    const fromSnap = s.resultA.snapshots[this.animFromStep] ?? currSnap;

    // Advance step animation progress
    const wasSpatialAnim =
      this.animActive && (this.animKind === 'rho' || this.animKind === 'pi');
    let rawT = 1;
    if (this.animActive) {
      const elapsed = now - this.animStartTime;
      const dur = this.animDuration / s.speed;
      rawT = clamp01(elapsed / dur);
      if (rawT >= 1) {
        this.animActive = false;
      }
    }
    const ease = easeInOutCubic(rawT);

    // Subtle dynamic chromatic aberration pulse during energetic transitions
    const energyPulse = this.animActive ? Math.sin(rawT * Math.PI) : 0;
    const baseCa = 0.0022;
    const pulseCa =
      this.animStepType === 'iota' || this.animStepType === 'absorb'
        ? 0.0022
        : this.animStepType === 'pi' || this.animStepType === 'rho'
          ? 0.0016
          : 0.0011;
    this.chromaticPass.uniforms.uCaStrength!.value = baseCa + energyPulse * pulseCa;
    this.chromaticPass.uniforms.uTime!.value = now * 0.001;

    const isPiSpatial = this.animActive && this.animKind === 'pi';
    const isRhoSpatial = this.animActive && this.animKind === 'rho';
    const isCrossfade = this.animActive && this.animKind === 'crossfade';

    const stateTo = this.store.getDisplayState(s.currentStep);
    const stateFrom = this.store.getDisplayState(this.animFromStep);

    let instanceIdx = 0;

    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const laneIdx = x + 5 * y;
        const isRate = laneIdx < cfg.rateLanes;
        const isSelected = x === s.selectedLane.x && y === s.selectedLane.y;
        const rotOffset = RHO_OFFSETS[laneIdx]!;

        let { px, py } = lanePosXY(x, y);
        let zArcLift = 0;

        let dstLaneIdx = laneIdx;
        let dstIsRate = isRate;
        let dstIsSelected = isSelected;

        if (isPiSpatial) {
          let dstX: number;
          let dstY: number;
          if (this.animDirection === 1) {
            dstX = y;
            dstY = (2 * x + 3 * y) % 5;
          } else {
            dstX = (x + 3 * y) % 5;
            dstY = x;
          }
          dstLaneIdx = dstX + 5 * dstY;
          dstIsRate = dstLaneIdx < cfg.rateLanes;
          dstIsSelected = dstX === s.selectedLane.x && dstY === s.selectedLane.y;

          const dst = lanePosXY(dstX, dstY);
          const dx = dst.px - px;
          const dy = dst.py - py;
          px = px + dx * ease;
          py = py + dy * ease;

          const dist = Math.hypot(dx, dy);
          if (dist > 0.01) {
            zArcLift =
              Math.sin(ease * Math.PI) *
              (0.28 + 0.04 * dist) *
              (laneIdx % 2 === 0 ? 1 : -1);
          }
        }

        const valFrom = stateFrom[laneIdx]!;
        const valTo = stateTo[laneIdx]!;

        // Precompute outward orbital rail coordinates outside the cuboid for Rho wrap-around
        let railPx = px;
        let railPy = py;
        if (isRhoSpatial && rotOffset > 0) {
          let ox = x - 2;
          let oy = 2 - y;
          if (ox === 0 && oy === 0) {
            ox = 0.22;
            oy = 1.0;
          }
          const olen = Math.hypot(ox, oy);
          const ux = ox / olen;
          const uy = oy / olen;
          const halfXY = (5 * SPACING_XY) / 2 + 0.25;
          const boxWall = halfXY / Math.max(Math.abs(ux), Math.abs(uy));
          const railRadius = boxWall + 1.05 + (laneIdx % 3) * 0.32;
          railPx = ux * railRadius;
          railPy = uy * railRadius;
        }

        for (let z = 0; z < 64; z++) {
          const onFrom = ((valFrom >> BigInt(z)) & 1n) === 1n;
          const onTo = ((valTo >> BigInt(z)) & 1n) === 1n;

          let vx = px;
          let vy = py;
          let pz = bitPosZ(z) + zArcLift;
          let finalScale: number;
          let finalGlow: number;

          if (isPiSpatial) {
            this.computeVoxelVisual(
              this.colorA,
              this.visualA,
              z,
              onFrom,
              isRate,
              isSelected,
              false,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );
            this.computeVoxelVisual(
              this.colorB,
              this.visualB,
              z,
              onFrom,
              dstIsRate,
              dstIsSelected,
              false,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );
            if (onFrom && isRate !== dstIsRate) {
              // HSL interpolation keeps full jewel-toned saturation across Rate <-> Capacity transitions
              this.colorOut.copy(this.colorA).lerpHSL(this.colorB, ease);
            } else {
              this.colorOut.copy(this.colorA).lerp(this.colorB, ease);
            }
            finalScale = this.visualA.scale + (this.visualB.scale - this.visualA.scale) * ease;
            finalGlow = this.visualA.glow + (this.visualB.glow - this.visualA.glow) * ease;

            // Luminous surge as lanes sweep across the Rate ↔ Capacity boundary
            if (onFrom && isRate !== dstIsRate) {
              finalGlow += Math.sin(ease * Math.PI) * GLOW_LEVEL.piCrossBonus;
            }
          } else if (isRhoSpatial) {
            const signedShift = this.animDirection === 1 ? rotOffset : -rotOffset;
            const rawEndZ = z + signedShift;
            const dstZ = ((rawEndZ % 64) + 64) % 64;
            const wraps = rotOffset > 0 && (rawEndZ >= 64 || rawEndZ < 0);

            this.computeVoxelVisual(
              this.colorA,
              this.visualA,
              z,
              onFrom,
              isRate,
              isSelected,
              false,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );
            this.computeVoxelVisual(
              this.colorB,
              this.visualB,
              dstZ,
              onFrom,
              isRate,
              isSelected,
              false,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );

            this.colorOut.copy(this.colorA).lerp(this.colorB, ease);
            finalScale = this.visualA.scale + (this.visualB.scale - this.visualA.scale) * ease;
            finalGlow = this.visualA.glow + (this.visualB.glow - this.visualA.glow) * ease;

            if (!wraps) {
              // Non-wrapping bit: slides cleanly along its lane inside the cuboid
              pz = bitPosZ(z + signedShift * ease);
              if (onFrom && rotOffset > 0) {
                finalGlow += Math.sin(ease * Math.PI) * (GLOW_LEVEL.rotTransitBonus * 0.55);
              }
            } else if (onFrom) {
              // Active wrapping bit: exits one end of the prism, arcs outside around the cuboid, and re-enters the opposite end
              const forward = this.animDirection === 1;
              const zStart = bitPosZ(z);
              const zEnd = bitPosZ(dstZ);
              const exitEdge = bitPosZ(forward ? 63.5 : -0.5);
              const entryEdge = bitPosZ(forward ? -0.5 : 63.5);
              const capSign = forward ? 1 : -1;
              const capRadius = 1.5;

              const len1 = Math.max(0.25, Math.abs(exitEdge - zStart));
              const radialDist = Math.hypot(railPx - px, railPy - py);
              const len2 = (Math.abs(exitEdge - entryEdge) + 2 * capRadius + 2 * radialDist) * 0.52;
              const len3 = Math.max(0.25, Math.abs(zEnd - entryEdge));
              const totalLen = len1 + len2 + len3;
              const f1 = len1 / totalLen;
              const f2 = (len1 + len2) / totalLen;

              if (ease < f1) {
                const u = ease / f1;
                pz = zStart + (exitEdge - zStart) * u;
              } else if (ease < f2) {
                const u = (ease - f1) / (f2 - f1);
                const exitOuter = exitEdge + capSign * capRadius;
                const entryOuter = entryEdge - capSign * capRadius;

                if (u < 0.18) {
                  const a = u / 0.18;
                  const radial = 1 - Math.cos(a * Math.PI * 0.5);
                  vx = px + (railPx - px) * radial;
                  vy = py + (railPy - py) * radial;
                  pz = exitEdge + capSign * capRadius * Math.sin(a * Math.PI * 0.5);
                } else if (u < 0.82) {
                  const b = (u - 0.18) / 0.64;
                  const bow = 1 + 0.14 * Math.sin(b * Math.PI);
                  vx = px + (railPx - px) * bow;
                  vy = py + (railPy - py) * bow;
                  pz = exitOuter + (entryOuter - exitOuter) * b;
                } else {
                  const c = (u - 0.82) / 0.18;
                  const radial = Math.cos(c * Math.PI * 0.5);
                  vx = px + (railPx - px) * radial;
                  vy = py + (railPy - py) * radial;
                  pz = entryEdge - capSign * capRadius * Math.cos(c * Math.PI * 0.5);
                }

                // Luminous surge while orbiting outside the cuboid
                const orbitArc = Math.sin(u * Math.PI);
                finalGlow += orbitArc * (GLOW_LEVEL.rotTransitBonus + 0.42);
                finalScale *= 1 + orbitArc * 0.1;
              } else {
                const u = (ease - f2) / Math.max(0.0001, 1 - f2);
                pz = entryEdge + (zEnd - entryEdge) * u;
              }
            } else {
              // Dormant zero-bit stays discreetly inside the lane so outer arcs highlight live 1-bits
              const rawZ = z + signedShift * ease;
              const wrappedZ = ((rawZ % 64) + 64) % 64;
              pz = bitPosZ(wrappedZ);
              const nearEdge = Math.min(wrappedZ, 63 - wrappedZ);
              if (nearEdge < 1.5) {
                finalScale *= 0.2 + 0.8 * clamp01(nearEdge / 1.5);
              }
            }
          } else if (isCrossfade) {
            let stagger = 0;
            if (currSnap.type === 'theta') {
              stagger = x * 0.045 + y * 0.015;
            } else if (currSnap.type === 'chi') {
              stagger = x * 0.055;
            } else if (currSnap.type === 'iota') {
              stagger = (z / 64) * 0.22;
            } else if (currSnap.type === 'absorb' || currSnap.type === 'squeeze') {
              stagger = (z / 64) * 0.18 + (laneIdx / 25) * 0.12;
            }

            const localT = clamp01((rawT - stagger) / Math.max(0.25, 1 - stagger));
            const localEase = easeInOutCubic(localT);

            const fromExtracted = isBitExtractedOnSqueeze(fromSnap, laneIdx, z, cfg.rateLanes);
            const toExtracted = isBitExtractedOnSqueeze(currSnap, laneIdx, z, cfg.rateLanes);

            this.computeVoxelVisual(
              this.colorA,
              this.visualA,
              z,
              onFrom,
              isRate,
              isSelected,
              fromExtracted,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );
            this.computeVoxelVisual(
              this.colorB,
              this.visualB,
              z,
              onTo,
              isRate,
              isSelected,
              toExtracted,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );

            this.colorOut.copy(this.colorA).lerp(this.colorB, localEase);
            finalScale = this.visualA.scale + (this.visualB.scale - this.visualA.scale) * localEase;
            finalGlow = this.visualA.glow + (this.visualB.glow - this.visualA.glow) * localEase;

            const bitFlipped = onFrom !== onTo;
            const flare = Math.sin(localT * Math.PI);

            if (bitFlipped) {
              const flashColor =
                s.mode === 'avalanche'
                  ? SCENE_COLORS.flashCoral
                  : s.mode === 'delta'
                    ? SCENE_COLORS.flashMint
                    : isRate
                      ? SCENE_COLORS.flashCyan
                      : SCENE_COLORS.flashAmber;
              // Keep base hue saturated while spiking HDR emissive bloom
              this.colorOut.lerp(flashColor, flare * 0.22);
              finalGlow += flare * GLOW_LEVEL.flashBonus;
              finalScale += flare * (onTo ? 0.22 : 0.1);
            } else if (
              currSnap.type === 'iota' &&
              laneIdx === 0 &&
              ((RC[currSnap.round]! >> BigInt(z)) & 1n) === 1n
            ) {
              this.colorOut.lerp(SCENE_COLORS.iotaInject, flare * 0.65);
              finalGlow += flare * GLOW_LEVEL.iotaBonus;
              finalScale += flare * 0.34;
            } else if (toExtracted && onTo && s.mode === 'raw') {
              finalGlow += flare * 0.75;
              finalScale += flare * 0.18;
            }
          } else {
            const extracted = isBitExtractedOnSqueeze(currSnap, laneIdx, z, cfg.rateLanes);
            this.computeVoxelVisual(
              this.colorOut,
              this.visualB,
              z,
              onTo,
              isRate,
              isSelected,
              extracted,
              s.mode,
              s.showZeroBits,
              s.zSliceEnabled,
              s.zSliceIndex
            );
            finalScale = this.visualB.scale;
            finalGlow = this.visualB.glow;

            if (this.viewFadeActive) {
              const cOff = instanceIdx * 3;
              this.colorA.setRGB(
                this.prevColors[cOff]!,
                this.prevColors[cOff + 1]!,
                this.prevColors[cOff + 2]!
              );
              this.colorOut.lerpColors(this.colorA, this.colorOut, viewEase);
              finalScale =
                this.prevScales[instanceIdx]! +
                (finalScale - this.prevScales[instanceIdx]!) * viewEase;
              finalGlow =
                this.prevGlows[instanceIdx]! +
                (finalGlow - this.prevGlows[instanceIdx]!) * viewEase;
            }
          }

          // Store latest rendered state for seamless future transitions
          const cOff = instanceIdx * 3;
          this.currColors[cOff] = this.colorOut.r;
          this.currColors[cOff + 1] = this.colorOut.g;
          this.currColors[cOff + 2] = this.colorOut.b;
          this.currScales[instanceIdx] = finalScale;
          this.currGlows[instanceIdx] = finalGlow;
          this.glowArray[instanceIdx] = finalGlow;

          this.dummy.position.set(vx, vy, pz);
          this.dummy.scale.set(finalScale, finalScale, finalScale);
          this.dummy.updateMatrix();
          this.voxelMesh.setMatrixAt(instanceIdx, this.dummy.matrix);
          this.voxelMesh.setColorAt(instanceIdx, this.colorOut);

          instanceIdx++;
        }
      }
    }

    this.voxelMesh.instanceMatrix.needsUpdate = true;
    if (this.voxelMesh.instanceColor) {
      this.voxelMesh.instanceColor.needsUpdate = true;
    }
    this.glowAttr.needsUpdate = true;

    // When a ρ/π spatial transition finishes, refresh any active hover tooltip to settled coordinates
    if (wasSpatialAnim && !this.animActive && this.lastPointerPos) {
      this.refreshHoverFromPointer(this.lastPointerPos.clientX, this.lastPointerPos.clientY);
    }
  }

  private hitTestCoords(clientX: number, clientY: number): VoxelHitInfo | null {
    const s = this.store.getState();
    const currSnap = this.store.getCurrentSnapshot();
    if (!s.resultA || !currSnap) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.voxelMesh, false);
    if (hits.length === 0 || hits[0]!.instanceId === undefined) return null;

    const cfg = VARIANTS[s.variant];
    const stateTo = this.store.getDisplayState(s.currentStep);
    const stateFrom = this.store.getDisplayState(this.animFromStep);

    return resolveVoxelHit({
      instanceId: hits[0]!.instanceId,
      rateLanes: cfg.rateLanes,
      stateTo,
      stateFrom,
      currSnap,
      spatial: {
        kind: this.animActive ? this.animKind : 'none',
        direction: this.animDirection,
      },
    });
  }

  private refreshHoverFromPointer(clientX: number, clientY: number): void {
    const hit = this.hitTestCoords(clientX, clientY);
    if (hit) {
      const hoverX = hit.transit ? hit.transit.dstX : hit.x;
      const hoverY = hit.transit ? hit.transit.dstY : hit.y;
      this.store.setHoveredLane({ x: hoverX, y: hoverY });
      this.onHoverVoxel(hit);
    } else {
      this.store.setHoveredLane(null);
      this.onHoverVoxel(null);
    }
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    this.lastPointerPos = { clientX: e.clientX, clientY: e.clientY };
    this.refreshHoverFromPointer(e.clientX, e.clientY);
  };

  private readonly handlePointerLeave = (): void => {
    this.lastPointerPos = null;
    this.store.setHoveredLane(null);
    this.onHoverVoxel(null);
  };

  private readonly handleClick = (e: MouseEvent): void => {
    const hit = this.hitTestCoords(e.clientX, e.clientY);
    if (hit) {
      const selX = hit.transit ? hit.transit.dstX : hit.x;
      const selY = hit.transit ? hit.transit.dstY : hit.y;
      this.store.setSelectedLane(selX, selY);
    }
  };

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private readonly animateLoop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.animateLoop);

    const s = this.store.getState();

    // Auto-advance during playback (wait for longer spatial orbits like Rho wrap-around to finish)
    if (s.isPlaying && s.resultA) {
      const baseMs = this.animKind === 'rho' ? this.animDuration + 180 : 620;
      const interval = baseMs / s.speed;
      if (now - this.lastPlayTick >= interval) {
        this.lastPlayTick = now;
        if (s.currentStep < s.resultA.snapshots.length - 1) {
          this.store.goToStep(s.currentStep + 1, true);
        } else {
          this.store.setPlaying(false);
        }
      }
    }

    // Smooth camera preset interpolation
    if (this.camAnimActive) {
      const t = clamp01((now - this.camAnimStart) / this.camAnimDuration);
      const e = easeOutCubic(t);
      this.camera.position.lerpVectors(this.camStartPos, this.camEndPos, e);
      this.controls.target.lerpVectors(this.camStartTarget, this.camEndTarget, e);
      if (t >= 1) this.camAnimActive = false;
    }

    // Update voxel instances continuously for smooth damping, animations, and selection cage
    this.updateVoxels(now);
    this.controls.update();

    if (s.postFxEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.unsubscribe();
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('click', this.handleClick);
    this.envTexture.dispose();
    this.controls.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
