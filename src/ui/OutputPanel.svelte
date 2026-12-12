<script lang="ts">
  import { canDetailVlans } from '../generators/cisco-ios/vlan-details';
  import type { Block } from '../generators/types';
  import ConfigOptions from './ConfigOptions.svelte';
  import { deviceBlocks } from './config-export';
  import DeviceConfig from './DeviceConfig.svelte';
  import { deviceName } from './devices';
  import { optionsPanel } from './output-prefs.svelte';
  import { projectSnapshot, selectedDevice } from './state.svelte';

  const device = $derived(selectedDevice());
  const snapshot = $derived(projectSnapshot());
  const blocks = $derived.by((): Block[] | null => {
    const d = snapshot?.devices.find((x) => x.id === device?.id);
    return snapshot && d ? deviceBlocks(snapshot, d) : [];
  });
</script>

{#if !device}
  <p class="hint">Ajoute un équipement pour voir sa configuration.</p>
{:else}
  <p class="for"><strong>{deviceName(device)}</strong></p>
  <DeviceConfig {device} {blocks}>
    {#snippet options()}
      <ConfigOptions bind:open={optionsPanel.open} vlanDetailable={canDetailVlans(blocks ?? [], snapshot?.vlans ?? [])} />
    {/snippet}
  </DeviceConfig>
{/if}

<style>
  .for { margin: 0 0 0.6rem; font-size: 1rem; overflow-wrap: anywhere; }
</style>
