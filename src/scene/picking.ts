import { RHO_OFFSETS } from '../crypto/constants';
import type { KeccakSnapshot } from '../crypto/types';

export interface VoxelTransitInfo {
  readonly kind: 'rho' | 'pi';
  readonly dstX: number;
  readonly dstY: number;
  readonly dstZ: number;
  readonly dstLaneIdx: number;
  readonly dstIsRate: boolean;
}

export interface VoxelHitInfo {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly laneIdx: number;
  readonly bitVal: number;
  readonly isRate: boolean;
  readonly isExtracted: boolean;
  /** Present while a spatial transition (ρ or π) is in flight */
  readonly transit?: VoxelTransitInfo;
}

export interface SpatialTransitionContext {
  readonly kind: 'none' | 'rho' | 'pi' | 'crossfade';
  readonly direction: 1 | -1;
}

export function isBitExtractedOnSqueeze(
  snap: KeccakSnapshot | null,
  laneIdx: number,
  z: number,
  rateLanes: number
): boolean {
  if (!snap || snap.type !== 'squeeze' || !snap.extractedBytes) return false;
  if (laneIdx >= rateLanes) return false;
  const byteIdx = laneIdx * 8 + (z >> 3);
  return byteIdx < snap.extractedBytes;
}

/**
 * Maps an InstancedMesh instanceId to accurate voxel metadata.
 * During ρ and π spatial transitions, each instance animates from its source coordinate
 * carrying the bit value from `stateFrom` toward its destination coordinate in `stateTo`.
 */
export function resolveVoxelHit(params: {
  readonly instanceId: number;
  readonly rateLanes: number;
  readonly stateTo: readonly bigint[];
  readonly stateFrom: readonly bigint[];
  readonly currSnap: KeccakSnapshot;
  readonly spatial: SpatialTransitionContext;
}): VoxelHitInfo {
  const { instanceId, rateLanes, stateTo, stateFrom, currSnap, spatial } = params;
  const laneIdx = Math.floor(instanceId / 64);
  const z = instanceId % 64;
  const x = laneIdx % 5;
  const y = Math.floor(laneIdx / 5);
  const isRate = laneIdx < rateLanes;

  if (spatial.kind === 'pi') {
    const dstX = spatial.direction === 1 ? y : (x + 3 * y) % 5;
    const dstY = spatial.direction === 1 ? (2 * x + 3 * y) % 5 : x;
    const dstLaneIdx = dstX + 5 * dstY;
    const bitVal = Number((stateFrom[laneIdx]! >> BigInt(z)) & 1n);

    return {
      x,
      y,
      z,
      laneIdx,
      bitVal,
      isRate,
      isExtracted: false,
      transit: {
        kind: 'pi',
        dstX,
        dstY,
        dstZ: z,
        dstLaneIdx,
        dstIsRate: dstLaneIdx < rateLanes,
      },
    };
  }

  if (spatial.kind === 'rho') {
    const rotOffset = RHO_OFFSETS[laneIdx]!;
    const signedShift = spatial.direction === 1 ? rotOffset : -rotOffset;
    const dstZ = (((z + signedShift) % 64) + 64) % 64;
    const bitVal = Number((stateFrom[laneIdx]! >> BigInt(z)) & 1n);

    return {
      x,
      y,
      z,
      laneIdx,
      bitVal,
      isRate,
      isExtracted: false,
      transit: {
        kind: 'rho',
        dstX: x,
        dstY: y,
        dstZ,
        dstLaneIdx: laneIdx,
        dstIsRate: isRate,
      },
    };
  }

  const bitVal = Number((stateTo[laneIdx]! >> BigInt(z)) & 1n);
  return {
    x,
    y,
    z,
    laneIdx,
    bitVal,
    isRate,
    isExtracted: isBitExtractedOnSqueeze(currSnap, laneIdx, z, rateLanes),
  };
}
