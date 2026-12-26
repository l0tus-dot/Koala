<script lang="ts">
  import { alertsOf, deviceName, modelName, plural, SECTION_TITLES, thingName, type SectionKey } from '../devices';
  import Field from '../forms/Field.svelte';
  import FieldAlerts from '../forms/FieldAlerts.svelte';
  import StatusBadge from '../StatusBadge.svelte';
  import { alerts, app, fieldAlerts, goToAlert, localMessage, sectionMemory, selectDevice } from '../state.svelte';
  import ImpactBox from './ImpactBox.svelte';
  import { refusal } from './link-edit';
  import PathBox from './PathBox.svelte';
  import { featuresOf, link, nameOf, removeDevices, schema, select } from './schema.svelte';
  import { tracing } from './tracing.svelte';
  import { otherEnd, touches, wireText, wireTitle } from './wires';
  import ZonePicker from './ZonePicker.svelte';

  let { id }: { id: string } = $props();
  const device = $derived(app.project?.devices.find((d) => d.id === id));
  const plain = $derived(schema.byId.get(id));
  const mine = $derived(alertsOf(alerts(), id));
  const cables = $derived(schema.links.filter((w) => touches(w, id)));
  const features = $derived(plain && schema.project ? featuresOf(plain, schema.project) : []);
  const others = $derived(schema.project?.devices.filter((d) => d.id !== id) ?? []);
  const targets = $derived(plain ? others.map((d) => ({ id: d.id, name: deviceName(d), why: refusal(schema.project!, plain, d) })) : []);
  let why = $state('');

  function open(section?: SectionKey) {
    if (section) sectionMemory[id] = section;
    selectDevice(id);
  }
</script>

{#if device && plain}
  <h2 id="schema-panel-title" tabindex="-1">{deviceName(plain)}</h2>
  <p class="sub">{modelName(plain.model)} <StatusBadge deviceId={id} /></p>

  <Field label="Nom">
    {#snippet children(f)}<input class="w-name" id={f} type="text" spellcheck="false" bind:value={device.hostname} aria-describedby="{f}-a" />
      <FieldAlerts list={fieldAlerts(mine, id, 'hostname')} id="{f}-a" />{/snippet}
  </Field>

  {#if mine.length}
    <h3>À corriger</h3>
    <ul class="rows">
      {#each mine.slice(0, 4) as a}<li><button type="button" class="row act" onclick={() => goToAlert(a)}>{localMessage(a)}</button></li>{/each}
      {#if mine.length > 4}<li><button type="button" class="row act" onclick={() => open()}>{plural(mine.length - 4, 'autre')} dans le formulaire</button></li>{/if}
    </ul>
  {/if}

  <h3>Câbles</h3>
  {#if cables.length}
    <ul class="rows">
      {#each cables as w (w.id)}
        {@const o = otherEnd(w, id)}
        <li><button type="button" class="row act" onclick={() => (schema.hostById.has(o.id) ? select([o.id]) : select([], [w.id]))}>{w.a.id === id ? w.a.port : w.b.port} vers {nameOf(o.id)} {o.port}<small>{wireTitle(w, schema.project!)}, {wireText(w)}</small></button></li>
      {/each}
    </ul>
  {:else}<p class="hint">Aucun câble : cet équipement est isolé.</p>{/if}
  {#if others.length}
    <Field label="Relier à">
      {#snippet children(f)}
        <select id={f} value="" aria-describedby="{f}-why" onchange={(e) => { const to = e.currentTarget.value; e.currentTarget.value = ''; if (to) why = link(id, to) ?? ''; }}>
          <option value="">Choisir un équipement…</option>
          {#each targets as t (t.id)}<option value={t.id} disabled={!!t.why} title={t.why}>{t.name}{t.why ? ` (${t.why.replace(/\.$/, '')})` : ''}</option>{/each}
        </select>
        <p class="hint" id="{f}-why">{why || `Ou tire un trait depuis ${schema.view === 'ports' ? 'un port libre' : 'son bord'}, ou touche L.`}</p>
      {/snippet}
    </Field>
  {/if}

  {#if features.length}
    <h3>Fonctions</h3>
    <ul class="rows">{#each features as k (k)}<li><button type="button" class="row act" onclick={() => open(k)}>{SECTION_TITLES[k]}</button></li>{/each}</ul>
  {/if}

  <ZonePicker ids={[id]} />

  {#if cables.length}
    <h3>Comprendre</h3>
    <Field label="Chemin vers">
      {#snippet children(f)}
        <select id={f} bind:value={schema.pathTo} onchange={() => { schema.broken = false; tracing.open = false; }}>
          <option value={null}>Aucun</option>
          {#each [...others, ...(schema.project?.hosts ?? [])] as d (d.id)}<option value={d.id}>{thingName(d)}</option>{/each}
        </select>
      {/snippet}
    </Field>
    <PathBox />
    <ImpactBox label="Simuler sa panne" />
  {/if}

  <div class="actions foot">
    <button type="button" class="small go" onclick={() => open()}>Ouvrir son formulaire</button>
    <button type="button" class="small remove" onclick={() => removeDevices([id])}>Supprimer</button>
  </div>
{/if}
