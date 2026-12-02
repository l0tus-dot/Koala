export type BlockId =
  | 'base' | 'security' | 'ssh' | 'vty' | 'vlans' | 'access' | 'trunks'
  | 'unused' | 'mgmt' | 'interfaces' | 'roas' | 'routing' | 'routes' | 'rip' | 'dhcp' | 'acl' | 'nat' | 'save';

export type Block = {
  id: BlockId;
  title: string;
  explanation: string;
  lines: string[];
  mode: 'config' | 'exec';
};
