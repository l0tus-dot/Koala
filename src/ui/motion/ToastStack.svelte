<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { rise } from './motion';
  import { clearToasts, closeToast, pauseToasts, toasts, undoToast } from './toasts.svelte';

  let region = $state<HTMLElement>();
  let hover = $state(false);
  let focus = $state(false);
  let hidden = $state(document.hidden);
  /** Pile déployée : tous les messages lisibles, minuteries arrêtées. */
  const open = $derived(hover || focus);
  $effect(() => pauseToasts((open && toasts.list.length > 0) || hidden));
  // Message parti sous le pointeur ou avec le focus : aucun événement sûr ne le dit, on regarde où est le focus.
  $effect(() => {
    if (!toasts.list.length) hover = false;
    void tick().then(() => {
      const at = document.activeElement;
      focus = !!region?.contains(at) && !at?.closest('[inert]');
    });
  });
  onMount(() => () => { clearToasts(); pauseToasts(false); });

  /** D'où venait le focus : il y retourne quand le dernier message se ferme. */
  let before: HTMLElement | null = null;
  function focusIn(e: FocusEvent) {
    if (!focus) before = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
    focus = true;
  }
  function close(id: number) {
    const i = toasts.list.findIndex((t) => t.id === id);
    closeToast(id);
    if (!focus) return;
    const rest = toasts.list[Math.min(i, toasts.list.length - 1)];
    const to = rest ? region?.querySelector<HTMLElement>(`[data-toast="${rest.id}"] .close`) : before;
    if (to?.isConnected) to.focus();
  }

  /** Ctrl+Z hors d'un champ de texte : annule la dernière suppression. */
  function onkeydown(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
    if ((e.target as Element).closest?.('input:not([type="checkbox"], [type="radio"]), textarea, select, dialog')) return;
    const last = toasts.list.find((t) => t.undo);
    if (!last) return;
    e.preventDefault();
    undoToast(last.id);
  }
</script>

<svelte:window {onkeydown} />
<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

<!-- Annonces à part : chaque message y entre une seule fois, quoi que fasse la pile à l'écran. -->
<div class="visually-hidden" role="log" aria-live="polite" aria-relevant="additions">
  {#each toasts.list as t (t.id)}<p>{t.text}.{t.undo ? ' Ctrl+Z pour annuler.' : ''}</p>{/each}
</div>

<section bind:this={region} class="toasts" class:open aria-label="Messages" style:--count={toasts.list.length}
  onfocusin={focusIn} onfocusout={(e) => (focus = e.currentTarget.contains(e.relatedTarget as Node | null))}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="scroll" onpointerenter={() => (hover = true)} onpointerleave={() => (hover = false)}>
  <ol role="list">
    {#each toasts.list as t, i (t.id)}
      <li data-toast={t.id} style:--i={i} class:behind={i > 2} inert={!open && i > 0}>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="toast" transition:rise
          onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(t.id); } }}>
          <span class="text" title={t.text}>{t.text}</span>
          {#if t.undo}<button type="button" class="quiet" title="Ctrl+Z" aria-label="Annuler : {t.text}" onclick={() => undoToast(t.id)}>Annuler</button>{/if}
          <button type="button" class="icon-btn close" aria-label="Fermer : {t.text}" title="Fermer" onclick={() => close(t.id)}>✕</button>
        </div>
      </li>
    {/each}
  </ol>
  </div>
</section>

<style>
  /* Le plus récent devant, les suivants dépassent derrière lui ; déployée, la pile devient une colonne. */
  .toasts { --h: 3.25rem; --gap: 0.5rem; position: fixed; right: 1.25rem; bottom: calc(1.25rem + var(--dock-gap, 0px)); z-index: 8; width: min(22rem, 100vw - 2.5rem); pointer-events: none; }
  /* Longue rafale : la colonne défile, en partant du plus récent (en bas). */
  .scroll { display: flex; flex-direction: column-reverse; max-height: calc(100dvh - 6rem); pointer-events: none; }
  .scroll:has(li) { pointer-events: auto; }
  .open .scroll { overflow-y: auto; }
  ol { flex: none; position: relative; margin: 0; padding: 0; list-style: none; height: calc(var(--h) + min(var(--count) - 1, 2) * 0.55rem); }
  .open ol { height: calc(var(--count) * (var(--h) + var(--gap))); }
  li {
    position: absolute; inset: auto 0 0; z-index: calc(100 - var(--i)); transform-origin: 50% 100%;
    transform: translateY(calc(var(--i) * -0.55rem)) scale(calc(1 - var(--i) * 0.05));
    transition: transform var(--motion-slow) var(--ease-out), opacity var(--motion-base);
  }
  .behind { opacity: 0; }
  .open li { transform: translateY(calc(var(--i) * -1 * (var(--h) + var(--gap)))); opacity: 1; }
  .toast {
    display: flex; align-items: center; gap: 0.5rem; box-sizing: border-box; height: var(--h); padding: 0 0.5rem 0 1rem;
    background: var(--surface); border: 1px solid var(--field-border); border-radius: 6px;
  }
  .text { flex: 1; min-width: 0; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; line-height: 1.25; font-weight: 600; }
</style>
