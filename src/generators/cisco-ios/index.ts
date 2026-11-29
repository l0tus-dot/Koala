import type { Device, Project } from '../../model/types';
import type { Block } from '../types';
import { generateRouter } from './router';
import { generateSwitch } from './switch';

export { generateRouter, generateSwitch };

export function generateDevice(project: Project, device: Device): Block[] {
  return device.kind === 'switch' ? generateSwitch(project, device) : generateRouter(project, device);
}
