<script lang="ts">
  import { SvelteFlowProvider } from '@xyflow/svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { formFocus, hostFocus } from '../state.svelte';
  import { clearAnalysis, schema, setView, show, VIEWS } from './schema.svelte';
  import SchemaCanvas from './SchemaCanvas.svelte';
  import SchemaPanel from './SchemaPanel.svelte';
  import Segmented from '../forms/Segmented.svelte';
  import SchemaToolbar from './SchemaToolbar.svelte';
  import TraceBox from './TraceBox.svelte';
  import { isTracing } from './tracing.svelte';

  /** Schéma du réseau : outils, tableau, détails de ce qui est choisi. */
  let title = $state<HTMLElement>();
  onMount(() => {
    if (formFocus.pending) title?.focus();
    formFocus.pending = false;
  });
  // Autre chose de choisi : le chemin et la panne simulée ne le concernent plus.
  const picked = $derived([...schema.picked, ...schema.cables].join('\n'));
  $effect(() => {
    void picked;
    return clearAnalysis;
  });
  // Alerte d'une machine choisie dans la barre : elle est montrée, et le focus va au champ à corriger.
  $effect(() => {
    const at = hostFocus.at;
    if (!at || !schema.nodes.some((n) => n.id === at.id)) return;
    hostFocus.at = null;
    schema.panel = true;
    untrack(() => show([at.id]));
    void tick().then(() => {
      const field = document.querySelector<HTMLElement>(`[data-host-field="${CSS.escape(at.field)}"]`);
      (field?.matches('input, select') ? field : field?.querySelector<HTMLElement>('input:checked') ?? document.getElementById('schema-panel-title'))?.focus();
    });
  });
  const nothing = $derived(schema.kept && !schema.kept.devices.size);
  const map = $derived(schema.mapShown);
</script>

<h2 class="visually-hidden" tabindex="-1" bind:this={title}>Schéma du réseau</h2>
<SvelteFlowProvider>
  <SchemaToolbar />
  <div class="body" class:alone={!schema.panel && !isTracing()}>
    <div class="stage">
      <SchemaCanvas />
      <div class="views"><Segmented label="Vue du schéma" options={VIEWS} bind:value={() => schema.view, (v) => v && setView(v)} /></div>
      {#if nothing}
        <p class="none" role="status">Aucun équipement ne correspond. <button type="button" class="small" onclick={() => (schema.filter = '')}>Tout montrer</button></p>
      {/if}
      <!-- data-keep-draft : zoomer pour voir un port n’annule pas le câble en cours. -->
      <div class="view" role="group" aria-label="Vue" data-keep-draft>
        <button type="button" class="icon-btn" aria-label="Agrandir" title="Agrandir" onclick={() => schema.camera?.zoom(1)}><span class="sign">+</span></button>
        <button type="button" class="icon-btn" aria-label="Réduire" title="Réduire" onclick={() => schema.camera?.zoom(-1)}><span class="sign">−</span></button>
        <button type="button" class="icon-btn" aria-label="Voir tout le réseau" title="Voir tout le réseau" onclick={() => schema.camera?.fit()}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" /></svg>
        </button>
        <button type="button" class="icon-btn" aria-label="{map ? 'Cacher' : 'Montrer'} la vue d’ensemble" title="{map ? 'Cacher' : 'Montrer'} la vue d’ensemble" onclick={() => (schema.map = !map)}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 4h14v12H3zM10 10h7v6h-7z" /></svg>
        </button>
        <button type="button" class="icon-btn" aria-label="{schema.panel ? 'Cacher' : 'Montrer'} les détails" title="{schema.panel ? 'Cacher' : 'Montrer'} les détails" onclick={() => (schema.panel = !schema.panel)}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M3 4h14v12H3zM12 4v12" /></svg>
        </button>
      </div>
    </div>
    {#if schema.panel || isTracing()}
      <div class="side">
        {#if isTracing()}<TraceBox />{/if}
        {#if schema.panel}<SchemaPanel />{/if}
      </div>
    {/if}
  </div>
</SvelteFlowProvider>
<p class="visually-hidden" role="status">{schema.said}</p>

<style>
  .views { position: absolute; z-index: 5; top: 0.75rem; left: 0.75rem; display: grid; }
  .body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) clamp(17rem, 24%, 22rem); }
  .alone { grid-template-columns: minmax(0, 1fr); }
  .side { display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--border); background: var(--surface); }
  .side > :global(aside) { flex: 1; }
  .stage { position: relative; display: grid; min-height: 0; min-width: 0; }
  .view { position: absolute; top: 0.75rem; right: 0.75rem; z-index: 5; display: flex; flex-direction: column; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); overflow: hidden; }
  .view button { border-radius: 0; }
  .sign { font-size: 1.2rem; }
  path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .none { position: absolute; z-index: 5; left: 50%; top: 1rem; translate: -50% 0; margin: 0; padding: 0.45rem 0.8rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); font-size: 0.9rem; width: max-content; }
  @media (max-width: 56.25rem) { .body { grid-template-columns: minmax(0, 1fr); } .stage { height: 75dvh; } }
</style>
