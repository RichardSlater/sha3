import { RC, RHO_OFFSETS, VARIANTS } from '../crypto/constants';
import { countByteRangeDiffBits, laneToHex } from '../crypto/keccak';
import type {
  AbsorbBlockInfo,
  KeccakResult,
  KeccakSnapshot,
  PaddedByteRole,
  SqueezeBlockInfo,
  VariantConfig,
} from '../crypto/types';
import type { AppStore, InspectorTab } from '../state/store';

function hexByte(b: number): string {
  return b.toString(16).padStart(2, '0');
}

function printableAsciiHint(b: number): string {
  if (b >= 0x20 && b <= 0x7e) {
    return ` ('${String.fromCharCode(b)}')`;
  }
  return '';
}

function rolePillClasses(role: PaddedByteRole): string {
  switch (role) {
    case 'message':
      return 'bg-cyan-500/18 text-cyan-200 border-cyan-400/35';
    case 'domain':
      return 'bg-amber-500/22 text-amber-200 border-amber-400/45';
    case 'domain-pad-end':
      return 'bg-orange-500/25 text-orange-100 border-orange-400/55';
    case 'pad-end':
      return 'bg-violet-500/24 text-violet-200 border-violet-400/50';
    case 'pad-zero':
      return 'bg-slate-900/70 text-slate-500 border-slate-700/45';
  }
}

function roleLabel(role: PaddedByteRole): string {
  switch (role) {
    case 'message':
      return 'message byte';
    case 'domain':
      return 'domain suffix';
    case 'domain-pad-end':
      return 'domain ⊕ final pad bit (0x80)';
    case 'pad-end':
      return 'final pad10*1 bit (0x80)';
    case 'pad-zero':
      return 'zero padding';
  }
}

function formatByteRange(startByte: number, endByte: number): string {
  if (endByte - startByte <= 1) return `byte ${startByte}`;
  return `bytes ${startByte}–${endByte - 1}`;
}

export class LaneInspector {
  private readonly root: HTMLElement;
  private readonly store: AppStore;

  private tabBtns!: NodeListOf<HTMLButtonElement>;
  private rcSummaryBadge!: HTMLElement;
  private lanesPanel!: HTMLElement;
  private spongePanel!: HTMLElement;
  private spongeContent!: HTMLElement;
  private laneGrid!: HTMLElement;

  private detailCoord!: HTMLElement;
  private detailIdx!: HTMLElement;
  private detailRC!: HTMLElement;
  private detailRho!: HTMLElement;
  private detailByteOrderWrap!: HTMLElement;
  private detailByteOrderCaption!: HTMLElement;
  private detailByteOrderRow!: HTMLElement;
  private detailHexLabel!: HTMLElement;
  private detailHex!: HTMLElement;
  private detailBinLabel!: HTMLElement;
  private detailBin!: HTMLElement;
  private detailOpText!: HTMLElement;

  private readonly laneCells: HTMLDivElement[] = new Array(25);
  private readonly laneCanvases: HTMLCanvasElement[] = new Array(25);
  private readonly laneHexEls: HTMLDivElement[] = new Array(25);
  private readonly laneBadgeEls: HTMLSpanElement[] = new Array(25);

  private expandZeroPadLanes = false;
  private lastSpongeRenderKey = '';

  constructor(root: HTMLElement, store: AppStore) {
    this.root = root;
    this.store = store;

    this.render();
    this.buildGrid();
    this.bindEvents();
    this.sync();

    this.store.subscribe((topics) => {
      if (topics.has('crypto')) {
        this.expandZeroPadLanes = false;
        this.lastSpongeRenderKey = '';
      }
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
        <!-- Header with 5x5 Lanes / Sponge Block switcher -->
        <div class="shrink-0 px-3 py-2 border-b border-cyan-300/12 flex items-center justify-between gap-2">
          <div class="flex items-center glass-inset rounded-lg p-0.5" role="tablist" aria-label="Inspector view">
            <button
              type="button"
              role="tab"
              data-tab="lanes"
              class="insp-tab px-2 py-1 text-[10.5px] font-semibold tracking-wide rounded-md transition cursor-pointer"
            >
              5×5 Lanes
            </button>
            <button
              type="button"
              role="tab"
              data-tab="sponge"
              class="insp-tab px-2 py-1 text-[10.5px] font-semibold tracking-wide rounded-md transition cursor-pointer"
            >
              Sponge Block
            </button>
          </div>
          <div id="rcSummaryBadge" class="text-[10px] font-mono flex items-center gap-1.5 shrink-0"></div>
        </div>

        <!-- Tab 1: 5x5 Lane Matrix -->
        <div id="lanesPanel" class="flex-1 overflow-y-auto p-2 flex flex-col gap-1 min-h-0">
          <div class="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] gap-1 text-center text-[9.5px] font-mono text-cyan-300/70 shrink-0">
            <div class="text-slate-500">y\\x</div>
            <div>x=0</div><div>x=1</div><div>x=2</div><div>x=3</div><div>x=4</div>
          </div>
          <div id="laneGrid" class="grid grid-cols-[18px_repeat(5,minmax(0,1fr))] grid-rows-5 gap-1 flex-1 min-h-0"></div>
        </div>

        <!-- Tab 2: Block-Level Sponge View -->
        <div id="spongePanel" class="hidden flex-1 overflow-y-auto p-2.5 flex-col gap-2.5 min-h-0">
          <div id="spongeContent" class="flex flex-col gap-2.5"></div>
        </div>

        <!-- Selected Lane Detail Card (synchronized across both tabs) -->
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
            <!-- Contextual Little-Endian Byte Packing Strip (shown on Absorb / Squeeze for Rate lanes) -->
            <div id="detailByteOrderWrap" class="hidden glass-inset rounded-lg px-2 py-1">
              <div id="detailByteOrderCaption" class="text-[9px] text-slate-400 mb-1 flex items-center justify-between gap-1"></div>
              <div id="detailByteOrderRow" class="grid grid-cols-8 gap-1"></div>
            </div>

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

    this.tabBtns = this.root.querySelectorAll('.insp-tab');
    this.rcSummaryBadge = this.root.querySelector('#rcSummaryBadge')!;
    this.lanesPanel = this.root.querySelector('#lanesPanel')!;
    this.spongePanel = this.root.querySelector('#spongePanel')!;
    this.spongeContent = this.root.querySelector('#spongeContent')!;
    this.laneGrid = this.root.querySelector('#laneGrid')!;

    this.detailCoord = this.root.querySelector('#detailCoord')!;
    this.detailIdx = this.root.querySelector('#detailIdx')!;
    this.detailRC = this.root.querySelector('#detailRC')!;
    this.detailRho = this.root.querySelector('#detailRho')!;
    this.detailByteOrderWrap = this.root.querySelector('#detailByteOrderWrap')!;
    this.detailByteOrderCaption = this.root.querySelector('#detailByteOrderCaption')!;
    this.detailByteOrderRow = this.root.querySelector('#detailByteOrderRow')!;
    this.detailHexLabel = this.root.querySelector('#detailHexLabel')!;
    this.detailHex = this.root.querySelector('#detailHex')!;
    this.detailBinLabel = this.root.querySelector('#detailBinLabel')!;
    this.detailBin = this.root.querySelector('#detailBin')!;
    this.detailOpText = this.root.querySelector('#detailOpText')!;
  }

  private bindEvents(): void {
    this.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab as InspectorTab;
        this.store.setInspectorTab(tab, true);
      });
    });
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

  private renderSpongePipeline(result: KeccakResult, snap: KeccakSnapshot): HTMLElement {
    const card = document.createElement('section');
    card.className = 'glass-inset rounded-xl p-2.5 flex flex-col gap-2';

    const header = document.createElement('div');
    header.className = 'flex items-center justify-between gap-2';
    header.innerHTML = `
      <span class="text-[10px] font-mono uppercase tracking-wider text-cyan-300/90 font-semibold">Sponge Pipeline</span>
      <span class="text-[9.5px] font-mono text-slate-400">${result.absorbBlocks} absorb · ${result.squeezeBlocks} squeeze</span>
    `;
    card.appendChild(header);

    const flow = document.createElement('div');
    flow.className = 'flex flex-wrap items-center gap-y-1.5 gap-x-1';

    const appendStage = (
      withLeadingArrow: boolean,
      opts: {
        title: string;
        sub: string;
        targetStep: number;
        active: boolean;
        tone: 'neutral' | 'cyan' | 'amber' | 'emerald';
        tooltip: string;
      }
    ) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = opts.tooltip;

      let style = 'bg-slate-900/75 border-slate-700/60 text-slate-300 hover:border-cyan-400/40';
      if (opts.active) {
        if (opts.tone === 'cyan') {
          style =
            'bg-cyan-500/22 border-cyan-300/75 text-cyan-100 shadow-[0_0_12px_rgba(34,227,255,0.24)]';
        } else if (opts.tone === 'amber') {
          style =
            'bg-amber-500/22 border-amber-300/75 text-amber-100 shadow-[0_0_12px_rgba(255,170,34,0.22)]';
        } else if (opts.tone === 'emerald') {
          style =
            'bg-emerald-500/20 border-emerald-300/75 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.22)]';
        } else {
          style = 'bg-slate-700/60 border-cyan-300/60 text-white';
        }
      }

      btn.className = `px-2 py-1 rounded-lg border text-left transition cursor-pointer flex flex-col leading-tight ${style}`;
      btn.innerHTML = `
        <span class="font-mono text-[10px] font-semibold">${opts.title}</span>
        <span class="font-mono text-[8.5px] opacity-80">${opts.sub}</span>
      `;
      btn.addEventListener('click', () => {
        this.store.setPlaying(false);
        this.store.goToStep(opts.targetStep, false);
      });

      if (!withLeadingArrow) {
        flow.appendChild(btn);
        return;
      }

      // Keep each arrow bound to its destination stage so line wraps never leave a stranded trailing arrow
      const unit = document.createElement('span');
      unit.className = 'inline-flex items-center gap-1';
      const arr = document.createElement('span');
      arr.className = 'text-[10px] font-mono text-slate-600 select-none';
      arr.textContent = '→';
      unit.append(arr, btn);
      flow.appendChild(unit);
    };

    // Init stage
    appendStage(false, {
      title: 'Init',
      sub: '1,600b = 0',
      targetStep: 0,
      active: snap.type === 'init',
      tone: 'neutral',
      tooltip: 'Jump to Step 0: Initial all-zero state',
    });

    // Absorb blocks + permutations
    for (let b = 0; b < result.absorbBlocks; b++) {
      const absSnap = result.snapshots.find((sn) => sn.type === 'absorb' && sn.block === b);
      if (!absSnap) continue;
      const permStart = absSnap.index + 1;
      const absInfo = absSnap.absorbInfo;
      const padCount = absInfo ? absInfo.blockBytes.length - absInfo.msgByteCount : 0;
      const subLabel =
        absInfo && padCount > 0
          ? `${absInfo.msgByteCount}B + ${padCount}B pad`
          : `${absInfo?.msgByteCount ?? 0}B msg`;

      appendStage(true, {
        title: `⊕ Abs B${b + 1}`,
        sub: subLabel,
        targetStep: absSnap.index,
        active: snap.type === 'absorb' && snap.block === b,
        tone: 'cyan',
        tooltip: `Jump to Absorb Block ${b + 1} (step ${absSnap.index})`,
      });

      appendStage(true, {
        title: 'f[1600]',
        sub: '24 rds',
        targetStep: permStart,
        active: snap.phase === 'absorb' && snap.block === b && snap.round >= 0,
        tone: 'amber',
        tooltip: `Jump to Keccak-f[1600] permutation for Absorb Block ${b + 1} (starts at step ${permStart})`,
      });
    }

    // Squeeze blocks (+ intermediate re-permutations)
    for (let q = 0; q < result.squeezeBlocks; q++) {
      const sqSnap = result.snapshots.find((sn) => sn.type === 'squeeze' && sn.block === q);
      if (!sqSnap) continue;

      if (q > 0) {
        const permStart = sqSnap.index - 120;
        appendStage(true, {
          title: 'f[1600]',
          sub: 'all 1,600b',
          targetStep: permStart,
          active: snap.phase === 'squeeze' && snap.block === q && snap.round >= 0,
          tone: 'amber',
          tooltip: `Jump to Keccak-f[1600] re-permutation before Squeeze Block ${q + 1} (starts at step ${permStart})`,
        });
      }

      const taken = sqSnap.squeezeInfo?.extractedBytes ?? sqSnap.extractedBytes ?? 0;
      appendStage(true, {
        title: result.squeezeBlocks > 1 ? `⇒ Sq ${q + 1}` : '⇒ Squeeze',
        sub: `${taken} B · unchanged`,
        targetStep: sqSnap.index,
        active: snap.type === 'squeeze' && snap.block === q,
        tone: 'emerald',
        tooltip: `Jump to Squeeze Block ${q + 1}: read ${taken} B from rate, state unchanged (step ${sqSnap.index})`,
      });
    }

    card.appendChild(flow);
    return card;
  }

  private renderAbsorbBlockSection(
    info: AbsorbBlockInfo,
    cfg: VariantConfig,
    selectedX: number,
    selectedY: number,
    hoveredX: number | null,
    hoveredY: number | null
  ): HTMLElement {
    const section = document.createElement('section');
    section.className = 'glass-inset rounded-xl p-2.5 flex flex-col gap-2';

    const domainHex = `0x${hexByte(cfg.domain)}`;
    const hasCombined = info.byteRoles.includes('domain-pad-end');

    const header = document.createElement('div');
    header.className = 'flex flex-col gap-1.5';
    header.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10.5px] font-mono font-semibold text-cyan-200">
          Absorb Block ${info.blockIndex + 1} · ${cfg.rateBytes} B (${cfg.rateLanes} Rate Lanes)
        </span>
        <span class="text-[9.5px] font-mono text-slate-400">Little-endian</span>
      </div>
      <div class="flex flex-wrap items-center gap-1.5 text-[9px] font-mono">
        <span class="px-1.5 py-0.5 rounded border ${rolePillClasses('message')}">Msg (${info.msgByteCount}B)</span>
        ${
          hasCombined
            ? `<span class="px-1.5 py-0.5 rounded border ${rolePillClasses('domain-pad-end')}">Dom⊕End (0x${hexByte(cfg.domain ^ 0x80)})</span>`
            : `<span class="px-1.5 py-0.5 rounded border ${rolePillClasses('domain')}">Dom ${domainHex}</span>`
        }
        <span class="px-1.5 py-0.5 rounded border ${rolePillClasses('pad-zero')}">Pad 00</span>
        ${
          !hasCombined && info.hasPadEndByte
            ? `<span class="px-1.5 py-0.5 rounded border ${rolePillClasses('pad-end')}">End 80</span>`
            : ''
        }
      </div>
    `;
    section.appendChild(header);

    // Identify pure zero-padding lanes so long empty stretches fold cleanly while keeping start & end visible
    const isAllZeroPadLane = (laneIdx: number): boolean => {
      const start = laneIdx * 8;
      for (let j = 0; j < 8; j++) {
        if (info.byteRoles[start + j] !== 'pad-zero') return false;
      }
      return true;
    };

    const list = document.createElement('div');
    list.className = 'flex flex-col gap-1';

    let i = 0;
    while (i < cfg.rateLanes) {
      // Check if we can fold a run of >= 3 consecutive pure zero-pad lanes (never folding selected lane)
      if (!this.expandZeroPadLanes && isAllZeroPadLane(i)) {
        let runEnd = i;
        while (runEnd < cfg.rateLanes && isAllZeroPadLane(runEnd)) {
          const rx = runEnd % 5;
          const ry = Math.floor(runEnd / 5);
          if (rx === selectedX && ry === selectedY) break;
          runEnd++;
        }
        const runLen = runEnd - i;
        if (runLen >= 3) {
          const foldBtn = document.createElement('button');
          foldBtn.type = 'button';
          foldBtn.className =
            'w-full px-2 py-1 rounded-lg border border-dashed border-slate-700/70 bg-slate-950/50 hover:border-cyan-400/40 text-[9.5px] font-mono text-slate-400 hover:text-cyan-200 flex items-center justify-between transition cursor-pointer';
          foldBtn.innerHTML = `
            <span>Lanes #${i}–#${runEnd - 1} · ${runLen * 8} zero-pad bytes (0x00)</span>
            <span class="text-cyan-300/80">Expand</span>
          `;
          foldBtn.addEventListener('click', () => {
            this.expandZeroPadLanes = true;
            this.lastSpongeRenderKey = '';
            this.sync();
          });
          list.appendChild(foldBtn);
          i = runEnd;
          continue;
        }
      }

      const laneIdx = i;
      const x = laneIdx % 5;
      const y = Math.floor(laneIdx / 5);
      const isSel = x === selectedX && y === selectedY;
      const isHov = hoveredX === x && hoveredY === y;
      const row = document.createElement('div');
      row.dataset.laneIdx = String(laneIdx);
      row.className = `rounded-lg px-2 py-1 border transition cursor-pointer flex flex-col gap-1 ${
        isSel
          ? 'border-cyan-400/70 bg-cyan-950/35 shadow-[0_0_12px_rgba(34,227,255,0.16)]'
          : isHov
            ? 'border-cyan-300/35 bg-slate-900/80'
            : 'border-slate-800/80 bg-slate-950/55 hover:border-cyan-300/35'
      }`;

      const topLine = document.createElement('div');
      topLine.className = 'flex items-center justify-between gap-2 font-mono text-[9.5px]';
      topLine.innerHTML = `
        <span class="text-slate-200 font-semibold">(${x},${y}) <span class="text-slate-500 font-normal">B${laneIdx * 8}..${laneIdx * 8 + 7}</span></span>
        <span class="text-cyan-200/90" title="Little-endian 64-bit lane word XORed into state (byte 0 at LSB)">0x${laneToHex(info.laneWords[laneIdx]!)}</span>
      `;

      const byteStrip = document.createElement('div');
      byteStrip.className = 'grid grid-cols-8 gap-1';
      for (let j = 0; j < 8; j++) {
        const bOffset = laneIdx * 8 + j;
        const byteVal = info.blockBytes[bOffset]!;
        const role = info.byteRoles[bOffset]!;
        const pill = document.createElement('span');
        pill.className = `text-center font-mono text-[9.5px] py-0.5 rounded border leading-none ${rolePillClasses(role)}`;
        pill.textContent = hexByte(byteVal);
        pill.title = `Byte ${bOffset} (lane b${j}, z=${j * 8}..${j * 8 + 7}): 0x${hexByte(byteVal)}${role === 'message' ? printableAsciiHint(byteVal) : ''} — ${roleLabel(role)}`;
        byteStrip.appendChild(pill);
      }

      row.append(topLine, byteStrip);
      row.addEventListener('mouseenter', () => this.store.setHoveredLane({ x, y }));
      row.addEventListener('mouseleave', () => this.store.setHoveredLane(null));
      row.addEventListener('click', () => this.store.setSelectedLane(x, y));

      list.appendChild(row);
      i++;
    }

    section.appendChild(list);

    const footerNote = document.createElement('div');
    footerNote.className = 'text-[10px] text-slate-400 leading-snug pt-0.5 border-t border-slate-800/70';
    footerNote.innerHTML = `
      <span class="text-cyan-300/90 font-medium">Byte order:</span> b0 fills bits <span class="font-mono text-slate-200">z=0..7</span> (LSB), so bytes <span class="font-mono text-slate-200">b0..b7</span> appear reversed in 64-bit lane hex.
      <span class="text-amber-300/90">Lanes #${cfg.rateLanes}–#24 (${cfg.capLanes} cap)</span> are not directly modified here.
    `;
    section.appendChild(footerNote);

    return section;
  }

  private renderSqueezeBlockSection(
    snap: KeccakSnapshot,
    squeezeInfo: SqueezeBlockInfo | null,
    resultA: KeccakResult,
    resultB: KeccakResult | null,
    cfg: VariantConfig,
    isAvalanche: boolean,
    selectedX: number,
    selectedY: number,
    hoveredX: number | null,
    hoveredY: number | null
  ): HTMLElement {
    const section = document.createElement('section');
    section.className = 'glass-inset rounded-xl p-2.5 flex flex-col gap-2';

    // If we are inside a squeeze re-permutation (between squeeze blocks), explain what is happening
    if (!squeezeInfo) {
      const prevSq = resultA.snapshots.find(
        (sn) => sn.type === 'squeeze' && sn.block === snap.block - 1
      );
      const nextSq = resultA.snapshots.find(
        (sn) => sn.type === 'squeeze' && sn.block === snap.block
      );
      const prevEnd = prevSq?.squeezeInfo?.endByte ?? 0;
      const nextTake = nextSq?.squeezeInfo?.extractedBytes ?? 0;

      section.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="text-[10.5px] font-mono font-semibold text-amber-200">
            Re-Permuting Entire 1,600-Bit State
          </span>
          <span class="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-amber-500/18 text-amber-200 border border-amber-400/35">
            Round ${snap.round}/23
          </span>
        </div>
        <p class="text-[11px] text-slate-300 leading-relaxed">
          ${prevEnd} of ${resultA.outBytes} output bytes have been read so far. Because the requested output exceeds the ${cfg.rateBytes}-byte rate,
          <span class="font-mono text-slate-100">Keccak-f[1600]</span> permutes <strong>all 25 lanes</strong> (rate + capacity) before Squeeze Block ${snap.block + 1} reads
          <strong>${nextTake} byte${nextTake === 1 ? '' : 's'}</strong> from the start of the rate.
        </p>
      `;

      if (nextSq) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className =
          'glass-btn px-2.5 py-1.5 rounded-lg text-[10.5px] font-mono text-emerald-200 border-emerald-400/35 cursor-pointer self-start';
        jumpBtn.textContent = `Jump to Squeeze ${snap.block + 1} (read ${nextTake} B) →`;
        jumpBtn.addEventListener('click', () => {
          this.store.setPlaying(false);
          this.store.goToStep(nextSq.index, false);
        });
        section.appendChild(jumpBtn);
      }

      return section;
    }

    const rangeLabel = formatByteRange(squeezeInfo.startByte, squeezeInfo.endByte);
    const lanesTouched = Math.ceil(squeezeInfo.extractedBytes / 8);

    const banner = document.createElement('div');
    banner.className =
      'rounded-lg px-2.5 py-2 bg-cyan-950/35 border border-cyan-400/30 flex flex-col gap-1';
    banner.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-1.5">
        <span class="text-[10.5px] font-mono font-semibold text-cyan-100">
          Squeeze Block ${squeezeInfo.blockIndex + 1}/${resultA.squeezeBlocks} · Read ${squeezeInfo.extractedBytes} B
        </span>
        <span class="text-[9.5px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-500/18 text-emerald-200 border border-emerald-400/35">
          State unchanged
        </span>
      </div>
      <div class="text-[10.5px] text-slate-300 leading-snug">
        Extracts <span class="font-mono text-cyan-200">${rangeLabel}</span> (${squeezeInfo.totalExtractedBytes}/${squeezeInfo.totalOutBytes} B cumulative) from the first ${lanesTouched} rate lane${lanesTouched === 1 ? '' : 's'}.
        Reading leaves all 1,600 state bits untouched — Raw highlights output; Step Delta shows 0 flips.
      </div>
    `;
    section.appendChild(banner);

    // Block-scoped avalanche diff readout when in avalanche mode (never leaks future squeeze blocks)
    if (isAvalanche && resultB) {
      const blockDiff = countByteRangeDiffBits(
        resultA.digestBytes,
        resultB.digestBytes,
        squeezeInfo.startByte,
        squeezeInfo.endByte
      );
      const blockBits = squeezeInfo.extractedBytes * 8;
      const soFarDiff = countByteRangeDiffBits(
        resultA.digestBytes,
        resultB.digestBytes,
        0,
        squeezeInfo.endByte
      );
      const soFarBits = squeezeInfo.endByte * 8;
      const blockPct = blockBits > 0 ? ((blockDiff / blockBits) * 100).toFixed(1) : '0.0';
      const soFarPct = soFarBits > 0 ? ((soFarDiff / soFarBits) * 100).toFixed(1) : '0.0';

      const diffCard = document.createElement('div');
      diffCard.className =
        'rounded-lg px-2.5 py-1.5 bg-rose-950/35 border border-rose-400/30 font-mono text-[10px] text-rose-200 flex flex-wrap items-center justify-between gap-1';
      diffCard.innerHTML = `
        <span>This block: <strong>${blockDiff}/${blockBits}</strong> bits (${blockPct}%)</span>
        <span class="text-rose-300/90">Output so far: <strong>${soFarDiff}/${soFarBits}</strong> (${soFarPct}%)</span>
      `;
      section.appendChild(diffCard);
    }

    // Lane-by-lane extracted bytes list
    const list = document.createElement('div');
    list.className = 'flex flex-col gap-1';

    for (let laneIdx = 0; laneIdx < lanesTouched; laneIdx++) {
      const x = laneIdx % 5;
      const y = Math.floor(laneIdx / 5);
      const isSel = x === selectedX && y === selectedY;
      const isHov = hoveredX === x && hoveredY === y;
      const laneWord = snap.state[laneIdx]!;

      const laneBytesRead = Math.min(8, squeezeInfo.extractedBytes - laneIdx * 8);
      const outStart = squeezeInfo.startByte + laneIdx * 8;
      const outEnd = outStart + laneBytesRead;

      const row = document.createElement('div');
      row.className = `rounded-lg px-2 py-1 border transition cursor-pointer flex flex-col gap-1 ${
        isSel
          ? 'border-cyan-300/75 bg-cyan-950/40 shadow-[0_0_12px_rgba(103,232,249,0.2)]'
          : isHov
            ? 'border-cyan-300/40 bg-slate-900/80'
            : 'border-slate-800/80 bg-slate-950/55 hover:border-cyan-300/35'
      }`;

      const topLine = document.createElement('div');
      topLine.className = 'flex items-center justify-between gap-2 font-mono text-[9.5px]';
      topLine.innerHTML = `
        <span class="text-slate-200 font-semibold">(${x},${y}) <span class="text-cyan-300/90 font-normal">out ${formatByteRange(outStart, outEnd)}</span></span>
        <span class="text-slate-300">0x${laneToHex(laneWord)}</span>
      `;

      const byteStrip = document.createElement('div');
      byteStrip.className = 'grid grid-cols-8 gap-1';
      for (let j = 0; j < 8; j++) {
        const byteVal = Number((laneWord >> BigInt(j * 8)) & 0xffn);
        const extracted = laneIdx * 8 + j < squeezeInfo.extractedBytes;
        const pill = document.createElement('span');
        pill.className = extracted
          ? 'text-center font-mono text-[9.5px] py-0.5 rounded border leading-none bg-cyan-300/24 text-cyan-50 border-cyan-300/55 shadow-[0_0_8px_rgba(103,232,249,0.16)]'
          : 'text-center font-mono text-[9.5px] py-0.5 rounded border leading-none bg-slate-900/70 text-slate-600 border-slate-800/60';
        pill.textContent = hexByte(byteVal);
        pill.title = extracted
          ? `Output byte ${squeezeInfo.startByte + laneIdx * 8 + j} (lane b${j}, z=${j * 8}..${j * 8 + 7}): 0x${hexByte(byteVal)}`
          : `Lane b${j} (z=${j * 8}..${j * 8 + 7}): not extracted in this squeeze block`;
        byteStrip.appendChild(pill);
      }

      row.append(topLine, byteStrip);
      row.addEventListener('mouseenter', () => this.store.setHoveredLane({ x, y }));
      row.addEventListener('mouseleave', () => this.store.setHoveredLane(null));
      row.addEventListener('click', () => this.store.setSelectedLane(x, y));
      list.appendChild(row);
    }

    section.appendChild(list);
    return section;
  }

  private renderWalkthroughStrip(): HTMLElement {
    const wrap = document.createElement('section');
    wrap.className = 'glass-inset rounded-xl p-2 flex flex-col gap-1.5';

    const title = document.createElement('div');
    title.className = 'text-[9.5px] font-mono uppercase tracking-wider text-slate-400';
    title.textContent = 'Guided Sponge Walkthroughs';
    wrap.appendChild(title);

    const row = document.createElement('div');
    row.className = 'grid grid-cols-1 sm:grid-cols-2 gap-1.5';

    const btnAbc = document.createElement('button');
    btnAbc.type = 'button';
    btnAbc.className =
      'glass-btn px-2 py-1.5 rounded-lg text-left cursor-pointer flex flex-col gap-0.5';
    btnAbc.innerHTML = `
      <span class="font-mono text-[10px] font-semibold text-cyan-200">SHA3-256 · "abc"</span>
      <span class="text-[9.5px] text-slate-400">61 62 63 06 … 80 &amp; LE lane (0,0)</span>
    `;
    btnAbc.addEventListener('click', () => {
      this.store.loadWalkthrough({
        message: 'abc',
        encoding: 'utf8',
        variant: 'SHA3-256',
        mode: 'raw',
        step: 'absorb0',
        selectedLane: { x: 0, y: 0 },
        inspectorTab: 'sponge',
      });
    });

    const btnShake = document.createElement('button');
    btnShake.type = 'button';
    btnShake.className =
      'glass-btn px-2 py-1.5 rounded-lg text-left cursor-pointer flex flex-col gap-0.5';
    btnShake.innerHTML = `
      <span class="font-mono text-[10px] font-semibold text-amber-200">SHAKE128 · 169 B</span>
      <span class="text-[9.5px] text-slate-400">Read 168 B → permute → read 1 B</span>
    `;
    btnShake.addEventListener('click', () => {
      this.store.loadWalkthrough({
        message: 'abc',
        encoding: 'utf8',
        variant: 'SHAKE128',
        xofOutBytes: 169,
        mode: 'raw',
        step: 'squeeze0',
        selectedLane: { x: 0, y: 0 },
        inspectorTab: 'sponge',
      });
    });

    row.append(btnAbc, btnShake);
    wrap.appendChild(row);
    return wrap;
  }

  private syncSpongePanel(
    resultA: KeccakResult | null,
    resultB: KeccakResult | null,
    snap: KeccakSnapshot | null,
    cfg: VariantConfig
  ): void {
    const s = this.store.getState();

    if (!resultA || !snap) {
      const key = `invalid:${s.inputError ?? ''}`;
      if (this.lastSpongeRenderKey === key) return;
      this.lastSpongeRenderKey = key;

      this.spongeContent.innerHTML = `
        <div class="rounded-xl p-3 bg-rose-950/30 border border-rose-400/30 text-xs text-rose-200 space-y-1">
          <div class="font-mono font-semibold text-[11px]">No Sponge Trace Available</div>
          <p class="text-[11px] text-slate-300 leading-relaxed">
            ${s.inputError ?? 'Invalid hex input'}. Fix the hex string above (or clear it for the valid empty message) to inspect padded blocks and squeezing.
          </p>
        </div>
      `;
      this.spongeContent.appendChild(this.renderWalkthroughStrip());
      return;
    }

    const hov = s.hoveredLane;
    const renderKey = [
      s.variant,
      s.currentStep,
      s.mode,
      s.selectedLane.x,
      s.selectedLane.y,
      hov ? `${hov.x},${hov.y}` : '-',
      this.expandZeroPadLanes ? '1' : '0',
      resultA.digest.slice(0, 12),
    ].join('|');

    if (renderKey === this.lastSpongeRenderKey) return;
    this.lastSpongeRenderKey = renderKey;

    this.spongeContent.innerHTML = '';
    this.spongeContent.appendChild(this.renderSpongePipeline(resultA, snap));

    if (snap.phase === 'squeeze') {
      this.spongeContent.appendChild(
        this.renderSqueezeBlockSection(
          snap,
          snap.squeezeInfo ?? null,
          resultA,
          resultB,
          cfg,
          s.mode === 'avalanche',
          s.selectedLane.x,
          s.selectedLane.y,
          hov?.x ?? null,
          hov?.y ?? null
        )
      );
    } else {
      // On Init, Absorb, or Absorb permutation: show the active Absorb Block's composition
      const activeAbsorbBlock = snap.type === 'init' ? 0 : snap.block;
      const absSnap = resultA.snapshots.find(
        (sn) => sn.type === 'absorb' && sn.block === activeAbsorbBlock
      );
      if (absSnap?.absorbInfo) {
        this.spongeContent.appendChild(
          this.renderAbsorbBlockSection(
            absSnap.absorbInfo,
            cfg,
            s.selectedLane.x,
            s.selectedLane.y,
            hov?.x ?? null,
            hov?.y ?? null
          )
        );
      }
    }

    this.spongeContent.appendChild(this.renderWalkthroughStrip());
  }

  private syncDetailByteOrder(
    snap: KeccakSnapshot | null,
    idx: number,
    isRate: boolean,
    mode: 'raw' | 'avalanche' | 'delta'
  ): void {
    if (!snap || mode !== 'raw' || !isRate) {
      this.detailByteOrderWrap.classList.add('hidden');
      return;
    }

    if (snap.type === 'absorb' && snap.absorbInfo) {
      const info = snap.absorbInfo;
      this.detailByteOrderCaption.innerHTML = `
        <span>LE Bytes in Lane (MSB b7 → LSB b0)</span>
        <span class="text-cyan-300/80">b0 = z 0..7</span>
      `;
      this.detailByteOrderRow.innerHTML = '';
      // Display MSB (b7) down to LSB (b0) so digits line up visually with 64-bit hex right below
      for (let j = 7; j >= 0; j--) {
        const bOffset = idx * 8 + j;
        const val = info.blockBytes[bOffset]!;
        const role = info.byteRoles[bOffset]!;
        const pill = document.createElement('span');
        pill.className = `text-center font-mono text-[9.5px] py-0.5 rounded border leading-none ${rolePillClasses(role)}`;
        pill.textContent = hexByte(val);
        pill.title = `b${j} (block byte ${bOffset}, z=${j * 8}..${j * 8 + 7}): 0x${hexByte(val)}${role === 'message' ? printableAsciiHint(val) : ''} — ${roleLabel(role)}`;
        this.detailByteOrderRow.appendChild(pill);
      }
      this.detailByteOrderWrap.classList.remove('hidden');
      return;
    }

    if (snap.type === 'squeeze' && snap.squeezeInfo) {
      const sq = snap.squeezeInfo;
      if (idx * 8 < sq.extractedBytes) {
        const laneVal = snap.state[idx]!;
        this.detailByteOrderCaption.innerHTML = `
          <span>Extracted LE Bytes (MSB b7 → LSB b0)</span>
          <span class="text-emerald-300/90">State unchanged</span>
        `;
        this.detailByteOrderRow.innerHTML = '';
        for (let j = 7; j >= 0; j--) {
          const byteVal = Number((laneVal >> BigInt(j * 8)) & 0xffn);
          const extracted = idx * 8 + j < sq.extractedBytes;
          const pill = document.createElement('span');
          pill.className = extracted
            ? 'text-center font-mono text-[9.5px] py-0.5 rounded border leading-none bg-cyan-300/24 text-cyan-50 border-cyan-300/55'
            : 'text-center font-mono text-[9.5px] py-0.5 rounded border leading-none bg-slate-900/70 text-slate-600 border-slate-800/60';
          pill.textContent = hexByte(byteVal);
          pill.title = extracted
            ? `b${j} → Output byte ${sq.startByte + idx * 8 + j} (0x${hexByte(byteVal)})`
            : `b${j}: not read in this squeeze block`;
          this.detailByteOrderRow.appendChild(pill);
        }
        this.detailByteOrderWrap.classList.remove('hidden');
        return;
      }
    }

    this.detailByteOrderWrap.classList.add('hidden');
  }

  private sync(): void {
    const s = this.store.getState();
    this.root.classList.toggle('inspector-collapsed', !s.inspectorOpen);

    // Sync tab buttons & panels
    this.tabBtns.forEach((btn) => {
      const active = btn.dataset.tab === s.inspectorTab;
      btn.setAttribute('aria-selected', String(active));
      btn.className = active
        ? 'insp-tab px-2 py-1 text-[10.5px] font-semibold tracking-wide rounded-md transition cursor-pointer bg-cyan-500/22 text-cyan-200 border border-cyan-400/40'
        : 'insp-tab px-2 py-1 text-[10.5px] font-semibold tracking-wide rounded-md transition cursor-pointer text-slate-400 hover:text-slate-100 border border-transparent';
    });

    const showSponge = s.inspectorTab === 'sponge';
    this.lanesPanel.classList.toggle('hidden', showSponge);
    this.lanesPanel.classList.toggle('flex', !showSponge);
    this.spongePanel.classList.toggle('hidden', !showSponge);
    this.spongePanel.classList.toggle('flex', showSponge);

    const cfg = VARIANTS[s.variant];
    const snap = this.store.getCurrentSnapshot();
    const hasResult = s.resultA !== null && snap !== null;

    this.rcSummaryBadge.innerHTML = `
      <span class="px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-400/25">${cfg.rateLanes} Rate</span>
      <span class="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-400/25">${cfg.capLanes} Cap</span>
    `;

    // Sync Sponge tab when active
    if (showSponge) {
      this.syncSpongePanel(s.resultA, s.resultB, snap, cfg);
    }

    // Sync 5x5 lane grid
    this.laneGrid.classList.toggle('opacity-40', !hasResult);
    this.laneGrid.classList.toggle('pointer-events-none', !hasResult);

    const dispState = this.store.getDisplayState(s.currentStep);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < 5; x++) {
        const idx = x + 5 * y;
        const isRate = idx < cfg.rateLanes;
        const val = dispState[idx]!;
        const isSqueezedLane =
          hasResult &&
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

        this.laneHexEls[idx]!.textContent = hasResult ? laneToHex(val) : '────────────────';

        // Draw crisp 8x8 bit matrix (z = 0..63, LSB top-left -> MSB bottom-right)
        const ctx = this.laneCanvases[idx]!.getContext('2d')!;
        ctx.fillStyle = '#040811';
        ctx.fillRect(0, 0, 64, 64);

        if (!hasResult) continue;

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

    if (!hasResult) {
      this.detailByteOrderWrap.classList.add('hidden');
      this.detailHex.textContent = '—';
      this.detailBin.textContent = '—';
      this.detailOpText.textContent =
        'No trace available while hex input is invalid. Enter valid even-length hex (or clear to empty).';
      return;
    }

    this.syncDetailByteOrder(snap, idx, isRate, s.mode);

    this.detailHex.textContent = laneToHex(val);
    const binStr = val.toString(2).padStart(64, '0');
    this.detailBin.textContent = binStr.match(/.{1,8}/g)!.join(' ');

    // Contextual operation description for selected lane
    let opDesc = snap.desc;
    if (snap.type === 'absorb') {
      opDesc = isRate
        ? `XORed with 8 padded bytes from Block ${snap.block + 1} (little-endian: byte ${idx * 8} sits at LSB z=0..7).`
        : `Capacity lane — not directly modified during absorption; participates in every permutation.`;
    } else if (snap.type === 'theta') {
      opDesc = `XORed with column-parity mask D[${x}] = C[${(x + 4) % 5}] ⊕ ROTL(C[${(x + 1) % 5}], 1).`;
    } else if (snap.type === 'rho') {
      opDesc = `Bitwise left rotation by lane-specific offset ${RHO_OFFSETS[idx]} along the Z-axis.`;
    } else if (snap.type === 'pi') {
      const srcX = (x + 3 * y) % 5;
      const srcY = x;
      opDesc = `Lane rearranged from source (${srcX}, ${srcY}) by the π lane-position permutation.`;
    } else if (snap.type === 'chi') {
      opDesc = `Row ${y} nonlinear bitwise mix: A[${x},${y}] ⊕ (¬A[${(x + 1) % 5},${y}] ∧ A[${(x + 2) % 5},${y}]).`;
    } else if (snap.type === 'iota') {
      const rc = RC[snap.round]!;
      opDesc =
        x === 0 && y === 0
          ? `XORed with round-specific constant RC[${snap.round}] = 0x${laneToHex(rc)} to break round symmetry.`
          : `Unchanged in ι (only lane (0, 0) receives the round-specific constant).`;
    } else if (snap.type === 'squeeze') {
      const sq = snap.squeezeInfo;
      const extracted = sq?.extractedBytes ?? snap.extractedBytes ?? 0;
      const startByte = sq?.startByte ?? 0;
      const laneStartByte = idx * 8;
      if (isRate && laneStartByte < extracted) {
        const bytesTaken = Math.min(8, extracted - laneStartByte);
        const absStart = startByte + laneStartByte;
        const absEnd = absStart + bytesTaken;
        opDesc = `Read ${bytesTaken} output byte${bytesTaken > 1 ? 's' : ''} (${formatByteRange(absStart, absEnd)}) — state unchanged.`;
      } else if (isRate) {
        opDesc = `Rate lane not read in this ${extracted}-byte squeeze block — state unchanged.`;
      } else {
        opDesc = `Capacity lane — not directly read during squeezing; participates in every permutation.`;
      }
    }
    this.detailOpText.textContent = opDesc;
  }
}
