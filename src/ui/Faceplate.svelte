<script lang="ts">
  import { tick } from 'svelte';
  import type { Device, Project } from '../model/types';
  import type { Alert } from '../validation/types';
  import { deviceName } from './devices';
  import { fiberOf } from './fibres';
  import { facePorts, portAlerts, portMode } from './ports';

  /**
   * Façade de l'équipement, telle que la configuration générée l'écrit : chaque port porte le brin de couleur de son
   * VLAN et, dessous, l'ID du VLAN ou T (trunk), R (port routé), × (rangé éteint). Un clic choisit un port ; sur un
   * switch, Maj ou Ctrl + clic (ou « Plusieurs ports ») en choisissent plusieurs.
   */
  let { device, project, alerts, picked = $bindable() }:
    { device: Device; project: Project; alerts: Alert[]; picked: string[] } = $props();

  const ports = $derived(facePorts(project, device));
  const flags = $derived(portAlerts(device, alerts));
  const chosen = $derived(new Set(picked));
  const many = $derived(device.kind === 'switch');
  /** Blocs de 12 ports comme sur un 2960, puis les ports Gigabit ; un routeur n'a qu'un bloc. */
  const blocks = $derived.by(() => {
    const fa = ports.filter((p) => p.name.startsWith('Fa'));
    return [fa.slice(0, 12), fa.slice(12), ports.filter((p) => !p.name.startsWith('Fa'))].filter((b) => b.length);
  });
  /** Légende des seules marques présentes sur la façade. */
  const legend = $derived([['trunk', 'T trunk'], ['routed', 'R port routé'], ['park', '× éteint']].filter(([k]) => ports.some((p) => p.kind === k)).map(([, t]) => t).join(', '));
  const free = $derived(ports.map((p) => p.name).filter((n) => portMode(device, n) === 'free'));
  const short = (name: string) => (many ? (name.startsWith('Fa') ? '' : 'G') + name.split('/').at(-1) : name);
  const said = (p: { name: string; said: string }) => {
    const flag = flags.get(p.name);
    return `${p.name} : ${p.said}${flag === 'error' ? ', en erreur' : flag ? ', avertissement' : ''}`;
  };

  /** « Plusieurs ports » enfoncé : chaque clic ajoute ou retire, sans clavier (écran tactile). */
  let adding = $state(false);
  /** Port d'où part une plage (Maj). */
  let anchor = '';
  /** Dernier port atteint : le seul arrêt de tabulation de la façade. */
  let here = $state('');
  const stop = $derived(ports.some((p) => p.name === here) ? here : ports[0]?.name);

  /** Plage depuis le port de départ ; ports choisis autrement (recherche, « Ports libres ») : depuis le premier d'entre eux. */
  function range(to: string): string[] {
    const names = ports.map((p) => p.name);
    if (!picked.includes(anchor)) anchor = picked[0] ?? here;
    const [a, b] = [Math.max(names.indexOf(anchor), 0), names.indexOf(to)].sort((x, y) => x - y);
    return names.slice(a, b + 1);
  }

  function pick(name: string, e: MouseEvent) {
    here = name;
    if (many && e.shiftKey && picked.length) {
      picked = range(name);
      return;
    }
    anchor = name;
    if (many && (adding || e.ctrlKey || e.metaKey)) {
      const next = new Set(picked);
      if (!next.delete(name)) next.add(name);
      picked = ports.map((p) => p.name).filter((n) => next.has(n));
    } else picked = picked.length === 1 && picked[0] === name ? [] : [name];
  }

  let root = $state<HTMLElement>();
  async function onkeydown(e: KeyboardEvent) {
    const from = (e.target as HTMLElement).dataset.port;
    if (!from || e.altKey) return;
    const i = ports.findIndex((p) => p.name === from);
    let to = i;
    if (e.key === 'Escape') picked = [];
    else if (many && e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) picked = ports.map((p) => p.name);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = ports.length - 1;
    // Switch : impairs en haut, pairs en bas. Routeur : une seule rangée.
    else if (e.key === 'ArrowRight') to = i + (many ? 2 : 1);
    else if (e.key === 'ArrowLeft') to = i - (many ? 2 : 1);
    else if (e.key === 'ArrowDown') to = many && i % 2 === 0 ? i + 1 : i;
    else if (e.key === 'ArrowUp') to = many && i % 2 === 1 ? i - 1 : i;
    else return;
    e.preventDefault();
    const target = ports[to]?.name;
    if (!target || to === i) return;
    if (many && e.shiftKey) {
      if (!picked.length) here = from;
      picked = range(target);
    }
    here = target;
    await tick();
    root?.querySelector<HTMLElement>(`[data-port="${target}"]`)?.focus();
  }
</script>

{#if ports.length}
  <!-- Les touches viennent des boutons des ports. -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div class="face {device.kind}" role="group" aria-label="Façade de {deviceName(device)}" bind:this={root} {onkeydown}>
    <div class="blocks">
      {#each blocks as block (block[0].name)}
        <div class="block" class:uplinks={many && !block[0].name.startsWith('Fa')}>
          {#each block as p (p.name)}
            {@const fiber = p.vlan === undefined ? null : fiberOf(project.vlans, p.vlan)}
            <button type="button" class="port {p.kind}" data-port={p.name} data-vlan={p.vlan} aria-label={said(p)} aria-pressed={chosen.has(p.name)}
              tabindex={p.name === stop ? 0 : -1} style:--strand={fiber ? `var(--fiber-${fiber})` : null} onclick={(e) => pick(p.name, e)}>
              <span class="num">{short(p.name)}</span>
              <span class="strand"></span>
              <span class="mark">{p.mark}{#if flags.has(p.name)}<svg class="flag {flags.get(p.name)}" viewBox="0 0 14 14" width="11" height="11" aria-hidden="true" focusable="false"><path d="M7 1.5l6 10.5H1z" /><path d="M7 5.5v3M7 10.2v.1" /></svg>{/if}</span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
    {#if many}
      <div class="tools">
        <button type="button" class="small" aria-pressed={adding} onclick={() => (adding = !adding)} title="Chaque clic ajoute ou retire un port. Aussi : Ctrl + clic, ou Maj + clic pour une plage.">Plusieurs ports</button>
        <button type="button" class="small" disabled={!free.length} onclick={() => (picked = free)}>Ports libres ({free.length})</button>
        {#if legend}<p class="hint">{legend}</p>{/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .blocks { display: flex; flex-wrap: wrap; gap: 0.5rem 0.75rem; }
  /* Deux rangées remplies colonne par colonne : ports impairs en haut, pairs en bas, comme sur l'appareil. */
  .block {
    flex: 6 1 min-content; display: grid; grid-auto-flow: column; grid-template-rows: auto auto; gap: 3px;
    grid-auto-columns: minmax(max(1.75rem, var(--target-size)), 1fr);
  }
  .uplinks { flex: 0 1 auto; }
  /* Téléphone de 320 px : six ports de front tiennent dans le châssis. */
  @container device-form (width < 21rem) { .block { grid-auto-columns: minmax(32px, 1fr); } }
  .router .block { grid-template-rows: auto; gap: 0.5rem; grid-auto-columns: minmax(0, 1fr); }
  .port {
    position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.2rem; min-width: 0;
    padding: 0.3rem 0.1rem 0.25rem; border: 1px solid var(--border); border-radius: 4px; background: var(--surface);
    font-size: 0.75rem; line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--muted); transition: none;
  }
  .router .port { padding: 0.5rem 0.4rem; gap: 0.35rem; font-size: 0.85rem; }
  .port:hover { border-color: var(--accent); }
  .num { font-weight: 600; color: var(--text); }
  .free .num { font-weight: 400; color: var(--muted); }
  .strand { width: 70%; height: 6px; border-radius: 2px; background: var(--strand, var(--border)); }
  .mark { display: flex; align-items: center; justify-content: center; gap: 2px; font-size: 0.68rem; line-height: 1; min-height: 11px; max-width: 100%; white-space: nowrap; }
  .router .mark { font-size: 0.78rem; line-height: 1.2; white-space: normal; overflow-wrap: anywhere; }
  /* Port non configuré : brin en pointillés ; trunk : rayé ; port routé : creux ; port éteint : hachuré. */
  .free .strand { background: none; border-top: 2px dotted var(--field-border); border-radius: 0; height: 0; margin: 2px 0; }
  .trunk .strand { background: repeating-linear-gradient(90deg, var(--text) 0 3px, transparent 3px 5px); }
  .routed .strand { background: none; border: 2px solid var(--text); }
  .park .strand { background: repeating-linear-gradient(45deg, var(--muted) 0 2px, transparent 2px 4px); }
  /* Choisi : contour épais et fond teinté, pas seulement une couleur. */
  .port[aria-pressed='true'] { border-color: var(--accent); box-shadow: inset 0 0 0 2px var(--accent); background: color-mix(in srgb, var(--accent) 14%, var(--surface)); }
  .port[aria-pressed='true'], .port[aria-pressed='true'] .num { color: var(--text); }
  .port:focus-visible { z-index: 1; }
  .flag { flex: none; fill: var(--danger-bg); stroke: var(--danger); stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
  /* Dans le coin : le numéro de VLAN garde toute la largeur d'un port étroit. */
  .block:not(.router *) .flag { position: absolute; top: -4px; right: -4px; }
  .flag.warning { fill: var(--warn-bg); stroke: var(--warn); }
  .tools { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.5rem; margin-top: 0.6rem; }
  .tools button[aria-pressed='true'] { background: var(--accent); color: var(--accent-text); border-color: var(--accent); font-weight: 600; }
  .tools p { margin: 0 0 0 auto; font-size: 0.8rem; }
  @media (forced-colors: active) {
    .strand { forced-color-adjust: none; }
    .port[aria-pressed='true'] { outline: 3px solid Highlight; outline-offset: -3px; }
  }
</style>
