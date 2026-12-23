<script lang="ts">
  import { onMount } from 'svelte';
  import { DEVICE_KINDS, HOST_KINDS } from '../devices';
  import DeviceIcon from '../DeviceIcon.svelte';
  import { add, nameOf, schema, type AddMenu } from './schema.svelte';

  /** Que poser à cet endroit ? Ouvert par un double-clic, ou par un câble lâché dans le vide. */
  /** onclose(true) : fermé par Échap, le focus revient au schéma ; sinon il reste où l'utilisateur l'a mis. */
  let { menu, onclose }: { menu: AddMenu; onclose: (back: boolean) => void } = $props();
  // Deux machines ne se relient pas : depuis l'une d'elles, seulement un équipement.
  const kinds = $derived(menu.only ? HOST_KINDS : schema.hostById.has(menu.from ?? '') ? DEVICE_KINDS : [...DEVICE_KINDS, ...HOST_KINDS]);
  let root = $state<HTMLElement>();
  onMount(() => root?.querySelector('button')?.focus());

  function onkeydown(e: KeyboardEvent) {
    const all = [...root!.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') onclose(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<div bind:this={root} class="menu" role="menu" tabindex="-1" aria-label={menu.from ? `Équipement à relier à ${nameOf(menu.from)}` : menu.only ? 'Machine à ajouter' : 'Équipement à poser ici'}
  style:left="{menu.x}px" style:top="{menu.y}px" {onkeydown}
  onfocusout={(e) => { if (e.relatedTarget && !root?.contains(e.relatedTarget as Node)) onclose(false); }}>
  <p aria-hidden="true">{menu.from ? `Relier ${nameOf(menu.from)} à un nouveau` : menu.only ? 'Ajouter un' : 'Poser ici un'}</p>
  {#each kinds as { kind, label } (kind)}
    <button type="button" role="menuitem" class="act item" onclick={() => add(kind, menu.at, menu.from, menu.port)}><DeviceIcon {kind} />{label}</button>
  {/each}
</div>

<style>
  .menu { position: absolute; z-index: 7; min-width: 11rem; padding: 0.3rem; border: 1px solid var(--field-border); border-radius: 8px; background: var(--surface); }
  p { margin: 0.1rem 0.5rem 0.3rem; font-size: 0.82rem; color: var(--muted); }
  .item { width: 100%; display: flex; align-items: center; gap: 0.6rem; padding: 0.4rem 0.5rem; background: none; text-align: left; }
  .item:is(:hover, :focus-visible) { background: var(--marker); color: var(--marker-ink); }
</style>
