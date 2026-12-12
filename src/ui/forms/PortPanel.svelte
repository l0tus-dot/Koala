<script lang="ts">
  import { getModel } from '../../catalog/models';
  import type { Project, SwitchDevice } from '../../model/types';
  import { fiberOf, portVlans, type PortState } from '../fibres';

  /**
   * Façade du switch (lecture seule), comme la configuration générée l'écrit : chaque port porte le brin de
   * couleur de son VLAN et, sous le brin, l'ID du VLAN ou T (trunk), R (port routé), × (rangé éteint).
   */
  let { sw, project }: { sw: SwitchDevice; project: Project } = $props();
  const ports = $derived(getModel(sw.model)?.interfaces ?? []);
  const state = $derived(portVlans(project, sw));
  /** Ports de la façade (Fa) puis uplinks (Gi), séparés comme sur l'appareil. */
  const groups = $derived([ports.filter((p) => p.startsWith('Fa')), ports.filter((p) => !p.startsWith('Fa'))].filter((g) => g.length));
  const nameOf = (id: number) => project.vlans.find((v) => v.id === id)?.name ?? '';
  const short = (p: string) => (p.startsWith('Fa') ? '' : 'G') + p.split('/').at(-1);
  const mark = (u: PortState | undefined) => (u === undefined ? '' : u === 'trunk' ? 'T' : u === 'routed' ? 'R' : u === 'park' ? '×' : String(u));
  const said = (u: PortState | undefined) =>
    u === undefined ? 'non configuré' : u === 'trunk' ? 'trunk' : u === 'routed' ? 'port routé'
      : u === 'park' ? 'inutilisé, éteint' : `VLAN ${u} ${nameOf(u)}`;
</script>

{#if ports.length}
  <div class="face">
    <ul class="ports" aria-label="Panneau de ports">
      {#each groups as group, g (g)}
        {#each group as p, i (p)}
          {@const u = state.get(p)}
          {@const fiber = typeof u === 'number' ? fiberOf(project.vlans, u) : null}
          <li class="{typeof u === 'string' ? u : u === undefined ? 'free' : 'access'}" class:uplink={g > 0} class:gap={g > 0 && i === 0}
            data-vlan={typeof u === 'number' ? u : undefined}
            style:--strand={fiber ? `var(--fiber-${fiber})` : null}>
            <span class="num" aria-hidden="true">{short(p)}</span>
            <span class="visually-hidden">{p} : {said(u)}</span>
            <span class="strand" aria-hidden="true"></span>
            <span class="vid" aria-hidden="true">{mark(u)}</span>
          </li>
        {/each}
      {/each}
    </ul>
  </div>
{/if}

<style>
  .face { container: face / inline-size; margin: 0.2rem 0 0.6rem; }
  /* Rangées de 12 ports comme la façade d'un 2960 ; les uplinks suivent, séparés. Zone étroite : rangées de 6. */
  .ports {
    list-style: none; margin: 0; padding: 0.5rem; display: grid; gap: 0.3rem;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    background: var(--bg); border: 1px solid var(--border); border-radius: 6px;
  }
  @container face (width < 30rem) {
    .ports { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  }
  .gap { grid-column-start: 1; margin-top: 0.35rem; }
  li {
    display: flex; flex-direction: column; align-items: center; gap: 0.15rem; padding: 0.25rem 0 0.2rem; min-width: 0;
    border: 1px solid var(--border); border-radius: 4px; background: var(--surface);
    font-size: 0.75rem; font-variant-numeric: tabular-nums; color: var(--muted);
  }
  .num { font-weight: 600; color: var(--text); }
  .free .num { font-weight: 400; color: var(--muted); }
  .strand { display: block; width: 70%; height: 6px; border-radius: 2px; background: var(--strand, var(--border)); }
  .vid { font-size: 0.68rem; line-height: 1; min-height: 0.68rem; }
  /* Port non configuré : brin en pointillés, pas seulement plus clair. */
  .free .strand { background: none; border-top: 2px dotted var(--border); height: 0; margin: 2px 0; }
  /* Trunk (plusieurs VLAN) : brin rayé, distinct de tous les brins pleins. */
  .trunk .strand { background: repeating-linear-gradient(90deg, var(--text) 0 3px, transparent 3px 5px); }
  /* Port routé : brin creux ; port rangé éteint : brin barré. */
  .routed .strand { background: none; border: 2px solid var(--text); height: 6px; }
  .park .strand { background: repeating-linear-gradient(45deg, var(--muted) 0 2px, transparent 2px 4px); }
  @media (forced-colors: active) {
    .strand { forced-color-adjust: none; }
  }
</style>
