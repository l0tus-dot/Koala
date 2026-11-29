import type { Device, Project } from '../../model/types';
import type { Block } from '../types';
import { commonBlocks } from './common';
import { generateSwitch } from './switch';

export { generateSwitch };

export function generateDevice(project: Project, device: Device): Block[] {
  if (device.kind === 'switch') return generateSwitch(project, device);
  const { head, vty, save } = commonBlocks(device);
  return [...head, vty, ...(save ? [save] : [])];
}
