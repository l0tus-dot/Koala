<script lang="ts">
  import { tick } from 'svelte';
  import DecorChoice from './DecorChoice.svelte';
  import Marked from './Marked.svelte';
  import Segmented from './forms/Segmented.svelte';
  import { OPTIONS, defaultSettings, isValid, type Option, type OptionId } from './settings-list';
  import { settings } from './settings.svelte';

  /** Une option de la page « Paramètres » : son contrôle découle de son type (settings-list.ts). */
  let { id, query = '' }: { id: OptionId; query?: string } = $props();
  const uid = $props.id();
  // Le type précis de chaque option est vérifié par isValid : ici, toutes passent par le même chemin.
  const store = settings as Record<string, unknown>;
  const option: Option = $derived(OPTIONS[id]);
  const initial = $derived(defaultSettings()[id]);
  const idle = $derived(option.idle?.(store));

  /** Curseur en cours de réglage, ou texte refusé : montré, pas encore appliqué. */
  let typed = $state<string | null>(null);
  $effect(() => {
    void store[id];
    typed = null;
  });
  const refused = $derived(option.type === 'text' && typed !== null && option.check(typed));

  function typeText(v: string) {
    if (isValid(id, v)) {
      store[id] = v;
      typed = null;
    } else typed = v;
  }

  let row = $state<HTMLElement>();
  async function reset() {
    store[id] = initial;
    typed = null;
    await tick();
    // Le bouton disparaît : le focus va sur le réglage.
    row?.querySelector<HTMLElement>('input:checked, input')?.focus();
  }
</script>

<div class="row" class:wide={option.type === 'choice' && option.preview} data-option={id} bind:this={row}>
  <div class="text">
    {#if option.type === 'choice'}<span class="name"><Marked text={option.label} {query} /></span>{:else}<label class="name" for={uid}><Marked text={option.label} {query} /></label>{/if}
    {#if option.help}<p class="hint" id="{uid}-help">{option.help}</p>{/if}
    {#if idle}<p class="idle">{idle}</p>{/if}
    {#if refused}<p class="field-err" id="{uid}-err" role="alert">{refused} « {store[id]} » est gardé.</p>{/if}
  </div>
  <div class="control">
    {#if store[id] !== initial || typed !== null && option.type === 'text'}
      <button type="button" class="small" onclick={reset}>Rétablir{' '}<span class="visually-hidden">{option.label}</span></button>
    {/if}
    {#if option.type === 'toggle'}
      <span class="check"><input type="checkbox" id={uid} aria-describedby={option.help && `${uid}-help`}
        checked={store[id] === true} onchange={(e) => (store[id] = e.currentTarget.checked)} /></span>
    {:else if option.type === 'choice' && option.preview}
      <DecorChoice bind:value={() => store[id] as string, (v) => (store[id] = v)} label={option.label} describedby={option.help && `${uid}-help`} />
    {:else if option.type === 'choice'}
      <Segmented bind:value={() => store[id] as string, (v) => (store[id] = v)} options={[...option.options]} label={option.label}
        describedby={option.help && `${uid}-help`} />
    {:else if option.type === 'range'}
      {@const value = typed === null ? (store[id] as number | null) : Number(typed)}
      {@const said = value === null ? 'Automatique' : `${Math.round(value)} ${option.unit}`}
      <output for={uid}>{said}</output>
      <!-- Appliqué en relâchant : la page change de taille, le curseur fuirait sous le doigt. -->
      <input type="range" id={uid} min={option.min} max={option.max} step={option.step} value={value ?? (option.min + option.max) / 2}
        aria-valuetext={said} aria-describedby={option.help && `${uid}-help`}
        oninput={(e) => (typed = e.currentTarget.value)} onchange={(e) => (store[id] = Number(e.currentTarget.value))} />
    {:else}
      <input type="text" id={uid} maxlength={option.maxlength} autocomplete="off" spellcheck="false" autocapitalize="off" value={typed ?? store[id]}
        aria-invalid={refused ? 'true' : undefined} aria-describedby={refused ? `${uid}-err` : option.help && `${uid}-help`}
        oninput={(e) => typeText(e.currentTarget.value)} />
    {/if}
  </div>
</div>

<style>
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.5rem; padding: 0.75rem 1rem; }
  .row:not(:first-child) { border-top: 1px solid var(--border); }
  .text { flex: 1 1 16rem; min-width: 0; }
  .wide { position: relative; }
  .wide .text { padding-right: 6rem; }
  .wide .control { flex: 1 0 100%; }
  /* En haut à droite : son arrivée ne déplace pas les vignettes. */
  .wide .small { position: absolute; top: 0.75rem; right: 1rem; }
  .name { font-weight: 600; }
  label.name { cursor: pointer; }
  .hint { margin: 0.1rem 0 0; max-width: 60ch; }
  .idle { margin: 0.2rem 0 0; font-size: 0.85rem; color: var(--warn); }
  .field-err { margin: 0.4rem 0 0; }
  .control { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.5rem 0.75rem; margin-left: auto; max-width: 100%; }
  output { min-width: 6rem; text-align: right; font-variant-numeric: tabular-nums; }
  input[type='range'] { width: 11rem; min-inline-size: 0; margin: 0; cursor: pointer; }
  input[type='text'] { width: 11rem; }
</style>
