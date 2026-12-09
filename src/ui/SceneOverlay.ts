import type { CameraPreset, VoxelHitInfo } from '../scene/VoxelPrismScene';
import type { AppStore } from '../state/store';

export class SceneOverlay {
  private readonly root: HTMLElement;
  private readonly store: AppStore;
  private readonly onCameraPreset: (preset: CameraPreset) => void;

  private zeroBitsState!: HTMLElement;
  private zSliceToggle!: HTMLInputElement;
  private zSliceSlider!: HTMLInputElement;
  private zSliceVal!: HTMLElement;
  private postFxBtn!: HTMLButtonElement;
  private voxelTooltip!: HTMLElement;
  private legendSqueeze!: HTMLElement;
  private legendDiff!: HTMLElement;
  private legendDelta!: HTMLElement;

  constructor(
    root: HTMLElement,
    store: AppStore,
    onCameraPreset: (preset: CameraPreset) => void
  ) {
    this.root = root;
    this.store = store;
    this.onCameraPreset = onCameraPreset;

    this.render();
    this.bindEvents();
    this.sync();

    this.store.subscribe((topics) => {
      if (topics.has('view') || topics.has('step') || topics.has('crypto')) {
        this.sync();
      }
    });
  }

  private render(): void {
    this.root.innerHTML = `
      <!-- Top-Left Camera & Render Controls -->
      <div class="pointer-events-auto absolute top-3 left-3 flex flex-wrap items-center gap-2 max-w-[calc(100%-24px)]">
        <div class="glass-pill rounded-xl p-1 flex items-center gap-0.5" role="group" aria-label="Camera presets">
          <button data-cam="iso" class="cam-btn px-2 py-1 text-[10.5px] font-mono rounded-lg text-slate-200 hover:bg-cyan-400/15 hover:text-cyan-200 transition cursor-pointer">Iso</button>
          <button data-cam="xy" class="cam-btn px-2 py-1 text-[10.5px] font-mono rounded-lg text-slate-200 hover:bg-cyan-400/15 hover:text-cyan-200 transition cursor-pointer">XY Front</button>
          <button data-cam="xz" class="cam-btn px-2 py-1 text-[10.5px] font-mono rounded-lg text-slate-200 hover:bg-cyan-400/15 hover:text-cyan-200 transition cursor-pointer">XZ Top</button>
          <button data-cam="yz" class="cam-btn px-2 py-1 text-[10.5px] font-mono rounded-lg text-slate-200 hover:bg-cyan-400/15 hover:text-cyan-200 transition cursor-pointer">YZ Side</button>
          <button data-cam="reset" class="cam-btn px-2 py-1 text-[10.5px] font-mono rounded-lg text-cyan-300 hover:bg-cyan-400/15 transition cursor-pointer">Reset</button>
        </div>

        <button
          id="toggleZeroBitsBtn"
          class="glass-pill rounded-xl px-2.5 py-1.5 text-[10.5px] font-mono text-slate-300 hover:text-white hover:border-cyan-400/40 transition cursor-pointer"
        >
          Zero Bits: <span id="zeroBitsState" class="text-cyan-300">Dim</span>
        </button>

        <div class="glass-pill rounded-xl px-2.5 py-1 flex items-center gap-2">
          <label class="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-300 cursor-pointer">
            <input id="zSliceToggle" type="checkbox" class="accent-cyan-400 rounded cursor-pointer" />
            Z-Slice
          </label>
          <input
            id="zSliceSlider"
            type="range"
            min="0"
            max="63"
            value="0"
            disabled
            class="w-20 accent-cyan-400 disabled:opacity-30 cursor-pointer"
          />
          <span id="zSliceVal" class="text-[10.5px] font-mono text-cyan-300 w-5 text-right">0</span>
        </div>

        <button
          id="postFxBtn"
          title="Toggle Subtle Bloom & Chromatic Aberration"
          class="glass-pill rounded-xl px-2.5 py-1.5 text-[10.5px] font-mono transition cursor-pointer flex items-center gap-1.5"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#22e3ff]"></span>
          <span>Bloom + CA</span>
        </button>
      </div>

      <!-- Top-Right Hover Voxel Tooltip -->
      <div
        id="voxelTooltip"
        class="hidden pointer-events-none absolute top-3 right-3 glass-pill rounded-xl px-3 py-1.5 text-[11px] font-mono text-slate-200 border border-cyan-400/40"
      ></div>

      <!-- Bottom Legend & Subtle Shortcuts Bar -->
      <div class="pointer-events-none absolute bottom-3 inset-x-3 flex flex-wrap items-end justify-between gap-2">
        <div class="pointer-events-auto glass-pill rounded-xl px-3 py-1.5 flex flex-wrap items-center gap-3 text-[10.5px] font-mono">
          <div class="flex items-center gap-1.5 cursor-help" title="Rate (r): portion of the 1,600-bit internal state directly accessed during sponge Absorption and Squeezing.">
            <span class="w-2.5 h-2.5 rounded-sm bg-cyan-400 shadow-[0_0_8px_#22e3ff]"></span>
            <span class="text-slate-200">Rate (r)</span>
          </div>
          <div class="flex items-center gap-1.5 cursor-help" title="Capacity (c): portion of the 1,600-bit internal state not directly accessed by input/output; participates in every permutation.">
            <span class="w-2.5 h-2.5 rounded-sm bg-amber-400 shadow-[0_0_8px_#ffaa22]"></span>
            <span class="text-slate-200">Capacity (c)</span>
          </div>
          <div id="legendSqueeze" class="hidden items-center gap-1.5 cursor-help" title="Rate bits read out during the current Squeezing block.">
            <span class="w-2.5 h-2.5 rounded-sm bg-cyan-100 shadow-[0_0_10px_#a5f3fc]"></span>
            <span class="text-cyan-100">Extracted Output</span>
          </div>
          <div id="legendDiff" class="hidden items-center gap-1.5 cursor-help" title="Bits differing between message A and 1-bit flipped message B (A ⊕ B).">
            <span class="w-2.5 h-2.5 rounded-sm bg-rose-400 shadow-[0_0_8px_#ff5470]"></span>
            <span class="text-rose-200">Diff (A ⊕ B)</span>
          </div>
          <div id="legendDelta" class="hidden items-center gap-1.5 cursor-help" title="Bits whose value changed relative to the immediately preceding step.">
            <span class="w-2.5 h-2.5 rounded-sm bg-teal-300 shadow-[0_0_8px_#34f5c5]"></span>
            <span class="text-teal-200">Step Flip</span>
          </div>
        </div>

        <div class="hidden xl:flex glass-pill rounded-xl px-2.5 py-1 text-[10px] font-mono text-slate-400/90 items-center gap-2 shrink-0">
          <span><kbd class="text-cyan-300">Space</kbd> Play</span>
          <span class="text-slate-600">·</span>
          <span><kbd class="text-cyan-300">←/→</kbd> Step</span>
          <span class="text-slate-600">·</span>
          <span><kbd class="text-cyan-300">[/]</kbd> Block</span>
          <span class="text-slate-600">·</span>
          <span><kbd class="text-cyan-300">?</kbd> Guide</span>
          <span class="text-slate-600">·</span>
          <span>Drag to orbit</span>
        </div>
      </div>
    `;

    this.zeroBitsState = this.root.querySelector('#zeroBitsState')!;
    this.zSliceToggle = this.root.querySelector('#zSliceToggle')!;
    this.zSliceSlider = this.root.querySelector('#zSliceSlider')!;
    this.zSliceVal = this.root.querySelector('#zSliceVal')!;
    this.postFxBtn = this.root.querySelector('#postFxBtn')!;
    this.voxelTooltip = this.root.querySelector('#voxelTooltip')!;
    this.legendSqueeze = this.root.querySelector('#legendSqueeze')!;
    this.legendDiff = this.root.querySelector('#legendDiff')!;
    this.legendDelta = this.root.querySelector('#legendDelta')!;
  }

  private bindEvents(): void {
    this.root.querySelectorAll<HTMLButtonElement>('.cam-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onCameraPreset(btn.dataset.cam as CameraPreset);
      });
    });

    this.root.querySelector('#toggleZeroBitsBtn')!.addEventListener('click', () => {
      this.store.toggleZeroBits();
    });

    this.zSliceToggle.addEventListener('change', () => {
      this.store.setZSlice(this.zSliceToggle.checked);
    });

    this.zSliceSlider.addEventListener('input', () => {
      this.store.setZSlice(true, parseInt(this.zSliceSlider.value, 10));
    });

    this.postFxBtn.addEventListener('click', () => {
      this.store.togglePostFx();
    });
  }

  public setVoxelHover(hit: VoxelHitInfo | null): void {
    if (!hit) {
      this.voxelTooltip.classList.add('hidden');
      return;
    }

    const rcSpan = (isRate: boolean) =>
      `<span class="${isRate ? 'text-cyan-300' : 'text-amber-300'}">${isRate ? 'Rate' : 'Cap'}</span>`;
    const bitSpan = `<span class="${hit.bitVal ? 'text-emerald-300 font-semibold' : 'text-slate-400'}">${hit.bitVal}</span>`;

    if (hit.transit) {
      const t = hit.transit;
      if (t.kind === 'pi') {
        const moved = hit.x !== t.dstX || hit.y !== t.dstY;
        const laneText = moved
          ? `Lane <span class="text-slate-300">(${hit.x}, ${hit.y})</span> <span class="text-cyan-400">→</span> <span class="text-cyan-300 font-semibold">(${t.dstX}, ${t.dstY})</span>`
          : `Lane <span class="text-cyan-300 font-semibold">(${hit.x}, ${hit.y})</span> <span class="text-slate-400">(fixed)</span>`;
        const roleText =
          hit.isRate !== t.dstIsRate
            ? `${rcSpan(hit.isRate)} <span class="text-slate-400">→</span> ${rcSpan(t.dstIsRate)}`
            : rcSpan(hit.isRate);

        this.voxelTooltip.innerHTML = `
          <span class="text-cyan-200 bg-cyan-500/20 px-1 rounded mr-1">π</span>
          ${laneText}
          · z=<span class="text-white">${hit.z}</span>
          · bit=${bitSpan}
          · ${roleText}
        `;
      } else {
        const zText =
          hit.z !== t.dstZ
            ? `z: <span class="text-slate-300">${hit.z}</span> <span class="text-cyan-400">→</span> <span class="text-white font-semibold">${t.dstZ}</span>`
            : `z=<span class="text-white">${hit.z}</span> <span class="text-slate-400">(rot 0)</span>`;

        this.voxelTooltip.innerHTML = `
          <span class="text-cyan-200 bg-cyan-500/20 px-1 rounded mr-1">ρ</span>
          Lane <span class="text-cyan-300 font-semibold">(${hit.x}, ${hit.y})</span>
          · ${zText}
          · bit=${bitSpan}
          · ${rcSpan(hit.isRate)}
        `;
      }
      this.voxelTooltip.classList.remove('hidden');
      return;
    }

    const extBadge = hit.isExtracted
      ? ` · <span class="text-cyan-100 bg-cyan-400/20 px-1 rounded">Output</span>`
      : '';

    this.voxelTooltip.innerHTML = `
      Lane <span class="text-cyan-300 font-semibold">(${hit.x}, ${hit.y})</span>
      · z=<span class="text-white">${hit.z}</span>
      · bit=${bitSpan}
      · ${rcSpan(hit.isRate)}${extBadge}
    `;
    this.voxelTooltip.classList.remove('hidden');
  }

  private sync(): void {
    const s = this.store.getState();
    const snap = this.store.getCurrentSnapshot();

    this.zeroBitsState.textContent = s.showZeroBits ? 'Dim' : 'Hidden';
    this.zSliceToggle.checked = s.zSliceEnabled;
    this.zSliceSlider.disabled = !s.zSliceEnabled;
    this.zSliceSlider.value = String(s.zSliceIndex);
    this.zSliceVal.textContent = String(s.zSliceIndex);

    this.postFxBtn.className = s.postFxEnabled
      ? 'glass-pill rounded-xl px-2.5 py-1.5 text-[10.5px] font-mono transition cursor-pointer flex items-center gap-1.5 border-cyan-400/45 text-cyan-200'
      : 'glass-pill rounded-xl px-2.5 py-1.5 text-[10.5px] font-mono transition cursor-pointer flex items-center gap-1.5 text-slate-400 opacity-75';

    const showSqueeze = s.mode === 'raw' && snap !== null && snap.type === 'squeeze';
    const showDiff = s.mode === 'avalanche';
    const showDelta = s.mode === 'delta';

    this.legendSqueeze.classList.toggle('hidden', !showSqueeze);
    this.legendSqueeze.classList.toggle('flex', showSqueeze);
    this.legendDiff.classList.toggle('hidden', !showDiff);
    this.legendDiff.classList.toggle('flex', showDiff);
    this.legendDelta.classList.toggle('hidden', !showDelta);
    this.legendDelta.classList.toggle('flex', showDelta);
  }
}
