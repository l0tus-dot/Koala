<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  /** Champ de recherche de l'application : « / » y mène, Échap ou ✕ l'efface. Le reste (role, aria-*) va au champ. */
  let { value = $bindable(), onkeydown, ...rest }: HTMLInputAttributes & { value: string } = $props();
  let input = $state<HTMLInputElement>();

  function onKey(e: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    onkeydown?.(e);
    if (e.key !== 'Escape' || !value || e.defaultPrevented) return;
    value = '';
    e.preventDefault();
  }
  function onShortcut(e: KeyboardEvent) {
    if (e.key !== '/' || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (e.target instanceof Element && e.target.closest('input:not([type="checkbox"], [type="radio"]), textarea, select')) return;
    e.preventDefault();
    input?.focus();
    input?.select();
  }
</script>

<svelte:window onkeydown={onShortcut} />

<div class="searchfield">
  <input type="text" autocomplete="off" spellcheck="false" autocapitalize="off" aria-keyshortcuts="/" {...rest} bind:this={input} bind:value onkeydown={onKey} />
  {#if value}
    <button type="button" aria-label="Effacer la recherche" title="Effacer (Échap)" onclick={() => { value = ''; input?.focus(); }}>✕</button>
  {:else}
    <kbd aria-hidden="true" title="Touche / pour chercher">/</kbd>
  {/if}
</div>
