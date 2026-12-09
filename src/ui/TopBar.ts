import { VARIANT_ORDER, VARIANTS } from '../crypto/constants';
import type { InputEncoding, VariantId, VisualizationMode } from '../crypto/types';
import type { AppStore } from '../state/store';

const MULTIBLOCK_SAMPLE =
  'NIST FIPS 202 sponge absorption: padded blocks are XORed into the rate lanes and permuted with Keccak-f[1600], while capacity lanes stay outside direct I/O. This 200-byte message spans several blocks.';

export class TopBar {
  private readonly root: HTMLElement;
  private readonly store: AppStore;
  private readonly onCopy: (text: string, label?: string) => void;
  private readonly onOpenExplainer: () => void;

  private msgInput!: HTMLInputElement;
  private msgInputBox!: HTMLElement;
  private encodingBtns!: NodeListOf<HTMLButtonElement>;
  private inputMetaBadge!: HTMLElement;
  private inputErrorBadge!: HTMLElement;
  private variantSelect!: HTMLSelectElement;
  private xofControl!: HTMLElement;
  private xofBytesInput!: HTMLInputElement;
  private modeBtns!: NodeListOf<HTMLButtonElement>;
  private toggleInspectorBtn!: HTMLButtonElement;

  private digestLabelA!: HTMLElement;
  private digestLabelB!: HTMLElement;
  private digestLenBadge!: HTMLElement;
  private digestOutputA!: HTMLElement;
  private referenceBadge!: HTMLElement;
  private copyDigestBtn!: HTMLButtonElement;

  private avalancheRow!: HTMLElement;
  private flipBitInput!: HTMLInputElement;
  private flipBitMetaEl!: HTMLElement;
  private flipEmptyNotice!: HTMLElement;
  private flipControlsWrap!: HTMLElement;
  private digestOutputB!: HTMLElement;
  private digestDiffBadge!: HTMLElement;

  constructor(
    root: HTMLElement,
    store: AppStore,
    onCopy: (text: string, label?: string) => void,
    onOpenExplainer: () => void
  ) {
    this.root = root;
    this.store = store;
    this.onCopy = onCopy;
    this.onOpenExplainer = onOpenExplainer;

    this.render();
    this.bindEvents();
    this.sync();

    this.store.subscribe((topics) => {
      if (topics.has('crypto') || topics.has('view')) {
        this.sync();
      }
    });
  }

  private render(): void {
    const variantOptions = VARIANT_ORDER.map((id) => {
      const v = VARIANTS[id];
      return `<option value="${id}">${v.label} (r=${v.rateBits}, c=${v.capBits})</option>`;
    }).join('');

    this.root.innerHTML = `
      <div class="glass-panel rounded-2xl px-3 py-2 flex flex-col gap-2">
        <div class="flex items-center gap-3">
          <!-- 2x Square SHA-3 Brand Emblem -->
          <div
            class="w-16 h-16 shrink-0 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-amber-400 p-[1.5px] shadow-[0_0_24px_rgba(34,227,255,0.28)]"
            aria-label="SHA-3"
          >
            <div class="w-full h-full rounded-[10.5px] bg-gradient-to-b from-[#081326] to-[#040914] flex flex-col items-center justify-center pt-0.5">
              <span class="font-mono text-[10px] font-semibold tracking-[0.24em] pl-[0.24em] text-cyan-300/90 leading-none">SHA</span>
              <span class="font-mono text-[30px] font-bold leading-none mt-0.5 bg-gradient-to-br from-cyan-200 via-sky-300 to-amber-300 bg-clip-text text-transparent">3</span>
            </div>
          </div>

          <div class="flex-1 flex flex-col gap-1.5 min-w-0">
            <!-- Row 1: Spec subtitle, Input, Presets, Variant/XOF, Mode, Drawer & Guide -->
            <div class="flex flex-wrap items-center gap-1.5">
              <div class="leading-tight pr-2 border-r border-cyan-300/12 shrink-0">
                <div class="text-xs font-bold tracking-wider text-cyan-300">FIPS 202</div>
                <div class="text-[10px] font-mono text-slate-400/90">Keccak-f[1600] · 5×5×64</div>
              </div>

          <!-- Message Input + Encoding -->
          <div class="flex items-center gap-1.5 flex-1 min-w-[200px]">
            <div class="flex items-center glass-inset rounded-lg p-0.5 shrink-0" role="group" aria-label="Input encoding">
              <button data-encoding="utf8" class="enc-btn px-1.5 py-1 text-[10px] font-mono rounded-md transition cursor-pointer">UTF-8</button>
              <button data-encoding="hex" class="enc-btn px-1.5 py-1 text-[10px] font-mono rounded-md transition cursor-pointer">HEX</button>
            </div>
            <div
              id="msgInputBox"
              class="flex items-center gap-1.5 flex-1 min-w-[140px] glass-inset rounded-lg pl-2.5 pr-1.5 py-1 border border-cyan-300/12 focus-within:border-cyan-400/60 focus-within:shadow-[0_0_12px_rgba(34,227,255,0.18)] transition"
            >
              <input
                id="msgInput"
                type="text"
                placeholder="Enter message..."
                autocomplete="off"
                spellcheck="false"
                class="w-full min-w-[72px] bg-transparent py-0.5 text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none"
              />
              <span
                id="inputMetaBadge"
                class="shrink-0 text-[9.5px] font-mono text-slate-400 bg-slate-900/85 px-1.5 py-0.5 rounded border border-cyan-300/10 whitespace-nowrap"
              ></span>
            </div>
          </div>

          <!-- Quick Message Presets -->
          <div class="hidden xl:flex items-center gap-1 shrink-0">
            <button data-preset="" class="preset-btn glass-btn px-1.5 py-1 text-[10px] font-mono rounded-lg cursor-pointer" title="Empty message (FIPS 202 vector)">""</button>
            <button data-preset="abc" class="preset-btn glass-btn px-1.5 py-1 text-[10px] font-mono rounded-lg cursor-pointer" title="Standard 'abc' vector">abc</button>
            <button data-preset="Hello, SHA-3!" class="preset-btn glass-btn px-1.5 py-1 text-[10px] font-mono rounded-lg cursor-pointer">Hello</button>
            <button data-preset="multiblock" class="preset-btn glass-btn px-1.5 py-1 text-[10px] font-mono rounded-lg cursor-pointer text-amber-200/90" title="200-byte multi-block message">200B</button>
          </div>

          <!-- Variant Selector -->
          <div class="flex items-center gap-1.5 shrink-0">
            <select
              id="variantSelect"
              aria-label="SHA-3 Variant"
              class="glass-inset rounded-lg px-2 py-1.5 text-[11.5px] font-mono text-cyan-200 focus:outline-none focus:border-cyan-400/60 cursor-pointer"
            >
              ${variantOptions}
            </select>
          </div>

          <!-- Visualisation Mode -->
          <div class="flex items-center glass-inset rounded-xl p-0.5 shrink-0" role="group" aria-label="Visualisation mode">
            <button data-mode="raw" class="mode-btn px-2 py-1 text-[11px] font-medium rounded-lg transition cursor-pointer" title="Raw 1,600-bit internal state (Shortcut: 1)">Raw State</button>
            <button data-mode="avalanche" class="mode-btn px-2 py-1 text-[11px] font-medium rounded-lg transition cursor-pointer" title="1-bit message flip XOR diff — typically flips ~50% of output bits statistically (Shortcut: 2)">Avalanche</button>
            <button data-mode="delta" class="mode-btn px-2 py-1 text-[11px] font-medium rounded-lg transition cursor-pointer" title="Bit delta vs. previous step (Shortcut: 3)">Step Delta</button>
          </div>

          <!-- Collapse Inspector Drawer Button -->
          <button
            id="toggleInspectorBtn"
            title="Toggle 5×5 Lane Inspector"
            class="glass-btn px-2 py-1.5 rounded-xl text-[11px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <line x1="15" y1="3" x2="15" y2="21" />
            </svg>
            <span class="hidden xl:inline">Inspector</span>
          </button>

          <!-- About SHA-3 Guide Button -->
          <button
            id="openExplainerBtn"
            type="button"
            title="What is SHA-3? Open guide (Shortcut: ?)"
            aria-label="What is SHA-3? Open guide"
            class="glass-btn px-2 py-1.5 rounded-xl text-[11px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0 text-cyan-200 border-cyan-400/30 hover:border-cyan-300/60"
          >
            <span class="inline-flex items-center justify-center w-4 h-4 rounded-md bg-cyan-500/20 border border-cyan-400/40 font-mono text-[10px] font-bold text-cyan-200 leading-none">?</span>
            <span class="hidden xl:inline">Guide</span>
          </button>

          <!-- GitHub Repository Link -->
          <a
            href="https://github.com/RichardSlater/sha3"
            target="_blank"
            rel="noopener noreferrer"
            title="View source on GitHub (Apache-2.0)"
            aria-label="View source on GitHub"
            class="glass-btn p-1.5 rounded-xl flex items-center justify-center shrink-0"
          >
            <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill-rule="evenodd"
                clip-rule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
          </a>
        </div>

        <!-- Input Validation Error (only shown on invalid hex) -->
        <div id="inputErrorBadge" class="hidden text-[11px] font-mono text-rose-300 bg-rose-950/50 border border-rose-400/30 rounded-lg px-2.5 py-1"></div>

        <!-- Row 2: Digest / XOF Output Bar -->
        <div class="flex flex-wrap items-center justify-between gap-2 glass-inset rounded-xl px-3 py-1.5 text-xs">
          <div class="flex items-center gap-2 flex-1 min-w-0">
            <span id="digestLabelA" class="shrink-0 text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">Digest</span>
            <span id="digestLenBadge" class="shrink-0 text-[10px] font-mono text-slate-400">256b</span>
            <span id="digestOutputA" class="font-mono text-[11px] text-slate-100/95 truncate select-all"></span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <div id="xofControl" class="hidden items-center gap-1 rounded-lg px-2 py-0.5 bg-amber-500/8 border border-amber-400/30" title="Requested deterministic SHAKE output length in bytes (longer output does not indefinitely increase security strength).">
              <label for="xofBytesInput" class="text-[9.5px] font-mono uppercase tracking-wider text-amber-300">XOF B</label>
              <input
                id="xofBytesInput"
                type="number"
                min="1"
                max="512"
                value="32"
                class="w-11 bg-slate-950/70 border border-amber-400/35 rounded px-1 py-0.5 text-[10.5px] font-mono text-amber-200 focus:outline-none focus:border-amber-300"
              />
              <button data-xof="32" class="xof-preset px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 cursor-pointer transition">32</button>
              <button data-xof="64" class="xof-preset px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 cursor-pointer transition">64</button>
              <button data-xof="169" class="xof-preset px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 cursor-pointer transition" title="169 B: 168 B + 1 B across 2 SHAKE128 squeeze blocks">169</button>
              <button data-xof="200" class="xof-preset px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500/15 hover:bg-amber-500/30 text-amber-200 cursor-pointer transition" title="Multi-block XOF squeeze (> rate)">200</button>
            </div>
            <span
              id="referenceBadge"
              title="Output cross-checked live against @noble/hashes/sha3. Educational simulation — not a NIST/FIPS-validated cryptographic module."
              class="hidden text-[10px] font-mono px-2 py-0.5 rounded-md cursor-help"
            ></span>
            <button id="copyDigestBtn" class="glass-btn px-2.5 py-1 text-[11px] font-medium rounded-lg cursor-pointer">
              Copy Hex
            </button>
          </div>
        </div>
          </div>
        </div>

        <!-- Row 3 (Conditional): Avalanche 1-Bit Message Flip Comparison Strip -->
        <div
          id="avalancheRow"
          class="hidden flex-wrap items-center justify-between gap-2.5 rounded-xl px-3 py-1.5 text-xs bg-rose-950/30 border border-rose-400/25"
        >
          <div id="flipControlsWrap" class="flex items-center gap-2 shrink-0" title="Avalanche comparison: flips 1 raw message bit (before padding) to create Message B, then plots every bit where runs A and B differ (A ⊕ B) in red.">
            <label for="flipBitInput" class="text-[10.5px] font-mono uppercase tracking-wider text-rose-300 cursor-help">Flip Msg Bit</label>
            <input
              id="flipBitInput"
              type="number"
              min="0"
              max="23"
              value="0"
              class="w-16 bg-slate-950/80 border border-rose-400/40 rounded-md px-2 py-0.5 text-xs font-mono text-rose-100 focus:outline-none focus:border-rose-300"
            />
            <span id="flipBitMetaEl" title="Exact byte and LSB-first bit position mutated to form Message B" class="text-[10.5px] font-mono text-amber-200/90 bg-slate-950/60 border border-amber-400/25 px-2 py-0.5 rounded-md cursor-help"></span>
          </div>

          <div id="flipEmptyNotice" class="hidden text-[11px] font-mono text-amber-300">
            Empty input has 0 message bits — enter ≥ 1 byte to compare a valid 1-bit message flip.
          </div>

          <div class="flex items-center gap-2 flex-1 min-w-[200px]">
            <span id="digestLabelB" title="Output computed from Message B (your input with 1 bit flipped)" class="shrink-0 text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-400/35 cursor-help">Digest B</span>
            <span id="digestOutputB" class="font-mono text-[11px] text-rose-200/90 truncate select-all"></span>
            <span id="digestDiffBadge" title="Output Hamming distance: count and percentage of output bits differing between A and B (typically ~50% statistically)" class="shrink-0 text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-200 border border-rose-400/35 cursor-help"></span>
          </div>
        </div>
      </div>
    `;

    this.msgInput = this.root.querySelector('#msgInput')!;
    this.msgInputBox = this.root.querySelector('#msgInputBox')!;
    this.encodingBtns = this.root.querySelectorAll('.enc-btn');
    this.inputMetaBadge = this.root.querySelector('#inputMetaBadge')!;
    this.inputErrorBadge = this.root.querySelector('#inputErrorBadge')!;
    this.variantSelect = this.root.querySelector('#variantSelect')!;
    this.xofControl = this.root.querySelector('#xofControl')!;
    this.xofBytesInput = this.root.querySelector('#xofBytesInput')!;
    this.modeBtns = this.root.querySelectorAll('.mode-btn');
    this.toggleInspectorBtn = this.root.querySelector('#toggleInspectorBtn')!;

    this.digestLabelA = this.root.querySelector('#digestLabelA')!;
    this.digestLabelB = this.root.querySelector('#digestLabelB')!;
    this.digestLenBadge = this.root.querySelector('#digestLenBadge')!;
    this.digestOutputA = this.root.querySelector('#digestOutputA')!;
    this.referenceBadge = this.root.querySelector('#referenceBadge')!;
    this.copyDigestBtn = this.root.querySelector('#copyDigestBtn')!;

    this.avalancheRow = this.root.querySelector('#avalancheRow')!;
    this.flipBitInput = this.root.querySelector('#flipBitInput')!;
    this.flipBitMetaEl = this.root.querySelector('#flipBitMetaEl')!;
    this.flipEmptyNotice = this.root.querySelector('#flipEmptyNotice')!;
    this.flipControlsWrap = this.root.querySelector('#flipControlsWrap')!;
    this.digestOutputB = this.root.querySelector('#digestOutputB')!;
    this.digestDiffBadge = this.root.querySelector('#digestDiffBadge')!;
  }

  private bindEvents(): void {
    this.msgInput.addEventListener('input', () => {
      this.store.setMessage(this.msgInput.value);
    });

    this.encodingBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const enc = btn.dataset.encoding as InputEncoding;
        this.store.setInputEncoding(enc);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.preset ?? '';
        this.store.setInputEncoding('utf8');
        const nextMsg = key === 'multiblock' ? MULTIBLOCK_SAMPLE : key;
        this.store.setMessage(nextMsg);
      });
    });

    this.variantSelect.addEventListener('change', () => {
      this.store.setVariant(this.variantSelect.value as VariantId);
    });

    this.xofBytesInput.addEventListener('input', () => {
      const val = parseInt(this.xofBytesInput.value || '32', 10);
      if (!Number.isNaN(val)) {
        this.store.setXofOutBytes(val);
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('.xof-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setXofOutBytes(parseInt(btn.dataset.xof ?? '32', 10));
      });
    });

    this.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.store.setMode(btn.dataset.mode as VisualizationMode);
      });
    });

    this.flipBitInput.addEventListener('input', () => {
      const val = parseInt(this.flipBitInput.value || '0', 10);
      if (!Number.isNaN(val)) {
        this.store.setFlipBit(val);
      }
    });

    this.copyDigestBtn.addEventListener('click', () => {
      const s = this.store.getState();
      if (!s.resultA) return;
      this.onCopy(s.resultA.digest, 'Digest copied to clipboard');
    });

    this.toggleInspectorBtn.addEventListener('click', () => {
      this.store.toggleInspector();
    });

    this.root.querySelector('#openExplainerBtn')!.addEventListener('click', () => {
      this.onOpenExplainer();
    });
  }

  private sync(): void {
    const s = this.store.getState();
    const cfg = VARIANTS[s.variant];

    if (this.msgInput.value !== s.message) {
      this.msgInput.value = s.message;
    }
    this.msgInput.placeholder =
      s.inputEncoding === 'hex' ? 'Hex bytes (e.g. 616263)...' : 'UTF-8 message...';

    this.encodingBtns.forEach((btn) => {
      const active = btn.dataset.encoding === s.inputEncoding;
      btn.className = active
        ? 'enc-btn px-2 py-1 text-[10px] font-mono rounded-md transition cursor-pointer bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
        : 'enc-btn px-2 py-1 text-[10px] font-mono rounded-md transition cursor-pointer text-slate-400 hover:text-slate-200 border border-transparent';
    });

    const hasResult = s.resultA !== null;
    this.msgInput.setAttribute('aria-invalid', String(!hasResult));
    this.msgInputBox.className = hasResult
      ? 'flex items-center gap-1.5 flex-1 min-w-[140px] glass-inset rounded-lg pl-2.5 pr-1.5 py-1 border border-cyan-300/12 focus-within:border-cyan-400/60 focus-within:shadow-[0_0_12px_rgba(34,227,255,0.18)] transition'
      : 'flex items-center gap-1.5 flex-1 min-w-[140px] glass-inset rounded-lg pl-2.5 pr-1.5 py-1 border border-rose-400/60 focus-within:border-rose-400/85 focus-within:shadow-[0_0_12px_rgba(251,113,133,0.22)] transition';
    this.msgInput.className = hasResult
      ? 'w-full min-w-[72px] bg-transparent py-0.5 text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none'
      : 'w-full min-w-[72px] bg-transparent py-0.5 text-xs font-mono text-rose-100 placeholder-slate-500 focus:outline-none';

    if (hasResult && s.msgBytes) {
      const blkLabel = s.resultA.absorbBlocks > 1 ? `${s.resultA.absorbBlocks} blks` : '1 blk';
      this.inputMetaBadge.textContent = `${s.msgBytes.length} B · ${blkLabel}`;
      this.inputMetaBadge.className =
        'shrink-0 text-[9.5px] font-mono text-slate-400 bg-slate-900/85 px-1.5 py-0.5 rounded border border-cyan-300/10 whitespace-nowrap';
    } else {
      this.inputMetaBadge.textContent = 'Invalid';
      this.inputMetaBadge.className =
        'shrink-0 text-[9.5px] font-mono text-rose-300 bg-rose-950/90 px-1.5 py-0.5 rounded border border-rose-400/35 whitespace-nowrap';
    }

    if (s.inputError) {
      this.inputErrorBadge.textContent = s.inputError;
      this.inputErrorBadge.classList.remove('hidden');
    } else {
      this.inputErrorBadge.classList.add('hidden');
    }

    this.variantSelect.value = s.variant;

    // XOF controls
    this.xofControl.classList.toggle('hidden', !cfg.isXof);
    this.xofControl.classList.toggle('flex', cfg.isXof);
    if (cfg.isXof && document.activeElement !== this.xofBytesInput) {
      this.xofBytesInput.value = String(s.resultA ? s.resultA.outBytes : s.xofOutBytes);
    }

    // Mode buttons
    this.modeBtns.forEach((btn) => {
      const active = btn.dataset.mode === s.mode;
      let activeClass = 'glass-btn-active-cyan';
      if (btn.dataset.mode === 'avalanche') {
        activeClass = 'bg-rose-500/20 text-rose-200 border border-rose-400/45 shadow-[0_0_14px_rgba(251,113,133,0.2)]';
      } else if (btn.dataset.mode === 'delta') {
        activeClass = 'bg-teal-500/20 text-teal-200 border border-teal-400/45 shadow-[0_0_14px_rgba(45,212,191,0.2)]';
      }
      btn.className = active
        ? `mode-btn px-2 py-1 text-[11px] font-medium rounded-lg transition cursor-pointer ${activeClass}`
        : 'mode-btn px-2 py-1 text-[11px] font-medium rounded-lg transition cursor-pointer text-slate-400 hover:text-slate-200 border border-transparent';
    });

    // Inspector toggle styling
    this.toggleInspectorBtn.classList.toggle('glass-btn-active-cyan', s.inspectorOpen);

    // Digest / XOF Output A
    const isAval = s.mode === 'avalanche';
    const outLabel = cfg.isXof ? 'XOF Out' : 'Digest';
    this.digestLabelA.textContent = isAval ? `${outLabel} A` : outLabel;
    this.digestLabelB.textContent = `${outLabel} B`;
    this.copyDigestBtn.disabled = !hasResult;
    this.copyDigestBtn.title = hasResult
      ? 'Copy output hex to clipboard'
      : 'Fix invalid hex input before copying';

    if (hasResult) {
      const sqInfo =
        s.resultA.squeezeBlocks > 1 ? ` · ${s.resultA.squeezeBlocks} sq` : '';
      this.digestLenBadge.textContent = `${s.resultA.outBytes * 8}b${sqInfo}`;
      this.digestLenBadge.className = 'shrink-0 text-[10px] font-mono text-slate-400';
      this.digestOutputA.textContent = s.resultA.digest;
      this.digestOutputA.className = 'font-mono text-[11px] text-slate-100/95 truncate select-all';
    } else {
      this.digestLenBadge.textContent = 'No result';
      this.digestLenBadge.className = 'shrink-0 text-[10px] font-mono text-rose-300/90';
      this.digestOutputA.textContent = 'Digest withheld — enter valid even-length hex (or clear to empty)';
      this.digestOutputA.className = 'font-mono text-[11px] text-slate-500 italic truncate select-none';
    }

    if (!hasResult || s.inputError) {
      this.referenceBadge.classList.add('hidden');
    } else if (s.referenceMatches) {
      const katSuffix = s.knownTestVectorLabel ? ` · KAT ${s.knownTestVectorLabel}` : '';
      this.referenceBadge.textContent = `✓ Matches @noble/hashes${katSuffix}`;
      this.referenceBadge.className =
        'text-[10px] font-mono text-emerald-300 bg-emerald-500/12 border border-emerald-400/35 px-2 py-0.5 rounded-md shadow-[0_0_12px_rgba(52,211,153,0.18)] cursor-help';
    } else {
      this.referenceBadge.textContent = '✗ Mismatch vs @noble/hashes';
      this.referenceBadge.className =
        'text-[10px] font-mono text-rose-300 bg-rose-500/15 border border-rose-400/40 px-2 py-0.5 rounded-md cursor-help';
    }

    // Avalanche comparison strip
    this.avalancheRow.classList.toggle('hidden', !isAval);
    this.avalancheRow.classList.toggle('flex', isAval);

    if (isAval) {
      if (!hasResult || !s.resultB || !s.msgBytes) {
        this.flipBitInput.disabled = true;
        this.flipControlsWrap.classList.add('hidden');
        this.flipControlsWrap.classList.remove('flex');
        this.flipEmptyNotice.textContent =
          'Invalid hex input — fix the hex string above to compute an avalanche comparison.';
        this.flipEmptyNotice.classList.remove('hidden');
        this.digestOutputB.textContent = '—';
        this.digestDiffBadge.textContent = 'No result';
        return;
      }

      const maxBit = Math.max(0, s.msgBytes.length * 8 - 1);
      this.flipBitInput.max = String(maxBit);
      if (document.activeElement !== this.flipBitInput) {
        this.flipBitInput.value = String(s.flipBit);
      }
      this.flipBitInput.disabled = !s.canAvalancheFlip;

      this.flipControlsWrap.classList.toggle('hidden', !s.canAvalancheFlip);
      this.flipControlsWrap.classList.toggle('flex', s.canAvalancheFlip);
      this.flipEmptyNotice.textContent =
        'Empty input has 0 message bits — enter ≥ 1 byte to compare a valid 1-bit message flip.';
      this.flipEmptyNotice.classList.toggle('hidden', s.canAvalancheFlip);

      const meta = this.store.getFlipBitMeta();
      if (meta) {
        const origHex = meta.origByte.toString(16).padStart(2, '0');
        const flipHex = meta.flippedByte.toString(16).padStart(2, '0');
        this.flipBitMetaEl.textContent = `B[${meta.byteIdx}]·b${meta.bitInByte}: 0x${origHex} → 0x${flipHex}`;
      }

      this.digestOutputB.textContent = s.resultB.digest;
      const totalOutBits = s.resultA.outBytes * 8;
      const pct = totalOutBits > 0 ? ((s.digestDiffBits / totalOutBits) * 100).toFixed(1) : '0.0';
      this.digestDiffBadge.textContent = `Δ ${s.digestDiffBits}/${totalOutBits} bits (${pct}%)`;
    }
  }
}
