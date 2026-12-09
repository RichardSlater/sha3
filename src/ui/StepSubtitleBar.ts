import { RC, VARIANTS } from '../crypto/constants';
import { countByteRangeDiffBits, laneToHex, popcount64 } from '../crypto/keccak';
import type { AbsorbBlockInfo, KeccakSnapshot, VariantConfig } from '../crypto/types';
import type { AppStore, FlipBitMeta } from '../state/store';

interface SubtitleAction {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly tone: 'primary' | 'amber' | 'secondary';
  readonly onClick: () => void;
}

interface SubtitleModel {
  readonly badgeText: string;
  readonly badgeTone: 'cyan' | 'amber' | 'emerald' | 'rose' | 'neutral';
  readonly modeTag: { readonly text: string; readonly tone: 'rose' | 'teal' | 'cyan' } | null;
  readonly heading: string;
  readonly bodyHtml: string;
  readonly subNote: string | null;
  readonly action: SubtitleAction;
  readonly secondaryAction?: SubtitleAction;
}

interface SubtitleDomRefs {
  readonly badgeEl: HTMLElement;
  readonly modeTagEl: HTMLElement;
  readonly headingEl: HTMLElement;
  readonly bodyEl: HTMLElement;
  readonly subNoteEl: HTMLElement;
  readonly actionWrapEl: HTMLElement;
}

export interface DiffBreakdown {
  readonly total: number;
  readonly rate: number;
  readonly cap: number;
}

export interface SqueezeDiffMetrics {
  readonly startByte: number;
  readonly endByte: number;
  readonly blockBytes: number;
  readonly totalOutBytes: number;
  readonly blockDiffBits: number;
  readonly blockTotalBits: number;
  readonly soFarDiffBits: number;
  readonly soFarTotalBits: number;
}

export interface AvalancheStepInput {
  readonly snap: KeccakSnapshot;
  readonly cfg: VariantConfig;
  readonly meta: FlipBitMeta | null;
  readonly currDiff: DiffBreakdown;
  readonly prevDiff: DiffBreakdown;
  readonly finalDigestDiffBits: number;
  readonly totalOutBits: number;
  readonly squeezeDiff: SqueezeDiffMetrics | null;
  readonly absorbBlocks: number;
  readonly squeezeBlocks: number;
}

export function measureStateBits(lanes: readonly bigint[], rateLanes: number): DiffBreakdown {
  let rate = 0;
  let cap = 0;
  for (let i = 0; i < 25; i++) {
    const bits = popcount64(lanes[i]!);
    if (i < rateLanes) rate += bits;
    else cap += bits;
  }
  return { total: rate + cap, rate, cap };
}

function hexByte(b: number): string {
  return b.toString(16).padStart(2, '0');
}

function formatByteRange(startByte: number, endByte: number): string {
  const count = endByte - startByte;
  if (count <= 1) return `byte ${startByte}`;
  return `bytes ${startByte}–${endByte - 1}`;
}

export function formatAbsorbCompositionHtml(info: AbsorbBlockInfo): string {
  const bytes = info.blockBytes;
  const roles = info.byteRoles;
  const parts: string[] = [];

  if (info.msgByteCount > 0) {
    const showCount = Math.min(info.msgByteCount, 4);
    const msgTokens: string[] = [];
    for (let i = 0; i < showCount; i++) {
      msgTokens.push(hexByte(bytes[i]!));
    }
    const suffix = info.msgByteCount > showCount ? ` … (+${info.msgByteCount - showCount} B)` : '';
    parts.push(`<span class="font-mono text-cyan-200">${msgTokens.join(' ')}${suffix}</span>`);
  }

  const domainIdx = roles.findIndex((r) => r === 'domain' || r === 'domain-pad-end');
  if (domainIdx !== -1) {
    const role = roles[domainIdx]!;
    const label = role === 'domain-pad-end' ? 'dom⊕pad' : 'dom';
    parts.push(
      `<span class="font-mono text-amber-300">${hexByte(bytes[domainIdx]!)}</span><span class="text-slate-400 text-[12px]"> (${label})</span>`
    );
  }

  let zeroCount = 0;
  for (let i = 0; i < roles.length; i++) {
    if (roles[i] === 'pad-zero') zeroCount++;
  }
  if (zeroCount > 0) {
    parts.push(
      `<span class="font-mono text-slate-400">00 ×${zeroCount}</span>`
    );
  }

  const padEndIdx = roles.findIndex((r) => r === 'pad-end');
  if (padEndIdx !== -1) {
    parts.push(
      `<span class="font-mono text-violet-300">${hexByte(bytes[padEndIdx]!)}</span><span class="text-slate-400 text-[12px]"> (pad)</span>`
    );
  }

  return parts.join(' <span class="text-slate-600">·</span> ');
}

function getGuidedNextLabel(nextSnap: KeccakSnapshot | undefined, isAvalanche: boolean): string {
  if (!nextSnap) return 'Next Step →';
  switch (nextSnap.type) {
    case 'absorb':
      return isAvalanche ? 'Step 1: Inject 1-Bit Flip →' : 'Step 1: Absorb Message →';
    case 'theta':
      return 'Next: θ (Theta) →';
    case 'rho':
      return 'Next: ρ (Rho) →';
    case 'pi':
      return 'Next: π (Pi) →';
    case 'chi':
      return 'Next: χ (Chi) →';
    case 'iota':
      return 'Next: ι (Iota) →';
    case 'squeeze':
      return 'Next: Squeeze Output →';
    default:
      return 'Next Step →';
  }
}

export function describeAvalancheStep(
  input: AvalancheStepInput
): { heading: string; bodyHtml: string; subNote: string | null } {
  const {
    snap,
    cfg,
    meta,
    currDiff,
    prevDiff,
    finalDigestDiffBits,
    totalOutBits,
    squeezeDiff,
    absorbBlocks,
    squeezeBlocks,
  } = input;

  const diffBits = currDiff.total;
  const diffPct = ((diffBits / 1600) * 100).toFixed(1);
  const finalDigestPct =
    totalOutBits > 0 ? ((finalDigestDiffBits / totalOutBits) * 100).toFixed(1) : '0.0';

  if (!meta) {
    return {
      heading: 'Avalanche Mode · Enter at Least 1 Message Byte',
      bodyHtml:
        '<strong>Avalanche mode</strong> demonstrates the cryptographic avalanche effect by flipping a single input bit and comparing both runs (<span class="font-mono text-rose-200">A ⊕ B</span>). Enter at least 1 byte above to watch a 1-bit difference spread across the 1,600-bit state.',
      subNote:
        'An empty message has 0 message bits to flip (padding and domain-separation bits are never modified in Avalanche mode).',
    };
  }

  const origHex = `0x${hexByte(meta.origByte)}`;
  const flipHex = `0x${hexByte(meta.flippedByte)}`;
  const flipBlock = Math.floor(meta.byteIdx / cfg.rateBytes);
  const byteInBlock = meta.byteIdx % cfg.rateBytes;
  const laneIdx = Math.floor(byteInBlock / 8);
  const laneX = laneIdx % 5;
  const laneY = Math.floor(laneIdx / 5);
  const zBit = (byteInBlock % 8) * 8 + meta.bitInByte;
  const beforeFlipBlock = snap.phase === 'absorb' && snap.block < flipBlock;
  const isFlipRound0 =
    snap.phase === 'absorb' && snap.block === flipBlock && snap.round === 0;

  if (beforeFlipBlock && snap.type !== 'absorb') {
    const stepNames: Record<string, string> = {
      theta: 'θ (Theta)',
      rho: 'ρ (Rho)',
      pi: 'π (Pi)',
      chi: 'χ (Chi)',
      iota: 'ι (Iota)',
    };
    const label = stepNames[snap.type] ?? snap.step;
    return {
      heading: `Avalanche · ${label} — 0 / 1,600 Bits Differ (Identical States)`,
      bodyHtml: `The inputs absorbed so far are identical in runs A and B — your flipped bit (<span class="font-mono text-rose-200">byte ${meta.byteIdx}</span>) enters in Block ${flipBlock + 1} — so <strong>${label}</strong> transforms both states identically and <span class="font-mono">A ⊕ B</span> remains all zeros.`,
      subNote: `Use the Block step control (]) to jump directly to Block ${flipBlock + 1}, where the 1-bit difference enters lane (${laneX}, ${laneY}).`,
    };
  }

  switch (snap.type) {
    case 'init':
      return {
        heading: 'Avalanche Mode · Comparing Two Almost-Identical Inputs (A ⊕ B)',
        bodyHtml: `We run <span class="font-mono text-cyan-200">${cfg.label}</span> twice in parallel: on your message (<strong>A</strong>) and with <strong>1 bit flipped</strong> (<strong>B</strong>: byte ${meta.byteIdx}, bit ${meta.bitInByte}, <span class="font-mono text-rose-200">${origHex} → ${flipHex}</span>). Each glowing <span class="text-rose-300 font-medium">red voxel</span> marks a bit where A and B disagree — both start at zero.`,
        subNote:
          'The avalanche effect is a statistical property: flipping 1 input bit typically changes roughly half of the output bits across 24 rounds.',
      };

    case 'absorb':
      if (snap.block === flipBlock) {
        const prefix =
          diffBits === 1
            ? `Only <strong>1 red voxel</strong> is lit at lane <span class="font-mono text-rose-200">(${laneX}, ${laneY})</span>, <span class="font-mono text-rose-200">z=${zBit}</span> because A and B differ by just 1 input bit (<span class="font-mono text-rose-200">${origHex} → ${flipHex}</span>).`
            : `The 1-bit flip (<span class="font-mono text-rose-200">${origHex} → ${flipHex}</span>) enters at lane <span class="font-mono text-rose-200">(${laneX}, ${laneY})</span>, <span class="font-mono text-rose-200">z=${zBit}</span> — <strong>${diffBits} bits (${diffPct}%)</strong> now differ between A and B.`;
        return {
          heading: `Avalanche · 1-Bit Difference Injected (${diffBits} / 1,600 Bits Differ)`,
          bodyHtml: `${prefix} Step forward to watch how the five round transformations act on that difference.`,
          subNote: `Final-output preview: by the end of the hash, that 1-bit flip causes ${finalDigestDiffBits} of ${totalOutBits} output bits (${finalDigestPct}%) to differ.`,
        };
      }
      if (snap.block < flipBlock) {
        return {
          heading: `Avalanche · Block ${snap.block + 1}/${absorbBlocks} (0 Differing Bits Yet)`,
          bodyHtml: `The inputs absorbed so far are identical in runs A and B — your flipped bit (<span class="font-mono text-rose-200">byte ${meta.byteIdx}</span>) lies in Block ${flipBlock + 1}, so Block ${snap.block + 1} leaves <span class="font-mono">A ⊕ B</span> at zero.`,
          subNote: `Use the Block step control (]) to jump straight to Block ${flipBlock + 1} where the 1-bit difference enters.`,
        };
      }
      return {
        heading: `Avalanche · Block ${snap.block + 1}/${absorbBlocks} (${diffBits} / 1,600 Bits Differ · ${diffPct}%)`,
        bodyHtml: `Block ${snap.block + 1} is identical in A and B, so the XOR step preserves the <strong>${diffBits} differing bits (${diffPct}%)</strong> already diffused through the internal state.`,
        subNote: `Split: ${currDiff.rate} differing bits in rate lanes, ${currDiff.cap} in capacity lanes.`,
      };

    case 'theta': {
      const delta = currDiff.total - prevDiff.total;
      let deltaPhrase: string;
      if (delta > 0) {
        deltaPhrase = `increasing the difference by <strong>+${delta}</strong> (from ${prevDiff.total} to <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits · ${diffPct}%</strong></span>)`;
      } else if (delta < 0) {
        deltaPhrase = `cancelling some parity differences and reducing the count by <strong>${Math.abs(delta)}</strong> (from ${prevDiff.total} to <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits · ${diffPct}%</strong></span>)`;
      } else {
        deltaPhrase = `redistributing column parities while keeping the total at <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits (${diffPct}%)</strong></span>`;
      }
      return {
        heading: `Avalanche · θ (Theta) — ${diffBits} / 1,600 Bits Differ (${diffPct}%)`,
        bodyHtml: `Column-parity XOR mixing propagates differences into neighbouring columns, ${deltaPhrase}.`,
        subNote:
          isFlipRound0 && prevDiff.total === 1 && diffBits === 11
            ? 'Watch how fast a 1-bit difference fans out: θ spreads a single differing bit to 11 positions in one step.'
            : `Split: ${currDiff.rate} differing bits in rate lanes, ${currDiff.cap} in capacity lanes.`,
      };
    }

    case 'rho':
      return {
        heading: `Avalanche · ρ (Rho) — ${diffBits} / 1,600 Bits Differ (${diffPct}%)`,
        bodyHtml: `Lane-specific bitwise rotation shifts differing bits along the Z-axis so they no longer share the same slice — the Hamming distance stays <strong>${diffBits} bits (${diffPct}%)</strong> because ρ is a geometric rearrangement.`,
        subNote: isFlipRound0
          ? 'Staggering the differing bits along Z sets up much wider column mixing in the next round.'
          : `Split unchanged: ${currDiff.rate} differing bits in rate lanes, ${currDiff.cap} in capacity lanes.`,
      };

    case 'pi': {
      let transferPhrase: string;
      if (prevDiff.cap === 0 && currDiff.cap > 0) {
        transferPhrase = `Differences move into capacity positions for the first time: <strong>${currDiff.cap}</strong> in capacity and <strong>${currDiff.rate}</strong> in rate.`;
      } else if (currDiff.cap !== prevDiff.cap) {
        transferPhrase = `Across the rate/capacity boundary, capacity differences shift from ${prevDiff.cap} to <strong>${currDiff.cap}</strong> (with <strong>${currDiff.rate}</strong> in rate).`;
      } else {
        transferPhrase = `Position split after rearrangement: <strong>${currDiff.rate}</strong> differing bits in rate and <strong>${currDiff.cap}</strong> in capacity.`;
      }
      return {
        heading: `Avalanche · π (Pi) — ${diffBits} / 1,600 Bits Differ (${diffPct}%)`,
        bodyHtml: `Rearranging the 25 lanes keeps the total at <strong>${diffBits} differing bits (${diffPct}%)</strong> because π only moves whole lanes. ${transferPhrase}`,
        subNote:
          'Rate and capacity are positions inside the same 1,600-bit state; π moves whole lanes across the 5 × 5 grid.',
      };
    }

    case 'chi': {
      const delta = currDiff.total - prevDiff.total;
      let deltaPhrase: string;
      if (delta > 0) {
        deltaPhrase = `increasing the difference by <strong>+${delta}</strong> (from ${prevDiff.total} to <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits · ${diffPct}%</strong></span>)`;
      } else if (delta < 0) {
        deltaPhrase = `cancelling some row differences based on the bits of A, decreasing the count by <strong>${Math.abs(delta)}</strong> (from ${prevDiff.total} to <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits · ${diffPct}%</strong></span>)`;
      } else {
        deltaPhrase = `reshaping the diff pattern based on the bits of A while preserving the count at <span class="text-rose-300 font-medium"><strong>${diffBits} / 1,600 bits (${diffPct}%)</strong></span>`;
      }
      return {
        heading: `Avalanche · χ (Chi) — ${diffBits} / 1,600 Bits Differ (${diffPct}%)`,
        bodyHtml: `The nonlinear row transformation combines each bit with two neighbours, ${deltaPhrase}.`,
        subNote:
          'Because χ is nonlinear (A[x] ⊕ (¬A[x+1] ∧ A[x+2])), it can increase, preserve, or decrease the Hamming distance depending on the underlying bit values of A.',
      };
    }

    case 'iota':
      return {
        heading: `Avalanche · ι (Iota) — ${diffBits} / 1,600 Bits Differ (${diffPct}%)`,
        bodyHtml: `Iota XORs the same round constant <span class="font-mono text-rose-200 text-[13px]">RC[${snap.round}]</span> into both runs A and B, so it cancels out of <span class="font-mono">A ⊕ B</span> — <strong>${diffBits} bits (${diffPct}%)</strong> remain different.`,
        subNote: isFlipRound0
          ? 'Round 0 complete! Press Continue Animation to watch the difference surge to ~50% (around 800 of 1,600 bits) within just a few rounds.'
          : 'Across 24 rounds, the Hamming distance stabilises statistically near ~50% of the 1,600-bit state.',
      };

    case 'squeeze': {
      const sq = squeezeDiff ?? {
        startByte: 0,
        endByte: Math.floor(totalOutBits / 8),
        blockBytes: Math.floor(totalOutBits / 8),
        totalOutBytes: Math.floor(totalOutBits / 8),
        blockDiffBits: finalDigestDiffBits,
        blockTotalBits: totalOutBits,
        soFarDiffBits: finalDigestDiffBits,
        soFarTotalBits: totalOutBits,
      };
      const blockPct =
        sq.blockTotalBits > 0 ? ((sq.blockDiffBits / sq.blockTotalBits) * 100).toFixed(1) : '0.0';
      const soFarPct =
        sq.soFarTotalBits > 0 ? ((sq.soFarDiffBits / sq.soFarTotalBits) * 100).toFixed(1) : '0.0';
      const rangeLabel = formatByteRange(sq.startByte, sq.endByte);
      const isLastSqueeze = snap.block + 1 >= squeezeBlocks;

      if (squeezeBlocks === 1) {
        return {
          heading: `Avalanche Complete · ${sq.soFarDiffBits} / ${sq.soFarTotalBits} Output Bits Differ (${soFarPct}%)`,
          bodyHtml: `Squeezing reads <strong>${sq.blockBytes} B</strong> (${rangeLabel}, <strong>state unchanged</strong>): the 1-bit flip (<span class="font-mono text-rose-200">${origHex} → ${flipHex}</span>) yields <strong>${diffBits}/1,600</strong> differing state bits (${diffPct}%) and <strong>${sq.soFarDiffBits}/${sq.soFarTotalBits}</strong> differing output bits (<strong>${soFarPct}%</strong>).`,
          subNote:
            'This statistical avalanche property ensures nearly identical inputs yield unrelated digests — try picking another "Flip Msg Bit" above to compare.',
        };
      }

      if (!isLastSqueeze) {
        const remainingBytes = sq.totalOutBytes - sq.endByte;
        const soFarClause =
          snap.block > 0
            ? ` and <strong>${sq.soFarDiffBits}/${sq.soFarTotalBits}</strong> (${soFarPct}%) across output extracted so far`
            : '';
        return {
          heading: `Avalanche · Squeeze ${snap.block + 1}/${squeezeBlocks} (${sq.blockDiffBits}/${sq.blockTotalBits} Bits Differ in This Block · ${blockPct}%)`,
          bodyHtml: `Reads <strong>${sq.blockBytes} byte${sq.blockBytes === 1 ? '' : 's'}</strong> (${rangeLabel}, <strong>state unchanged</strong>): <strong>${sq.blockDiffBits}/${sq.blockTotalBits}</strong> bits differ in this block (<strong>${blockPct}%</strong>)${soFarClause}, with <strong>${diffBits}/1,600</strong> state bits differing (${diffPct}%).`,
          subNote: `Next, Keccak-f[1600] permutes the entire 1,600-bit state before extracting the remaining ${remainingBytes} byte${remainingBytes === 1 ? '' : 's'} (not yet included above).`,
        };
      }

      return {
        heading: `Avalanche Complete · ${sq.soFarDiffBits} / ${sq.soFarTotalBits} Output Bits Differ (${soFarPct}%)`,
        bodyHtml: `Final squeeze reads <strong>${sq.blockBytes} byte${sq.blockBytes === 1 ? '' : 's'}</strong> (${rangeLabel}, <strong>state unchanged</strong>): <strong>${sq.blockDiffBits}/${sq.blockTotalBits}</strong> bits differ in this block (${blockPct}%), bringing the full ${sq.totalOutBytes}-byte output to <strong>${sq.soFarDiffBits}/${sq.soFarTotalBits}</strong> differing bits (<strong>${soFarPct}%</strong>).`,
        subNote: `Internal state Hamming distance at final squeeze: ${diffBits}/1,600 bits (${diffPct}%). Try changing "Flip Msg Bit" above to compare.`,
      };
    }
  }
}

export function describeStepPlainEnglish(
  snap: KeccakSnapshot,
  cfg: VariantConfig,
  absorbBlocks: number,
  squeezeBlocks: number
): { heading: string; bodyHtml: string; subNote: string | null } {
  switch (snap.type) {
    case 'init':
      return {
        heading: 'Initial State · 1,600-Bit Internal State (5 × 5 × 64)',
        bodyHtml: `All <strong>25 lanes</strong> (64 bits each) start at zero. For <span class="font-mono text-cyan-200">${cfg.label}</span>, <span class="text-cyan-300 font-medium">${cfg.rateLanes} cyan rate lanes (${cfg.rateBits} bits)</span> handle sponge input/output, while <span class="text-amber-300 font-medium">${cfg.capLanes} amber capacity lanes (${cfg.capBits} bits)</span> are outside direct I/O — all 25 lanes participate in every permutation.`,
        subNote:
          'Step through Round 0 with ←/→, or jump across sponge blocks with [/] and inspect padded block bytes in the Sponge Block tab.',
      };

    case 'absorb': {
      const info = snap.absorbInfo;
      const compHtml = info ? ` Block bytes: ${formatAbsorbCompositionHtml(info)}.` : '';
      const lane0Hex = info ? `0x${laneToHex(info.laneWords[0]!)}` : null;

      if (snap.block === 0) {
        return {
          heading:
            absorbBlocks > 1
              ? `Absorption Phase · XOR Block 1 of ${absorbBlocks}`
              : 'Absorption Phase · XOR Padded Message Block',
          bodyHtml: `XORs ${cfg.rateBytes} padded bytes into the <span class="text-cyan-300 font-medium">${cfg.rateLanes} cyan rate lanes</span> (capacity untouched here).${compHtml}`,
          subNote:
            lane0Hex !== null
              ? `Little-endian packing: byte 0 sits at the least-significant end (z=0..7), so Lane (0,0) = ${lane0Hex}. Open Sponge Block to inspect every byte.`
              : 'Within Absorption, SHA-3 runs the 24-round Keccak-f[1600] permutation — five transformations (θ, ρ, π, χ, ι) per round.',
        };
      }
      return {
        heading: `Absorption Phase · XOR Block ${snap.block + 1} of ${absorbBlocks}`,
        bodyHtml: `XORs Block ${snap.block + 1} (${cfg.rateBytes} B) into the <span class="text-cyan-300 font-medium">cyan rate lanes</span> before another 24-round <span class="font-mono text-slate-200">Keccak-f[1600]</span> permutation.${compHtml}`,
        subNote:
          'Use [/] to jump between sponge blocks, or press Continue Animation to watch all 24 rounds.',
      };
    }

    case 'theta':
      return {
        heading: 'θ (Theta) · Column-Parity XOR Mixing',
        bodyHtml:
          'Computes the parity of each 5-lane vertical column and XORs every bit with a parity mask derived from its two neighbouring columns, diffusing changes across the state.',
        subNote:
          snap.round === 0 && snap.block === 0 && snap.phase === 'absorb'
            ? 'Transformation 1 of 5 — modifies bit values across all 25 lanes.'
            : null,
      };

    case 'rho':
      return {
        heading: 'ρ (Rho) · Lane-Specific Bitwise Rotation',
        bodyHtml:
          'Rotates bits cyclically within each 64-bit lane along the Z-axis using its lane-specific FIPS 202 rotation offset, staggering bit positions along the depth.',
        subNote:
          snap.round === 0 && snap.block === 0 && snap.phase === 'absorb'
            ? 'Transformation 2 of 5 — a geometric rearrangement along each lane (bit values themselves are not altered).'
            : null,
      };

    case 'pi':
      return {
        heading: 'π (Pi) · Lane Position Rearrangement',
        bodyHtml:
          'Rearranges the 25 lanes to new coordinates across the 5 × 5 array: <span class="font-mono text-cyan-200 text-[13px]">(x, y) → (y, (2x + 3y) mod 5)</span>, redistributing values across both rate and capacity positions.',
        subNote:
          snap.round === 0 && snap.block === 0 && snap.phase === 'absorb'
            ? 'Transformation 3 of 5 — a geometric rearrangement of whole lanes across the 5 × 5 grid.'
            : null,
      };

    case 'chi':
      return {
        heading: 'χ (Chi) · Nonlinear Bitwise Row Transformation',
        bodyHtml:
          'Combines each bit with two neighbours in its 5-bit row via <span class="font-mono text-cyan-200 text-[13px]">A[x] ⊕ (¬A[x+1] ∧ A[x+2])</span> — the <strong>only nonlinear transformation</strong> in <span class="font-mono text-slate-200">Keccak-f[1600]</span>.',
        subNote:
          snap.round === 0 && snap.block === 0 && snap.phase === 'absorb'
            ? 'Transformation 4 of 5 — modifies bit values and introduces nonlinearity so the permutation cannot be reduced to a linear system.'
            : null,
      };

    case 'iota': {
      const rc = RC[snap.round]!;
      const rcHex = `0x${laneToHex(rc)}`;
      return {
        heading: 'ι (Iota) · Round-Constant XOR',
        bodyHtml: `XORs the round-specific constant <span class="font-mono text-cyan-200 text-[13px]">RC[${snap.round}] = ${rcHex}</span> into lane (0, 0), breaking symmetry between rounds.`,
        subNote:
          snap.round === 0 && snap.block === 0 && snap.phase === 'absorb'
            ? 'Transformation 5 of 5 — completes Round 0 of 24! Rounds 1–23 repeat these five mathematical transformations with new round constants.'
            : null,
      };
    }

    case 'squeeze': {
      const sq = snap.squeezeInfo;
      const taken = sq?.extractedBytes ?? snap.extractedBytes ?? cfg.defaultOutBytes;
      const startByte = sq?.startByte ?? 0;
      const endByte = sq?.endByte ?? taken;
      const totalOut = sq?.totalOutBytes ?? endByte;
      const rangeLabel = formatByteRange(startByte, endByte);
      const lanesTouched = Math.ceil(taken / 8);
      const outputKind = cfg.isXof ? 'deterministic XOF output' : 'final digest';
      const isLastSqueeze = snap.block + 1 >= squeezeBlocks;

      if (squeezeBlocks > 1 && !isLastSqueeze) {
        const remaining = totalOut - endByte;
        return {
          heading: `Squeezing Phase · Read Block ${snap.block + 1} of ${squeezeBlocks} (${endByte}/${totalOut} B · State Unchanged)`,
          bodyHtml: `Reads <strong>${taken} bytes</strong> (${rangeLabel}) from the first ${lanesTouched} <span class="text-cyan-200 font-medium">cyan rate lanes</span> — <strong>state unchanged</strong>. Next, <span class="font-mono text-slate-200">Keccak-f[1600]</span> permutes the entire 1,600-bit state before reading the remaining ${remaining} byte${remaining === 1 ? '' : 's'} from the start of the rate.`,
          subNote:
            'Because squeezing only reads rate bits without mutating state, Raw State highlights the extracted output while Step Delta shows 0 changed bits.',
        };
      }

      if (squeezeBlocks > 1 && isLastSqueeze) {
        const startRateNote =
          lanesTouched === 1
            ? 'from the start of the rate (lane (0, 0))'
            : `from the first ${lanesTouched} rate lanes`;
        return {
          heading: `Squeezing Phase · Read Block ${snap.block + 1} of ${squeezeBlocks} (${endByte}/${totalOut} B · State Unchanged)`,
          bodyHtml: `After permuting the entire 1,600-bit state, Squeeze ${snap.block + 1} reads <strong>${taken} byte${taken === 1 ? '' : 's'}</strong> (${rangeLabel}) ${startRateNote} to finish the ${totalOut}-byte ${outputKind} — <strong>state unchanged</strong>.`,
          subNote:
            'Squeezing never modifies the state (Step Delta shows 0 flips). SHAKE output is deterministic; longer output does not increase security beyond the variant’s parameters.',
        };
      }

      return {
        heading: `Squeezing Phase · Extract ${cfg.isXof ? 'SHAKE Output' : 'Final Digest'} (State Unchanged)`,
        bodyHtml: `Reads <strong>${taken} byte${taken === 1 ? '' : 's'} (${taken * 8} bits)</strong> from the first ${lanesTouched} <span class="text-cyan-200 font-medium">cyan rate lane${lanesTouched === 1 ? '' : 's'}</span> in little-endian order to form the ${outputKind} — <strong>state unchanged</strong>. Capacity lanes are not directly output.`,
        subNote: cfg.isXof
          ? 'Reading leaves the 1,600-bit state unchanged (0 flips in Step Delta). Request > ' +
            cfg.rateBytes +
            ' B to observe multi-block re-permutation.'
          : 'Reading leaves the 1,600-bit state unchanged (0 flips in Step Delta). Try Avalanche mode to compare a 1-bit input flip.',
      };
    }
  }
}

function buildRowMarkup(prefix: string): string {
  return `
    <div class="w-full max-w-5xl mx-auto my-auto flex flex-col @[680px]:flex-row @[680px]:items-center justify-between gap-2.5 @[680px]:gap-5">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <span data-ref="${prefix}Badge" class="shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border"></span>
          <span data-ref="${prefix}Heading" class="text-xs sm:text-[13px] font-semibold tracking-wide text-cyan-200"></span>
          <span data-ref="${prefix}ModeTag" class="hidden shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-md border"></span>
        </div>
        <p data-ref="${prefix}Body" class="text-[14px] sm:text-[15px] leading-snug text-slate-100 font-normal"></p>
        <p data-ref="${prefix}Note" class="hidden text-xs text-slate-400 leading-snug"></p>
      </div>

      <div data-ref="${prefix}ActionWrap" class="shrink-0 flex items-center gap-2"></div>
    </div>
  `;
}

function createActionButton(act: SubtitleAction, bindClick: boolean): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  if (bindClick) {
    btn.id = act.id;
  }
  btn.title = act.title;
  btn.textContent = act.label;
  if (act.tone === 'primary') {
    btn.className =
      'px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-semibold text-xs sm:text-[13px] shadow-[0_0_18px_rgba(34,227,255,0.34)] transition cursor-pointer whitespace-nowrap';
  } else if (act.tone === 'amber') {
    btn.className =
      'px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400/25 to-orange-400/20 hover:from-amber-400/35 hover:to-orange-400/30 border border-amber-400/50 text-amber-100 font-semibold text-xs sm:text-[13px] shadow-[0_0_16px_rgba(255,170,34,0.22)] transition cursor-pointer whitespace-nowrap';
  } else {
    btn.className =
      'glass-btn px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-medium cursor-pointer whitespace-nowrap';
  }
  if (bindClick) {
    btn.addEventListener('click', act.onClick);
  }
  return btn;
}

function applyModelToRefs(
  refs: SubtitleDomRefs,
  model: SubtitleModel,
  bindClick: boolean
): void {
  refs.badgeEl.textContent = model.badgeText;
  if (model.badgeTone === 'cyan') {
    refs.badgeEl.className =
      'shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border bg-cyan-500/15 border-cyan-400/35 text-cyan-200';
  } else if (model.badgeTone === 'amber') {
    refs.badgeEl.className =
      'shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border bg-amber-500/15 border-amber-400/35 text-amber-200';
  } else if (model.badgeTone === 'emerald') {
    refs.badgeEl.className =
      'shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border bg-emerald-500/15 border-emerald-400/35 text-emerald-200';
  } else if (model.badgeTone === 'rose') {
    refs.badgeEl.className =
      'shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border bg-rose-500/18 border-rose-400/40 text-rose-200';
  } else {
    refs.badgeEl.className =
      'shrink-0 font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md border bg-slate-800/80 border-slate-600/40 text-slate-200';
  }

  refs.headingEl.textContent = model.heading;
  refs.headingEl.className =
    model.badgeTone === 'rose'
      ? 'text-xs sm:text-[13px] font-semibold tracking-wide text-rose-200'
      : 'text-xs sm:text-[13px] font-semibold tracking-wide text-cyan-200';
  refs.bodyEl.innerHTML = model.bodyHtml;

  if (model.modeTag) {
    refs.modeTagEl.textContent = model.modeTag.text;
    if (model.modeTag.tone === 'rose') {
      refs.modeTagEl.className =
        'shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-md border bg-rose-500/15 border-rose-400/35 text-rose-200';
    } else if (model.modeTag.tone === 'teal') {
      refs.modeTagEl.className =
        'shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-md border bg-teal-500/15 border-teal-400/35 text-teal-200';
    } else {
      refs.modeTagEl.className =
        'shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-md border bg-cyan-500/12 border-cyan-400/30 text-cyan-200';
    }
  } else {
    refs.modeTagEl.className = 'hidden';
  }

  if (model.subNote) {
    refs.subNoteEl.textContent = model.subNote;
    refs.subNoteEl.classList.remove('hidden');
  } else {
    refs.subNoteEl.classList.add('hidden');
  }

  refs.actionWrapEl.innerHTML = '';
  if (model.secondaryAction) {
    refs.actionWrapEl.appendChild(createActionButton(model.secondaryAction, bindClick));
  }
  refs.actionWrapEl.appendChild(createActionButton(model.action, bindClick));
}

export class StepSubtitleBar {
  private readonly root: HTMLElement;
  private readonly store: AppStore;

  private panelEl!: HTMLElement;
  private measureEl!: HTMLElement;
  private liveRefs!: SubtitleDomRefs;
  private measureRefs!: SubtitleDomRefs;

  private lastMeasuredWidth = -1;
  private resizeRafId: number | null = null;
  private resizeObserver: ResizeObserver;

  constructor(root: HTMLElement, store: AppStore) {
    this.root = root;
    this.store = store;

    this.render();
    this.sync();
    this.updateLockedHeight();

    // Defer height mutation to rAF inside ResizeObserver to avoid ResizeObserver loop notifications
    this.resizeObserver = new ResizeObserver(() => {
      const w = Math.round(this.root.clientWidth);
      if (w > 0 && w !== this.lastMeasuredWidth) {
        if (this.resizeRafId !== null) cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          this.updateLockedHeight();
        });
      }
    });
    this.resizeObserver.observe(this.root);

    // Recompute once web fonts finish loading so metrics match exact rendered lines
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        this.updateLockedHeight();
      });
    }

    this.store.subscribe((topics) => {
      if (topics.has('crypto') || topics.has('view')) {
        this.sync();
        this.updateLockedHeight();
      } else if (topics.has('step') || topics.has('playback')) {
        this.sync();
      }
    });
  }

  private queryRefs(prefix: string): SubtitleDomRefs {
    return {
      badgeEl: this.root.querySelector(`[data-ref="${prefix}Badge"]`)!,
      modeTagEl: this.root.querySelector(`[data-ref="${prefix}ModeTag"]`)!,
      headingEl: this.root.querySelector(`[data-ref="${prefix}Heading"]`)!,
      bodyEl: this.root.querySelector(`[data-ref="${prefix}Body"]`)!,
      subNoteEl: this.root.querySelector(`[data-ref="${prefix}Note"]`)!,
      actionWrapEl: this.root.querySelector(`[data-ref="${prefix}ActionWrap"]`)!,
    };
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="@container relative border-t border-cyan-300/18 bg-gradient-to-b from-[#071022]/92 via-[#050b18]/96 to-[#040811]/98 backdrop-blur-md">
        <div
          id="subtitlePanel"
          class="px-4 sm:px-5 py-3 flex flex-col overflow-y-auto select-text"
          aria-live="polite"
        >
          ${buildRowMarkup('sub')}
        </div>

        <!-- Offscreen identical-width measurer to lock constant height across all steps without clipping -->
        <div
          id="subtitleMeasurer"
          aria-hidden="true"
          class="invisible pointer-events-none absolute top-0 left-0 right-0 px-4 sm:px-5 py-3"
        >
          ${buildRowMarkup('meas')}
        </div>
      </div>
    `;

    this.panelEl = this.root.querySelector('#subtitlePanel')!;
    this.measureEl = this.root.querySelector('#subtitleMeasurer')!;
    this.liveRefs = this.queryRefs('sub');
    this.measureRefs = this.queryRefs('meas');
  }

  private buildContinueAction(isPlaying: boolean): SubtitleAction {
    if (isPlaying) {
      return {
        id: 'subPauseBtn',
        label: 'Pause Animation',
        title: 'Pause timeline animation (Space)',
        tone: 'secondary',
        onClick: () => {
          this.store.setPlaying(false);
        },
      };
    }
    return {
      id: 'subContinueBtn',
      label: 'Continue Animation',
      title: 'Play through the remaining permutation rounds (Space)',
      tone: 'primary',
      onClick: () => {
        this.store.setPlaying(true);
      },
    };
  }

  private buildInvalidInputModel(error: string): SubtitleModel {
    const isCharError = error.toLowerCase().includes('character');
    const action: SubtitleAction = isCharError
      ? {
          id: 'subFixUtf8Btn',
          label: 'Switch to UTF-8',
          title: 'Interpret the current text as UTF-8 instead of hex',
          tone: 'secondary',
          onClick: () => {
            this.store.setInputEncoding('utf8');
          },
        }
      : {
          id: 'subFocusInputBtn',
          label: 'Edit Hex Input',
          title: 'Focus the message input to complete the hex byte pair',
          tone: 'secondary',
          onClick: () => {
            const input = document.getElementById('msgInput') as HTMLInputElement | null;
            input?.focus();
          },
        };

    return {
      badgeText: 'Invalid Hex',
      badgeTone: 'rose',
      modeTag: { text: 'No Result', tone: 'rose' },
      heading: 'Digest & Trace Withheld Until Hex Input Is Valid',
      bodyHtml: `<span class="text-rose-200 font-medium">${error}.</span> Stepping, copying, and the 3D state trace are paused so an empty-message digest is never shown for invalid hex.`,
      subNote:
        'An empty hex field ("") remains valid and represents the 0-byte message; non-empty hex requires pairs of 0–9 / a–f digits.',
      action,
    };
  }

  private computeSqueezeDiffMetrics(snap: KeccakSnapshot): SqueezeDiffMetrics | null {
    const s = this.store.getState();
    if (snap.type !== 'squeeze' || !s.resultA || !s.resultB) return null;
    const sq = snap.squeezeInfo;
    const startByte = sq?.startByte ?? 0;
    const endByte = sq?.endByte ?? snap.totalExtractedBytes ?? s.resultA.outBytes;
    const blockBytes = sq?.extractedBytes ?? snap.extractedBytes ?? endByte - startByte;

    const blockDiffBits = countByteRangeDiffBits(
      s.resultA.digestBytes,
      s.resultB.digestBytes,
      startByte,
      endByte
    );
    const soFarDiffBits = countByteRangeDiffBits(
      s.resultA.digestBytes,
      s.resultB.digestBytes,
      0,
      endByte
    );

    return {
      startByte,
      endByte,
      blockBytes,
      totalOutBytes: s.resultA.outBytes,
      blockDiffBits,
      blockTotalBits: blockBytes * 8,
      soFarDiffBits,
      soFarTotalBits: endByte * 8,
    };
  }

  private buildModelForStep(stepIdx: number): SubtitleModel {
    const s = this.store.getState();
    if (!s.resultA) {
      return this.buildInvalidInputModel(s.inputError ?? 'Invalid hex input');
    }

    const cfg = VARIANTS[s.variant];
    const snaps = s.resultA.snapshots;
    const snap = snaps[stepIdx]!;
    const maxStep = snaps.length - 1;
    const nextSnap = snaps[stepIdx + 1];
    const isAvalanche = s.mode === 'avalanche';

    const currDiff = measureStateBits(this.store.getDisplayState(stepIdx), cfg.rateLanes);
    const prevDiff =
      stepIdx > 0
        ? measureStateBits(this.store.getDisplayState(stepIdx - 1), cfg.rateLanes)
        : { total: 0, rate: 0, cap: 0 };

    const copy = isAvalanche
      ? describeAvalancheStep({
          snap,
          cfg,
          meta: this.store.getFlipBitMeta(),
          currDiff,
          prevDiff,
          finalDigestDiffBits: s.digestDiffBits,
          totalOutBits: s.resultA.outBytes * 8,
          squeezeDiff: this.computeSqueezeDiffMetrics(snap),
          absorbBlocks: s.resultA.absorbBlocks,
          squeezeBlocks: s.resultA.squeezeBlocks,
        })
      : describeStepPlainEnglish(
          snap,
          cfg,
          s.resultA.absorbBlocks,
          s.resultA.squeezeBlocks
        );

    let modeTag: SubtitleModel['modeTag'] = null;
    if (s.mode === 'delta') {
      modeTag =
        snap.type === 'squeeze'
          ? { text: 'Step Delta · 0 bits changed (state unchanged)', tone: 'teal' }
          : { text: 'Step Delta · Changed Bits', tone: 'teal' };
    } else if (snap.type === 'squeeze') {
      modeTag = { text: 'State unchanged · Read-only', tone: 'cyan' };
    }

    const isGuidedIntro = stepIdx <= 6 && snap.block === 0 && snap.phase !== 'squeeze';
    const isEndOfRound0 =
      stepIdx === 6 && snap.type === 'iota' && snap.round === 0 && snap.block === 0;
    const isRepetitionRound =
      snap.round >= 1 || (snap.round === 0 && (snap.block > 0 || snap.phase === 'squeeze'));

    let badgeText = '';
    let badgeTone: SubtitleModel['badgeTone'] = isAvalanche ? 'rose' : 'cyan';
    let subNote = copy.subNote;
    let action: SubtitleAction;

    if (isGuidedIntro && !isEndOfRound0) {
      badgeText = isAvalanche
        ? `Avalanche · Step ${stepIdx + 1} of 7`
        : `Guided Step ${stepIdx + 1} of 7`;
      badgeTone = isAvalanche ? 'rose' : 'cyan';
      action = {
        id: 'subNextBtn',
        label: getGuidedNextLabel(nextSnap, isAvalanche),
        title: 'Advance to the next step (→)',
        tone: 'primary',
        onClick: () => {
          this.store.setPlaying(false);
          this.store.goToStep(this.store.getState().currentStep + 1, true);
        },
      };
    } else if (isEndOfRound0) {
      badgeText = isAvalanche
        ? 'Avalanche · Round 0 Done'
        : 'Guided Step 7 of 7 · Round 0 Done';
      badgeTone = isAvalanche ? 'rose' : 'emerald';
      action = this.buildContinueAction(s.isPlaying);
    } else if (isRepetitionRound) {
      if (isAvalanche) {
        badgeText = `Avalanche · Round ${snap.round}/23`;
        badgeTone = 'rose';
      } else {
        const phasePrefix = snap.phase === 'squeeze' ? 'Squeeze Perm' : 'Absorb Perm';
        badgeText = `${phasePrefix} · Round ${snap.round}/23`;
        badgeTone = 'amber';
        subNote =
          snap.phase === 'squeeze'
            ? 'Re-permuting the entire 1,600-bit state (rate + capacity) before reading the next squeeze block.'
            : 'Rounds 1–23 apply the same five mathematical transformations (θ, ρ, π, χ, ι) with round-specific constants across all 25 lanes.';
      }
      action = this.buildContinueAction(s.isPlaying);
    } else if (snap.type === 'absorb') {
      badgeText = isAvalanche
        ? `Avalanche · Block ${snap.block + 1}/${s.resultA.absorbBlocks}`
        : `Absorption · Block ${snap.block + 1}/${s.resultA.absorbBlocks}`;
      badgeTone = isAvalanche ? 'rose' : 'cyan';
      action = this.buildContinueAction(s.isPlaying);
    } else if (stepIdx < maxStep) {
      badgeText = isAvalanche
        ? `Avalanche · Squeeze ${snap.block + 1}/${s.resultA.squeezeBlocks}`
        : `Squeezing · Block ${snap.block + 1}/${s.resultA.squeezeBlocks}`;
      badgeTone = isAvalanche ? 'rose' : 'emerald';
      action = this.buildContinueAction(s.isPlaying);
    } else {
      badgeText = isAvalanche
        ? 'Avalanche · Final Comparison'
        : cfg.isXof
          ? 'Complete · Output Ready'
          : 'Complete · Digest Ready';
      badgeTone = isAvalanche ? 'rose' : 'emerald';
      const meta = this.store.getFlipBitMeta();
      const flipBlock = meta ? Math.floor(meta.byteIdx / cfg.rateBytes) : 0;
      const flipAbsorbStep =
        snaps.find((sn) => sn.type === 'absorb' && sn.block === flipBlock)?.index ?? 1;

      if (!isAvalanche && s.canAvalancheFlip) {
        action = {
          id: 'subAvalancheBtn',
          label: 'Try 1-Bit Avalanche →',
          title: 'Compare against a 1-bit flipped message from its injection block onward',
          tone: 'primary',
          onClick: () => {
            this.store.setPlaying(false);
            this.store.setMode('avalanche');
            this.store.goToStep(flipAbsorbStep, false);
          },
        };
      } else if (isAvalanche) {
        action = {
          id: 'subReplayAvalancheBtn',
          label: 'Replay Avalanche ↺',
          title: 'Jump back to the 1-bit injection step in Avalanche mode',
          tone: 'secondary',
          onClick: () => {
            this.store.setPlaying(false);
            this.store.goToStep(s.canAvalancheFlip ? flipAbsorbStep : 0, false);
          },
        };
      } else {
        action = {
          id: 'subRestartBtn',
          label: 'Replay from Start ↺',
          title: 'Reset to Step 0 (Home)',
          tone: 'secondary',
          onClick: () => {
            this.store.setPlaying(false);
            this.store.goToStep(0, false);
          },
        };
      }
    }

    const secondaryAction: SubtitleAction | undefined =
      (snap.type === 'absorb' || snap.type === 'squeeze') &&
      (!s.inspectorOpen || s.inspectorTab !== 'sponge')
        ? {
            id: 'subOpenSpongeBtn',
            label: 'Sponge Bytes',
            title: 'Open the Block-Level Sponge View in the Inspector',
            tone: 'secondary',
            onClick: () => {
              this.store.setInspectorTab('sponge', true);
            },
          }
        : undefined;

    return {
      badgeText,
      badgeTone,
      modeTag,
      heading: copy.heading,
      bodyHtml: copy.bodyHtml,
      subNote,
      action,
      secondaryAction,
    };
  }

  /**
   * Measures every distinct step template at the current viewport pane width and locks
   * the subtitle panel to the tallest step height so no step ever clips AND the 3D view
   * never resizes or jumps while stepping.
   */
  private updateLockedHeight(): void {
    const width = Math.round(this.root.clientWidth);
    if (width <= 0) return;
    this.lastMeasuredWidth = width;

    const s = this.store.getState();
    if (!s.resultA || s.resultA.snapshots.length === 0) {
      const model = this.buildModelForStep(0);
      applyModelToRefs(this.measureRefs, model, false);
      const h = Math.ceil(this.measureEl.getBoundingClientRect().height);
      const maxAllowed = Math.max(120, Math.floor(window.innerHeight * 0.38));
      this.panelEl.style.height = `${Math.min(h + 4, maxAllowed)}px`;
      return;
    }

    const snaps = s.resultA.snapshots;
    const sampleIndices = new Set<number>();
    const maxStep = snaps.length - 1;
    const seenKeys = new Set<string>();
    const cfg = VARIANTS[s.variant];
    const meta = this.store.getFlipBitMeta();
    const flipBlock = meta ? Math.floor(meta.byteIdx / cfg.rateBytes) : 0;

    for (let i = 0; i <= maxStep; i++) {
      const snap = snaps[i]!;
      const blockRel =
        snap.phase === 'absorb'
          ? snap.block < flipBlock
            ? 'pre'
            : snap.block === flipBlock
              ? 'at'
              : 'post'
          : 'sq';
      const bucket =
        i <= 6
          ? `intro:${i}`
          : i === maxStep
            ? 'final'
            : snap.type === 'absorb'
              ? `absorb:${blockRel}`
              : snap.type === 'squeeze'
                ? `squeeze:${snap.block === 0 ? 'first' : 'mid'}`
                : `rep:${blockRel}:${snap.type}`;
      if (!seenKeys.has(bucket)) {
        seenKeys.add(bucket);
        sampleIndices.add(i);
      }
    }

    let maxHeight = 0;
    for (const idx of sampleIndices) {
      const model = this.buildModelForStep(idx);
      applyModelToRefs(this.measureRefs, model, false);
      const h = Math.ceil(this.measureEl.getBoundingClientRect().height);
      if (h > maxHeight) maxHeight = h;
    }

    // Add 4px breathing buffer; gracefully cap only on extremely short windows (< 520px tall)
    const targetHeight = maxHeight + 4;
    const maxAllowed = Math.max(120, Math.floor(window.innerHeight * 0.38));
    this.panelEl.style.height = `${Math.min(targetHeight, maxAllowed)}px`;
  }

  private sync(): void {
    const s = this.store.getState();
    const model = this.buildModelForStep(s.currentStep);
    applyModelToRefs(this.liveRefs, model, true);
  }
}
