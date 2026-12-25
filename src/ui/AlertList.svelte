<script lang="ts">
  import { flushSync, tick } from 'svelte';
  import type { Alert } from '../validation/types';
  import { countLevels, deviceName, hostName, plural } from './devices';
  import { act, offerUndo } from './history.svelte';
  import { toast } from './motion/toasts.svelte';
  import { alertPanel, alertsToFix, app, flushAlerts, goToAlert, localMessage, orderedDevices } from './state.svelte';

  /**
   * Liste détaillée des alertes, dépliée par-dessus la page, sous la barre du projet (qui la referme, voir dismiss) ; une alerte cliquable mène au champ. Rangées par
   * endroit à corriger (le plan, puis chaque équipement dans l'ordre du menu), erreurs d'abord.
   */
  const list = $derived(alertPanel.open ? alertsToFix() : []);
  const groups = $derived.by(() => {
    if (!app.project) return [];
    const of = (id: string, title: string, items: Alert[]) => {
      const { errors, warnings } = countLevels(items);
      return { id, title, errors, warnings, items: items.toSorted((a, b) => Number(b.level === 'error') - Number(a.level === 'error')) };
    };
    const devices = orderedDevices(app.project);
    const places = [...devices.map((d) => ({ id: d.id, name: deviceName(d) })), ...(app.project.hosts ?? []).map((h) => ({ id: h.id, name: hostName(h) }))];
    const known = new Set(places.map((x) => x.id));
    return [of('', app.project.mode === 'single' ? 'Projet' : "Plan d'adressage", list.filter((a) => !a.deviceId || !known.has(a.deviceId))),
      ...places.map((x) => of(x.id, x.name, list.filter((a) => a.deviceId === x.id)))].filter((g) => g.items.length);
  });
  /** Peu d'alertes : toutes visibles. Beaucoup : le premier endroit en erreur seulement. */
  const opened = $derived(list.length <= 6 ? null : groups.find((g) => g.errors) ?? groups[0]);

  /** Posé une seule fois, à l'affichage : une correction en cours ne doit ni ouvrir ni fermer un groupe. */
  const startOpen = (node: HTMLDetailsElement, open: boolean) => { node.open = open; };

  /** Une alerte choisie : la liste se referme, le focus part vers le champ concerné. */
  function choose(a: Alert) {
    alertPanel.open = false;
    goToAlert(a);
  }

  /** Corrige en une étape annulable. L'alerte affichée peut dater d'une frappe : elle est recherchée dans la liste à jour. */
  async function repair(a: Alert, e: MouseEvent) {
    const buttons = () => [...document.querySelectorAll<HTMLElement>('#alert-list .link')];
    const at = buttons().findIndex((b) => b.parentElement === (e.currentTarget as HTMLElement).parentElement);
    flushSync();
    flushAlerts();
    const fix = alertsToFix().find((x) => x.code === a.code && x.deviceId === a.deviceId && x.field === a.field && x.fix?.label === a.fix!.label)?.fix;
    if (!fix) return void toast('Cette alerte est déjà réglée : rien n’a changé');
    if (!act(fix.label, () => fix.apply(app.project!))) return;
    offerUndo(`Corrigé : ${fix.label}`);
    await tick();
    // L'alerte corrigée n'est plus là : le focus va à la suivante, sinon au bouton « Annuler » de la barre.
    (buttons()[Math.min(at, buttons().length - 1)] ?? document.querySelector<HTMLElement>('.steps button'))?.focus();
  }

  /** Sous le résumé des alertes, sans sortir de la barre (voir left). */
  function under(node: HTMLElement) {
    node.style.setProperty('--at', `${document.getElementById('alert-toggle')?.parentElement?.offsetLeft ?? 0}px`);
  }
</script>

{#if alertPanel.open && list.length}
  <div id="alert-list" role="group" aria-label="Liste des alertes" {@attach under}>
    {#each groups as g (g.id)}
      <details use:startOpen={!opened || opened.id === g.id}>
        <summary><strong>{g.title}</strong> <span class="count">{[g.errors && plural(g.errors, 'erreur'), g.warnings && plural(g.warnings, 'avertissement')].filter(Boolean).join(', ')}</span></summary>
        <ul>
          {#each g.items as a}
            <li class={a.level === 'error' ? 'err' : 'warn'}>
              {#if a.deviceId || a.field?.startsWith('vlans[')}
                <button type="button" class="link" onclick={() => choose(a)}><b>{a.level === 'error' ? 'Erreur' : 'Attention'}</b> {localMessage(a)}</button>
              {:else}
                <span><b>{a.level === 'error' ? 'Erreur' : 'Attention'}</b> {localMessage(a)}</span>
              {/if}
              {#if a.fix}<button type="button" class="small fix" onclick={(e) => repair(a, e)}>{a.fix.label}</button>{/if}
            </li>
          {/each}
        </ul>
      </details>
    {/each}
  </div>
{/if}

<style>
  /* Par-dessus la page : l'ouvrir ne fait rien descendre. */
  #alert-list {
    --w: min(36rem, 100% - 1rem);
    position: absolute; top: calc(100% + 0.25rem); left: clamp(0.5rem, var(--at, 0px), 100% - var(--w) - 0.5rem); width: var(--w);
    padding: 0.5rem 1rem; max-height: min(24rem, 60vh); overflow: auto; overscroll-behavior: contain;
    background: var(--surface); border: 1px solid var(--field-border); border-radius: 8px;
    transition: opacity var(--motion-base) var(--ease-out), clip-path var(--motion-base) var(--ease-out);
    @starting-style { opacity: 0; clip-path: inset(0 0 100% 0); }
  }
  summary { padding: 0.35rem 0; cursor: pointer; }
  .count { margin-left: 0.4rem; font-size: 0.85rem; color: var(--muted); }
  ul { list-style: none; margin: 0 0 0.5rem; padding: 0 0 0 1rem; }
  li { font-size: 0.9rem; }
  /* La couleur est sur le mot seul : la liste reste lisible même longue. */
  li > span, li > .link { display: block; width: 100%; padding: 0.3rem 0.5rem; border-radius: 6px; border-color: transparent; background: transparent; text-align: left; color: var(--text); font-weight: 400; }
  li > .link:hover { background: color-mix(in srgb, var(--accent) 10%, transparent); }
  .fix { margin: 0 0.5rem 0.4rem; }
  b { margin-right: 0.3rem; }
  .err b { color: var(--danger); }
  .warn b { color: var(--warn); }
</style>
