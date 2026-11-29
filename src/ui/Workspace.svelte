<script lang="ts">
  import PlanPanel from './PlanPanel.svelte';
  import { app } from './state.svelte';
</script>

<main class="workspace">
  <section aria-labelledby="col-plan">
    <h2 id="col-plan">Plan d'adressage</h2>
    {#if app.project && app.project.mode === 'project'}
      <PlanPanel project={app.project} />
    {/if}
  </section>
  <section aria-labelledby="col-devices"><h2 id="col-devices">Équipements</h2></section>
  <section aria-labelledby="col-output"><h2 id="col-output">Configuration générée</h2></section>
</main>

<style>
  .workspace { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; padding: 1rem; }
  section { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 1rem; min-height: 12rem; min-width: 0; }
  h2 { font-size: 1rem; }
  @media (max-width: 900px) { .workspace { grid-template-columns: 1fr; } }
</style>
