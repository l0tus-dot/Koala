<script lang="ts">
  import { onMount } from 'svelte';
  import { ms } from '../motion/motion';
  import { schema } from './schema.svelte';

  /** Le paquet, sur le tracé d du câble de l'étape : il le suit une fois, puis attend au bord de l'équipement où il arrive. */
  let { d, span }: { d: string; /** Partie visible du tracé ; tout, sinon. */ span?: [number, number] } = $props();
  /** De loin, il grossit : il reste visible quand le schéma est réduit. */
  const r = $derived(8 / Math.min(1, Math.max(0.3, schema.viewport.zoom)));
  const start = $derived(`${(span?.[0] ?? 0) + r + 4}px`);
  const end = $derived(span ? `${span[1] - r - 4}px` : `calc(100% - ${r + 4}px)`);
  const { forward, moving } = $derived(schema.dot ?? { forward: true, moving: false });
  const from = $derived(forward ? start : end);
  const to = $derived(forward ? end : start);
  let el = $state<SVGCircleElement>();
  onMount(() => {
    // 0 en mouvement réduit : le point est déjà à l'arrivée.
    const duration = ms('--motion-travel');
    if (moving && duration) el!.animate([{ offsetDistance: from }, { offsetDistance: to }], { duration, easing: 'ease-in-out' });
  });
</script>

<circle bind:this={el} class="packet" {r} style:offset-path="path('{d}')" style:offset-distance={moving ? to : from} />

<style>
  .packet { fill: var(--accent); stroke: var(--surface); stroke-width: 2; pointer-events: none; }
</style>
