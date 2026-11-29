<script lang="ts">
  import type { Alert } from '../../validation/types';

  /** id : référencé par aria-describedby des champs concernés. */
  let { list, id }: { list: Alert[]; id?: string } = $props();
</script>

{#if list.length}
  <div class="field-alerts" {id}>
    {#each list as a}
      <p class={a.level === 'error' ? 'field-err' : 'field-warn'}>{a.message}</p>
    {/each}
  </div>
{/if}

<style>
  .field-alerts { grid-column: 1 / -1; flex-basis: 100%; }
</style>
