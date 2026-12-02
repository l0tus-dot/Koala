<script lang="ts">
  import Section from './Section.svelte';
  import AclFields from './AclFields.svelte';
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import { showsPlanVlans } from '../devices';
  import DhcpPools from './DhcpPools.svelte';
  import NatFields from './NatFields.svelte';
  import PlanVlanList from './PlanVlanList.svelte';
  import RipFields from './RipFields.svelte';
  import RoasFields from './RoasFields.svelte';
  import RouterIfaces from './RouterIfaces.svelte';
  import StaticRoutes from './StaticRoutes.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
</script>

<RouterIfaces {r} {project} {all} />
<RoasFields {r} {project} {all} />
{#if showsPlanVlans(r, project)}
  <Section key="vlans" title="VLANs du plan">
    <fieldset>
      <legend class="visually-hidden">VLANs du plan</legend>
      <PlanVlanList {project} />
    </fieldset>
  </Section>
{/if}
<StaticRoutes holder={r} deviceId={r.id} {all} />
<RipFields holder={r} d={r} {project} {all} />
<DhcpPools holder={r} deviceId={r.id} preferred={r.roas?.vlanIds} {project} {all} />
<AclFields d={r} {project} {all} />
<NatFields {r} {project} {all} />
