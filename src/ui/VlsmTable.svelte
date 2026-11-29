<script lang="ts">
  import { vlsmTableText, type VlsmRow } from '../addressing/vlsm';

  let { rows }: { rows: VlsmRow[] } = $props();
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(vlsmTableText(rows));
    } catch {
      return;
    }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        <th>Nom</th><th>Hôtes demandés</th><th>Taille</th><th>Réseau/CIDR</th><th>Masque</th>
        <th>1re utilisable</th><th>Dernière utilisable</th><th>Broadcast</th><th>Passerelle</th>
        <th>Perdues</th><th>Utilisation</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r (r.network)}
        <tr class:full={r.nearlyFull}>
          <td>{r.label}</td><td>{r.hostsWanted}</td><td>{r.blockSize}</td><td>{r.network}/{r.prefix}</td>
          <td>{r.mask}</td><td>{r.firstUsable}</td><td>{r.lastUsable}</td><td>{r.broadcast}</td>
          <td>{r.gateway}</td><td>{r.wasted}</td><td>{Math.round(r.usagePct)} %</td>
        </tr>
        {#if r.nearlyFull}
          <tr class="note"><td colspan="11">{r.label} : Plus de 90 % utilisé : aucune marge pour de nouveaux postes.</td></tr>
        {/if}
      {/each}
    </tbody>
  </table>
</div>
<div class="actions">
  <button onclick={copy}>Copier le tableau</button>
  {#if copied}<span role="status">Tableau copié.</span>{/if}
</div>

<style>
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; font-size: 0.85rem; white-space: nowrap; }
  th, td { padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--border); text-align: left; }
  tr.full td { background: var(--warn-bg); }
  tr.note td { font-size: 0.8rem; }
  .actions { display: flex; gap: 0.6rem; align-items: center; margin-top: 0.6rem; }
</style>
