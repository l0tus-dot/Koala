<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { Project, SwitchDevice } from '../../model/types';
  import { fiberOf, portVlans } from '../fibres';

  /** Façade du switch : chaque port porte le brin de couleur de son VLAN d'accès (lecture seule). */
  let { sw, project }: { sw: SwitchDevice; project: Project } = $props();
  const ports = $derived(getModel(sw.model)?.interfaces ?? []);
  const used = $derived(portVlans(sw));
  const nameOf = (id: number) => project.vlans.find((v) => v.id === id)?.name ?? '';
</script>

{#if ports.length}
  <ul class="ports" aria-label="Panneau de ports">
    {#each ports as p (p)}
      {@const u = used.get(p)}
      {@const fiber = typeof u === 'number' ? fiberOf(project.vlans, u) : null}
      <li class:trunk={u === 'trunk'} class:free={u === undefined} style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
        <span class="num" aria-hidden="true">{p.startsWith('Gi') ? `G${p.split('/').at(-1)}` : p.split('/').at(-1)}</span>
        <span class="visually-hidden">{p} : {u === undefined ? 'non configuré' : u === 'trunk' ? 'trunk' : `VLAN ${u} ${nameOf(u)}`}</span>
        <span class="strand" aria-hidden="true">{u === 'trunk' ? 'T' : ''}</span>
      </li>
    {/each}
  </ul>
{/if}

<style>
  .ports {
    list-style: none; margin: 0.2rem 0 0.6rem; padding: 0.5rem; display: grid; gap: 0.3rem;
    grid-template-columns: repeat(auto-fill, minmax(2.1rem, 1fr));
    background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
  }
  li {
    display: flex; flex-direction: column; align-items: center; gap: 0.2rem; padding: 0.25rem 0 0.3rem;
    border: 1px solid var(--border); border-radius: 4px; background: var(--surface);
    font-size: 0.75rem; font-variant-numeric: tabular-nums; color: var(--muted);
  }
  .strand {
    display: block; width: 70%; height: 6px; border-radius: 2px; background: var(--strand, var(--border));
    font-size: 0; line-height: 0;
  }
  li:not(.free) { color: var(--text); font-weight: 600; }
  /* Port non configuré : brin en pointillés, pas seulement plus clair. */
  .free .strand { background: none; border-top: 2px dotted var(--border); height: 0; margin-top: 4px; }
  /* Trunk : plusieurs VLAN, brin rayé et lettre T (pas seulement une couleur). */
  .trunk .strand {
    height: auto; font-size: 0.6rem; line-height: 1; color: var(--surface); text-align: center; font-weight: 700;
    background: var(--text);
  }
  @media (forced-colors: active) {
    .strand { forced-color-adjust: none; }
  }
</style>
