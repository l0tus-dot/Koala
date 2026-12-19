<script lang="ts">
  import { tick } from 'svelte';
  import { networkInfo } from '../../addressing/ip';
  import type { Project } from '../../model/types';
  import { VLAN_BUBBLE_DELAY, bubblePosition } from '../bubble';
  import { strandOf } from '../fibres';
  import { networkHint, vlanLabel } from './helpers';
  import VlanDetails from './VlanDetails.svelte';

  /**
   * Bulle des détails d'un VLAN, une seule pour tout le formulaire : s'ouvre au survol ou au focus clavier de tout
   * élément qui porte data-vlan="<id>". Sortie, perte du focus, clic ou Échap la ferment. Au doigt, rien ne s'ouvre :
   * les mêmes détails sont dans la section VLANs et le plan.
   */
  let { project }: { project: Project } = $props();
  const uid = $props.id();
  /** Le temps de passer d'un VLAN au voisin sans que la bulle clignote. */
  const CLOSE_DELAY = 150;

  let target = $state<HTMLElement | null>(null);
  let vlanId = $state<string>();
  let bubble = $state<HTMLElement>();
  let top = $state(0);
  let left = $state(0);
  /** Champ au focus clavier : il garde la bulle ouverte, et la reprend après le survol d'un autre VLAN. */
  let focused: HTMLElement | null = null;
  /** Dernier geste à la souris ou au doigt : le focus qui suit n'ouvre rien (elle gênerait la saisie). */
  let byPointer = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Comparé en nombres : un numéro illisible (NaN) ne correspond à aucun VLAN.
  const found = $derived(target && vlanId ? project.vlans.filter((v) => v.id === Number(vlanId)) : []);
  const vlan = $derived(found[0]);

  /** Une option d'une liste ouverte ne compte pas : la bulle couvrirait la liste. */
  const spot = (el: EventTarget | null) => (el instanceof Element && !(el instanceof HTMLOptionElement) ? el.closest<HTMLElement>('[data-vlan]') : null);

  async function show(el: HTMLElement) {
    clearTimeout(timer);
    target = el;
    vlanId = el.dataset.vlan;
    await tick();
    place();
    describe();
  }

  function hide() {
    clearTimeout(timer);
    target = null;
    describe();
    focused = null;
  }

  /** Relie le champ au focus à la bulle tant qu'elle montre son VLAN ; une description déjà là (alertes) est gardée. */
  function describe() {
    if (!focused) return;
    const on = !!bubble && !!vlan && target === spot(focused);
    if (on && !focused.hasAttribute('aria-describedby')) focused.setAttribute('aria-describedby', uid);
    else if (!on && focused.getAttribute('aria-describedby') === uid) focused.removeAttribute('aria-describedby');
  }

  /** Ferme si l'élément a disparu ou défilé hors de vue, ou si la bulle n'a de place que sur lui (écran très bas). */
  function place() {
    if (!target || !bubble) return;
    const r = target.getBoundingClientRect();
    const pane = target.closest('.pane')?.getBoundingClientRect();
    const seen = r.bottom >= Math.max(0, pane?.top ?? 0) && r.top <= Math.min(window.innerHeight, pane?.bottom ?? Infinity);
    const at = bubblePosition(target, bubble, 'above');
    const covers = at.top < r.bottom && at.top + bubble.offsetHeight > r.top;
    if (!target.isConnected || !seen || covers) return hide();
    ({ top, left } = at);
  }

  function leave() {
    clearTimeout(timer);
    const own = spot(focused);
    if (target && target !== own) timer = setTimeout(() => (own ? show(own) : hide()), CLOSE_DELAY);
  }

  function onpointerover(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const el = spot(e.target);
    if (!el) return leave();
    clearTimeout(timer);
    if (el === target) return;
    // Bulle déjà ouverte : on passe d'un VLAN à l'autre sans attendre. Aide ouverte : pas de deuxième bulle par-dessus.
    timer = setTimeout(() => {
      if (!document.querySelector('.help-btn[data-open="true"]')) show(el);
    }, target ? 0 : VLAN_BUBBLE_DELAY);
  }

  function onfocusin(e: FocusEvent) {
    const el = spot(e.target);
    const field = e.target as HTMLElement;
    if (field instanceof HTMLOptionElement) return hide();
    if (byPointer || !el || !field.matches(':focus-visible')) return;
    hide();
    focused = field;
    show(el);
  }

  /** Autre VLAN choisi ou tapé dans le champ (une liste n'écrit sa valeur qu'à « change ») : la bulle ouverte suit. */
  async function follow() {
    await tick();
    if (target) show(target);
  }

  function onkeydown(e: KeyboardEvent) {
    byPointer = false;
    if (e.key === 'Escape') hide();
  }

  function onpointerdown() {
    byPointer = true;
    hide();
  }
</script>

<svelte:window {onpointerover} {onfocusin} {onkeydown} {onpointerdown} oninput={follow} onchange={follow}
  onfocusout={() => focused && hide()} onpointerout={(e) => !e.relatedTarget && leave()} onscrollcapture={place} onresize={place} />

{#if vlan}
  <div class="vlan-bubble" role="tooltip" id={uid} bind:this={bubble} style:top="{top}px" style:left="{left}px"
    style:--strand={strandOf(project.vlans, vlan.id)}>
    {#if found.length > 1}<strong>VLAN {vlan.id}</strong><p>Numéro de VLAN en double dans le plan : à corriger.</p>
    {:else}
    <strong>{vlanLabel(vlan)}{vlan.network.trim() ? ` (${vlan.network.trim()})` : ''}</strong>
    {#if networkInfo(vlan.network)}<VlanDetails {vlan} gateway />{:else}<p>{networkHint(vlan)}</p>{/if}
    {/if}
  </div>
{/if}

<style>
  .vlan-bubble {
    /* La souris passe au travers : les pastilles voisines restent cliquables et la molette défile. */
    pointer-events: none; position: fixed; z-index: 20; box-sizing: border-box; width: max-content; max-width: min(24rem, calc(100vw - 16px));
    display: grid; gap: 0.35rem; padding: 0.55rem 0.8rem 0.6rem 1rem; border: 1px solid var(--field-border); border-radius: 6px;
    background: var(--surface); color: var(--text); font-size: 0.9rem; box-shadow: inset 4px 0 0 var(--strand, transparent);
  }
  p { margin: 0; font-size: 0.85rem; color: var(--muted); }
  /* Bulle : une ligne par détail, intitulé à gauche et valeur à droite. */
  .vlan-bubble :global(.vlan-details) { grid-template-columns: 1fr; gap: 0.15rem; }
  .vlan-bubble :global(.vlan-details div) { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; column-gap: 1.2rem; }
  .vlan-bubble :global(.vlan-details dd) { margin-left: auto; text-align: right; }
</style>
