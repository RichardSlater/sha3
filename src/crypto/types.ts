export type VariantId =
  | 'SHA3-224'
  | 'SHA3-256'
  | 'SHA3-384'
  | 'SHA3-512'
  | 'SHAKE128'
  | 'SHAKE256';

export type InputEncoding = 'utf8' | 'hex';

export type VisualizationMode = 'raw' | 'avalanche' | 'delta';

export type StepType =
  | 'init'
  | 'absorb'
  | 'theta'
  | 'rho'
  | 'pi'
  | 'chi'
  | 'iota'
  | 'squeeze';

export type PhaseType = 'init' | 'absorb' | 'squeeze';

export interface VariantConfig {
  readonly id: VariantId;
  readonly label: string;
  readonly rateLanes: number;
  readonly capLanes: number;
  readonly rateBytes: number;
  readonly rateBits: number;
  readonly capBits: number;
  readonly domain: number;
  readonly defaultOutBytes: number;
  readonly isXof: boolean;
}

export interface KeccakSnapshot {
  readonly index: number;
  readonly type: StepType;
  readonly phase: PhaseType;
  readonly block: number;
  readonly round: number; // 0..23 for round steps, -1 for init / absorb / squeeze
  readonly step: string;
  readonly symbol: string;
  readonly title: string;
  readonly desc: string;
  readonly state: readonly bigint[];
  /** For 'squeeze' steps: number of bytes extracted from Rate lanes in this squeeze block */
  readonly extractedBytes?: number;
  /** For 'squeeze' steps: cumulative bytes extracted up to and including this block */
  readonly totalExtractedBytes?: number;
}

export interface KeccakResult {
  readonly snapshots: readonly KeccakSnapshot[];
  readonly digest: string;
  readonly digestBytes: Uint8Array;
  readonly absorbBlocks: number;
  readonly squeezeBlocks: number;
  readonly outBytes: number;
}

export interface LaneCoord {
  readonly x: number;
  readonly y: number;
}
