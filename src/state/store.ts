import { VARIANTS } from '../crypto/constants';
import {
  countDigestDiffBits,
  flipMessageBit,
  matchKnownTestVector,
  parseHexInput,
  runKeccak,
} from '../crypto/keccak';
import { crossCheckWithNoble } from '../crypto/reference';
import type {
  InputEncoding,
  KeccakResult,
  KeccakSnapshot,
  LaneCoord,
  VariantId,
  VisualizationMode,
} from '../crypto/types';

export type ChangeTopic = 'crypto' | 'step' | 'selection' | 'hover' | 'view' | 'playback';

export type InspectorTab = 'lanes' | 'sponge';

export interface FlipBitMeta {
  readonly byteIdx: number;
  readonly bitInByte: number;
  readonly origByte: number;
  readonly flippedByte: number;
}

export interface WalkthroughConfig {
  readonly message: string;
  readonly encoding: InputEncoding;
  readonly variant: VariantId;
  readonly xofOutBytes?: number;
  readonly mode?: VisualizationMode;
  readonly step?: 'init' | 'absorb0' | 'squeeze0' | 'squeezeLast' | number;
  readonly selectedLane?: LaneCoord;
  readonly inspectorTab?: InspectorTab;
}

export interface AppState {
  message: string;
  inputEncoding: InputEncoding;
  inputError: string | null;
  msgBytes: Uint8Array | null;
  variant: VariantId;
  xofOutBytes: number;
  mode: VisualizationMode;
  flipBit: number;
  canAvalancheFlip: boolean;
  resultA: KeccakResult | null;
  resultB: KeccakResult | null;
  referenceMatches: boolean;
  knownTestVectorLabel: string | null;
  digestDiffBits: number;
  currentStep: number;
  prevStep: number;
  stepDirection: 1 | -1;
  animateNextStep: boolean;
  stepTransitionId: number;
  selectedLane: LaneCoord;
  hoveredLane: LaneCoord | null;
  isPlaying: boolean;
  speed: number;
  showZeroBits: boolean;
  zSliceEnabled: boolean;
  zSliceIndex: number;
  postFxEnabled: boolean;
  inspectorOpen: boolean;
  inspectorTab: InspectorTab;
}

const ZERO_STATE: readonly bigint[] = Object.freeze(new Array<bigint>(25).fill(0n));

type Listener = (topics: ReadonlySet<ChangeTopic>, state: Readonly<AppState>) => void;

const textEncoder = new TextEncoder();

export class AppStore {
  private readonly listeners = new Set<Listener>();
  private state: AppState;

  constructor() {
    const initialBytes = textEncoder.encode('abc');
    const initialA = runKeccak(initialBytes, 'SHA3-256');
    const initialB = runKeccak(flipMessageBit(initialBytes, 0), 'SHA3-256');

    this.state = {
      message: 'abc',
      inputEncoding: 'utf8',
      inputError: null,
      msgBytes: initialBytes,
      variant: 'SHA3-256',
      xofOutBytes: VARIANTS.SHAKE256.defaultOutBytes,
      mode: 'raw',
      flipBit: 0,
      canAvalancheFlip: true,
      resultA: initialA,
      resultB: initialB,
      referenceMatches: crossCheckWithNoble(
        initialBytes,
        'SHA3-256',
        initialA.outBytes,
        initialA.digest
      ).matches,
      knownTestVectorLabel: matchKnownTestVector(
        'SHA3-256',
        initialBytes,
        initialA.outBytes,
        initialA.digest
      ),
      digestDiffBits: countDigestDiffBits(initialA.digest, initialB.digest),
      currentStep: 0,
      prevStep: 0,
      stepDirection: 1,
      animateNextStep: false,
      stepTransitionId: 0,
      selectedLane: { x: 0, y: 0 },
      hoveredLane: null,
      isPlaying: false,
      speed: 1,
      showZeroBits: true,
      zSliceEnabled: false,
      zSliceIndex: 0,
      postFxEnabled: true,
      inspectorOpen: true,
      inspectorTab: 'lanes',
    };
  }

  public getState(): Readonly<AppState> {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(...topics: ChangeTopic[]): void {
    const set = new Set<ChangeTopic>(topics);
    for (const listener of this.listeners) {
      listener(set, this.state);
    }
  }

  public getDisplayState(stepIdx: number): readonly bigint[] {
    if (!this.state.resultA) return ZERO_STATE;
    const snapsA = this.state.resultA.snapshots;
    const snapA = snapsA[stepIdx];
    if (!snapA) return ZERO_STATE;

    if (this.state.mode === 'raw') {
      return snapA.state;
    }
    if (this.state.mode === 'avalanche') {
      const snapB = this.state.resultB?.snapshots[stepIdx];
      if (!snapB) return ZERO_STATE;
      const out = new Array<bigint>(25);
      for (let i = 0; i < 25; i++) {
        out[i] = snapA.state[i]! ^ snapB.state[i]!;
      }
      return out;
    }
    // Step Delta vs previous step
    const prevIdx = Math.max(0, stepIdx - 1);
    const prevSnap = snapsA[prevIdx]!;
    const out = new Array<bigint>(25);
    for (let i = 0; i < 25; i++) {
      out[i] = snapA.state[i]! ^ prevSnap.state[i]!;
    }
    return out;
  }

  public getCurrentSnapshot(): KeccakSnapshot | null {
    if (!this.state.resultA) return null;
    return this.state.resultA.snapshots[this.state.currentStep] ?? null;
  }

  public getFlipBitMeta(): FlipBitMeta | null {
    const bytes = this.state.msgBytes;
    if (!bytes || bytes.length === 0) return null;
    const clamped = Math.max(0, Math.min(bytes.length * 8 - 1, this.state.flipBit));
    const byteIdx = clamped >> 3;
    const bitInByte = clamped & 7;
    const origByte = bytes[byteIdx]!;
    const flippedByte = origByte ^ (1 << bitInByte);
    return { byteIdx, bitInByte, origByte, flippedByte };
  }

  public getBlockStepTargets(): { readonly prev: number | null; readonly next: number | null } {
    const res = this.state.resultA;
    if (!res) return { prev: null, next: null };
    const milestones = res.blockMilestoneIndices;
    const curr = this.state.currentStep;
    let prev: number | null = null;
    let next: number | null = null;
    for (const m of milestones) {
      if (m < curr) prev = m;
      else if (m > curr && next === null) next = m;
    }
    return { prev, next };
  }

  private recompute(): void {
    let msgBytes: Uint8Array | null;
    let inputError: string | null = null;

    if (this.state.inputEncoding === 'hex') {
      const parsed = parseHexInput(this.state.message);
      if (parsed.valid) {
        msgBytes = parsed.bytes;
        inputError = null;
      } else {
        msgBytes = null;
        inputError = parsed.error;
      }
    } else {
      msgBytes = textEncoder.encode(this.state.message);
    }

    if (msgBytes === null || inputError !== null) {
      this.state = {
        ...this.state,
        msgBytes: null,
        inputError,
        canAvalancheFlip: false,
        resultA: null,
        resultB: null,
        referenceMatches: false,
        knownTestVectorLabel: null,
        digestDiffBits: 0,
        isPlaying: false,
        animateNextStep: false,
      };
      this.emit('crypto', 'step', 'playback');
      return;
    }

    const cfg = VARIANTS[this.state.variant];
    const requestedOutBytes = cfg.isXof ? this.state.xofOutBytes : cfg.defaultOutBytes;

    const canAvalancheFlip = msgBytes.length > 0;
    const maxBit = Math.max(0, msgBytes.length * 8 - 1);
    const clampedFlipBit = canAvalancheFlip
      ? Math.max(0, Math.min(maxBit, this.state.flipBit))
      : 0;

    const msgBytesB = canAvalancheFlip ? flipMessageBit(msgBytes, clampedFlipBit) : msgBytes;

    const resultA = runKeccak(msgBytes, this.state.variant, requestedOutBytes);
    const resultB = canAvalancheFlip
      ? runKeccak(msgBytesB, this.state.variant, requestedOutBytes)
      : resultA;

    const maxStep = resultA.snapshots.length - 1;
    const clampedStep = Math.min(this.state.currentStep, maxStep);

    this.state = {
      ...this.state,
      msgBytes,
      inputError: null,
      flipBit: clampedFlipBit,
      canAvalancheFlip,
      resultA,
      resultB,
      referenceMatches: crossCheckWithNoble(
        msgBytes,
        this.state.variant,
        resultA.outBytes,
        resultA.digest
      ).matches,
      knownTestVectorLabel: matchKnownTestVector(
        this.state.variant,
        msgBytes,
        resultA.outBytes,
        resultA.digest
      ),
      digestDiffBits: countDigestDiffBits(resultA.digest, resultB.digest),
      currentStep: clampedStep,
      prevStep: Math.min(this.state.prevStep, maxStep),
      animateNextStep: false,
    };

    this.emit('crypto', 'step');
  }

  public setMessage(message: string): void {
    if (this.state.message === message) return;
    this.state.message = message;
    this.recompute();
  }

  public setInputEncoding(encoding: InputEncoding): void {
    if (this.state.inputEncoding === encoding) return;
    this.state.inputEncoding = encoding;
    this.recompute();
  }

  public setVariant(variant: VariantId): void {
    if (this.state.variant === variant) return;
    this.state.variant = variant;
    const cfg = VARIANTS[variant];
    if (cfg.isXof) {
      this.state.xofOutBytes = cfg.defaultOutBytes;
    }
    this.recompute();
  }

  public setXofOutBytes(bytes: number): void {
    const clamped = Math.max(1, Math.min(512, Math.floor(bytes || 1)));
    if (this.state.xofOutBytes === clamped) return;
    this.state.xofOutBytes = clamped;
    this.recompute();
  }

  public setMode(mode: VisualizationMode): void {
    if (this.state.mode === mode) return;
    this.state.mode = mode;
    this.state.animateNextStep = false;
    this.emit('view');
  }

  public setFlipBit(bitIndex: number): void {
    if (!this.state.msgBytes) return;
    const maxBit = Math.max(0, this.state.msgBytes.length * 8 - 1);
    const clamped = Math.max(0, Math.min(maxBit, Math.floor(bitIndex || 0)));
    if (this.state.flipBit === clamped) return;
    this.state.flipBit = clamped;
    this.recompute();
  }

  public goToStep(nextIdx: number, animate = true): void {
    if (!this.state.resultA) return;
    const maxStep = this.state.resultA.snapshots.length - 1;
    const clamped = Math.max(0, Math.min(maxStep, nextIdx));
    if (clamped === this.state.currentStep) return;
    this.state.prevStep = this.state.currentStep;
    this.state.stepDirection = clamped > this.state.currentStep ? 1 : -1;
    this.state.currentStep = clamped;
    this.state.animateNextStep = animate;
    this.state.stepTransitionId += 1;
    this.emit('step');
  }

  public goToPrevBlock(): void {
    const { prev } = this.getBlockStepTargets();
    if (prev === null) return;
    if (this.state.isPlaying) {
      this.state.isPlaying = false;
      this.emit('playback');
    }
    this.goToStep(prev, false);
  }

  public goToNextBlock(): void {
    const { next } = this.getBlockStepTargets();
    if (next === null) return;
    if (this.state.isPlaying) {
      this.state.isPlaying = false;
      this.emit('playback');
    }
    this.goToStep(next, false);
  }

  public loadWalkthrough(cfg: WalkthroughConfig): void {
    this.state.isPlaying = false;
    this.state.message = cfg.message;
    this.state.inputEncoding = cfg.encoding;
    this.state.variant = cfg.variant;
    const variantCfg = VARIANTS[cfg.variant];
    if (cfg.xofOutBytes !== undefined) {
      this.state.xofOutBytes = Math.max(1, Math.min(512, Math.floor(cfg.xofOutBytes)));
    } else if (variantCfg.isXof) {
      this.state.xofOutBytes = variantCfg.defaultOutBytes;
    }
    if (cfg.mode !== undefined) {
      this.state.mode = cfg.mode;
    }
    if (cfg.selectedLane !== undefined) {
      this.state.selectedLane = { x: cfg.selectedLane.x, y: cfg.selectedLane.y };
    }
    if (cfg.inspectorTab !== undefined) {
      this.state.inspectorTab = cfg.inspectorTab;
      this.state.inspectorOpen = true;
    }
    this.recompute();

    const res = this.state.resultA;
    if (res && cfg.step !== undefined) {
      let target = 0;
      if (typeof cfg.step === 'number') {
        target = cfg.step;
      } else if (cfg.step === 'init') {
        target = 0;
      } else if (cfg.step === 'absorb0') {
        target = res.snapshots.find((sn) => sn.type === 'absorb' && sn.block === 0)?.index ?? 0;
      } else if (cfg.step === 'squeeze0') {
        target = res.snapshots.find((sn) => sn.type === 'squeeze' && sn.block === 0)?.index ?? 0;
      } else if (cfg.step === 'squeezeLast') {
        target = res.snapshots.length - 1;
      }
      this.state.currentStep = Math.max(0, Math.min(res.snapshots.length - 1, target));
      this.state.prevStep = this.state.currentStep;
      this.state.animateNextStep = false;
    }

    this.emit('crypto', 'step', 'selection', 'view', 'playback');
  }

  public setSelectedLane(x: number, y: number): void {
    if (this.state.selectedLane.x === x && this.state.selectedLane.y === y) return;
    this.state.selectedLane = { x, y };
    this.emit('selection');
  }

  public setHoveredLane(coord: LaneCoord | null): void {
    const prev = this.state.hoveredLane;
    if (prev === null && coord === null) return;
    if (prev && coord && prev.x === coord.x && prev.y === coord.y) return;
    this.state.hoveredLane = coord;
    this.emit('hover');
  }

  public setPlaying(playing: boolean): void {
    if (playing && !this.state.resultA) return;
    if (this.state.isPlaying === playing) return;
    if (
      playing &&
      this.state.resultA &&
      this.state.currentStep >= this.state.resultA.snapshots.length - 1
    ) {
      this.goToStep(0, false);
    }
    this.state.isPlaying = playing;
    this.emit('playback');
  }

  public togglePlay(): void {
    this.setPlaying(!this.state.isPlaying);
  }

  public setSpeed(speed: number): void {
    if (this.state.speed === speed) return;
    this.state.speed = speed;
    this.emit('playback');
  }

  public toggleZeroBits(): void {
    this.state.showZeroBits = !this.state.showZeroBits;
    this.emit('view');
  }

  public setZSlice(enabled: boolean, index?: number): void {
    this.state.zSliceEnabled = enabled;
    if (index !== undefined) {
      this.state.zSliceIndex = Math.max(0, Math.min(63, index));
    }
    this.emit('view');
  }

  public togglePostFx(): void {
    this.state.postFxEnabled = !this.state.postFxEnabled;
    this.emit('view');
  }

  public toggleInspector(): void {
    this.state.inspectorOpen = !this.state.inspectorOpen;
    this.emit('view');
  }

  public setInspectorTab(tab: InspectorTab, ensureOpen = true): void {
    const changedTab = this.state.inspectorTab !== tab;
    const changedOpen = ensureOpen && !this.state.inspectorOpen;
    if (!changedTab && !changedOpen) return;
    this.state.inspectorTab = tab;
    if (ensureOpen) {
      this.state.inspectorOpen = true;
    }
    this.emit('view');
  }
}
