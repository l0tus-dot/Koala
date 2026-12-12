<script lang="ts">
  import { networkInfo } from '../../addressing/ip';
  import type { Vlan } from '../../model/types';

  /** Détails calculés du réseau d'un VLAN ; rien si son réseau est vide ou illisible. gateway : montre aussi la passerelle. */
  let { vlan, gateway = false }: { vlan: Vlan; gateway?: boolean } = $props();
  const info = $derived(networkInfo(vlan.network, vlan.gateway));
  const count = (n: number) => n.toLocaleString('fr-FR');
</script>

{#if info}
  <dl class="vlan-details">
    <div><dt>Adresses utilisables</dt> <dd>{count(info.usable)}{info.hosts < info.usable ? `, dont ${count(info.hosts)} pour les postes` : ''}</dd></div>
    <div><dt>Plage</dt> <dd>{info.first} à {info.last}</dd></div>
    {#if gateway}<div><dt>Passerelle</dt> <dd>{vlan.gateway?.trim() || 'aucune'}</dd></div>{/if}
    <div><dt>Masque</dt> <dd>{info.mask}</dd></div>
    <div><dt>Diffusion (broadcast)</dt> <dd>{info.broadcast}</dd></div>
  </dl>
{/if}

<style>
  /* Colonnes de même largeur : les valeurs s'alignent d'un VLAN à l'autre. */
  .vlan-details { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr)); gap: 0.3rem 1rem; margin: 0; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  dt { color: var(--muted); font-size: 0.78rem; }
  dd { margin: 0; }
  /* Téléphone : une ligne par détail, intitulé à gauche et valeur à droite. */
  @media (max-width: 600px) {
    .vlan-details { gap: 0.15rem; }
    .vlan-details div { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; column-gap: 0.75rem; }
    dd { margin-left: auto; text-align: right; }
  }
</style>
