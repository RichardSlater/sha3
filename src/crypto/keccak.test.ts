import { describe, expect, it } from 'vitest';
import { FIPS202_VECTORS, VARIANT_ORDER, VARIANTS } from './constants';
import {
  bytesToHex,
  flipMessageBit,
  laneToHex,
  matchKnownTestVector,
  padMessage,
  parseHexInput,
  runKeccak,
} from './keccak';
import { crossCheckWithNoble } from './reference';

const enc = new TextEncoder();

describe('FIPS 202 SHA-3 & SHAKE Engine', () => {
  it('matches all official NIST FIPS 202 test vectors for all 6 variants', () => {
    for (const vec of FIPS202_VECTORS) {
      const { bytes, error } = parseHexInput(vec.inputHex);
      expect(error).toBeNull();
      const res = runKeccak(bytes, vec.variant, vec.outBytes);
      expect(res.digest).toBe(vec.expectedHex);
      expect(matchKnownTestVector(vec.variant, bytes, vec.outBytes, res.digest)).toBe(
        vec.inputLabel
      );
      expect(crossCheckWithNoble(bytes, vec.variant, vec.outBytes, res.digest).matches).toBe(true);
    }
  });

  it('handles pad10*1 boundary conditions (rateBytes - 1, rateBytes, rateBytes + 1)', () => {
    // SHA3-256 rateBytes = 136
    const r = VARIANTS['SHA3-256'].rateBytes;
    const pMinus1 = padMessage(new Uint8Array(r - 1), r, 0x06);
    expect(pMinus1.length).toBe(r);
    expect(pMinus1[r - 1]).toBe(0x86); // 0x06 ^ 0x80 in same byte

    const pExact = padMessage(new Uint8Array(r), r, 0x06);
    expect(pExact.length).toBe(r * 2);
    expect(pExact[r]).toBe(0x06);
    expect(pExact[2 * r - 1]).toBe(0x80);

    const pPlus1 = padMessage(new Uint8Array(r + 1), r, 0x06);
    expect(pPlus1.length).toBe(r * 2);
    expect(pPlus1[r + 1]).toBe(0x06);
    expect(pPlus1[2 * r - 1]).toBe(0x80);
  });

  it('performs true multi-block XOF squeezing for SHAKE128 (> 168 bytes) and SHAKE256 (> 136 bytes)', () => {
    // Verify multi-block SHAKE128("") at 200 bytes against OpenSSL/FIPS 202
    const shake128Res = runKeccak(new Uint8Array(0), 'SHAKE128', 200);
    expect(shake128Res.squeezeBlocks).toBe(2);
    expect(shake128Res.outBytes).toBe(200);
    expect(shake128Res.digest).toBe(
      '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef263cb1eea988004b93103cfb0aeefd2a686e01fa4a58e8a3639ca8a1e3f9ae57e235b8cc873c23dc62b8d260169afa2f75ab916a58d974918835d25e6a435085b2badfd6dfaac359a5efbb7bcc4b59d538df9a04302e10c8bc1cbf1a0b3a5120ea17cda7cfad765f5623474d368ccca8af0007cd9f5e4c849f167a580b14aabdefaee7eef47cb0fca9767be1fda69419dfb927e9df07348b196691abaeb580b32def58538b8d23f877'
    );
    // 1 init + 1 absorb + 120 perm + 1 squeeze0 + 120 perm + 1 squeeze1 = 244 snapshots
    expect(shake128Res.snapshots.length).toBe(244);
    const sq0 = shake128Res.snapshots.find((s) => s.type === 'squeeze' && s.block === 0);
    const sq1 = shake128Res.snapshots.find((s) => s.type === 'squeeze' && s.block === 1);
    expect(sq0?.extractedBytes).toBe(168);
    expect(sq0?.round).toBe(-1);
    expect(sq1?.extractedBytes).toBe(32);
    expect(sq1?.totalExtractedBytes).toBe(200);
    expect(sq1?.round).toBe(-1);

    // Verify multi-block SHAKE256("abc") at 160 bytes (> 136 byte rate)
    const shake256Res = runKeccak(enc.encode('abc'), 'SHAKE256', 160);
    expect(shake256Res.squeezeBlocks).toBe(2);
    expect(shake256Res.digest).toBe(
      '483366601360a8771c6863080cc4114d8db44530f8f1e1ee4f94ea37e78b5739d5a15bef186a5386c75744c0527e1faa9f8726e462a12a4feb06bd8801e751e41385141204f329979fd3047a13c5657724ada64d2470157b3cdc288620944d78dbcddbd912993f0913f164fb2ce95131a2d09a3e6d51cbfc622720d7a75c6334e8a2d7ec71a7cc29cf0ea610eeff1a588290a53000faa79932becec0bd3cd0b3'
    );
  });

  it('produces valid 1-bit flipped message bytes without corrupting padding', () => {
    const abc = enc.encode('abc'); // [0x61, 0x62, 0x63]
    const flipped0 = flipMessageBit(abc, 0);
    expect(bytesToHex(flipped0)).toBe('606263'); // '`' + 'bc'
    // Out-of-bounds bitIndex clamps to last message bit (bit 23 -> MSB of 'c' 0x63 ^ 0x80 = 0xe3)
    const flippedMax = flipMessageBit(abc, 999);
    expect(bytesToHex(flippedMax)).toBe('6162e3');

    // Empty message remains empty (does not flip domain byte)
    const emptyFlipped = flipMessageBit(new Uint8Array(0), 0);
    expect(emptyFlipped.length).toBe(0);
  });

  it('records accurate multi-block absorption snapshots', () => {
    // 200 bytes for SHA3-512 (rateBytes = 72) => 3 blocks (72 + 72 + 56+16pad)
    const msg = new Uint8Array(200).fill(0x41);
    const res = runKeccak(msg, 'SHA3-512');
    expect(res.absorbBlocks).toBe(3);
    // 1 init + 3 * (1 absorb + 120 rounds) + 1 squeeze = 365
    expect(res.snapshots.length).toBe(365);
    const firstAbsorb = res.snapshots[1]!;
    expect(firstAbsorb.type).toBe('absorb');
    // Capacity lanes (9..24) must remain 0 on first absorb before permutation
    for (let i = 9; i < 25; i++) {
      expect(laneToHex(firstAbsorb.state[i]!)).toBe('0000000000000000');
    }
  });

  it('matches independent @noble/hashes/sha3 output across boundary lengths and XOF sizes', () => {
    const lengths = [0, 1, 71, 72, 73, 103, 104, 135, 136, 137, 167, 168, 169, 300];
    for (const variant of VARIANT_ORDER) {
      const cfg = VARIANTS[variant];
      for (const len of lengths) {
        const msg = new Uint8Array(len);
        for (let i = 0; i < len; i++) msg[i] = (i * 31 + 7) & 0xff;
        const outSizes = cfg.isXof ? [1, 32, 64, 136, 168, 200] : [cfg.defaultOutBytes];
        for (const outBytes of outSizes) {
          const res = runKeccak(msg, variant, outBytes);
          const check = crossCheckWithNoble(msg, variant, outBytes, res.digest);
          expect(check.matches).toBe(true);
        }
      }
    }
  });
});
