<script lang="ts">
  import { plural } from '../devices';
  import { nameOf, schema } from './schema.svelte';

  /** Ce qui serait coupé ou perdu sans l'élément choisi. Rien n'est modifié. */
  let { label }: { label: string } = $props();
  const r = $derived(schema.impact);
  const calm = $derived(!!r && !r.isolated.length && !r.lost.length);
</script>

<button type="button" class="small" aria-pressed={schema.broken} onclick={() => (schema.broken = !schema.broken)}>{label}</button>
<!-- Zone annoncée toujours présente : remplie après coup, elle se fait entendre. -->
<div role="status">
{#if r}
  <div class="result" class:loss={!calm}>
    {#if r.isolated.length}<p><strong>{plural(r.isolated.length, 'équipement')} {r.isolated.length > 1 ? 'seraient coupés' : 'serait coupé'}</strong> du reste : {r.isolated.slice(0, 8).map(nameOf).join(', ')}{r.isolated.length > 8 ? '…' : ''}.</p>
    {:else}<p>{calm ? 'Aucun équipement ne serait coupé du reste.' : 'Personne ne serait isolé, mais :'}</p>{/if}
    {#each r.lost as text, i (i)}<p>{text}</p>{/each}
    <p class="hint">D’après les câbles et les réglages du projet. Koala ne connaît ni les PC branchés, ni le spanning-tree.</p>
  </div>
{/if}
</div>
