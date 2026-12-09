import { describe, expect, it } from 'vitest';
import { RHO_OFFSETS, VARIANTS } from './crypto/constants';
import { countByteRangeDiffBits, laneToHex } from './crypto/keccak';
import { resolveVoxelHit } from './scene/picking';
import { AppStore } from './state/store';
import {
  describeAvalancheStep,
  describeStepPlainEnglish,
  measureStateBits,
} from './ui/StepSubtitleBar';

describe('Educational Accuracy Audit Regressions (A1–A4 + Sponge Block View)', () => {
  it('A1: treats invalid hex ("f", "gg") as no result, disables stepping/playback, and keeps empty hex valid', () => {
    const store = new AppStore();
    store.setInputEncoding('hex');

    // "abc" is invalid in hex mode (Wait: 'a','b','c' is odd length 3!)
    expect(store.getState().resultA).toBeNull();
    expect(store.getState().inputError).not.toBeNull();

    // Explicitly test "f" and "gg" from the audit
    for (const bad of ['f', 'gg']) {
      store.setMessage(bad);
      const s = store.getState();
      expect(s.inputError).not.toBeNull();
      expect(s.resultA).toBeNull();
      expect(s.resultB).toBeNull();
      expect(s.msgBytes).toBeNull();
      expect(s.referenceMatches).toBe(false);
      expect(s.canAvalancheFlip).toBe(false);
      expect(store.getCurrentSnapshot()).toBeNull();

      // Stepping and playback must be disabled no-ops
      const stepBefore = s.currentStep;
      store.goToStep(stepBefore + 1, false);
      store.goToNextBlock();
      store.setPlaying(true);
      expect(store.getState().currentStep).toBe(stepBefore);
      expect(store.getState().isPlaying).toBe(false);
    }

    // Genuinely empty hex remains valid and hashes the 0-byte message
    store.setMessage('');
    const emptyState = store.getState();
    expect(emptyState.inputError).toBeNull();
    expect(emptyState.resultA).not.toBeNull();
    expect(emptyState.msgBytes?.length).toBe(0);
    expect(emptyState.resultA?.digest).toBe(
      'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a'
    );
    expect(emptyState.referenceMatches).toBe(true);

    // Valid hex recovers and enables stepping again
    store.setMessage('616263');
    expect(store.getState().resultA?.digest).toBe(
      '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532'
    );
    store.goToNextBlock();
    expect(store.getState().currentStep).toBe(1);
  });

  it('A2: reports transported bit value and src→dst coordinates/roles during ρ and π spatial animations', () => {
    const store = new AppStore();
    const res = store.getState().resultA!;
    const cfg = VARIANTS['SHA3-256'];

    // Step 2 = θ(r=0), Step 3 = ρ(r=0), Step 4 = π(r=0)
    const thetaSnap = res.snapshots[2]!;
    const rhoSnap = res.snapshots[3]!;
    const piSnap = res.snapshots[4]!;

    // Find a bit in a rotated lane where stateFrom has 1 at (laneIdx, z) but stateTo has 0 at (laneIdx, z)
    let rhoFound = false;
    for (let laneIdx = 1; laneIdx < 25 && !rhoFound; laneIdx++) {
      const rot = RHO_OFFSETS[laneIdx]!;
      if (rot === 0) continue;
      for (let z = 0; z < 64; z++) {
        const bitFrom = Number((thetaSnap.state[laneIdx]! >> BigInt(z)) & 1n);
        const bitToAtSrc = Number((rhoSnap.state[laneIdx]! >> BigInt(z)) & 1n);
        if (bitFrom === 1 && bitToAtSrc === 0) {
          const hit = resolveVoxelHit({
            instanceId: laneIdx * 64 + z,
            rateLanes: cfg.rateLanes,
            stateTo: rhoSnap.state,
            stateFrom: thetaSnap.state,
            currSnap: rhoSnap,
            spatial: { kind: 'rho', direction: 1 },
          });
          const expectedDstZ = (z + rot) % 64;
          expect(hit.bitVal).toBe(1);
          expect(hit.z).toBe(z);
          expect(hit.transit?.kind).toBe('rho');
          expect(hit.transit?.dstZ).toBe(expectedDstZ);
          // Destination bit in stateTo matches the transported bit value
          expect(Number((rhoSnap.state[laneIdx]! >> BigInt(expectedDstZ)) & 1n)).toBe(1);

          // Also verify reverse ρ stepping (direction = -1)
          const revHit = resolveVoxelHit({
            instanceId: laneIdx * 64 + expectedDstZ,
            rateLanes: cfg.rateLanes,
            stateTo: thetaSnap.state,
            stateFrom: rhoSnap.state,
            currSnap: thetaSnap,
            spatial: { kind: 'rho', direction: -1 },
          });
          expect(revHit.bitVal).toBe(1);
          expect(revHit.transit?.dstZ).toBe(z);
          rhoFound = true;
          break;
        }
      }
    }
    expect(rhoFound).toBe(true);

    // Find a bit in a Rate lane moving into a Capacity lane during π where stateFrom=1 and stateTo[src]=0
    let piFound = false;
    for (let srcIdx = 0; srcIdx < cfg.rateLanes && !piFound; srcIdx++) {
      const sx = srcIdx % 5;
      const sy = Math.floor(srcIdx / 5);
      const dx = sy;
      const dy = (2 * sx + 3 * sy) % 5;
      const dstIdx = dx + 5 * dy;
      if (dstIdx < cfg.rateLanes) continue; // want a Rate -> Capacity crossing

      for (let z = 0; z < 64; z++) {
        const bitFrom = Number((rhoSnap.state[srcIdx]! >> BigInt(z)) & 1n);
        const bitToAtSrc = Number((piSnap.state[srcIdx]! >> BigInt(z)) & 1n);
        if (bitFrom === 1 && bitToAtSrc === 0) {
          const hit = resolveVoxelHit({
            instanceId: srcIdx * 64 + z,
            rateLanes: cfg.rateLanes,
            stateTo: piSnap.state,
            stateFrom: rhoSnap.state,
            currSnap: piSnap,
            spatial: { kind: 'pi', direction: 1 },
          });
          expect(hit.bitVal).toBe(1);
          expect(hit.isRate).toBe(true);
          expect(hit.transit?.kind).toBe('pi');
          expect(hit.transit?.dstX).toBe(dx);
          expect(hit.transit?.dstY).toBe(dy);
          expect(hit.transit?.dstIsRate).toBe(false);
          expect(Number((piSnap.state[dstIdx]! >> BigInt(z)) & 1n)).toBe(1);

          // Verify reverse π stepping (direction = -1)
          const revHit = resolveVoxelHit({
            instanceId: dstIdx * 64 + z,
            rateLanes: cfg.rateLanes,
            stateTo: rhoSnap.state,
            stateFrom: piSnap.state,
            currSnap: rhoSnap,
            spatial: { kind: 'pi', direction: -1 },
          });
          expect(revHit.bitVal).toBe(1);
          expect(revHit.isRate).toBe(false);
          expect(revHit.transit?.dstX).toBe(sx);
          expect(revHit.transit?.dstY).toBe(sy);
          expect(revHit.transit?.dstIsRate).toBe(true);
          piFound = true;
          break;
        }
      }
    }
    expect(piFound).toBe(true);
  });

  it('A3: reports block-scoped output Hamming distance on intermediate SHAKE128 169-byte squeeze without leaking future bytes', () => {
    const store = new AppStore();
    store.loadWalkthrough({
      message: 'abc',
      encoding: 'utf8',
      variant: 'SHAKE128',
      xofOutBytes: 169,
      mode: 'avalanche',
      step: 'squeeze0',
    });

    const s = store.getState();
    const cfg = VARIANTS.SHAKE128;
    const resA = s.resultA!;
    const resB = s.resultB!;
    const sq1 = resA.snapshots[122]!;
    const sq2 = resA.snapshots[243]!;

    const sq1DiffBits = countByteRangeDiffBits(resA.digestBytes, resB.digestBytes, 0, 168);
    const sq2BlockDiffBits = countByteRangeDiffBits(resA.digestBytes, resB.digestBytes, 168, 169);
    const fullDiffBits = countByteRangeDiffBits(resA.digestBytes, resB.digestBytes, 0, 169);
    expect(sq1DiffBits + sq2BlockDiffBits).toBe(fullDiffBits);

    const copySq1 = describeAvalancheStep({
      snap: sq1,
      cfg,
      meta: store.getFlipBitMeta(),
      currDiff: measureStateBits(store.getDisplayState(122), cfg.rateLanes),
      prevDiff: measureStateBits(store.getDisplayState(121), cfg.rateLanes),
      finalDigestDiffBits: fullDiffBits,
      totalOutBits: 169 * 8,
      squeezeDiff: {
        startByte: 0,
        endByte: 168,
        blockBytes: 168,
        totalOutBytes: 169,
        blockDiffBits: sq1DiffBits,
        blockTotalBits: 168 * 8,
        soFarDiffBits: sq1DiffBits,
        soFarTotalBits: 168 * 8,
      },
      absorbBlocks: resA.absorbBlocks,
      squeezeBlocks: resA.squeezeBlocks,
    });

    // Must cite 1344 bits (168 B), NEVER 1352 bits (169 B)
    expect(copySq1.heading).toContain(`${sq1DiffBits}/1344`);
    expect(copySq1.heading).not.toContain('1352');
    expect(copySq1.bodyHtml).toContain(`${sq1DiffBits}/1344`);
    expect(copySq1.bodyHtml).not.toContain('1352');
    expect(copySq1.bodyHtml).toContain('state unchanged');

    // Final squeeze reports both block 2 (8 bits) and cumulative total (1352 bits)
    const copySq2 = describeAvalancheStep({
      snap: sq2,
      cfg,
      meta: store.getFlipBitMeta(),
      currDiff: measureStateBits(store.getDisplayState(243), cfg.rateLanes),
      prevDiff: measureStateBits(store.getDisplayState(242), cfg.rateLanes),
      finalDigestDiffBits: fullDiffBits,
      totalOutBits: 169 * 8,
      squeezeDiff: {
        startByte: 168,
        endByte: 169,
        blockBytes: 1,
        totalOutBytes: 169,
        blockDiffBits: sq2BlockDiffBits,
        blockTotalBits: 8,
        soFarDiffBits: fullDiffBits,
        soFarTotalBits: 169 * 8,
      },
      absorbBlocks: resA.absorbBlocks,
      squeezeBlocks: resA.squeezeBlocks,
    });

    expect(copySq2.heading).toContain(`${fullDiffBits} / 1352`);
    expect(copySq2.bodyHtml).toContain(`${sq2BlockDiffBits}/8`);
    expect(copySq2.bodyHtml).toContain(`${fullDiffBits}/1352`);
  });

  it('A4: matches measured state in avalanche narration before flip block and on χ increases/decreases', () => {
    const store = new AppStore();
    const msg137 = 'a'.repeat(137); // SHA3-256 rate = 136 B => 2 absorb blocks
    store.setVariant('SHA3-256');
    store.setMessage(msg137);
    store.setMode('avalanche');
    store.setFlipBit(1088); // Byte 136, bit 0 => first bit of Block 2

    const s = store.getState();
    const cfg = VARIANTS['SHA3-256'];
    const resA = s.resultA!;
    const meta = store.getFlipBitMeta()!;
    expect(meta.byteIdx).toBe(136);
    expect(meta.bitInByte).toBe(0);

    // Every step in Block 1 (indices 1..121) has 0 differing bits and states inputs so far are identical
    for (let idx = 1; idx <= 121; idx++) {
      const snap = resA.snapshots[idx]!;
      const currDiff = measureStateBits(store.getDisplayState(idx), cfg.rateLanes);
      const prevDiff = measureStateBits(store.getDisplayState(idx - 1), cfg.rateLanes);
      expect(currDiff.total).toBe(0);

      const copy = describeAvalancheStep({
        snap,
        cfg,
        meta,
        currDiff,
        prevDiff,
        finalDigestDiffBits: s.digestDiffBits,
        totalOutBits: resA.outBytes * 8,
        squeezeDiff: null,
        absorbBlocks: resA.absorbBlocks,
        squeezeBlocks: resA.squeezeBlocks,
      });

      expect(copy.bodyHtml).toContain('The inputs absorbed so far are identical');
      expect(copy.bodyHtml.toLowerCase()).not.toContain('move into capacity');
      expect(copy.bodyHtml.toLowerCase()).not.toContain('multiplying');
    }

    // Block 2 absorb (index 122) injects the 1-bit flip
    expect(measureStateBits(store.getDisplayState(122), cfg.rateLanes).total).toBe(1);

    // Across Block 2's 24 χ steps, verify every χ caption matches the sign of (curr - prev)
    let sawChiIncrease = false;
    let sawChiDecrease = false;
    for (let idx = 123; idx < resA.snapshots.length; idx++) {
      const snap = resA.snapshots[idx]!;
      if (snap.type !== 'chi') continue;
      const currDiff = measureStateBits(store.getDisplayState(idx), cfg.rateLanes);
      const prevDiff = measureStateBits(store.getDisplayState(idx - 1), cfg.rateLanes);
      const copy = describeAvalancheStep({
        snap,
        cfg,
        meta,
        currDiff,
        prevDiff,
        finalDigestDiffBits: s.digestDiffBits,
        totalOutBits: resA.outBytes * 8,
        squeezeDiff: null,
        absorbBlocks: resA.absorbBlocks,
        squeezeBlocks: resA.squeezeBlocks,
      });

      expect(copy.bodyHtml.toLowerCase()).not.toContain('multiplying');
      if (currDiff.total > prevDiff.total) {
        sawChiIncrease = true;
        expect(copy.bodyHtml).toContain('increasing');
      } else if (currDiff.total < prevDiff.total) {
        sawChiDecrease = true;
        expect(copy.bodyHtml).toContain('decreasing');
      } else {
        expect(copy.bodyHtml).toContain('preserving');
      }
    }
    expect(sawChiIncrease).toBe(true);
    expect(sawChiDecrease).toBe(true);
  });

  it('supports block-level sponge navigation and guided walkthrough loaders', () => {
    const store = new AppStore();

    // Load Walkthrough 1: SHA3-256 "abc"
    store.loadWalkthrough({
      message: 'abc',
      encoding: 'utf8',
      variant: 'SHA3-256',
      mode: 'raw',
      step: 'absorb0',
      selectedLane: { x: 0, y: 0 },
      inspectorTab: 'sponge',
    });
    expect(store.getState().currentStep).toBe(1);
    expect(store.getState().inspectorTab).toBe('sponge');
    expect(laneToHex(store.getDisplayState(1)[0]!)).toBe('0000000006636261');

    // Plain-English caption on Absorb references little-endian lane (0,0) and padded bytes
    const absCopy = describeStepPlainEnglish(
      store.getCurrentSnapshot()!,
      VARIANTS['SHA3-256'],
      1,
      1
    );
    expect(absCopy.bodyHtml).toContain('61 62 63');
    expect(absCopy.bodyHtml).toContain('06');
    expect(absCopy.bodyHtml).toContain('80');
    expect(absCopy.subNote).toContain('0x0000000006636261');

    // Load Walkthrough 2: SHAKE128 169 B and step through sponge blocks
    store.loadWalkthrough({
      message: 'abc',
      encoding: 'utf8',
      variant: 'SHAKE128',
      xofOutBytes: 169,
      mode: 'raw',
      step: 'init',
      selectedLane: { x: 0, y: 0 },
      inspectorTab: 'sponge',
    });
    expect(store.getState().currentStep).toBe(0);
    store.goToNextBlock();
    expect(store.getState().currentStep).toBe(1); // Absorb B1
    store.goToNextBlock();
    expect(store.getState().currentStep).toBe(122); // Squeeze 1 (168 B)
    // Verify plain-English Squeeze 1 caption labels "state unchanged"
    const sq1Copy = describeStepPlainEnglish(
      store.getCurrentSnapshot()!,
      VARIANTS.SHAKE128,
      1,
      2
    );
    expect(sq1Copy.heading).toContain('State Unchanged');
    expect(sq1Copy.bodyHtml).toContain('168 bytes');
    expect(sq1Copy.bodyHtml).toContain('state unchanged');

    store.goToNextBlock();
    expect(store.getState().currentStep).toBe(243); // Squeeze 2 (1 B)
    const sq2Copy = describeStepPlainEnglish(
      store.getCurrentSnapshot()!,
      VARIANTS.SHAKE128,
      1,
      2
    );
    expect(sq2Copy.heading).toContain('State Unchanged');
    expect(sq2Copy.bodyHtml).toContain('1 byte');
    expect(sq2Copy.bodyHtml).toContain('start of the rate');

    // Mid-permutation block stepping jumps to enclosing boundaries
    store.goToStep(150, false);
    expect(store.getBlockStepTargets()).toEqual({ prev: 122, next: 243 });
    store.goToPrevBlock();
    expect(store.getState().currentStep).toBe(122);
  });
});
