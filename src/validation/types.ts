import type { Project } from '../model/types';

export type AlertCode =
  | 'ip-invalid' | 'vlan-id-invalid' | 'vlan-duplicate' | 'network-overlap'
  | 'gateway-outside-network' | 'ip-duplicate' | 'hostname-invalid' | 'hostname-duplicate'
  | 'iface-unknown' | 'iface-used-twice' | 'vlan-not-in-plan' | 'vlan-not-on-switch'
  | 'roas-vlan-no-gateway' | 'vlan-no-network' | 'gateway-unserved' | 'gateway-served-twice'
  | 'mgmt-no-ip' | 'mgmt-gateway-outside' | 'mgmt-gateway-invalid' | 'ssh-unreachable' | 'mgmt-svi-down' | 'gateway-mask-mismatch' | 'link-vlan-isolated' | 'link-target-missing' | 'link-not-reciprocal' | 'link-mask-mismatch' | 'link-network-mismatch'
  | 'link-port-twice' | 'link-native-mismatch' | 'link-allowed-mismatch' | 'link-roas-vlan-missing' | 'link-trunk-routed' | 'trunk-no-vlan'
  | 'password-empty' | 'password-space' | 'password-type-prefix' | 'password-too-long'
  | 'password-char' | 'ssh-incomplete' | 'ssh-changed' | 'ssh-default-hostname' | 'ssh-no-enable'
  | 'dhcp-pool-no-gateway' | 'dhcp-exclusion-outside' | 'dhcp-fixed-not-excluded'
  | 'dhcp-all-excluded' | 'dhcp-pool-duplicate' | 'helper-invalid' | 'dhcp-pool-unreachable' | 'helper-no-pool'
  | 'vlan1-rename' | 'ip-not-host' | 'iface-overlap'
  | 'password-question-mark' | 'text-question-mark' | 'text-too-long'
  | 'vlan-name-duplicate' | 'park-vlan-used' | 'mgmt-ip-outside-vlan' | 'mgmt-mask-mismatch' | 'vlan-extended'
  | 'nat-no-outside' | 'nat-many-outside' | 'nat-no-inside' | 'nat-outside-no-ip'
  | 'nat-no-sources' | 'nat-source-invalid' | 'nat-source-misaligned' | 'nat-source-public'
  | 'nat-acl-number' | 'nat-static-ports' | 'nat-static-ip' | 'nat-static-local-unknown'
  | 'nat-static-steals-pat' | 'nat-no-default-route' | 'nat-static-duplicate' | 'nat-roles-without-nat'
  | 'nat-empty' | 'nat-static-local-duplicate' | 'nat-source-unknown' | 'nat-inside-not-translated'
  | 'acl-type-invalid' | 'acl-number-range' | 'acl-name-invalid' | 'acl-name-changed' | 'acl-duplicate' | 'acl-nat-conflict'
  | 'acl-empty' | 'acl-no-permit' | 'acl-addr-invalid' | 'acl-addr-misaligned' | 'acl-net-unknown' | 'acl-port-invalid' | 'acl-rule-shadowed'
  | 'acl-binding-missing' | 'acl-binding-direction' | 'acl-iface-unknown' | 'acl-binding-duplicate' | 'acl-vty-extended'
  | 'acl-blocks-dhcp' | 'acl-blocks-rip' | 'acl-vty-no-permit' | 'acl-switch-extended' | 'acl-unused' | 'acl-bindings-ignored'
  | 'l3-ignored' | 'l3-svi-not-created' | 'l3-svi-no-gateway' | 'l3-svi-mgmt' | 'l3-svi-duplicate'
  | 'l3-port-conflict' | 'l3-port-unknown' | 'l3-routing-off' | 'l3-routing-off-svis' | 'l3-mgmt-gateway-ignored'
  | 'l3-helper-routing-off'
  | 'rip-no-network' | 'rip-routing-off' | 'rip-neighbor-off' | 'rip-no-exchange'
  | 'rip-static-wins' | 'rip-default-missing' | 'rip-outside' | 'rip-entry-invalid'
  | 'next-hop-self' | 'next-hop-invalid' | 'next-hop-unreachable' | 'route-multicast'
  | 'network-misaligned' | 'vlan-name-changed' | 'l3-svi-down'
  | 'model-unknown'
  | 'host-unplugged' | 'host-port' | 'host-ip' | 'host-no-network' | 'host-no-dhcp'
  | 'validation-internal';

/** Correction en un clic, quand la réponse ne fait pas de doute. label : tout ce qu'elle fait ; apply : sur le projet reçu, jamais sur la copie validée.
 * safe : elle ne peut faire naître aucune alerte, inutile de l'essayer. */
export type Fix = { label: string; apply: (p: Project) => void; safe?: true };

export type Alert = {
  level: 'error' | 'warning';
  code: AlertCode;
  message: string;
  deviceId?: string;
  field?: string;
  fix?: Fix;
};
