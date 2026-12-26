<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { parseIp } from '../../addressing/ip';
  import type { NetTest, Project, TestEnd } from '../../model/types';
  import { hostName } from '../devices';
  import Field from '../forms/Field.svelte';
  import Segmented from '../forms/Segmented.svelte';
  import { EXPECT, SERVICES, serviceOf } from './results';

  /** Saisie d'un test, ajouté ou modifié : rien n'est écrit dans le projet avant l'envoi. Aucune réponse n'est cochée d'office. */
  let { project, test, onsave, oncancel }:
    { project: Project; test: NetTest | null; onsave: (t: Omit<NetTest, 'id'>) => void; oncancel: () => void } = $props();
  const uid = $props.id();
  let form = $state<HTMLFormElement>();

  const hosts = $derived(project.hosts ?? []);
  /** Valeur de la liste ; '' : rien de choisi, ou une machine qui n'existe plus. */
  const valueOf = (e: TestEnd | undefined): string =>
    !e ? '' : e.kind !== 'host' ? e.kind : hosts.some((h) => h.id === e.id) ? `h ${e.id}` : '';
  const start = untrack(() => test);
  let from = $state(untrack(() => (start?.from.kind === 'ip' ? '' : valueOf(start?.from))));
  let to = $state(untrack(() => valueOf(start?.to)));
  let ip = $state(start?.to.kind === 'ip' ? start.to.ip : '');
  let service = $state<(typeof SERVICES)[number]['key']>(start ? serviceOf(start).key : 'ping');
  let port = $state<number | null | undefined>(start && ['tcp', 'udp'].includes(serviceOf(start).key) ? start.port : null);
  let expect = $state<'pass' | 'block' | undefined>(start?.expect || undefined);
  const chosen = $derived(SERVICES.find((s) => s.key === service)!);
  const other = $derived(service === 'tcp' || service === 'udp');

  /** Contrôlé à l'envoi, puis à chaque correction. */
  let sent = $state(false);
  const errors = $derived(!sent ? {} : {
    from: from ? '' : 'Choisis d’où part le test.',
    to: !to ? 'Choisis où il va.' : to !== from ? '' : to === 'internet' ? 'Il faut une machine du projet ou une adresse à l’autre bout.' : 'Choisis deux machines différentes.',
    ip: to !== 'ip' || parseIp(ip) !== null ? '' : 'Écris une adresse comme 192.168.10.5.',
    port: !other || (Number.isInteger(port) && port! >= 1 && port! <= 65535) ? '' : 'Écris un port entre 1 et 65535.',
    expect: expect ? '' : 'Dis ce que ton réseau doit faire.',
  }) as Partial<Record<'from' | 'to' | 'ip' | 'port' | 'expect', string>>;

  const endOf = (value: string): TestEnd => {
    if (value === 'internet') return { kind: 'internet' };
    if (value === 'ip') return { kind: 'ip', ip: ip.trim() };
    const h = hosts.find((x) => `h ${x.id}` === value)!;
    return { kind: 'host', id: h.id, name: h.name };
  };
  async function submit(e: SubmitEvent) {
    e.preventDefault();
    sent = true;
    if (Object.values(errors).some(Boolean)) {
      await tick();
      form?.querySelector<HTMLElement>('[aria-invalid="true"], .answer.bad input')?.focus();
      return;
    }
    onsave({ from: endOf(from), to: endOf(to), protocol: chosen.protocol, port: other ? port! : chosen.port, expect: expect! });
  }
  onMount(() => {
    form?.querySelector('select')?.focus();
    // Le bouton d'envoi aussi, sous le tableau.
    form?.scrollIntoView?.({ block: 'nearest' });
  });
</script>

{#snippet error(key: 'from' | 'to' | 'ip' | 'port' | 'expect')}{#if errors[key]}<p class="field-err" id="{uid}-{key}">{errors[key]}</p>{/if}{/snippet}
{#snippet machines()}{#each hosts as h (h.id)}<option value="h {h.id}">{hostName(h)}</option>{/each}{/snippet}

<form class="net-test" bind:this={form} onsubmit={submit} novalidate aria-label={test ? 'Modifier le test' : 'Nouveau test'}>
  <div class="fields">
    <Field label="De">{#snippet children(id)}
      <select {id} bind:value={from} aria-invalid={!!errors.from} aria-describedby={errors.from && `${uid}-from`}>
        <option value="" disabled>à choisir</option><option value="internet">Internet</option>{@render machines()}
      </select>{@render error('from')}
    {/snippet}</Field>
    <Field label="Vers">{#snippet children(id)}
      <select {id} bind:value={to} aria-invalid={!!errors.to} aria-describedby={errors.to && `${uid}-to`}>
        <option value="" disabled>à choisir</option><option value="internet">Internet</option><option value="ip">une adresse IP</option>{@render machines()}
      </select>{@render error('to')}
    {/snippet}</Field>
    {#if to === 'ip'}<Field label="Adresse IP">{#snippet children(id)}
      <input {id} class="w-ip" type="text" autocomplete="off" bind:value={ip} aria-invalid={!!errors.ip} aria-describedby={errors.ip && `${uid}-ip`} />{@render error('ip')}
    {/snippet}</Field>{/if}
    <Field label="Service">{#snippet children(id)}
      <select {id} bind:value={service}>{#each SERVICES as s (s.key)}<option value={s.key}>{s.label}</option>{/each}</select>
    {/snippet}</Field>
    {#if other}<Field label="Port">{#snippet children(id)}
      <input {id} class="w-num" type="number" min="1" max="65535" bind:value={port} aria-invalid={!!errors.port} aria-describedby={errors.port && `${uid}-port`} />{@render error('port')}
    {/snippet}</Field>{/if}
    <div class="field answer" class:bad={errors.expect}>
      <span class="field-label" aria-hidden="true">Le réseau</span>
      <Segmented bind:value={expect} label="Le réseau" describedby={errors.expect && `${uid}-expect`}
        options={[{ value: 'pass', label: EXPECT.pass }, { value: 'block', label: EXPECT.block }]} />
      {@render error('expect')}
    </div>
  </div>
  <div class="actions">
    <button type="submit" class="primary">{test ? 'Enregistrer le test' : 'Ajouter le test'}</button>
    <button type="button" class="cancel" onclick={oncancel}>Annuler</button>
  </div>
</form>

<style>
  form { padding: 0.6rem 0; }
  .fields { display: flex; flex-wrap: wrap; align-items: start; gap: 0.6rem 1.5rem; }
  /* Une liste longue ne pousse pas les autres champs hors de la ligne. */
  .fields :global(.field) { max-width: 18rem; }
  .fields :global(.field select), .fields :global(.field input) { font-size: 1rem; }
</style>
