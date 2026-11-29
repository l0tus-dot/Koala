<script lang="ts">
  import type { Alert } from '../../validation/types';

  let { list }: { list: Alert[] } = $props();
</script>

{#each list as a}
  <p class={a.level === 'error' ? 'field-err' : 'field-warn'} role="alert">{a.message}</p>
{/each}
