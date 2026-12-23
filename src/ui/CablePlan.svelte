<script lang="ts">
  import type { Project } from '../model/types';
  import { plural } from './devices';
  import CopyLabel from './motion/CopyLabel.svelte';
  import { configsMemory } from './motion/shared.svelte';
  import { cordsOf } from './schema/hosts';
  import { endName, wiresOf, wireText, wireTitle, type End, type Wire } from './schema/wires';

  /** Plan de câblage : les câbles du projet, à cocher une fois branchés. Les coches durent le temps de la session. */
  let { project }: { project: Project } = $props();

  const wires = $derived([...wiresOf(project), ...cordsOf(project)]);
  // Une machine changée de port est à rebrancher : le port compte.
  const key = (w: Wire) => `${w.id} ${w.a.id} ${w.a.port}`;
  const done = $derived(configsMemory.cabled);
  const count = $derived(wires.filter((w) => done[key(w)]).length);
  const end = (e: End) => endName(project, e);
  const use = (w: Wire) => (w.kind === 'partial' ? wireTitle(w, project) : `${wireTitle(w, project)}, ${wireText(w)}`);
  const plugged = $derived(`${count} ${count > 1 ? 'câbles branchés' : 'câble branché'} sur ${wires.length}`);

  let copied = $state(false);
  let failed = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function copy() {
    const text = wires.map((w) => `[${done[key(w)] ? 'x' : ' '}] ${end(w.a)} -> ${end(w.b)} (${use(w)})`).join('\n');
    try {
      await navigator.clipboard.writeText(`Plan de câblage : ${project.name}\n${text}\n`);
    } catch {
      copied = false;
      failed = true;
      return;
    }
    failed = false;
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
</script>

{#if wires.length}
  <details bind:open={configsMemory.plan}>
    <summary>Plan de câblage <span class="count">({count ? plugged : plural(wires.length, 'câble')})</span></summary>
    <!-- Zone de défilement atteignable au clavier (flèches) et nommée : le tableau peut être plus large que le volet. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="scroll" tabindex="0" role="region" aria-label="Plan de câblage">
      <table>
        <caption class="visually-hidden">Câbles à brancher</caption>
        <thead><tr><th scope="col">Fait</th><th scope="col">De</th><th scope="col">Vers</th><th scope="col">Usage</th></tr></thead>
        <tbody>
          {#each wires as w (w.id)}
            <tr class:done={done[key(w)]}>
              <td><input type="checkbox" aria-label="Câble de {end(w.a)} vers {end(w.b)} branché" bind:checked={() => !!done[key(w)], (on) => (done[key(w)] = on)} /></td>
              <td>{end(w.a)}</td><td>{end(w.b)}</td><td>{use(w)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    <div class="actions">
      <button type="button" class="small" onclick={copy}><CopyLabel done={copied} /> le plan</button>
      <!-- Zone d'annonce toujours présente : seul son texte change. -->
      <span role="status" class:failed>{copied ? 'Plan copié.' : failed ? 'Copie impossible : sélectionne le tableau et copie-le à la main.' : plugged}</span>
    </div>
  </details>
{/if}

<style>
  details { margin-top: 0.75rem; }
  .count { color: var(--muted); }
  .scroll { overflow-x: auto; margin: 0.5rem 0; }
  table { border-collapse: collapse; font-size: 0.9rem; }
  th, td { padding: 0.35rem 0.9rem 0.35rem 0.5rem; border-bottom: 1px solid var(--border); text-align: left; }
  td:nth-child(2), td:nth-child(3) { white-space: nowrap; }
  .done td { color: var(--muted); }
  .failed { color: var(--danger); }
  .actions { align-items: center; }
</style>
