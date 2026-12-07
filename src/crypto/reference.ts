import { sha3_224, sha3_256, sha3_384, sha3_512, shake128, shake256 } from '@noble/hashes/sha3.js';
import { bytesToHex } from './keccak';
import type { VariantId } from './types';

/**
 * Computes an independent reference digest using the audited `@noble/hashes/sha3`
 * implementation so the educational simulation output can be cross-checked live
 * on any arbitrary input and XOF length.
 */
export function computeNobleReference(
  msgBytes: Uint8Array,
  variant: VariantId,
  outBytes: number
): string {
  switch (variant) {
    case 'SHA3-224':
      return bytesToHex(sha3_224(msgBytes));
    case 'SHA3-256':
      return bytesToHex(sha3_256(msgBytes));
    case 'SHA3-384':
      return bytesToHex(sha3_384(msgBytes));
    case 'SHA3-512':
      return bytesToHex(sha3_512(msgBytes));
    case 'SHAKE128':
      return bytesToHex(shake128(msgBytes, { dkLen: outBytes }));
    case 'SHAKE256':
      return bytesToHex(shake256(msgBytes, { dkLen: outBytes }));
  }
}

export interface ReferenceCheckResult {
  readonly matches: boolean;
  readonly referenceDigest: string;
}

export function crossCheckWithNoble(
  msgBytes: Uint8Array,
  variant: VariantId,
  outBytes: number,
  simulatedDigest: string
): ReferenceCheckResult {
  const referenceDigest = computeNobleReference(msgBytes, variant, outBytes);
  return {
    matches: referenceDigest === simulatedDigest,
    referenceDigest,
  };
}
