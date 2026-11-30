<script lang="ts">
  import { tick } from 'svelte';
  import { HELP, type HelpKey } from './help';

  /**
   * Bouton « ? » d'aide contextuelle, placé après un libellé (jamais à l'intérieur d'un <label>).
   * La bulle (role="tooltip", reliée par aria-describedby) s'ouvre au survol, au focus clavier et au clic
   * (le clic l'épingle, utile au doigt) ; Échap, la perte du focus ou un clic ailleurs la ferment.
   * Elle est positionnée en fixed et repliée au-dessus ou à gauche pour rester dans la fenêtre.
   */
  /** label : libellé du champ ; helpLabel le remplace dans « Aide : … » (lignes répétées : « Ports (ligne 2) »). */
  let { help, label, helpLabel }: { help: HelpKey; label: string; helpLabel?: string } = $props();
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

  // Écouteurs posés seulement pendant que la bulle est ouverte : Échap et clic ailleurs la ferment,
  // et elle suit le bouton pendant le défilement (même d'une colonne) et le redimensionnement.
  $effect(() => {
    if (!open) return;
    const follow = () => place();
    const onkeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    const onpointerdown = (e: PointerEvent) => {
      if (wrap && !wrap.contains(e.target as Node)) hide();
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    window.addEventListener('keydown', onkeydown);
    window.addEventListener('pointerdown', onpointerdown);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      window.removeEventListener('keydown', onkeydown);
      window.removeEventListener('pointerdown', onpointerdown);
    };
  });

  $effect(() => () => clearTimeout(hideTimer));
</script>

<span class="helptip" bind:this={wrap} onmouseleave={onleave} role="presentation">
  <button type="button" class="help-btn" aria-label="Aide : {helpLabel ?? label}" aria-describedby={id} data-open={open}
    bind:this={button} onmouseenter={show} onfocus={show} onblur={hide} {onclick}><span class="dot" aria-hidden="true"><span class="glyph">?</span></span></button>
  <span class="bubble" role="tooltip" {id} hidden={!open} bind:this={bubble} onmouseenter={show}
    style:top="{top}px" style:left="{left}px">{HELP[help]}</span>
</span>

<style>
  .helptip { display: inline-flex; flex: none; vertical-align: middle; }
  /* Zone cliquable de 24 × 24 px (WCAG 2.5.8) autour d'une pastille discrète d'environ 0,85 em. */
  .help-btn {
    width: 24px; height: 24px; padding: 0; border: none; border-radius: 50%; background: transparent;
    display: inline-grid; place-items: center; margin: -4px 0 -4px 0.25em; vertical-align: middle;
  }
  .dot {
    width: 0.85em; height: 0.85em; box-sizing: border-box; border-radius: 50%; border: 1px solid currentColor;
    background: transparent; display: grid; place-items: center; color: var(--muted);
  }
  .glyph { font-size: 0.62em; font-weight: 700; line-height: 1; }
  .help-btn:hover .dot, .help-btn:focus-visible .dot { color: var(--accent); }
  .help-btn[data-open='true'] .dot { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  .bubble {
    position: fixed; z-index: 20; width: max-content; max-width: min(22rem, calc(100vw - 16px));
    padding: 0.5rem 0.7rem; border-radius: 6px; background: var(--text); color: var(--bg);
    font-size: 0.82rem; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .bubble[hidden] { display: none; }
</style>
