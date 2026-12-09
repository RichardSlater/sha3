const STORAGE_KEY = 'sha3_explainer_seen_v1';

function hasSeenExplainer(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markExplainerSeen(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // Ignore storage failures (e.g. private browsing restrictions)
  }
}

const CHEVRON_SVG = `<svg class="tech-chevron w-3.5 h-3.5 text-cyan-300/80 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>`;

export class ExplainerModal {
  private readonly root: HTMLElement;
  private readonly onVisibilityChange?: (open: boolean) => void;

  private backdrop!: HTMLElement;
  private dialog!: HTMLElement;
  private primaryBtn!: HTMLButtonElement;
  private openState = false;
  private previouslyFocused: HTMLElement | null = null;

  constructor(root: HTMLElement, onVisibilityChange?: (open: boolean) => void) {
    this.root = root;
    this.onVisibilityChange = onVisibilityChange;

    this.render();
    this.bindEvents();

    // Open automatically on first visit; remember dismissal in localStorage
    if (!hasSeenExplainer()) {
      this.open(true);
    }
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public open(isFirstVisit = false): void {
    if (this.openState) return;
    this.previouslyFocused = document.activeElement as HTMLElement | null;
    this.openState = true;

    this.primaryBtn.textContent = isFirstVisit ? 'Start Stepping Through →' : 'Back to Visualisation';
    this.backdrop.classList.remove('hidden');
    this.backdrop.classList.add('flex');
    // Force layout before fade-in transition
    void this.backdrop.offsetWidth;
    this.backdrop.classList.remove('opacity-0');
    this.dialog.classList.remove('scale-95', 'opacity-0');
    this.dialog.classList.add('scale-100', 'opacity-100');

    this.onVisibilityChange?.(true);
    window.setTimeout(() => this.primaryBtn.focus(), 50);
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    markExplainerSeen();

    this.backdrop.classList.add('opacity-0');
    this.dialog.classList.remove('scale-100', 'opacity-100');
    this.dialog.classList.add('scale-95', 'opacity-0');

    window.setTimeout(() => {
      if (!this.openState) {
        this.backdrop.classList.add('hidden');
        this.backdrop.classList.remove('flex');
      }
    }, 180);

    this.onVisibilityChange?.(false);
    if (this.previouslyFocused && typeof this.previouslyFocused.focus === 'function') {
      this.previouslyFocused.focus();
    }
  }

  public toggle(): void {
    if (this.openState) {
      this.close();
    } else {
      this.open(false);
    }
  }

  private render(): void {
    this.root.innerHTML = `
      <div
        id="explainerBackdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="explainerTitle"
        class="hidden fixed inset-0 z-50 items-center justify-center p-3 sm:p-6 bg-[#02050c]/82 backdrop-blur-md opacity-0 transition-opacity duration-200 select-text"
      >
        <div
          id="explainerDialog"
          class="relative w-full max-w-3xl max-h-[90vh] rounded-2xl bg-[#070f20]/97 backdrop-blur-xl border border-cyan-300/25 shadow-[0_24px_80px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col overflow-hidden scale-95 opacity-0 transition-all duration-200"
        >
          <!-- Modal Header -->
          <div class="shrink-0 px-5 sm:px-6 pt-5 pb-4 border-b border-cyan-300/15 flex items-start justify-between gap-4 bg-gradient-to-r from-cyan-500/10 via-transparent to-amber-500/8">
            <div class="flex items-center gap-3.5 min-w-0">
              <div
                class="w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-amber-400 p-[1.5px] shadow-[0_0_20px_rgba(34,227,255,0.28)]"
                aria-hidden="true"
              >
                <div class="w-full h-full rounded-[9.5px] bg-[#060f1f] flex flex-col items-center justify-center">
                  <span class="font-mono text-[8px] font-semibold tracking-[0.2em] pl-[0.2em] text-cyan-300/90 leading-none">SHA</span>
                  <span class="font-mono text-xl font-bold leading-none bg-gradient-to-br from-cyan-200 via-sky-300 to-amber-300 bg-clip-text text-transparent">3</span>
                </div>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-[10px] font-mono uppercase tracking-widest text-cyan-300/90 bg-cyan-500/15 border border-cyan-400/30 px-2 py-0.5 rounded-md">Interactive Guide</span>
                </div>
                <h2 id="explainerTitle" class="text-lg sm:text-xl font-bold text-white tracking-tight mt-1">
                  What is SHA-3 &amp; what am I looking at?
                </h2>
                <p class="text-xs sm:text-[13px] text-slate-300/90 mt-0.5">
                  An accessible primer to the 3D sponge visualisation. Press
                  <kbd class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-900/90 border border-cyan-300/35 text-cyan-200">?</kbd>
                  anytime to reopen this guide.
                </p>
              </div>
            </div>

            <button
              id="explainerCloseBtn"
              type="button"
              aria-label="Close guide"
              title="Close (Esc)"
              class="glass-btn p-2 rounded-xl text-slate-300 hover:text-white shrink-0 cursor-pointer"
            >
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Scrollable Content Body -->
          <div class="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 text-[13.5px] leading-relaxed text-slate-200/95">
            <!-- Section 1: What SHA-3 is, Sponge Construction & Internal State -->
            <section class="glass-inset rounded-xl p-4 space-y-2.5">
              <h3 class="text-sm font-semibold text-cyan-200 flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22e3ff]"></span>
                What is SHA-3?
              </h3>
              <p>
                <strong>SHA-3</strong> is a family of <em>cryptographic hash functions</em> that maps arbitrary data — such as a short message, a document, or a software archive — to a compact, fixed-length digital fingerprint called a <strong>digest</strong>. Changing a single input bit typically flips approximately half of the output bits (a statistical property known as the <strong>avalanche effect</strong>, though not guaranteed for every individual pair of inputs).
              </p>
              <p class="text-slate-300">
                Behind this guide is a 3D representation of SHA-3's <strong>1,600-bit internal state</strong>: 25 lanes of 64 bits arranged logically as a 5 × 5 array. The <strong>sponge construction</strong> operates on this state in <strong>two phases</strong>:
              </p>
              <ul class="space-y-1.5 text-[13px] text-slate-300 list-disc pl-4">
                <li>
                  <strong class="text-cyan-200">Absorption:</strong> Padded message blocks are XORed into the cyan <strong>rate</strong> portion of the internal state, with the full 24-round <span class="font-mono text-slate-100">Keccak-f[1600]</span> permutation applied after each block.
                </li>
                <li>
                  <strong class="text-amber-200">Squeezing:</strong> Output bytes are extracted from the cyan <strong>rate</strong> portion, applying further permutations whenever more output is requested.
                </li>
              </ul>
              <p class="text-[12.5px] text-slate-300/95">
                The amber <strong>capacity</strong> lanes are not physically or geometrically hidden inside the state; they are simply the portion of the state not directly accessed by input or output operations. <strong>Both rate and capacity lanes participate in every permutation</strong>, and each round consists of <strong>five mathematical transformations</strong>:
                <span class="font-mono text-cyan-200">θ</span> (column-parity XOR),
                <span class="font-mono text-cyan-200">ρ</span> (bitwise lane rotation),
                <span class="font-mono text-cyan-200">π</span> (lane position rearrangement),
                <span class="font-mono text-cyan-200">χ</span> (nonlinear bitwise row mixing), and
                <span class="font-mono text-cyan-200">ι</span> (round-constant XOR into lane (0, 0) to break symmetry).
                <span class="font-mono text-slate-200">ρ</span> and <span class="font-mono text-slate-200">π</span> are geometric rearrangements, whereas <span class="font-mono text-slate-200">θ</span>, <span class="font-mono text-slate-200">χ</span> and <span class="font-mono text-slate-200">ι</span> modify bit values.
              </p>

              <!-- Progressive disclosure: Rate & Capacity allocation table -->
              <details class="tech-details rounded-lg bg-slate-900/65 border border-cyan-300/15 px-3 py-2">
                <summary class="flex items-center gap-2 text-xs font-medium text-cyan-200 cursor-pointer select-none">
                  ${CHEVRON_SVG}
                  <span>Technical note: Rate &amp; capacity lane allocation by variant</span>
                </summary>
                <div class="mt-2.5 overflow-x-auto">
                  <p class="text-[11.5px] text-slate-400 mb-2">
                    Rate (<span class="font-mono text-cyan-300">r</span>) and capacity (<span class="font-mono text-amber-300">c</span>) always sum to the 1,600-bit state (25 lanes × 64 bits). Choosing a larger capacity reduces throughput per block while increasing the theoretical security bound.
                  </p>
                  <table class="w-full text-left font-mono text-[11px] border-collapse">
                    <thead>
                      <tr class="border-b border-cyan-300/15 text-slate-400">
                        <th class="py-1 pr-3 font-semibold">Algorithm</th>
                        <th class="py-1 px-2 text-right font-semibold text-cyan-300">Rate (bits)</th>
                        <th class="py-1 px-2 text-right font-semibold text-amber-300">Capacity (bits)</th>
                        <th class="py-1 px-2 text-right font-semibold text-cyan-300">Rate lanes</th>
                        <th class="py-1 pl-2 text-right font-semibold text-amber-300">Capacity lanes</th>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-slate-800/80 text-slate-200">
                      <tr><td class="py-1 pr-3">SHA3-224</td><td class="py-1 px-2 text-right">1152</td><td class="py-1 px-2 text-right">448</td><td class="py-1 px-2 text-right">18</td><td class="py-1 pl-2 text-right">7</td></tr>
                      <tr><td class="py-1 pr-3">SHA3-256</td><td class="py-1 px-2 text-right">1088</td><td class="py-1 px-2 text-right">512</td><td class="py-1 px-2 text-right">17</td><td class="py-1 pl-2 text-right">8</td></tr>
                      <tr><td class="py-1 pr-3">SHA3-384</td><td class="py-1 px-2 text-right">832</td><td class="py-1 px-2 text-right">768</td><td class="py-1 px-2 text-right">13</td><td class="py-1 pl-2 text-right">12</td></tr>
                      <tr><td class="py-1 pr-3">SHA3-512</td><td class="py-1 px-2 text-right">576</td><td class="py-1 px-2 text-right">1024</td><td class="py-1 px-2 text-right">9</td><td class="py-1 pl-2 text-right">16</td></tr>
                      <tr><td class="py-1 pr-3">SHAKE128</td><td class="py-1 px-2 text-right">1344</td><td class="py-1 px-2 text-right">256</td><td class="py-1 px-2 text-right">21</td><td class="py-1 pl-2 text-right">4</td></tr>
                      <tr><td class="py-1 pr-3">SHAKE256</td><td class="py-1 px-2 text-right">1088</td><td class="py-1 px-2 text-right">512</td><td class="py-1 px-2 text-right">17</td><td class="py-1 pl-2 text-right">8</td></tr>
                    </tbody>
                  </table>
                </div>
              </details>
            </section>

            <!-- Section 2: Exploring the Visualisation (Avalanche, Raw State & Step Delta) -->
            <section class="glass-inset rounded-xl p-4 space-y-2.5 border border-rose-400/20">
              <h3 class="text-sm font-semibold text-rose-200 flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#fb7185]"></span>
                What is Avalanche mode? (And the three view modes)
              </h3>
              <p class="text-slate-200">
                In cryptography, the <strong>avalanche effect</strong> is a desirable statistical property: changing a single bit of input typically causes roughly <strong>half of the output bits</strong> to flip unpredictably (though not guaranteed to be exactly 50% for every individual pair of inputs). This prevents an attacker from learning whether two inputs are similar by comparing their digests.
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div class="rounded-lg bg-rose-950/30 border border-rose-400/30 p-3">
                  <div class="font-mono font-semibold text-rose-300 text-[12px]">Avalanche <span class="text-slate-400 font-normal">(Key 2)</span></div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    Runs the algorithm twice in parallel — once on your message (<strong>A</strong>) and once with <strong>1 message bit flipped</strong> (<strong>B</strong>). Glowing <span class="text-rose-200 font-medium">red voxels</span> show every bit where the two states disagree (<span class="font-mono">A ⊕ B</span>), alongside the live <strong>Hamming distance</strong> (count of differing bits).
                  </p>
                </div>
                <div class="rounded-lg bg-slate-900/70 border border-cyan-300/15 p-3">
                  <div class="font-mono font-semibold text-cyan-300 text-[12px]">Raw State <span class="text-slate-400 font-normal">(Key 1)</span></div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    Shows the actual 1-bits and dormant 0-bits of the 1,600-bit internal state, coloured <span class="text-cyan-300">cyan</span> for rate lanes and <span class="text-amber-300">amber</span> for capacity lanes.
                  </p>
                </div>
                <div class="rounded-lg bg-slate-900/70 border border-teal-300/20 p-3">
                  <div class="font-mono font-semibold text-teal-300 text-[12px]">Step Delta <span class="text-slate-400 font-normal">(Key 3)</span></div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    Highlights in <span class="text-teal-200">mint</span> only the bits that flipped during the immediately preceding step (<span class="font-mono">S[t] ⊕ S[t−1]</span>), isolating what each transformation just changed.
                  </p>
                </div>
              </div>
            </section>

            <!-- Section 3: Distinguish Keccak, SHA-3, SHAKE and FIPS 202 -->
            <section class="glass-inset rounded-xl p-4 space-y-2.5">
              <h3 class="text-sm font-semibold text-cyan-200 flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]"></span>
                Why does it have several names?
              </h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div class="rounded-lg bg-slate-900/70 border border-cyan-300/15 p-3">
                  <div class="font-mono font-semibold text-cyan-300 text-[12.5px]">Keccak</div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    The original family of sponge-based cryptographic functions designed by Guido Bertoni, Joan Daemen, Michaël Peeters and Gilles Van Assche. It won the NIST SHA-3 competition in 2012.
                  </p>
                </div>
                <div class="rounded-lg bg-slate-900/70 border border-cyan-300/15 p-3">
                  <div class="font-mono font-semibold text-cyan-300 text-[12.5px]">SHA-3</div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    The standardised fixed-length cryptographic hash functions (<span class="font-mono">SHA3-224</span>, <span class="font-mono">SHA3-256</span>, <span class="font-mono">SHA3-384</span> and <span class="font-mono">SHA3-512</span>) derived from Keccak.
                  </p>
                </div>
                <div class="rounded-lg bg-slate-900/70 border border-amber-300/20 p-3">
                  <div class="font-mono font-semibold text-amber-300 text-[12.5px]">SHAKE</div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    Extendable-output functions (XOFs) derived from Keccak (<span class="font-mono">SHAKE128</span> and <span class="font-mono">SHAKE256</span>), allowing the caller to request a variable, deterministic output length. The numbers 128 and 256 indicate intended maximum security strengths, not fixed output lengths.
                  </p>
                </div>
                <div class="rounded-lg bg-slate-900/70 border border-sky-300/20 p-3">
                  <div class="font-mono font-semibold text-sky-300 text-[12.5px]">FIPS 202</div>
                  <p class="text-slate-300 mt-1 leading-relaxed">
                    The NIST standard published in 2015 that formally specifies the SHA-3 hash functions and SHAKE extendable-output functions using the 24-round <span class="font-mono">Keccak-f[1600]</span> permutation.
                  </p>
                </div>
              </div>
              <p class="text-[12px] text-slate-400">
                <strong class="text-slate-200">Important distinction:</strong> Original <strong>Keccak-256</strong> (as used by Ethereum) is <em>not</em> identical to standardised <strong>SHA3-256</strong> — they use different domain-separation conventions and produce different digests for identical inputs. Also, requesting longer SHAKE output does not indefinitely increase security; strength remains bounded by parameters including capacity, output length and the attack model.
              </p>
            </section>

            <!-- Section 3: Applications of SHA-3 and SHAKE -->
            <section class="glass-inset rounded-xl p-4 space-y-2.5">
              <h3 class="text-sm font-semibold text-cyan-200 flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-teal-300 shadow-[0_0_8px_#5eead4]"></span>
                What are SHA-3 and SHAKE used for?
              </h3>
              <ul class="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2 text-[12.5px] text-slate-300 list-disc pl-4">
                <li>
                  <strong class="text-slate-100">Data integrity:</strong> Detecting file modifications when the expected digest is obtained from a trusted source (a hash alone cannot authenticate a file if an attacker can replace both the file and its published digest).
                </li>
                <li>
                  <strong class="text-slate-100">Digital signatures:</strong> Many signature schemes incorporate cryptographic hashing, though not every scheme requires an externally calculated message digest.
                </li>
                <li>
                  <strong class="text-slate-100">Post-quantum standards:</strong> NIST's <span class="font-mono text-slate-200">ML-KEM</span> uses SHA-3 and SHAKE, and <span class="font-mono text-slate-200">ML-DSA</span> makes extensive use of SHAKE (SHA-3 is not exclusively a post-quantum algorithm, nor does using it alone make a system quantum-resistant).
                </li>
                <li>
                  <strong class="text-slate-100">Key derivation &amp; pseudorandom output:</strong> Used within appropriately designed key-derivation constructions; SHAKE generates deterministic pseudorandom output (not true randomness), whose security depends on the input and surrounding construction.
                </li>
                <li class="sm:col-span-2">
                  <strong class="text-slate-100">Merkle trees &amp; distributed ledgers:</strong> Both standardised SHA-3 and original Keccak are used to build Merkle trees and blockchain structures (for example, Ethereum relies on original Keccak-256 rather than FIPS 202 SHA3-256).
                </li>
              </ul>

              <details class="tech-details rounded-lg bg-slate-900/65 border border-cyan-300/15 px-3 py-2">
                <summary class="flex items-center gap-2 text-xs font-medium text-cyan-200 cursor-pointer select-none">
                  ${CHEVRON_SVG}
                  <span>Technical note: Password storage &amp; key derivation</span>
                </summary>
                <p class="mt-2 text-[12px] text-slate-300 leading-relaxed">
                  General-purpose hash functions such as SHA-3 are engineered to run quickly. They should <strong>not</strong> be used directly for password storage, which requires dedicated memory-hard password-hashing algorithms such as <strong>Argon2id</strong> (RFC 9106). Similarly, arbitrary hashing of secret material is not a substitute for an appropriately designed key-derivation function (KDF).
                </p>
              </details>
            </section>

            <!-- Section 4: SHA-3 vs SHA-2, Cryptographic Diversity, Length Extension & "Broken" -->
            <section class="glass-inset rounded-xl p-4 space-y-3 border border-amber-400/20">
              <h3 class="text-sm font-semibold text-amber-200 flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#ffaa22]"></span>
                Why SHA-3 vs. SHA-2 — and what makes it different?
              </h3>
              <p class="text-slate-200">
                <strong>SHA-2 remains secure against known practical cryptographic attacks</strong>, and SHA-3 complements SHA-2 rather than superseding it. Although SHA-2 shares the <em>Merkle–Damgård</em> construction with older algorithms whose collision resistance has been broken (MD5 and SHA-1), sharing that family does not mean SHA-2 shares their specific vulnerabilities. NIST standardised SHA-3 to establish a <strong>structurally independent cryptographic architecture</strong>:
              </p>
              <ul class="space-y-1.5 text-[13px] text-slate-300 list-disc pl-4">
                <li>
                  <strong class="text-slate-100">Cryptographic diversity:</strong> Because the sponge construction differs fundamentally from SHA-2's Merkle–Damgård design, it reduces the likelihood that a cryptanalytic breakthrough against SHA-2 would also compromise SHA-3.
                </li>
                <li>
                  <strong class="text-slate-100">Resistant to conventional length-extension attacks:</strong> A conventional length-extension attack exploits a digest that exposes enough internal state to hash an extended message without knowing the original input. SHA-3 resists this because its digest does not expose sufficient internal state to continue the sponge operation.
                </li>
                <li>
                  <strong class="text-slate-100">Substantial security margin &amp; XOF support:</strong> Cryptanalysis of reduced-round <span class="font-mono text-slate-200">Keccak-f[1600]</span> compared against the full 24-round permutation indicates a substantial security margin against known attacks, and the sponge naturally supports extendable-output functions (<span class="font-mono text-amber-200">SHAKE</span>) alongside fixed-length SHA-3 digests.
                </li>
              </ul>

              <!-- Progressive disclosure: SHA-256 vs SHA3-256 comparison & Length-extension / MAC details -->
              <details class="tech-details rounded-lg bg-slate-900/65 border border-amber-300/20 px-3 py-2">
                <summary class="flex items-center gap-2 text-xs font-medium text-amber-200 cursor-pointer select-none">
                  ${CHEVRON_SVG}
                  <span>Technical note: SHA-256 vs. SHA3-256 comparison &amp; length-extension caveats</span>
                </summary>
                <div class="mt-2.5 space-y-2.5 text-[12px] text-slate-300">
                  <p class="text-slate-400">
                    For equivalent 256-bit digest sizes, nominal generic classical security strengths are identical. A larger internal state does not by itself imply proportionally greater security.
                  </p>
                  <div class="overflow-x-auto">
                    <table class="w-full text-left font-mono text-[11px] border-collapse">
                      <thead>
                        <tr class="border-b border-amber-300/20 text-slate-400">
                          <th class="py-1 pr-3 font-semibold font-sans">Property</th>
                          <th class="py-1 px-2 text-right font-semibold text-slate-200">SHA-256</th>
                          <th class="py-1 pl-2 text-right font-semibold text-cyan-200">SHA3-256</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-800/80 text-slate-200">
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Digest length</td><td class="py-1 px-2 text-right">256 bits</td><td class="py-1 pl-2 text-right">256 bits</td></tr>
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Collision resistance (generic)</td><td class="py-1 px-2 text-right">128 bits</td><td class="py-1 pl-2 text-right">128 bits</td></tr>
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Preimage resistance (generic)</td><td class="py-1 px-2 text-right">256 bits</td><td class="py-1 pl-2 text-right">256 bits</td></tr>
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Main internal state</td><td class="py-1 px-2 text-right">256 bits</td><td class="py-1 pl-2 text-right">1,600 bits</td></tr>
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Construction</td><td class="py-1 px-2 text-right font-sans">Merkle–Damgård</td><td class="py-1 pl-2 text-right font-sans">Sponge</td></tr>
                        <tr><td class="py-1 pr-3 font-sans text-slate-300">Conventional length-extension resistance</td><td class="py-1 px-2 text-right">No</td><td class="py-1 pl-2 text-right text-emerald-300">Yes</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <p class="text-[11.5px] text-slate-300 leading-relaxed">
                    <strong>Length-extension &amp; MAC caveats:</strong> While <span class="font-mono">SHA-256</span> is susceptible to conventional length-extension attacks, truncated SHA-2 variants such as <span class="font-mono">SHA-384</span> do not expose their complete internal state and behave differently, and <span class="font-mono">HMAC-SHA-256</span> already prevents conventional length extension. Likewise, SHA-3's length-extension resistance does not make ad-hoc secret-prefix hashing a substitute for a standard message authentication code; <strong>KMAC</strong> (NIST SP 800-185) is the standardised Keccak-based MAC construction.
                  </p>
                </div>
              </details>

              <!-- What cryptographers mean by "broken" + Verified Bruce Schneier quotation -->
              <div class="rounded-xl bg-amber-950/25 border border-amber-400/30 p-3.5 space-y-2.5">
                <div class="text-[11px] font-mono uppercase tracking-wider text-amber-300 font-semibold">
                  What cryptographers mean by "broken"
                </div>
                <p class="text-xs text-slate-300 leading-relaxed">
                  Cryptanalysts distinguish carefully between levels of weakness — not every shortcut faster than brute force justifies replacing an algorithm; significance depends on the affected security property, attack complexity, assumptions and practical consequences:
                </p>
                <ul class="space-y-1 text-xs text-slate-300 list-disc pl-4">
                  <li><strong class="text-slate-100">Reduced-round attack:</strong> An attack against a simplified version using fewer than the standard number of rounds.</li>
                  <li><strong class="text-slate-100">Theoretical break:</strong> An attack that violates an intended security claim, even if the required computational resources remain unrealistic.</li>
                  <li><strong class="text-slate-100">Practical break:</strong> An attack that can be carried out using realistically available resources.</li>
                </ul>
                <blockquote class="border-l-2 border-amber-400/80 pl-3 text-[13px] italic text-amber-100/95 leading-relaxed">
                  "When someone discovers an attack that, say, requires a computer that’s only the size of the planet and takes one-tenth the age of the universe, we consider that a significant cryptographic break."
                </blockquote>
                <div class="text-right text-[11.5px] text-amber-300/90">
                  — <strong>Bruce Schneier</strong>,
                  <a
                    href="https://www.theguardian.com/commentisfree/2026/dec/08/ai-cryptography-digital-security"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="underline decoration-amber-400/50 hover:text-amber-200 transition"
                  ><em>The Guardian</em> (8 December 2026)</a>
                  ·
                  <a
                    href="https://www.schneier.com/blog/archives/2026/12/ais-cryptography-breakthroughs-present-a-danger-and-an-opportunity.html"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="underline decoration-amber-400/50 hover:text-amber-200 transition"
                  ><em>Schneier on Security</em></a>
                </div>
              </div>
            </section>

            <!-- Section 5: Authoritative References (Expandable) -->
            <details class="tech-details glass-inset rounded-xl px-4 py-3">
              <summary class="flex items-center gap-2 text-xs font-semibold text-cyan-200 cursor-pointer select-none">
                ${CHEVRON_SVG}
                <span>Authoritative Specifications &amp; Primary References</span>
              </summary>
              <ul class="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[11.5px] text-slate-300">
                <li>
                  <a href="https://csrc.nist.gov/pubs/fips/202/final" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">NIST FIPS 202</a>
                  <span class="text-slate-400"> — SHA-3 Standard</span>
                </li>
                <li>
                  <a href="https://csrc.nist.gov/pubs/fips/180-4/upd1/final" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">NIST FIPS 180-4</a>
                  <span class="text-slate-400"> — Secure Hash Standard (SHA-2)</span>
                </li>
                <li>
                  <a href="https://csrc.nist.gov/pubs/sp/800/185/final" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">NIST SP 800-185</a>
                  <span class="text-slate-400"> — SHA-3 Derived Functions (KMAC)</span>
                </li>
                <li>
                  <a href="https://csrc.nist.gov/pubs/fips/203/final" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">NIST FIPS 203</a>
                  <span class="text-slate-400"> — ML-KEM Standard</span>
                </li>
                <li>
                  <a href="https://csrc.nist.gov/pubs/fips/204/final" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">NIST FIPS 204</a>
                  <span class="text-slate-400"> — ML-DSA Standard</span>
                </li>
                <li>
                  <a href="https://keccak.team/" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">Keccak Team</a>
                  <span class="text-slate-400"> — Official Documentation</span>
                </li>
                <li class="sm:col-span-2">
                  <a href="https://www.rfc-editor.org/rfc/rfc9106.html" target="_blank" rel="noopener noreferrer" class="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/40">RFC 9106</a>
                  <span class="text-slate-400"> — Argon2 Memory-Hard Function for Password Hashing</span>
                </li>
              </ul>
            </details>
          </div>

          <!-- Modal Footer -->
          <div class="shrink-0 px-5 sm:px-6 py-3.5 border-t border-cyan-300/15 bg-[#050b18]/90 flex flex-wrap items-center justify-between gap-3">
            <div class="text-xs text-slate-400 flex items-center gap-2">
              <span class="inline-flex items-center justify-center w-5 h-5 rounded-md font-mono text-[11px] font-semibold bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">?</span>
              <span>Always available by pressing <kbd class="font-mono text-cyan-200">?</kbd> or clicking <strong class="text-slate-200">Guide</strong> in the header.</span>
            </div>
            <button
              id="explainerPrimaryBtn"
              type="button"
              class="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:from-cyan-300 hover:to-sky-300 text-slate-950 font-semibold text-xs sm:text-[13px] shadow-[0_0_22px_rgba(34,227,255,0.38)] transition cursor-pointer"
            >
              Start Stepping Through →
            </button>
          </div>
        </div>
      </div>
    `;

    this.backdrop = this.root.querySelector('#explainerBackdrop')!;
    this.dialog = this.root.querySelector('#explainerDialog')!;
    this.primaryBtn = this.root.querySelector('#explainerPrimaryBtn')!;
  }

  private bindEvents(): void {
    this.root.querySelector('#explainerCloseBtn')!.addEventListener('click', () => {
      this.close();
    });

    this.primaryBtn.addEventListener('click', () => {
      this.close();
    });

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.close();
      }
    });
  }
}
