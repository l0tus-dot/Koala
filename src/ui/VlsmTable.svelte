<script lang="ts">
  import { untrack } from 'svelte';
  import CopyLabel from './motion/CopyLabel.svelte';
  import { cascade } from './motion/motion';
  import { vlsmTableText, type VlsmRow } from '../addressing/vlsm';

  let { rows }: { rows: VlsmRow[] } = $props();
  let copied = $state(false);
  let failed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    try {
      await navigator.clipboard.writeText(vlsmTableText(rows));
    } catch {
      copied = false;
      failed = true;
      return;
    }
    failed = false;
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
</script>

<!-- Zone de défilement atteignable au clavier (flèches) et nommée : le tableau peut être plus large que l'écran. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="scroll" tabindex="0" role="region" aria-label="Résultat VLSM">
  <table>
    <caption class="visually-hidden">Sous-réseaux calculés par l'assistant VLSM</caption>
    <thead>
      <tr>
        <th scope="col">Nom</th><th scope="col">Hôtes demandés</th><th scope="col">Taille</th><th scope="col">Réseau/CIDR</th><th scope="col">Masque</th>
        <th scope="col">1re utilisable</th><th scope="col">Dernière utilisable</th><th scope="col">Broadcast</th><th scope="col">Passerelle</th>
        <th scope="col">Perdues</th><th scope="col">Utilisation</th>
      </tr>
    </thead>
    <tbody {@attach (el) => untrack(() => cascade(el))}>
      {#each rows as r (r.network)}
        <tr class:full={r.nearlyFull}>
          <td>{r.label}{#if r.nearlyFull}<br /><small>Plus de 90 % utilisé : aucune marge pour de nouveaux postes.</small>{/if}</td><td>{r.hostsWanted}</td><td>{r.blockSize}</td><td>{r.network}/{r.prefix}</td>
          <td>{r.mask}</td><td>{r.firstUsable}</td><td>{r.lastUsable}</td><td>{r.broadcast}</td>
          <td>{r.gateway}</td><td>{r.wasted}</td><td>{Math.round(r.usagePct)} %</td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<div class="actions vlsm-actions">
  <button type="button" class="small" onclick={copy}><CopyLabel done={copied} /> le tableau</button>
  <!-- Zone d'annonce toujours présente : seul son texte change. -->
  <span role="status" class:failed>{copied ? 'Tableau copié.' : failed ? 'Copie impossible : sélectionne le tableau et copie-le à la main.' : ''}</span>
</div>

<style>
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; font-size: 0.85rem; white-space: nowrap; }
  th, td { padding: 0.3rem 0.5rem; border-bottom: 1px solid var(--border); text-align: left; }
  tr.full td { background: var(--warn-bg); }
  .failed { color: var(--danger); }
  .actions { align-items: center; }
</style>
