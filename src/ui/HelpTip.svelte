<script lang="ts">
  import { tick } from 'svelte';
  import { HELP, type HelpKey } from './help';

  /**
   * Bouton d'aide contextuelle (icône « i » dans un cercle ouvert, dessinée), placé après un libellé (jamais à l'intérieur d'un <label>).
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
    bind:this={button} onmouseenter={show} onfocus={show} onblur={hide} {onclick}><svg class="icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle class="fill" cx="8" cy="8" r="7.2" /><path class="arc" d="M10.6 2.4A6.2 6.2 0 1 0 14 6.4" />
      <path class="stem" d="M8 7.3v3.9" /><circle class="point" cx="8" cy="4.9" r="0.95" /></svg></button>
  <span class="bubble" role="tooltip" {id} hidden={!open} bind:this={bubble} onmouseenter={show}
    style:top="{top}px" style:left="{left}px">{HELP[help]}</span>
</span>

<style>
  .helptip { display: inline-flex; flex: none; vertical-align: middle; }
  /* Zone cliquable de 24 × 24 px (WCAG 2.5.8) autour d'une icône discrète de 1 em. */
  .help-btn {
    width: 24px; height: 24px; padding: 0; border: none; border-radius: 50%; background: transparent;
    display: inline-grid; place-items: center; margin: -4px 0 0 0.25em; vertical-align: middle;
  }
  /* « i » dans un cercle laissé ouvert en haut à droite ; bulle ouverte : disque plein couleur d'accent. */
  .icon { width: 1em; height: 1em; color: var(--muted); overflow: visible; translate: 0 2px; /* compense la marge haute du bouton */ }
  .icon .fill { fill: transparent; }
  .icon .arc, .icon .stem { fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; }
  .icon .point { fill: currentColor; }
  .help-btn:hover .icon, .help-btn:focus-visible .icon { color: var(--accent); }
  .help-btn[data-open='true'] .fill { fill: var(--accent); }
  .help-btn[data-open='true'] .arc { stroke: var(--accent); }
  .help-btn[data-open='true'] .icon { color: var(--accent-text); }
  @media (forced-colors: active) {
    .icon, .help-btn:hover .icon, .help-btn:focus-visible .icon { color: ButtonText; }
    .help-btn[data-open='true'] .fill { fill: Highlight; }
    .help-btn[data-open='true'] .arc { stroke: Highlight; }
    .help-btn[data-open='true'] .icon { color: HighlightText; }
  }
  .bubble {
    position: fixed; z-index: 20; width: max-content; max-width: min(22rem, calc(100vw - 16px));
    padding: 0.5rem 0.7rem; border-radius: 6px; background: var(--text); color: var(--bg);
    font-size: 0.82rem; font-weight: 400; line-height: 1.4; text-align: left; white-space: normal;
    box-shadow: 0 4px 14px rgb(0 0 0 / 0.25);
  }
  .bubble[hidden] { display: none; }
</style>
