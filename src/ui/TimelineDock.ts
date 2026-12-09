import { VARIANTS } from '../crypto/constants';
import { popcount64 } from '../crypto/keccak';
import type { KeccakSnapshot } from '../crypto/types';
import type { AppStore } from '../state/store';

interface TimelineTick {
  readonly index: number;
  readonly label: string;
  readonly accent?: 'cyan' | 'amber' | 'neutral';
}

export class TimelineDock {
  private readonly root: HTMLElement;
  private readonly store: AppStore;

  private hudPhaseBlock!: HTMLElement;
  private hudRound!: HTMLElement;
  private hudStepName!: HTMLElement;
  private statTotal!: HTMLElement;
  private statRate!: HTMLElement;
  private statCap!: HTMLElement;
  private statDiffWrap!: HTMLElement;
  private statDiff!: HTMLElement;
  private statDiffPct!: HTMLElement;

  private btnReset!: HTMLButtonElement;
  private btnPrevBlock!: HTMLButtonElement;
  private btnStepBack!: HTMLButtonElement;
  private btnPlayPause!: HTMLButtonElement;
  private btnStepFwd!: HTMLButtonElement;
  private btnNextBlock!: HTMLButtonElement;

  private iconPlay!: SVGElement;
  private iconPause!: SVGElement;
  private playPauseLabel!: HTMLElement;
  private speedBtns!: NodeListOf<HTMLButtonElement>;
  private timelineSlider!: HTMLInputElement;
  private timelineTicks!: HTMLElement;
  private stepCounter!: HTMLElement;
  private stepTotal!: HTMLElement;

  private lastSnapshotCount = -1;

  constructor(root: HTMLElement, store: AppStore) {
    this.root = root;
    this.store = store;

    this.render();
    this.bindEvents();
    this.sync(true);

    this.store.subscribe((topics) => {
      if (topics.has('crypto')) {
        this.sync(true);
      } else if (topics.has('step') || topics.has('view') || topics.has('playback')) {
        this.sync(false);
      }
    });
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="glass-panel rounded-2xl px-4 py-2.5 flex flex-col gap-2">
        <!-- Row 1: Step Telemetry & Live Bit Stats -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="flex items-center gap-2 min-w-0 flex-1">
            <span id="hudPhaseBlock" class="shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-slate-900/75 border border-cyan-300/18 text-slate-200"></span>
            <span id="hudRound" class="shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/30 text-cyan-200"></span>
            <span id="hudStepName" class="shrink-0 font-semibold text-slate-100"></span>
          </div>

          <div class="flex items-center gap-3 font-mono text-[11px] shrink-0">
            <span class="text-slate-300">Active <strong id="statTotal" class="text-white">0</strong><span class="text-slate-500">/1600</span></span>
            <span class="text-cyan-300">R <strong id="statRate">0</strong></span>
            <span class="text-amber-300">C <strong id="statCap">0</strong></span>
            <span id="statDiffWrap" title="State Hamming distance: count and percentage of the 1,600 internal state bits differing between Message A and 1-bit-flipped Message B (A ⊕ B)." class="hidden text-rose-300 bg-rose-500/15 border border-rose-400/30 px-2 py-0.5 rounded-md cursor-help">
              Hamming <strong id="statDiff">0</strong> (<span id="statDiffPct">0.0%</span>)
            </span>
          </div>
        </div>

        <!-- Row 2: Transport + Speed + Dynamic Scrubber -->
        <div class="flex flex-wrap lg:flex-nowrap items-center gap-x-3 gap-y-2">
          <div class="flex items-center gap-1 shrink-0">
            <button id="btnReset" title="Reset to Init (Home)" aria-label="Reset to Init" class="glass-btn p-1.5 rounded-xl cursor-pointer">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0019 16V8a1 1 0 00-1.6-.8l-5.333 4zM4.066 11.2a1 1 0 000 1.6l5.334 4A1 1 0 0011 16V8a1 1 0 00-1.6-.8l-5.334 4z" />
              </svg>
            </button>
            <button
              id="btnPrevBlock"
              title="Previous Sponge Block ([ or Shift+←)"
              aria-label="Previous Sponge Block"
              class="glass-btn px-2 py-1.5 rounded-xl text-[10.5px] font-mono flex items-center gap-0.5 cursor-pointer text-cyan-200/90"
            >
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 6v12M18 6l-7 6 7 6" />
              </svg>
              <span>Blk</span>
            </button>
            <button id="btnStepBack" title="Step Back (←)" aria-label="Step Back" class="glass-btn p-1.5 rounded-xl cursor-pointer">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              id="btnPlayPause"
              title="Play / Pause (Space)"
              class="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700/60 disabled:opacity-55 disabled:cursor-not-allowed disabled:shadow-none text-slate-950 font-semibold text-xs flex items-center gap-1.5 shadow-[0_0_20px_rgba(34,227,255,0.38)] transition cursor-pointer"
            >
              <svg id="iconPlay" class="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
              <svg id="iconPause" class="w-3.5 h-3.5 hidden" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>
              <span id="playPauseLabel">Play</span>
            </button>
            <button id="btnStepFwd" title="Step Forward (→)" aria-label="Step Forward" class="glass-btn p-1.5 rounded-xl cursor-pointer">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
            <button
              id="btnNextBlock"
              title="Next Sponge Block (] or Shift+→)"
              aria-label="Next Sponge Block"
              class="glass-btn px-2 py-1.5 rounded-xl text-[10.5px] font-mono flex items-center gap-0.5 cursor-pointer text-cyan-200/90"
            >
              <span>Blk</span>
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.1" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M18 6v12M6 6l7 6-7 6" />
              </svg>
            </button>
          </div>

          <!-- Speed Selector -->
          <div class="flex items-center glass-inset rounded-xl p-0.5 shrink-0" role="group" aria-label="Playback speed">
            <button data-speed="0.5" class="speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer">0.5x</button>
            <button data-speed="1" class="speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer">1x</button>
            <button data-speed="2" class="speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer">2x</button>
            <button data-speed="4" class="speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer">4x</button>
          </div>

          <!-- Dynamic Multi-Block / Multi-Squeeze Scrubber + Step Counter -->
          <div class="flex items-center gap-3 flex-1 min-w-[260px]">
            <div class="flex-1 flex flex-col gap-1 min-w-0">
              <input id="timelineSlider" type="range" min="0" max="122" value="0" class="timeline-slider w-full" aria-label="Algorithm timeline" />
              <div id="timelineTicks" class="relative h-3.5 text-[9px] font-mono text-slate-400"></div>
            </div>

            <!-- Step Counter -->
            <div class="font-mono text-[11px] text-slate-400 shrink-0 w-16 text-right">
              <span id="stepCounter" class="text-cyan-200 font-semibold">0</span>/<span id="stepTotal">122</span>
            </div>
          </div>
        </div>
      </div>
    `;

    this.hudPhaseBlock = this.root.querySelector('#hudPhaseBlock')!;
    this.hudRound = this.root.querySelector('#hudRound')!;
    this.hudStepName = this.root.querySelector('#hudStepName')!;
    this.statTotal = this.root.querySelector('#statTotal')!;
    this.statRate = this.root.querySelector('#statRate')!;
    this.statCap = this.root.querySelector('#statCap')!;
    this.statDiffWrap = this.root.querySelector('#statDiffWrap')!;
    this.statDiff = this.root.querySelector('#statDiff')!;
    this.statDiffPct = this.root.querySelector('#statDiffPct')!;

    this.btnReset = this.root.querySelector('#btnReset')!;
    this.btnPrevBlock = this.root.querySelector('#btnPrevBlock')!;
    this.btnStepBack = this.root.querySelector('#btnStepBack')!;
    this.btnPlayPause = this.root.querySelector('#btnPlayPause')!;
    this.btnStepFwd = this.root.querySelector('#btnStepFwd')!;
    this.btnNextBlock = this.root.querySelector('#btnNextBlock')!;

    this.iconPlay = this.root.querySelector('#iconPlay')!;
    this.iconPause = this.root.querySelector('#iconPause')!;
    this.playPauseLabel = this.root.querySelector('#playPauseLabel')!;
    this.speedBtns = this.root.querySelectorAll('.speed-btn');
    this.timelineSlider = this.root.querySelector('#timelineSlider')!;
    this.timelineTicks = this.root.querySelector('#timelineTicks')!;
    this.stepCounter = this.root.querySelector('#stepCounter')!;
    this.stepTotal = this.root.querySelector('#stepTotal')!;
  }

  private bindEvents(): void {
    this.btnPlayPause.addEventListener('click', () => {
      this.store.togglePlay();
    });
    this.btnStepFwd.addEventListener('click', () => {
      this.store.goToStep(this.store.getState().currentStep + 1, true);
    });
    this.btnStepBack.addEventListener('click', () => {
      this.store.goToStep(this.store.getState().currentStep - 1, true);
    });
    this.btnPrevBlock.addEventListener('click', () => {
      this.store.goToPrevBlock();
    });
    this.btnNextBlock.addEventListener('click', () => {
      this.store.goToNextBlock();
    });
    this.btnReset.addEventListener('click', () => {
      this.store.setPlaying(false);
      this.store.goToStep(0, false);
    });

    this.speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setSpeed(parseFloat(btn.dataset.speed ?? '1'));
      });
    });

    this.timelineSlider.addEventListener('input', () => {
      this.store.goToStep(parseInt(this.timelineSlider.value, 10), false);
    });
  }

  private buildTimelineTicks(snapshots: readonly KeccakSnapshot[], absorbBlocks: number, squeezeBlocks: number): void {
    const maxStep = Math.max(1, snapshots.length - 1);
    const rawTicks: TimelineTick[] = [];

    if (absorbBlocks === 1 && squeezeBlocks === 1) {
      // Single-block layout spaced cleanly without colliding with Init or Squeeze labels
      rawTicks.push({ index: 0, label: 'Init', accent: 'neutral' });
      const rounds = [4, 8, 12, 16, 20];
      for (const r of rounds) {
        const idx = 2 + r * 5;
        if (idx < maxStep) rawTicks.push({ index: idx, label: `R${r}` });
      }
      rawTicks.push({ index: maxStep, label: 'Squeeze', accent: 'amber' });
    } else {
      // Multi-block / Multi-squeeze milestones with collision avoidance
      rawTicks.push({ index: 0, label: 'Init', accent: 'neutral' });
      for (const snap of snapshots) {
        if (snap.type === 'absorb' && snap.block > 0) {
          rawTicks.push({ index: snap.index, label: `Abs B${snap.block + 1}`, accent: 'cyan' });
        } else if (snap.type === 'squeeze') {
          rawTicks.push({
            index: snap.index,
            label: squeezeBlocks > 1 ? `Sq ${snap.block + 1}` : 'Squeeze',
            accent: 'amber',
          });
        }
      }
    }

    // Filter out any intermediate tick too close to neighbors or endpoints while keeping first & last
    const ticks: TimelineTick[] = [];
    for (let i = 0; i < rawTicks.length; i++) {
      const tick = rawTicks[i]!;
      const pct = (tick.index / maxStep) * 100;
      const isEndpoint = i === 0 || i === rawTicks.length - 1;
      if (isEndpoint) {
        ticks.push(tick);
        continue;
      }
      const prevPct = ticks.length > 0 ? (ticks[ticks.length - 1]!.index / maxStep) * 100 : -100;
      if (pct - prevPct >= 8.5 && 100 - pct >= 12.5) {
        ticks.push(tick);
      }
    }

    this.timelineTicks.innerHTML = '';
    for (const tick of ticks) {
      const pct = (tick.index / maxStep) * 100;
      const btn = document.createElement('button');
      btn.type = 'button';
      const colorClass =
        tick.accent === 'cyan'
          ? 'text-cyan-300/90 hover:text-cyan-200'
          : tick.accent === 'amber'
            ? 'text-amber-300/90 hover:text-amber-200'
            : 'text-slate-400 hover:text-slate-200';
      const alignClass =
        pct <= 2 ? 'translate-x-0' : pct >= 98 ? '-translate-x-full' : '-translate-x-1/2';

      btn.className = `absolute top-0 ${alignClass} ${colorClass} cursor-pointer transition whitespace-nowrap`;
      btn.style.left = `${pct}%`;
      btn.textContent = tick.label;
      btn.title = `Jump to ${tick.label} (step ${tick.index})`;
      btn.addEventListener('click', () => this.store.goToStep(tick.index, false));
      this.timelineTicks.appendChild(btn);
    }
  }

  private sync(rebuildTicks: boolean): void {
    const s = this.store.getState();
    const cfg = VARIANTS[s.variant];

    // Play/Pause & Speed always sync cleanly
    this.iconPlay.classList.toggle('hidden', s.isPlaying);
    this.iconPause.classList.toggle('hidden', !s.isPlaying);
    this.playPauseLabel.textContent = s.isPlaying ? 'Pause' : 'Play';

    this.speedBtns.forEach((btn) => {
      const active = parseFloat(btn.dataset.speed ?? '1') === s.speed;
      btn.className = active
        ? 'speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
        : 'speed-btn px-2 py-1 text-[10px] font-mono rounded-lg transition cursor-pointer text-slate-400 hover:text-slate-100 border border-transparent';
    });

    if (!s.resultA) {
      this.lastSnapshotCount = -1;
      this.timelineTicks.innerHTML = '';
      this.timelineSlider.max = '0';
      this.timelineSlider.value = '0';
      this.timelineSlider.disabled = true;
      this.btnReset.disabled = true;
      this.btnPrevBlock.disabled = true;
      this.btnStepBack.disabled = true;
      this.btnPlayPause.disabled = true;
      this.btnStepFwd.disabled = true;
      this.btnNextBlock.disabled = true;

      this.stepCounter.textContent = '—';
      this.stepTotal.textContent = '—';
      this.hudPhaseBlock.textContent = 'Invalid Hex';
      this.hudPhaseBlock.className =
        'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/35 text-rose-200';
      this.hudRound.textContent = 'No Result';
      this.hudRound.className =
        'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-slate-900/75 border border-slate-600/40 text-slate-400';
      this.hudStepName.textContent = 'Trace withheld until hex input is valid';
      this.statTotal.textContent = '—';
      this.statRate.textContent = '—';
      this.statCap.textContent = '—';
      this.statDiffWrap.classList.add('hidden');
      return;
    }

    const snaps = s.resultA.snapshots;
    const snap = snaps[s.currentStep];
    if (!snap) return;

    const maxStep = snaps.length - 1;
    const blockTargets = this.store.getBlockStepTargets();

    this.timelineSlider.disabled = false;
    this.timelineSlider.max = String(maxStep);
    this.timelineSlider.value = String(s.currentStep);
    this.stepCounter.textContent = String(s.currentStep);
    this.stepTotal.textContent = String(maxStep);

    this.btnReset.disabled = s.currentStep === 0;
    this.btnStepBack.disabled = s.currentStep <= 0;
    this.btnPlayPause.disabled = false;
    this.btnStepFwd.disabled = s.currentStep >= maxStep;
    this.btnPrevBlock.disabled = blockTargets.prev === null;
    this.btnNextBlock.disabled = blockTargets.next === null;

    if (blockTargets.prev !== null) {
      const targetSnap = snaps[blockTargets.prev]!;
      this.btnPrevBlock.title = `Previous Sponge Block: ${targetSnap.title} ([ or Shift+←)`;
    } else {
      this.btnPrevBlock.title = 'At initial state';
    }
    if (blockTargets.next !== null) {
      const targetSnap = snaps[blockTargets.next]!;
      this.btnNextBlock.title = `Next Sponge Block: ${targetSnap.title} (] or Shift+→)`;
    } else {
      this.btnNextBlock.title = 'At final squeeze block';
    }

    if (rebuildTicks || snaps.length !== this.lastSnapshotCount) {
      this.lastSnapshotCount = snaps.length;
      this.buildTimelineTicks(snaps, s.resultA.absorbBlocks, s.resultA.squeezeBlocks);
    }

    // Phase & Block pill
    this.hudPhaseBlock.className =
      'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-slate-900/75 border border-cyan-300/18 text-slate-200';
    if (snap.phase === 'init') {
      this.hudPhaseBlock.textContent = 'Init';
    } else if (snap.phase === 'absorb') {
      this.hudPhaseBlock.textContent =
        s.resultA.absorbBlocks > 1
          ? `Absorb B${snap.block + 1}/${s.resultA.absorbBlocks}`
          : 'Absorb B1';
    } else {
      this.hudPhaseBlock.textContent =
        s.resultA.squeezeBlocks > 1
          ? `Squeeze B${snap.block + 1}/${s.resultA.squeezeBlocks}`
          : 'Squeeze';
    }

    // Round pill (never shows "Round 23/23" on Squeeze!)
    if (snap.round >= 0) {
      this.hudRound.textContent = `Round ${snap.round}/23`;
      this.hudRound.className =
        'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/30 text-cyan-200';
    } else if (snap.type === 'squeeze') {
      this.hudRound.textContent = 'Read · State Unchanged';
      this.hudRound.className =
        'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-amber-500/18 border border-amber-400/35 text-amber-200';
    } else {
      this.hudRound.textContent = snap.step;
      this.hudRound.className =
        'shrink-0 font-mono text-[10.5px] px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/30 text-cyan-200';
    }

    this.hudStepName.textContent = snap.title;

    // Bit statistics
    const dispState = this.store.getDisplayState(s.currentStep);
    let totalActive = 0;
    let rateActive = 0;
    let capActive = 0;
    for (let i = 0; i < 25; i++) {
      const count = popcount64(dispState[i]!);
      totalActive += count;
      if (i < cfg.rateLanes) rateActive += count;
      else capActive += count;
    }

    this.statTotal.textContent = String(totalActive);
    this.statRate.textContent = String(rateActive);
    this.statCap.textContent = String(capActive);

    if (s.mode === 'avalanche') {
      this.statDiffWrap.classList.remove('hidden');
      this.statDiff.textContent = String(totalActive);
      this.statDiffPct.textContent = `${((totalActive / 1600) * 100).toFixed(1)}%`;
    } else {
      this.statDiffWrap.classList.add('hidden');
    }
  }
}
