import { FIPS202_VECTORS, MASK64, RC, RHO_OFFSETS, VARIANTS } from './constants';
import type {
  AbsorbBlockInfo,
  HexParseResult,
  KeccakResult,
  KeccakSnapshot,
  PaddedByteRole,
  PhaseType,
  SqueezeBlockInfo,
  VariantId,
} from './types';

export function rotl64(val: bigint, shift: number): bigint {
  if (shift === 0) return val;
  const s = BigInt(shift);
  return ((val << s) | (val >> (64n - s))) & MASK64;
}

export function laneToHex(val: bigint): string {
  return val.toString(16).padStart(16, '0');
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0');
  }
  return hex;
}

export function parseHexInput(raw: string): HexParseResult {
  const cleaned = raw.replace(/\s+/g, '');
  if (cleaned.length === 0) {
    return { valid: true, bytes: new Uint8Array(0), error: null };
  }
  if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
    return { valid: false, bytes: null, error: 'Invalid hex characters (use 0-9, a-f)' };
  }
  if (cleaned.length % 2 !== 0) {
    return {
      valid: false,
      bytes: null,
      error: 'Hex string must have an even number of digits',
    };
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return { valid: true, bytes: out, error: null };
}

/**
 * Applies FIPS 202 domain separation suffix + pad10*1 padding to byte-aligned messages.
 */
export function padMessage(msgBytes: Uint8Array, rateBytes: number, domain: number): Uint8Array {
  const padLen = rateBytes - (msgBytes.length % rateBytes);
  const padded = new Uint8Array(msgBytes.length + padLen);
  padded.set(msgBytes, 0);
  padded[msgBytes.length] = (padded[msgBytes.length] ?? 0) ^ domain;
  padded[padded.length - 1] = (padded[padded.length - 1] ?? 0) ^ 0x80;
  return padded;
}

/**
 * Flips a single bit in the raw message bytes (LSB-first bit indexing per FIPS 202).
 * Does NOT corrupt padding or domain separation bits.
 */
export function flipMessageBit(msgBytes: Uint8Array, bitIndex: number): Uint8Array {
  const copy = new Uint8Array(msgBytes);
  if (copy.length === 0) return copy;
  const clamped = Math.max(0, Math.min(copy.length * 8 - 1, bitIndex));
  const byteIdx = clamped >> 3;
  const bitInByte = clamped & 7;
  copy[byteIdx] = (copy[byteIdx] ?? 0) ^ (1 << bitInByte);
  return copy;
}

export function popcount64(val: bigint): number {
  let v = val;
  let count = 0;
  while (v > 0n) {
    v &= v - 1n;
    count++;
  }
  return count;
}

export function countDigestDiffBits(hexA: string, hexB: string): number {
  const len = Math.min(hexA.length, hexB.length);
  let diff = 0;
  for (let i = 0; i < len; i++) {
    const x = parseInt(hexA[i]!, 16) ^ parseInt(hexB[i]!, 16);
    diff += (x & 1) + ((x >> 1) & 1) + ((x >> 2) & 1) + ((x >> 3) & 1);
  }
  return diff;
}

/**
 * Counts differing bits between two byte buffers over [startByte, endByte).
 */
export function countByteRangeDiffBits(
  bytesA: Uint8Array,
  bytesB: Uint8Array,
  startByte = 0,
  endByte = Math.min(bytesA.length, bytesB.length)
): number {
  const lo = Math.max(0, startByte);
  const hi = Math.min(endByte, bytesA.length, bytesB.length);
  let diff = 0;
  for (let i = lo; i < hi; i++) {
    let x = (bytesA[i]! ^ bytesB[i]!) & 0xff;
    while (x !== 0) {
      x &= x - 1;
      diff++;
    }
  }
  return diff;
}

export function matchKnownTestVector(
  variant: VariantId,
  msgBytes: Uint8Array,
  outBytes: number,
  digestHex: string
): string | null {
  const inputHex = bytesToHex(msgBytes);
  for (const vec of FIPS202_VECTORS) {
    if (
      vec.variant === variant &&
      vec.inputHex === inputHex &&
      vec.outBytes === outBytes &&
      vec.expectedHex === digestHex
    ) {
      return vec.inputLabel;
    }
  }
  return null;
}

function runKeccakPermutation(
  initialState: bigint[],
  phase: PhaseType,
  block: number,
  snapshots: KeccakSnapshot[]
): bigint[] {
  let state = initialState;

  for (let r = 0; r < 24; r++) {
    // 1. θ (Theta)
    const C: bigint[] = [0n, 0n, 0n, 0n, 0n];
    for (let x = 0; x < 5; x++) {
      C[x] =
        state[x]! ^
        state[x + 5]! ^
        state[x + 10]! ^
        state[x + 15]! ^
        state[x + 20]!;
    }
    const D: bigint[] = [0n, 0n, 0n, 0n, 0n];
    for (let x = 0; x < 5; x++) {
      D[x] = C[(x + 4) % 5]! ^ rotl64(C[(x + 1) % 5]!, 1);
    }
    for (let x = 0; x < 5; x++) {
      const dx = D[x]!;
      for (let y = 0; y < 5; y++) {
        state[x + 5 * y] = state[x + 5 * y]! ^ dx;
      }
    }
    snapshots.push({
      index: snapshots.length,
      type: 'theta',
      phase,
      block,
      round: r,
      step: 'θ',
      symbol: 'θ',
      title: 'θ — Theta (Column-Parity Mix)',
      desc: 'XOR-based mixing derived from 5-lane column parities across Y.',
      state: state.slice(),
    });

    // 2. ρ (Rho)
    for (let idx = 0; idx < 25; idx++) {
      state[idx] = rotl64(state[idx]!, RHO_OFFSETS[idx]!);
    }
    snapshots.push({
      index: snapshots.length,
      type: 'rho',
      phase,
      block,
      round: r,
      step: 'ρ',
      symbol: 'ρ',
      title: 'ρ — Rho (Bitwise Lane Rotation)',
      desc: 'Rotates bits cyclically within each 64-bit lane along the Z-axis by its lane-specific FIPS 202 offset r[x, y].',
      state: state.slice(),
    });

    // 3. π (Pi)
    const B: bigint[] = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        const dstX = y;
        const dstY = (2 * x + 3 * y) % 5;
        B[dstX + 5 * dstY] = state[x + 5 * y]!;
      }
    }
    state = B;
    snapshots.push({
      index: snapshots.length,
      type: 'pi',
      phase,
      block,
      round: r,
      step: 'π',
      symbol: 'π',
      title: 'π — Pi (Lane Rearrangement)',
      desc: 'Rearranges the 25 lane positions across the 5×5 XY array: (x, y) → (y, (2x + 3y) mod 5).',
      state: state.slice(),
    });

    // 4. χ (Chi)
    const chiOut: bigint[] = new Array<bigint>(25).fill(0n);
    for (let y = 0; y < 5; y++) {
      const rowBase = 5 * y;
      for (let x = 0; x < 5; x++) {
        const a0 = state[x + rowBase]!;
        const a1 = state[((x + 1) % 5) + rowBase]!;
        const a2 = state[((x + 2) % 5) + rowBase]!;
        chiOut[x + rowBase] = a0 ^ ((~a1 & MASK64) & a2);
      }
    }
    state = chiOut;
    snapshots.push({
      index: snapshots.length,
      type: 'chi',
      phase,
      block,
      round: r,
      step: 'χ',
      symbol: 'χ',
      title: 'χ — Chi (Nonlinear Row Mix)',
      desc: 'Applies a nonlinear bitwise transformation across each 5-bit X row: A[x] ⊕ (¬A[x+1] ∧ A[x+2]).',
      state: state.slice(),
    });

    // 5. ι (Iota)
    const rc = RC[r]!;
    state[0] = state[0]! ^ rc;
    snapshots.push({
      index: snapshots.length,
      type: 'iota',
      phase,
      block,
      round: r,
      step: 'ι',
      symbol: 'ι',
      title: 'ι — Iota (Round Constant)',
      desc: `XORs round-specific constant RC[${r}] (0x${laneToHex(rc)}) into lane (0, 0) to break symmetry between rounds.`,
      state: state.slice(),
    });
  }

  return state;
}

/**
 * Executes complete FIPS 202 SHA-3 or SHAKE (including multi-block absorbing
 * and true multi-block XOF squeezing strictly from Rate lanes).
 */
export function runKeccak(
  msgBytes: Uint8Array,
  variantId: VariantId,
  requestedOutBytes?: number
): KeccakResult {
  const cfg = VARIANTS[variantId];
  const outBytes = cfg.isXof
    ? Math.max(1, Math.min(512, Math.floor(requestedOutBytes ?? cfg.defaultOutBytes)))
    : cfg.defaultOutBytes;

  const paddedBytes = padMessage(msgBytes, cfg.rateBytes, cfg.domain);
  const absorbBlocks = paddedBytes.length / cfg.rateBytes;
  let state: bigint[] = new Array<bigint>(25).fill(0n);
  const snapshots: KeccakSnapshot[] = [];
  const blockMilestoneIndices: number[] = [0];

  snapshots.push({
    index: 0,
    type: 'init',
    phase: 'init',
    block: 0,
    round: -1,
    step: 'Init',
    symbol: '0',
    title: 'Initial Internal State',
    desc: '1,600-bit internal state (25 lanes × 64 bits) initialised to all zeros before Absorption begins.',
    state: state.slice(),
  });

  // Absorbing phase
  const totalPaddedLen = paddedBytes.length;
  for (let b = 0; b < absorbBlocks; b++) {
    const base = b * cfg.rateBytes;
    const blockBytes = paddedBytes.slice(base, base + cfg.rateBytes);
    const byteRoles: PaddedByteRole[] = new Array(cfg.rateBytes);
    let msgByteCount = 0;
    let hasDomainByte = false;
    let hasPadEndByte = false;

    for (let k = 0; k < cfg.rateBytes; k++) {
      const globalIdx = base + k;
      if (globalIdx < msgBytes.length) {
        byteRoles[k] = 'message';
        msgByteCount++;
      } else if (globalIdx === msgBytes.length && globalIdx === totalPaddedLen - 1) {
        byteRoles[k] = 'domain-pad-end';
        hasDomainByte = true;
        hasPadEndByte = true;
      } else if (globalIdx === msgBytes.length) {
        byteRoles[k] = 'domain';
        hasDomainByte = true;
      } else if (globalIdx === totalPaddedLen - 1) {
        byteRoles[k] = 'pad-end';
        hasPadEndByte = true;
      } else {
        byteRoles[k] = 'pad-zero';
      }
    }

    const laneWords: bigint[] = new Array<bigint>(cfg.rateLanes);
    for (let i = 0; i < cfg.rateLanes; i++) {
      let lane = 0n;
      const laneOffset = base + i * 8;
      for (let j = 0; j < 8; j++) {
        lane |= BigInt(paddedBytes[laneOffset + j]!) << BigInt(j * 8);
      }
      laneWords[i] = lane;
      state[i] = state[i]! ^ lane;
    }

    const absorbInfo: AbsorbBlockInfo = {
      blockIndex: b,
      blockBytes,
      byteRoles,
      msgByteStart: base,
      msgByteCount,
      hasDomainByte,
      hasPadEndByte,
      laneWords,
    };

    blockMilestoneIndices.push(snapshots.length);
    snapshots.push({
      index: snapshots.length,
      type: 'absorb',
      phase: 'absorb',
      block: b,
      round: -1,
      step: 'Absorb',
      symbol: '⊕',
      title: absorbBlocks > 1 ? `Absorb Block ${b + 1}/${absorbBlocks}` : 'Absorb Message Block',
      desc: `XORs ${cfg.rateLanes} padded lanes (${cfg.rateBytes} B) into Rate; ${cfg.capLanes} Capacity lanes are not directly modified here.`,
      state: state.slice(),
      absorbInfo,
    });

    state = runKeccakPermutation(state, 'absorb', b, snapshots);
  }

  // Squeezing phase (strictly reads from Rate lanes, re-permuting if outBytes > rateBytes)
  const digestBytes = new Uint8Array(outBytes);
  let outOffset = 0;
  let squeezeBlock = 0;

  while (outOffset < outBytes) {
    if (squeezeBlock > 0) {
      state = runKeccakPermutation(state, 'squeeze', squeezeBlock, snapshots);
    }

    const startByte = outOffset;
    const take = Math.min(outBytes - outOffset, cfg.rateBytes);
    let blockRead = 0;
    for (let laneIdx = 0; laneIdx < cfg.rateLanes && blockRead < take; laneIdx++) {
      let v = state[laneIdx]!;
      for (let j = 0; j < 8 && blockRead < take; j++) {
        digestBytes[outOffset++] = Number(v & 0xffn);
        v >>= 8n;
        blockRead++;
      }
    }

    const totalSqueezeBlocks = Math.ceil(outBytes / cfg.rateBytes);
    const squeezeInfo: SqueezeBlockInfo = {
      blockIndex: squeezeBlock,
      startByte,
      endByte: outOffset,
      extractedBytes: take,
      totalExtractedBytes: outOffset,
      totalOutBytes: outBytes,
      bytes: digestBytes.slice(startByte, outOffset),
      stateUnchanged: true,
    };

    blockMilestoneIndices.push(snapshots.length);
    snapshots.push({
      index: snapshots.length,
      type: 'squeeze',
      phase: 'squeeze',
      block: squeezeBlock,
      round: -1,
      step: 'Squeeze',
      symbol: '⇒',
      title:
        totalSqueezeBlocks > 1
          ? `Squeeze Block ${squeezeBlock + 1}/${totalSqueezeBlocks}`
          : 'Squeeze Digest',
      desc:
        totalSqueezeBlocks > 1
          ? `Reads ${take} byte${take === 1 ? '' : 's'} (${take * 8} bits) from Rate lanes (${outOffset}/${outBytes} B total) — internal state unchanged.`
          : `Reads ${take} byte${take === 1 ? '' : 's'} (${take * 8} bits) from the first ${Math.ceil(take / 8)} Rate lane${Math.ceil(take / 8) === 1 ? '' : 's'} in little-endian order — internal state unchanged.`,
      state: state.slice(),
      extractedBytes: take,
      totalExtractedBytes: outOffset,
      squeezeInfo,
    });

    squeezeBlock++;
  }

  return {
    snapshots,
    digest: bytesToHex(digestBytes),
    digestBytes,
    paddedBytes,
    absorbBlocks,
    squeezeBlocks: squeezeBlock,
    outBytes,
    blockMilestoneIndices,
  };
}
