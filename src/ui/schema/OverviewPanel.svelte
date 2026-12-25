<script lang="ts">
  import { plural } from '../devices';
  import { strandOf } from '../fibres';
  import { countIds, schema, select, show, zoneMembers } from './schema.svelte';

  /** Le réseau entier : ce qu'il contient, ce qui mérite un regard, et comment lire le dessin. */
  const p = $derived(schema.project);
  let all = $state(false);
  const list = $derived(all ? schema.remarks : schema.remarks.slice(0, 3));
  const used = $derived(p ? p.vlans.filter((v) => schema.links.some((w) => w.vlans.includes(v.id))).slice(0, 10) : []);
  const kinds = $derived(new Set(schema.links.map((w) => w.kind)));
</script>

{#if p}
  <h2 id="schema-panel-title" tabindex="-1">Le réseau</h2>
  <p class="sub">{plural(p.devices.length, 'équipement')}, {p.hosts ? `${plural(p.hosts.length, 'machine')}, ` : ''}{plural(schema.links.length, 'câble')}</p>

  {#if schema.remarks.length}
    <h3>À examiner</h3>
    <ul class="rows">
      {#each list as r, i (i)}<li><button type="button" class="row act" onclick={() => r.device && show([r.device])}>{r.text}</button></li>{/each}
    </ul>
    {#if schema.remarks.length > list.length}<button type="button" class="small quiet" onclick={() => (all = true)}>{schema.remarks.length - list.length > 1 ? `Voir les ${schema.remarks.length - list.length} autres` : 'Voir la dernière'}</button>{/if}
  {:else if p.devices.length > 1}
    <p class="hint">Tout est relié, et aucun équipement n’est un point de passage unique.</p>
  {/if}

  {#if p.zones?.length}
    <h3>Zones</h3>
    <ul class="rows">{#each p.zones as z (z.id)}<li><button type="button" class="row act" onclick={() => show(zoneMembers(z.id))}>{z.name}<small>{countIds(zoneMembers(z.id))}</small></button></li>{/each}</ul>
  {/if}

  {#if schema.links.length}
    <h3>Lire les câbles</h3>
    <ul class="legend">
      {#if kinds.has('trunk')}<li><svg viewBox="0 0 44 14" width="44" height="14" aria-hidden="true"><path d="M0 7h44" class="sheath" /><path d="M0 7h44" class="core" /><path d="M0 5h44" class="s1" /><path d="M0 9h44" class="s2" /></svg>Trunk : plusieurs VLAN, un brin chacun</li>{/if}
      {#if kinds.has('access')}<li><svg viewBox="0 0 44 14" width="44" height="14" aria-hidden="true"><path d="M0 7h44" class="one" /></svg>Accès : un seul VLAN</li>{/if}
      {#if kinds.has('routed')}<li><svg viewBox="0 0 44 14" width="44" height="14" aria-hidden="true"><path d="M0 7h44" class="out" /><path d="M0 7h44" class="in" /></svg>Routé : une adresse à chaque bout</li>{/if}
      {#if kinds.has('partial')}<li><svg viewBox="0 0 44 14" width="44" height="14" aria-hidden="true"><path d="M0 7h44" class="part" /></svg>À compléter : un port manque, ou les bouts ne s’accordent pas</li>{/if}
    </ul>
    {#if used.length}
      <ul class="vlans">{#each used as v (v)}<li><button type="button" class="small quiet" title="Montrer où passe ce VLAN" onclick={() => { select([]); schema.filter = `vlan:${v.id}`; }}><span class="dot" style:background={strandOf(p.vlans, v.id)} aria-hidden="true"></span>{v.id} {v.name}</button></li>{/each}</ul>
    {/if}
  {/if}

  <details>
    <summary>Souris et clavier</summary>
    <dl>
      <dt>Double-clic dans le vide</dt><dd>poser un équipement ou une machine</dd>
      {#if schema.view === 'ports'}<dt>Glisser d’un port libre à un autre</dt><dd>tirer un câble ; ou un clic sur chacun</dd>{/if}
      <dt>Maj + glisser, Ctrl + clic</dt><dd>en choisir plusieurs</dd>
      <dt>Tab, puis Entrée</dt><dd>atteindre un équipement ; Entrée encore : ses détails</dd>
      <dt>Flèches</dt><dd>déplacer l’équipement choisi</dd>
      <dt>L, puis Entrée</dt><dd>tirer un câble, le poser ; tu choisis ensuite ses deux ports</dd>
      <dt>Suppr</dt><dd>supprimer</dd>
      <dt>Ctrl+Z, Ctrl+Y</dt><dd>annuler, rétablir</dd>
      <dt>/</dt><dd>chercher</dd>
    </dl>
  </details>
{/if}

<style>
  .legend, .vlans { margin: 0; padding: 0; list-style: none; font-size: 0.88rem; }
  .legend li { display: flex; align-items: center; gap: 0.7rem; padding: 0.2rem 0; }
  svg { flex: none; }
  path { fill: none; }
  .sheath { stroke: var(--field-border); stroke-width: 13; }
  .core { stroke: var(--surface); stroke-width: 10.5; }
  .s1 { stroke: var(--fiber-1); stroke-width: 1.8; }
  .s2 { stroke: var(--fiber-2); stroke-width: 1.8; }
  .one { stroke: var(--fiber-1); stroke-width: 3; }
  .out { stroke: var(--text); stroke-width: 7; }
  .in { stroke: var(--surface); stroke-width: 3.5; }
  .part { stroke: var(--warn); stroke-width: 2.5; stroke-dasharray: 7 6; }
  .vlans { display: flex; flex-wrap: wrap; gap: 0.1rem 0.5rem; margin-top: 0.4rem; }
  .dot { display: inline-block; width: 0.7rem; height: 0.7rem; margin-right: 0.35rem; border-radius: 50%; }
  details { margin-top: 1.2rem; font-size: 0.88rem; }
  summary { cursor: pointer; font-weight: 600; }
  /* Geste au-dessus, description dessous : côte à côte, le plus long geste ne laissait qu'une centaine de pixels au texte. */
  dl { margin: 0.5rem 0 0; font-size: 0.92rem; line-height: 1.4; }
  dt { padding-top: 0.45rem; border-top: 1px solid var(--border); font-weight: 600; }
  dd { margin: 0; padding-bottom: 0.45rem; }
  @media (forced-colors: active) { svg, .dot { forced-color-adjust: none; } }
</style>
