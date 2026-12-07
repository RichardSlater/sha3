import type { VariantConfig, VariantId } from './types';

export const MASK64 = 0xffffffffffffffffn;

export const VARIANT_ORDER: readonly VariantId[] = [
  'SHA3-256',
  'SHA3-224',
  'SHA3-384',
  'SHA3-512',
  'SHAKE128',
  'SHAKE256',
];

export const VARIANTS: Readonly<Record<VariantId, VariantConfig>> = {
  'SHA3-256': {
    id: 'SHA3-256',
    label: 'SHA3-256',
    rateLanes: 17,
    capLanes: 8,
    rateBytes: 136,
    rateBits: 1088,
    capBits: 512,
    domain: 0x06,
    defaultOutBytes: 32,
    isXof: false,
  },
  'SHA3-224': {
    id: 'SHA3-224',
    label: 'SHA3-224',
    rateLanes: 18,
    capLanes: 7,
    rateBytes: 144,
    rateBits: 1152,
    capBits: 448,
    domain: 0x06,
    defaultOutBytes: 28,
    isXof: false,
  },
  'SHA3-384': {
    id: 'SHA3-384',
    label: 'SHA3-384',
    rateLanes: 13,
    capLanes: 12,
    rateBytes: 104,
    rateBits: 832,
    capBits: 768,
    domain: 0x06,
    defaultOutBytes: 48,
    isXof: false,
  },
  'SHA3-512': {
    id: 'SHA3-512',
    label: 'SHA3-512',
    rateLanes: 9,
    capLanes: 16,
    rateBytes: 72,
    rateBits: 576,
    capBits: 1024,
    domain: 0x06,
    defaultOutBytes: 64,
    isXof: false,
  },
  SHAKE128: {
    id: 'SHAKE128',
    label: 'SHAKE128',
    rateLanes: 21,
    capLanes: 4,
    rateBytes: 168,
    rateBits: 1344,
    capBits: 256,
    domain: 0x1f,
    defaultOutBytes: 32,
    isXof: true,
  },
  SHAKE256: {
    id: 'SHAKE256',
    label: 'SHAKE256',
    rateLanes: 17,
    capLanes: 8,
    rateBytes: 136,
    rateBits: 1088,
    capBits: 512,
    domain: 0x1f,
    defaultOutBytes: 64,
    isXof: true,
  },
};

/**
 * Exact FIPS 202 Table 2 Rho rotation offsets indexed by (x + 5 * y).
 */
export const RHO_OFFSETS: Readonly<Int32Array> = (() => {
  const offsets = new Int32Array(25);
  offsets[0] = 0;
  let x = 1;
  let y = 0;
  for (let t = 0; t < 24; t++) {
    offsets[x + 5 * y] = (((t + 1) * (t + 2)) / 2) % 64;
    const nx = y;
    const ny = (2 * x + 3 * y) % 5;
    x = nx;
    y = ny;
  }
  return offsets;
})();

/**
 * Exact FIPS 202 Algorithm 5/6 Iota Round Constants RC[0..23] via 8-bit LFSR.
 */
export const RC: readonly bigint[] = (() => {
  const constants: bigint[] = new Array(24);
  let lfsr = 0x01;
  for (let r = 0; r < 24; r++) {
    let rc = 0n;
    for (let j = 0; j < 7; j++) {
      const bitPos = (1 << j) - 1;
      if (lfsr & 1) {
        rc |= 1n << BigInt(bitPos);
      }
      const hi = lfsr & 0x80;
      lfsr = (lfsr << 1) & 0xff;
      if (hi) lfsr ^= 0x71;
    }
    constants[r] = rc;
  }
  return constants;
})();

export interface FipsVector {
  readonly variant: VariantId;
  readonly inputHex: string;
  readonly inputLabel: string;
  readonly outBytes: number;
  readonly expectedHex: string;
}

/**
 * Official NIST FIPS 202 / CAVP reference test vectors for empty string and "abc".
 */
export const FIPS202_VECTORS: readonly FipsVector[] = [
  {
    variant: 'SHA3-224',
    inputHex: '',
    inputLabel: '""',
    outBytes: 28,
    expectedHex: '6b4e03423667dbb73b6e15454f0eb1abd4597f9a1b078e3f5b5a6bc7',
  },
  {
    variant: 'SHA3-224',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 28,
    expectedHex: 'e642824c3f8cf24ad09234ee7d3c766fc9a3a5168d0c94ad73b46fdf',
  },
  {
    variant: 'SHA3-256',
    inputHex: '',
    inputLabel: '""',
    outBytes: 32,
    expectedHex: 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
  },
  {
    variant: 'SHA3-256',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 32,
    expectedHex: '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532',
  },
  {
    variant: 'SHA3-384',
    inputHex: '',
    inputLabel: '""',
    outBytes: 48,
    expectedHex:
      '0c63a75b845e4f7d01107d852e4c2485c51a50aaaa94fc61995e71bbee983a2ac3713831264adb47fb6bd1e058d5f004',
  },
  {
    variant: 'SHA3-384',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 48,
    expectedHex:
      'ec01498288516fc926459f58e2c6ad8df9b473cb0fc08c2596da7cf0e49be4b298d88cea927ac7f539f1edf228376d25',
  },
  {
    variant: 'SHA3-512',
    inputHex: '',
    inputLabel: '""',
    outBytes: 64,
    expectedHex:
      'a69f73cca23a9ac5c8b567dc185a756e97c982164fe25859e0d1dcc1475c80a615b2123af1f5f94c11e3e9402c3ac558f500199d95b6d3e301758586281dcd26',
  },
  {
    variant: 'SHA3-512',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 64,
    expectedHex:
      'b751850b1a57168a5693cd924b6b096e08f621827444f70d884f5d0240d2712e10e116e9192af3c91a7ec57647e3934057340b4cf408d5a56592f8274eec53f0',
  },
  {
    variant: 'SHAKE128',
    inputHex: '',
    inputLabel: '""',
    outBytes: 32,
    expectedHex: '7f9c2ba4e88f827d616045507605853ed73b8093f6efbc88eb1a6eacfa66ef26',
  },
  {
    variant: 'SHAKE128',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 32,
    expectedHex: '5881092dd818bf5cf8a3ddb793fbcba74097d5c526a6d35f97b83351940f2cc8',
  },
  {
    variant: 'SHAKE256',
    inputHex: '',
    inputLabel: '""',
    outBytes: 64,
    expectedHex:
      '46b9dd2b0ba88d13233b3feb743eeb243fcd52ea62b81b82b50c27646ed5762fd75dc4ddd8c0f200cb05019d67b592f6fc821c49479ab48640292eacb3b7c4be',
  },
  {
    variant: 'SHAKE256',
    inputHex: '616263',
    inputLabel: '"abc"',
    outBytes: 64,
    expectedHex:
      '483366601360a8771c6863080cc4114d8db44530f8f1e1ee4f94ea37e78b5739d5a15bef186a5386c75744c0527e1faa9f8726e462a12a4feb06bd8801e751e4',
  },
];
