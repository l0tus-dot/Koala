<script lang="ts">
  import type { Project } from '../model/types';
  import { plural } from './devices';
  import { EXAMPLES, LEVELS, type Example } from './examples';
  import { layout, places } from './schema/layout';
  import { wiresOf } from './schema/wires';

  let { onpick }: { onpick: (e: Example) => void } = $props();

  const W = 112, H = 68, PAD = 7;

  /** Le schéma du projet en miniature : mêmes places que dans la vue « Schéma », resserrées pour tenir dans la vignette. */
  function miniature(p: Project) {
    const wires = wiresOf(p);
    const at = places(p, wires, layout(p, wires));
    const fit = (values: number[], room: number, step: number) => {
      const [min, max] = [Math.min(...values), Math.max(...values)];
      const k = Math.min(step, (room - 2 * PAD) / (max - min || 1));
      return (v: number) => Math.round((room / 2 + (v - (min + max) / 2) * k) * 10) / 10;
    };
    const x = fit([...at.values()].map((c) => c.x), W, 0.1);
    const y = fit([...at.values()].map((c) => c.y), H, 0.16);
    const spot = (id: string) => ({ x: x(at.get(id)!.x), y: y(at.get(id)!.y) });
    return {
      lines: wires.map((w) => ({ a: spot(w.a.id), b: spot(w.b.id) })),
      dots: p.devices.map((d) => ({ ...spot(d.id), router: d.kind === 'router' })),
    };
  }

  const sizeOf = (n: number) => (n <= 2 ? 'Petit' : n <= 6 ? 'Moyen' : 'Grand');
  const levels = LEVELS.map((level, i) => ({
    level, rank: i + 1,
    items: EXAMPLES.filter((e) => e.level === level).map((e) => {
      const p = e.open();
      return { e, map: miniature(p), size: sizeOf(p.devices.length), devices: plural(p.devices.length, 'équipement'), vlans: plural(p.vlans.length, 'VLAN') };
    }),
  }));
</script>

{#each levels as { level, rank, items } (level)}
  <h3 id="level-{rank}"><span class="steps" aria-hidden="true">{#each LEVELS as l, i (l)}<i class:on={i < rank}></i>{/each}</span>{level}</h3>
  <ul aria-labelledby="level-{rank}">
    {#each items as { e, map, size, devices, vlans } (e.id)}
      <li>
        <button class="row" aria-labelledby="ex-{e.id}" aria-describedby="ex-{e.id}-desc ex-{e.id}-size" onclick={() => onpick(e)}>
          <svg viewBox="0 0 {W} {H}" aria-hidden="true" focusable="false">
            {#each map.lines as { a, b }, i (i)}<path d="M{a.x} {a.y}L{b.x} {b.y}" />{/each}
            {#each map.dots as d, i (i)}
              {#if d.router}<circle cx={d.x} cy={d.y} r="4.5" />{:else}<rect x={d.x - 5} y={d.y - 3} width="10" height="6" rx="1.5" />{/if}
            {/each}
          </svg>
          <span class="txt"><strong id="ex-{e.id}">{e.title}</strong><span class="desc" id="ex-{e.id}-desc">{e.desc}</span></span>
          <span class="size" id="ex-{e.id}-size"><strong>{size}</strong> <span>{devices}</span> <span>{vlans}</span></span>
        </button>
      </li>
    {/each}
  </ul>
{/each}

<style>
  h3 { display: flex; align-items: center; gap: 0.6rem; margin: 0.9rem 0 0.4rem; font-size: 0.95rem; }
  h3:first-child { margin-top: 0; }
  .steps { display: flex; gap: 3px; }
  .steps i { width: 0.9rem; height: 0.3rem; border-radius: 2px; background: var(--border); }
  .steps .on { background: var(--accent); }
  ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); overflow: hidden; }
  li + li { border-top: 1px solid var(--border); }
  .row {
    display: grid; grid-template-columns: 7rem minmax(0, 1fr) 6.5rem; align-items: center; gap: 1rem; width: 100%;
    padding: 0.4rem 1rem 0.4rem 0.5rem; border: 0; border-radius: 0; background: none; text-align: left; font-weight: 400; transition: background var(--motion-fast);
  }
  .row:hover { background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .row:focus-visible { outline-offset: -3px; }
  svg { width: 7rem; height: 4.25rem; color: var(--accent); }
  path { stroke: var(--muted); stroke-width: 1.4; }
  circle { fill: currentColor; }
  rect { fill: var(--surface); stroke: currentColor; stroke-width: 1.8; }
  strong { font-weight: 600; }
  .txt { display: flex; flex-direction: column; gap: 0.1rem; }
  .desc { color: var(--muted); font-size: 0.9rem; }
  .size { display: flex; flex-direction: column; color: var(--muted); font-size: 0.85rem; line-height: 1.35; }
  .size strong { color: var(--text); }
  /* Étroit : la taille passe sur une ligne, sous la description. */
  @media (max-width: 600px) {
    .row { grid-template-columns: 4.5rem minmax(0, 1fr); gap: 0.15rem 0.75rem; }
    svg { width: 4.5rem; height: 2.75rem; grid-row: span 2; }
    .size { flex-direction: row; flex-wrap: wrap; gap: 0 0.75rem; }
  }
</style>
