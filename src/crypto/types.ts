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

export type PaddedByteRole =
  | 'message'
  | 'domain'
  | 'pad-zero'
  | 'pad-end'
  | 'domain-pad-end';

export interface AbsorbBlockInfo {
  readonly blockIndex: number;
  readonly blockBytes: Uint8Array;
  readonly byteRoles: readonly PaddedByteRole[];
  readonly msgByteStart: number;
  readonly msgByteCount: number;
  readonly hasDomainByte: boolean;
  readonly hasPadEndByte: boolean;
  readonly laneWords: readonly bigint[];
}

export interface SqueezeBlockInfo {
  readonly blockIndex: number;
  readonly startByte: number;
  readonly endByte: number;
  readonly extractedBytes: number;
  readonly totalExtractedBytes: number;
  readonly totalOutBytes: number;
  readonly bytes: Uint8Array;
  readonly stateUnchanged: true;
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
  /** For 'absorb' steps: composition of the padded rate block XORed into state */
  readonly absorbInfo?: AbsorbBlockInfo;
  /** For 'squeeze' steps: number of bytes extracted from Rate lanes in this squeeze block */
  readonly extractedBytes?: number;
  /** For 'squeeze' steps: cumulative bytes extracted up to and including this block */
  readonly totalExtractedBytes?: number;
  /** For 'squeeze' steps: exact extracted byte range and payload (state is unchanged on read) */
  readonly squeezeInfo?: SqueezeBlockInfo;
}

export interface KeccakResult {
  readonly snapshots: readonly KeccakSnapshot[];
  readonly digest: string;
  readonly digestBytes: Uint8Array;
  readonly paddedBytes: Uint8Array;
  readonly absorbBlocks: number;
  readonly squeezeBlocks: number;
  readonly outBytes: number;
  /** Ordered snapshot indices for block-level sponge navigation (Init, Absorb Bn, Squeeze Bn) */
  readonly blockMilestoneIndices: readonly number[];
}

export type HexParseResult =
  | { readonly valid: true; readonly bytes: Uint8Array; readonly error: null }
  | { readonly valid: false; readonly bytes: null; readonly error: string };

export interface LaneCoord {
  readonly x: number;
  readonly y: number;
}
