import { RC, RHO_OFFSETS, VARIANTS } from '../crypto/constants';
import { laneToHex } from '../crypto/keccak';
import type { AppStore } from '../state/store';

export class LaneInspector {
  private readonly root: HTMLElement;
  private readonly store: AppStore;

  private rcSummaryBadge!: HTMLElement;
  private laneGrid!: HTMLElement;
  private detailCoord!: HTMLElement;
  private detailIdx!: HTMLElement;
  private detailRC!: HTMLElement;
  private detailRho!: HTMLElement;
  private detailHexLabel!: HTMLElement;
  private detailHex!: HTMLElement;
  private detailBinLabel!: HTMLElement;
  private detailBin!: HTMLElement;
  private detailOpText!: HTMLElement;

  private readonly laneCells: HTMLDivElement[] = new Array(25);
  private readonly laneCanvases: HTMLCanvasElement[] = new Array(25);
  private readonly laneHexEls: HTMLDivElement[] = new Array(25);
  private readonly laneBadgeEls: HTMLSpanElement[] = new Array(25);

  constructor(root: HTMLElement, store: AppStore) {
    this.root = root;
    this.store = store;

    this.render();
    this.buildGrid();
    this.sync();

    this.store.subscribe((topics) => {
      if (
        topics.has('crypto') ||
        topics.has('step') ||
        topics.has('selection') ||
        topics.has('hover') ||
        topics.has('view')
      ) {
        this.sync();
      }
    });
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="glass-panel rounded-2xl flex-1 flex flex-col min-h-0 overflow-hidden">
        <!-- Header -->
        <div class="shrink-0 px-3 py-2 border-b border-cyan-300/12 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <h2 class="text-[11px] font-semibold uppercase tracking-wider text-slate-100">5×5 Lane Inspector</h2>
            <span class="text-[10px] font-mono text-slate-400">25 × 64-bit</span>
          </div>
          <div id="rcSummaryBadge" class="text-[10px] font-mono flex items-center gap-1.5"></div>
        </div>

        <!-- 5x5 Matrix -->
        <div class="flex-1 overflow-y-auto p-2 flex flex-col gap-1 min-h-0">
          <div class="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] gap-1 text-center text-[9.5px] font-mono text-cyan-300/70 shrink-0">
            <div class="text-slate-500">y\\x</div>
            <div>x=0</div><div>x=1</div><div>x=2</div><div>x=3</div><div>x=4</div>
          </div>
          <div id="laneGrid" class="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] grid-rows-5 gap-1 flex-1 min-h-0"></div>
        </div>

        <!-- Selected Lane Detail Card -->
        <div class="shrink-0 bg-[#050a15]/75 border-t border-cyan-300/12 px-3 py-2 flex flex-col gap-1.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span class="text-[11px] font-semibold text-slate-200">Lane</span>
              <span id="detailCoord" class="font-mono text-[11px] text-cyan-200 bg-cyan-500/15 border border-cyan-400/35 px-1.5 py-0.5 rounded-md">(0, 0)</span>
              <span id="detailIdx" class="font-mono text-[10px] text-slate-400">#0</span>
              <span id="detailRC" class="font-mono text-[9.5px] px-1.5 py-0.5 rounded-md"></span>
            </div>
            <span id="detailRho" class="font-mono text-[10px] text-amber-300/90">ρ rot: 0</span>
          </div>

          <div class="grid grid-cols-1 gap-1 text-[10.5px] font-mono">
            <div class="flex items-center justify-between glass-inset rounded-lg px-2 py-1">
              <span id="detailHexLabel" class="text-slate-400 text-[10px]">64-bit Hex</span>
              <span id="detailHex" class="text-slate-100 select-all tracking-wide">0000000000000000</span>
            </div>

            <div class="glass-inset rounded-lg px-2 py-1">
              <div id="detailBinLabel" class="text-[9.5px] text-slate-400 mb-0.5">64-bit Binary (MSB → LSB, byte groups)</div>
              <div id="detailBin" class="text-[9.5px] text-slate-200/90 break-all leading-snug tracking-tight select-all"></div>
            </div>

            <div class="rounded-lg px-2 py-1 bg-cyan-950/25 border border-cyan-400/15 text-[10.5px] font-sans text-slate-200/90 leading-snug">
              <span class="text-cyan-300 font-semibold">Step Op: </span>
              <span id="detailOpText"></span>
            </div>
          </div>
        </div>
      </div>
    `;

    this.rcSummaryBadge = this.root.querySelector('#rcSummaryBadge')!;
    this.laneGrid = this.root.querySelector('#laneGrid')!;
    this.detailCoord = this.root.querySelector('#detailCoord')!;
    this.detailIdx = this.root.querySelector('#detailIdx')!;
    this.detailRC = this.root.querySelector('#detailRC')!;
    this.detailRho = this.root.querySelector('#detailRho')!;
    this.detailHexLabel = this.root.querySelector('#detailHexLabel')!;
    this.detailHex = this.root.querySelector('#detailHex')!;
    this.detailBinLabel = this.root.querySelector('#detailBinLabel')!;
    this.detailBin = this.root.querySelector('#detailBin')!;
    this.detailOpText = this.root.querySelector('#detailOpText')!;
  }

  private buildGrid(): void {
    this.laneGrid.innerHTML = '';

    for (let y = 0; y < 5; y++) {
      const yHeader = document.createElement('div');
      yHeader.className = 'flex items-center justify-center text-[10px] font-mono text-amber-300/70';
      yHeader.textContent = `y=${y}`;
      this.laneGrid.appendChild(yHeader);

      for (let x = 0; x < 5; x++) {
        const idx = x + 5 * y;
        const cell = document.createElement('div');
        cell.className = 'lane-cell rounded-lg p-1 flex flex-col justify-between min-h-0 cursor-pointer';

        const topRow = document.createElement('div');
        topRow.className = 'flex items-center justify-between text-[8.5px] font-mono leading-none mb-0.5';

        const coordSpan = document.createElement('span');
        coordSpan.className = 'text-slate-200 font-semibold';
        coordSpan.textContent = `(${x},${y})`;

        const rightMeta = document.createElement('div');
        rightMeta.className = 'flex items-center gap-0.5';

        const rotSpan = document.createElement('span');
        rotSpan.className = 'text-slate-500';
        rotSpan.textContent = `r${RHO_OFFSETS[idx]}`;

        const badge = document.createElement('span');
        badge.className = 'px-1 rounded text-[7.5px] font-bold';
        this.laneBadgeEls[idx] = badge;

        rightMeta.append(rotSpan, badge);
        topRow.append(coordSpan, rightMeta);

        const canvasWrap = document.createElement('div');
        canvasWrap.className = 'flex-1 min-h-0 flex items-center justify-center my-0.5';

        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        canvas.className = 'h-full max-h-[54px] aspect-square rounded bg-[#040811]/95 border border-cyan-300/10';
        this.laneCanvases[idx] = canvas;
        canvasWrap.appendChild(canvas);

        const hexEl = document.createElement('div');
        hexEl.className = 'font-mono text-[7px] text-slate-400 text-center tracking-[-0.05em] leading-none';
        hexEl.textContent = '0000000000000000';
        this.laneHexEls[idx] = hexEl;

        cell.append(topRow, canvasWrap, hexEl);

        cell.addEventListener('mouseenter', () => this.store.setHoveredLane({ x, y }));
        cell.addEventListener('mouseleave', () => this.store.setHoveredLane(null));
        cell.addEventListener('click', () => this.store.setSelectedLane(x, y));

        this.laneCells[idx] = cell;
        this.laneGrid.appendChild(cell);
      }
    }
  }

  private sync(): void {
    const s = this.store.getState();
    this.root.classList.toggle('inspector-collapsed', !s.inspectorOpen);

    const cfg = VARIANTS[s.variant];
    const dispState = this.store.getDisplayState(s.currentStep);
    const snap = this.store.getCurrentSnapshot();

    this.rcSummaryBadge.innerHTML = `
      <span class="px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">${cfg.rateLanes} Rate</span>
      <span class="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/25">${cfg.capLanes} Cap</span>
    `;

    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const idx = x + 5 * y;
        const isRate = idx < cfg.rateLanes;
        const val = dispState[idx]!;
        const isSqueezedLane =
          s.mode === 'raw' &&
          snap.type === 'squeeze' &&
          isRate &&
          snap.extractedBytes !== undefined &&
          idx * 8 < snap.extractedBytes;

        const badge = this.laneBadgeEls[idx]!;
        if (isSqueezedLane) {
          badge.textContent = 'OUT';
          badge.className = 'px-1 rounded text-[7.5px] font-bold bg-cyan-200/25 text-cyan-100';
        } else if (isRate) {
          badge.textContent = 'R';
          badge.className = 'px-1 rounded text-[8px] font-bold bg-cyan-500/20 text-cyan-300';
        } else {
          badge.textContent = 'C';
          badge.className = 'px-1 rounded text-[8px] font-bold bg-amber-500/20 text-amber-300';
        }

        const cell = this.laneCells[idx]!;
        const isSel = s.selectedLane.x === x && s.selectedLane.y === y;
        const isHov = s.hoveredLane !== null && s.hoveredLane.x === x && s.hoveredLane.y === y;
        cell.classList.toggle('selected', isSel);
        cell.classList.toggle('hovered', !isSel && isHov);
        cell.classList.toggle('squeezed', isSqueezedLane && !isSel);

        this.laneHexEls[idx]!.textContent = laneToHex(val);

        // Draw crisp 8x8 bit matrix (z = 0..63, LSB top-left -> MSB bottom-right)
        const ctx = this.laneCanvases[idx]!.getContext('2d')!;
        ctx.fillStyle = '#040811';
        ctx.fillRect(0, 0, 64, 64);

        for (let bit = 0; bit < 64; bit++) {
          const isOn = ((val >> BigInt(bit)) & 1n) === 1n;
          const bx = (bit % 8) * 8;
          const by = Math.floor(bit / 8) * 8;

          const isBitExtracted =
            isSqueezedLane && idx * 8 + (bit >> 3) < (snap.extractedBytes ?? 0);

          if (isOn) {
            if (s.mode === 'avalanche') ctx.fillStyle = '#ff5470';
            else if (s.mode === 'delta') ctx.fillStyle = '#34f5c5';
            else if (isBitExtracted) ctx.fillStyle = '#c8fbff';
            else ctx.fillStyle = isRate ? '#22e3ff' : '#ffaa22';
            ctx.fillRect(bx + 1, by + 1, 6, 6);
          } else {
            ctx.fillStyle = isBitExtracted
              ? '#17384d'
              : isRate
                ? '#0d1d2e'
                : '#21180d';
            ctx.fillRect(bx + 2, by + 2, 4, 4);
          }
        }
      }
    }

    // Selected Lane Detail Panel
    const { x, y } = s.selectedLane;
    const idx = x + 5 * y;
    const isRate = idx < cfg.rateLanes;
    const val = dispState[idx]!;

    this.detailCoord.textContent = `(${x}, ${y})`;
    this.detailIdx.textContent = `Lane #${idx}`;
    this.detailRC.textContent = isRate ? 'RATE' : 'CAPACITY';
    this.detailRC.className = isRate
      ? 'font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-400/35'
      : 'font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-400/35';
    this.detailRho.textContent = `ρ rot: ${RHO_OFFSETS[idx]}`;

    if (s.mode === 'avalanche') {
      this.detailHexLabel.textContent = '64-bit XOR Diff (A ⊕ B)';
      this.detailBinLabel.textContent = '64-bit Diff Mask (MSB → LSB, byte groups)';
    } else if (s.mode === 'delta') {
      this.detailHexLabel.textContent = '64-bit Step Delta (S[t] ⊕ S[t-1])';
      this.detailBinLabel.textContent = '64-bit Flip Mask (MSB → LSB, byte groups)';
    } else {
      this.detailHexLabel.textContent = '64-bit Lane Hex';
      this.detailBinLabel.textContent = '64-bit Binary (MSB → LSB, byte groups)';
    }

    this.detailHex.textContent = laneToHex(val);
    const binStr = val.toString(2).padStart(64, '0');
    this.detailBin.textContent = binStr.match(/.{1,8}/g)!.join(' ');

    // Contextual operation description for selected lane
    let opDesc = snap.desc;
    if (snap.type === 'absorb') {
      opDesc = isRate
        ? `XORed with 8 padded message bytes from Block ${snap.block + 1} (little-endian).`
        : `Sealed Capacity lane — untouched directly during absorption.`;
    } else if (snap.type === 'theta') {
      opDesc = `XORed with column parity D[${x}] = C[${(x + 4) % 5}] ⊕ ROTL(C[${(x + 1) % 5}], 1).`;
    } else if (snap.type === 'rho') {
      opDesc = `Rotated left cyclically by ${RHO_OFFSETS[idx]} bits along the Z-axis.`;
    } else if (snap.type === 'pi') {
      const srcX = (x + 3 * y) % 5;
      const srcY = x;
      opDesc = `Received lane from source (${srcX}, ${srcY}) via π permutation.`;
    } else if (snap.type === 'chi') {
      opDesc = `Row ${y} non-linear mix: A[${x},${y}] ⊕ (¬A[${(x + 1) % 5},${y}] ∧ A[${(x + 2) % 5},${y}]).`;
    } else if (snap.type === 'iota') {
      const rc = RC[snap.round]!;
      opDesc =
        x === 0 && y === 0
          ? `XORed with Round Constant RC[${snap.round}] = 0x${laneToHex(rc)}.`
          : `Unchanged in ι (only lane (0, 0) receives the round constant).`;
    } else if (snap.type === 'squeeze') {
      const extracted = snap.extractedBytes ?? 0;
      const laneStartByte = idx * 8;
      if (isRate && laneStartByte < extracted) {
        const bytesTaken = Math.min(8, extracted - laneStartByte);
        opDesc = `Extracted ${bytesTaken} digest byte${bytesTaken > 1 ? 's' : ''} (bytes ${laneStartByte}..${laneStartByte + bytesTaken - 1} of this squeeze block).`;
      } else if (isRate) {
        opDesc = `Rate lane not needed for this ${extracted}-byte squeeze extraction.`;
      } else {
        opDesc = `Sealed Capacity lane — never directly read during squeezing.`;
      }
    }
    this.detailOpText.textContent = opDesc;
  }
}
