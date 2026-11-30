<script lang="ts">
  import { tick } from 'svelte';
  import { HELP, type HelpKey } from './help';

  /**
   * Bouton « ? » d'aide contextuelle, placé après un libellé (jamais à l'intérieur d'un <label>).
   * La bulle (role="tooltip", reliée par aria-describedby) s'ouvre au survol, au focus clavier et au clic
   * (le clic l'épingle, utile au doigt) ; Échap, la perte du focus ou un clic ailleurs la ferment.
   * Elle est positionnée en fixed et repliée au-dessus ou à gauche pour rester dans la fenêtre.
   */
  let { help, label }: { help: HelpKey; label: string } = $props();
  const id = $props.id();
  const MARGIN = 8;
  const GAP = 6;

  let open = $state(false);
  let pinned = $state(false);
  let wrap = $state<HTMLElement>();
  let button = $state<HTMLButtonElement>();
  let bubble = $state<HTMLElement>();
  let top = $state(0);
  let left = $state(0);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;

  async function show() {
    clearTimeout(hideTimer);
    open = true;
    await tick();
    place();
  }

  function hide() {
    clearTimeout(hideTimer);
    open = false;
    pinned = false;
  }

  /** Sous le bouton, aligné à gauche ; au-dessus s'il déborde en bas, décalé à gauche s'il déborde à droite. */
  function place() {
    if (!button || !bubble) return;
    const b = button.getBoundingClientRect();
    const t = bubble.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let y = b.bottom + GAP;
    if (y + t.height > vh - MARGIN && b.top - GAP - t.height >= MARGIN) y = b.top - GAP - t.height;
    let x = b.left;
    if (x + t.width > vw - MARGIN) x = b.right - t.width;
    x = Math.max(MARGIN, Math.min(x, vw - MARGIN - t.width));
    top = Math.max(MARGIN, y);
    left = x;
  }

  function onclick() {
    if (open && pinned) hide();
    else {
      pinned = true;
      show();
    }
  }

  function onleave() {
    if (pinned) return;
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (open = false), 120);
  }

  function onkeydown(e: KeyboardEvent) {
    if (open && e.key === 'Escape') {
      e.stopPropagation();
      hide();
    }
  }

  function onpointerdown(e: PointerEvent) {
    if (open && wrap && !wrap.contains(e.target as Node)) hide();
  }

  // Bulle ouverte : elle suit le bouton pendant le défilement (même d'une colonne) et le redimensionnement.
  $effect(() => {
    if (!open) return;
    const follow = () => place();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  });

  $effect(() => () => clearTimeout(hideTimer));
</script>

<svelte:window onkeydown={onkeydown} onpointerdown={onpointerdown} />

<span class="helptip" bind:this={wrap} onmouseleave={onleave} role="presentation">
  <button type="button" class="help-btn" aria-label="Aide : {label}" aria-describedby={id} aria-expanded={open}
    bind:this={button} onmouseenter={show} onfocus={show} onblur={hide} {onclick}>?</button>
  <span class="bubble" role="tooltip" {id} hidden={!open} bind:this={bubble} onmouseenter={show}
    style:top="{top}px" style:left="{left}px">{HELP[help]}</span>
</span>

<style>
  .helptip { display: inline-flex; flex: none; vertical-align: middle; }
  .help-btn {
    width: 1.25rem; height: 1.25rem; padding: 0; border-radius: 50%; font-size: 0.75rem; font-weight: 700; line-height: 1;
    display: inline-grid; place-items: center; color: var(--accent); border-color: currentColor; background: var(--surface);
  }
  .help-btn[aria-expanded='true'] { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  .bubble {
    position: fixed; z-index: 20; width: max-content; max-width: min(22rem, calc(100vw - 16px));
    padding: 0.5rem 0.7rem; border-radius: 6px; background: var(--text); color: var(--bg);
    font-size: 0.82rem; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .bubble[hidden] { display: none; }
</style>
