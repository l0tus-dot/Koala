<script lang="ts">
  import { tick } from 'svelte';
  import DecorChoice from './DecorChoice.svelte';
  import Marked from './Marked.svelte';
  import { OPTIONS, choicesOf, defaultSettings, isValid, valueText, type Option, type OptionId } from './settings-list';
  import type { Search } from './settings-search';
  import { restore, settings } from './settings.svelte';

  /**
   * Une option de la page « Paramètres » : son nom en titre, puis une phrase que le choix termine. Le contrôle
   * découle du type (settings-list.ts). onaim : option survolée ou au focus, pour l'aperçu. search : recherche qui l'a
   * trouvée, avec where, sa catégorie.
   */
  let { id, search, where, onaim }: { id: OptionId; search?: Search | null; where?: string; onaim?: (id: OptionId) => void } = $props();
  const query = $derived(search?.inText ?? '');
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
  const describedby = $derived([refused && `${uid}-err`, option.help && `${uid}-help`].filter(Boolean).join(' ') || undefined);

  function typeText(v: string) {
    if (isValid(id, v)) {
      store[id] = v;
      typed = null;
    } else typed = v;
  }

  /** Choix fait ici : le coup de surligneur ne se joue pas quand la ligne ne fait qu'apparaître (recherche). */
  let chosen = $state(false);
  let row = $state<HTMLElement>();
  async function reset() {
    if (store[id] !== initial) restore(id);
    typed = null;
    await tick();
    // Le bouton disparaît : le focus va sur le réglage.
    row?.querySelector<HTMLElement>('input:checked, input')?.focus();
  }
</script>

<div class="row" class:chosen onanimationend={() => (chosen = false)} data-option={id} bind:this={row} role="presentation" onpointerenter={() => onaim?.(id)} onfocusin={() => onaim?.(id)}>
  <div class="head">
  <h3>{#if option.type === 'range' || option.type === 'text'}<label for={uid}><Marked text={option.label} query={search?.inLabel ?? ''} /></label>{:else}<Marked text={option.label} query={search?.inLabel ?? ''} />{/if}</h3>
  {#if where}<span class="where">{where}</span>{/if}
  </div>
  <div class="phrase">
    <span class="say"><Marked text={option.say} {query} /></span>
    {#if option.type === 'choice' && option.preview}
      <DecorChoice bind:value={() => store[id] as string, (v) => (store[id] = v)} label={option.label} {describedby} {query} />
    {:else if option.type === 'toggle' || option.type === 'choice'}
      <div class="choices" role="radiogroup" aria-label={option.label} aria-describedby={describedby}>
        {#each choicesOf(option) as c (c.value)}
          <!-- data-text : place du mot en gras réservée, rien ne bouge en choisissant. -->
          <label class="choice" data-text={c.label}><input type="radio" name={uid} checked={store[id] === c.value} onchange={() => { chosen = true; store[id] = c.value; }} /><Marked text={c.label} {query} /></label>
        {/each}
      </div>
    {:else if option.type === 'range'}
      {@const value = typed === null ? (store[id] as number | null) : Number(typed)}
      {@const said = valueText(id, value)}
      <output class="choice on" for={uid}>{said}</output>
      <!-- Appliqué en relâchant : la page change de taille, le curseur fuirait sous le doigt. -->
      <input type="range" id={uid} min={option.min} max={option.max} step={option.step} value={value ?? (option.min + option.max) / 2}
        aria-valuetext={said} aria-describedby={describedby}
        oninput={(e) => (typed = e.currentTarget.value)} onchange={(e) => (store[id] = Number(e.currentTarget.value))} />
    {:else}
      <input type="text" id={uid} maxlength={option.maxlength} autocomplete="off" spellcheck="false" autocapitalize="off" value={typed ?? store[id]}
        aria-invalid={refused ? 'true' : undefined} aria-describedby={describedby} oninput={(e) => typeText(e.currentTarget.value)} />
    {/if}
  </div>
  {#if option.help}<p class="hint" id="{uid}-help"><Marked text={option.help} {query} /></p>{/if}
  {#if idle}<p class="idle">{idle}</p>{/if}
  {#if refused}<p class="field-err" id="{uid}-err" role="alert">{refused} « {store[id]} » est gardé.</p>{/if}
  {#if store[id] !== initial || typed !== null && option.type === 'text'}
    <button type="button" class="quiet" onclick={reset}>Remettre « {valueText(id, initial)} »{' '}<span class="visually-hidden">{option.label}</span></button>
  {/if}
</div>

<style>
  .row { padding: 1.1rem 0 1.2rem; }
  .row:not(:first-child) { border-top: 1px solid var(--border); }
  /* Deux niveaux nets : le nom du réglage, grand et gras ; dessous, une phrase grise dont les choix portent un trait. */
  h3 { margin: 0 0 0.45rem; font-size: 1.2rem; line-height: 1.3; font-weight: 700; letter-spacing: -0.01em; }
  h3 label { cursor: pointer; }
  /* Résultat de recherche : sa catégorie, au bout de la ligne du nom. */
  .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 1rem; }
  .where { font-size: 0.9rem; color: var(--muted); }
  /* Surligner ne change pas la graisse : à chaque lettre tapée, le texte reste en place. */
  .row :global(mark) { font-weight: inherit; }
  :is(.say, .hint) :global(mark) { color: var(--text); }
  .phrase { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0.5rem 0.75rem; }
  .say { color: var(--muted); }
  .choices { display: contents; }
  .choice {
    position: relative; isolation: isolate; display: inline-grid; justify-items: center; padding: 0.25rem 0.8rem; min-block-size: max(2rem, var(--target-size));
    align-content: center; cursor: pointer;
  }
  .choice::before { content: ''; position: absolute; inset: -2px 0 2px; z-index: -1; background: var(--stroke-free); mask: var(--stroke) 0 0 / 100% 100%; }
  /* Choisi : second coup de surligneur, plus foncé, qui passe de gauche à droite. */
  .choice::after {
    content: attr(data-text); height: 0; overflow: hidden; visibility: hidden; font-weight: 700;
  }
  .choice:hover::before { background: var(--marker); }
  .choice:is(:has(:checked), .on) { font-weight: 700; }
  .choice:is(:has(:checked), .on)::before { background: var(--marker-2); }
  .chosen .choice:has(:checked)::before { animation: stroke var(--motion-base) var(--ease-out); }
  @keyframes stroke { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
  .choice:has(:focus-visible) { outline: 3px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
  .choice input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .on { min-width: 7.5rem; cursor: auto; font-variant-numeric: tabular-nums; }
  .hint { margin: 0.55rem 0 0; max-width: 62ch; font-size: 0.9rem; }
  .idle { margin: 0.4rem 0 0; font-size: 0.9rem; color: var(--warn); }
  .field-err { margin: 0.4rem 0 0; }
  .quiet { margin: 0.5rem 0 0 -0.4rem; }
  input[type='range'] { width: 14rem; max-width: 100%; min-inline-size: 0; margin: 0; align-self: center; cursor: pointer; }
  input[type='text'] { width: 9rem; font-weight: 700; }
  @media (prefers-reduced-motion: reduce) { .chosen .choice::before { animation: none !important; } }
  @media (forced-colors: active) { .choice { outline: 1px solid; } .choice:is(:has(:checked), .on) { outline: 2px solid Highlight; } }
</style>
