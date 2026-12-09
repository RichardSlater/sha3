import './styles/main.css';
import { VoxelPrismScene } from './scene/VoxelPrismScene';
import { AppStore } from './state/store';
import { ExplainerModal } from './ui/ExplainerModal';
import { LaneInspector } from './ui/LaneInspector';
import { SceneOverlay } from './ui/SceneOverlay';
import { StepSubtitleBar } from './ui/StepSubtitleBar';
import { TimelineDock } from './ui/TimelineDock';
import { TopBar } from './ui/TopBar';

let toastTimer: number | null = null;

function showToast(message: string): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('opacity-0', 'translate-y-2');
  el.classList.add('opacity-100', 'translate-y-0');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.remove('opacity-100', 'translate-y-0');
    el.classList.add('opacity-0', 'translate-y-2');
  }, 1900);
}

async function copyText(text: string, label = 'Copied to clipboard'): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast(label);
  } catch {
    showToast('Unable to copy to clipboard');
  }
}

function bootstrap(): void {
  const store = new AppStore();

  const threeContainer = document.getElementById('threeContainer')!;
  const sceneOverlayMount = document.getElementById('sceneOverlayMount')!;
  const subtitleMount = document.getElementById('subtitleMount')!;
  const topBarMount = document.getElementById('topBarMount')!;
  const inspectorMount = document.getElementById('inspectorMount')!;
  const timelineMount = document.getElementById('timelineMount')!;
  const explainerModalMount = document.getElementById('explainerModalMount')!;

  let overlay: SceneOverlay | null = null;

  const scene = new VoxelPrismScene(threeContainer, store, (hit) => {
    overlay?.setVoxelHover(hit);
  });

  overlay = new SceneOverlay(sceneOverlayMount, store, (preset) => {
    scene.setCameraPreset(preset);
  });

  const explainerModal = new ExplainerModal(explainerModalMount, (open) => {
    if (open) {
      store.setPlaying(false);
    }
  });

  new TopBar(
    topBarMount,
    store,
    (text, label) => {
      void copyText(text, label);
    },
    () => {
      explainerModal.open(false);
    }
  );
  new StepSubtitleBar(subtitleMount, store);
  new LaneInspector(inspectorMount, store);
  new TimelineDock(timelineMount, store);

  // Global keyboard shortcuts (ignored while typing inside inputs/selects)
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      explainerModal.toggle();
      return;
    }

    if (explainerModal.isOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        explainerModal.close();
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (store.getState().resultA) store.togglePlay();
    } else if (e.code === 'ArrowRight' && e.shiftKey) {
      e.preventDefault();
      store.goToNextBlock();
    } else if (e.code === 'ArrowLeft' && e.shiftKey) {
      e.preventDefault();
      store.goToPrevBlock();
    } else if (e.key === ']' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      store.goToNextBlock();
    } else if (e.key === '[' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      store.goToPrevBlock();
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      if (store.getState().resultA) {
        store.goToStep(store.getState().currentStep + 1, true);
      }
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      if (store.getState().resultA) {
        store.goToStep(store.getState().currentStep - 1, true);
      }
    } else if (e.code === 'Home') {
      e.preventDefault();
      if (store.getState().resultA) {
        store.setPlaying(false);
        store.goToStep(0, false);
      }
    } else if (e.key === '1') {
      store.setMode('raw');
    } else if (e.key === '2') {
      store.setMode('avalanche');
    } else if (e.key === '3') {
      store.setMode('delta');
    }
  });
}

bootstrap();
