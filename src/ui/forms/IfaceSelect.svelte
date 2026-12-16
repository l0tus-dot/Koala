<script lang="ts">
  import { getModel } from '../../catalog/models';

  /** Liste les interfaces du modèle ; une valeur absente du modèle reste affichée (la validation la signale). */
  let { value = $bindable(), model, label, describedby, id }:
    { value: string; model: string; label: string; describedby?: string; id?: string } = $props();
  const options = $derived(getModel(model)?.interfaces ?? []);
</script>

<select class="w-short" {id} aria-label={label} aria-describedby={describedby} bind:value>
  {#if !options.includes(value)}
    <option value={value}>{value || '(choisir)'}{value ? ' (absente du modèle)' : ''}</option>
  {/if}
  {#each options as name (name)}
    <option value={name}>{name}</option>
  {/each}
</select>
