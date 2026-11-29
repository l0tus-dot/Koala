<script lang="ts">
  import type { Project, RouterDevice } from '../../model/types';
  import type { Alert } from '../../validation/types';
  import DhcpPools from './DhcpPools.svelte';
  import RoasFields from './RoasFields.svelte';
  import RouterIfaces from './RouterIfaces.svelte';
  import StaticRoutes from './StaticRoutes.svelte';

  let { r, project, all }: { r: RouterDevice; project: Project; all: Alert[] } = $props();
</script>

<RouterIfaces {r} {project} {all} />
<RoasFields {r} {project} {all} />
<StaticRoutes {r} {all} />
<DhcpPools {r} {project} {all} />
