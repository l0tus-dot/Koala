<script lang="ts">
  import Decor from './Decor.svelte';
  import { KOALA } from './logo';

  /** Panneau vert commun à la préconfiguration et à l'accueil : ce que fait Koala. Il ne bouge pas de l'une à l'autre. */
  let { id, title, heading = $bindable() }: { id: string; title: string; heading?: HTMLElement } = $props();
  let hero = $state<HTMLElement>();
  let schema = $state<SVGElement>();
</script>

<section class="hero" aria-labelledby={id} bind:this={hero}>
  <Decor zone="hero" host={hero} after={schema} />
  <div class="brand">
    <svg class="logo" viewBox="0 0 256 256" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" transform="translate(-5.25 -1.09) scale(1.041)" d={KOALA} /></svg>
    <h1 {id} tabindex="-1" bind:this={heading}>{title}</h1>
  </div>
  <p class="lead">Ton plan d'adressage devient une configuration Cisco prête à coller, expliquée ligne par ligne.</p>
  <!-- Schéma décoratif : un routeur, un switch et trois VLAN, chacun avec son brin de fibre. -->
  <svg class="topo" bind:this={schema} viewBox="0 0 420 210" fill="none" aria-hidden="true" focusable="false">
    <rect x="170" y="8" width="80" height="34" rx="6" stroke="currentColor" stroke-width="2" />
    <text x="210" y="30" fill="currentColor" text-anchor="middle" font-weight="700">R1</text>
    <path d="M210 42v34" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4" />
    <rect x="150" y="76" width="120" height="34" rx="6" stroke="currentColor" stroke-width="2" />
    <text x="210" y="98" fill="currentColor" text-anchor="middle" font-weight="700">SW1</text>
    <path class="f1" d="M180 110C180 150 70 140 70 170" stroke-width="5" stroke-linecap="round" />
    <path class="f2" d="M210 110v60" stroke-width="5" stroke-linecap="round" />
    <path class="f3" d="M240 110C240 150 350 140 350 170" stroke-width="5" stroke-linecap="round" />
    <g fill="currentColor" text-anchor="middle"><text x="70" y="196">VLAN 10 · Admin</text><text x="210" y="196">VLAN 20 · Profs</text><text x="350" y="196">VLAN 30 · Élèves</text></g>
  </svg>
  <p class="pill"><span class="dot" aria-hidden="true"></span>Hors ligne · rien ne quitte ton ordinateur</p>
</section>

<style>
  .hero {
    /* Le dessin reste derrière le texte (isolation), même s'ils se touchent. */
    position: relative; isolation: isolate;
    background: var(--rail); color: var(--rail-ink); padding: clamp(2rem, 6vh, 4rem) clamp(1.5rem, 4vw, 3.5rem) 2rem;
    display: flex; flex-direction: column; gap: 1.4rem;
    /* Brins plus clairs que dans l'application : ils se lisent sur le vert. */
    --f1: #6fb4ff; --f2: #ffa94d; --f3: #c4a3ff;
  }
  .brand { display: flex; align-items: center; gap: 0.9rem; }
  .logo { width: 3.5rem; height: 3.5rem; flex: none; }
  h1 { font-size: 2.5rem; letter-spacing: -0.02em; line-height: 1.1; }
  h1:focus { outline: none; }
  h1:focus-visible { outline: 3px solid var(--rail-ink); outline-offset: 4px; }
  .lead { margin: 0; font-size: 1.4rem; line-height: 1.35; font-weight: 600; letter-spacing: -0.01em; max-width: 24ch; }
  .topo { width: 100%; max-width: 32rem; height: auto; margin-top: 0.5rem; font-size: 12px; }
  .topo .f1 { stroke: var(--f1); }
  .topo .f2 { stroke: var(--f2); }
  .topo .f3 { stroke: var(--f3); }
  .pill {
    margin: auto 0 0; align-self: flex-start; display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.8rem;
    border: 1px solid color-mix(in srgb, var(--rail-ink) 35%, transparent); border-radius: 999px; font-size: 0.85rem; color: var(--rail-muted);
  }
  .dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: var(--rail-ink); }
  /* La liste d'exemples allonge la page : le panneau reste en vue, s'il tient dans la fenêtre. */
  @media (min-width: 56.26rem) and (min-height: 44rem) {
    .hero { position: sticky; top: 0; align-self: start; min-height: 100dvh; box-sizing: border-box; }
  }
  /* Écran étroit : le panneau passe au-dessus, plus compact. */
  @media (max-width: 56.25rem) {
    .hero { gap: 1rem; }
    .topo { max-width: 22rem; }
    .pill { margin-top: 0.5rem; }
  }
  /* Téléphone : le schéma (décoratif) laisse la place aux actions dès le premier écran. */
  @media (max-width: 600px) {
    .topo { display: none; }
    .lead { font-size: 1.15rem; }
    h1 { font-size: 2rem; }
  }
</style>
