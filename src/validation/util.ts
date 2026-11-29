import { getModel } from '../catalog/models';
import { expandPortSpec } from '../catalog/ports';
import type { Device } from '../model/types';
import type { Alert, AlertCode } from './types';

function make(level: Alert['level'], code: AlertCode, message: string, deviceId?: string, field?: string): Alert {
  const a: Alert = { level, code, message };
  if (deviceId !== undefined) a.deviceId = deviceId;
  if (field !== undefined) a.field = field;
  return a;
}

export const error = (code: AlertCode, message: string, deviceId?: string, field?: string): Alert =>
  make('error', code, message, deviceId, field);
export const warning = (code: AlertCode, message: string, deviceId?: string, field?: string): Alert =>
  make('warning', code, message, deviceId, field);

/** Nom lisible d'un équipement pour les messages. */
export const label = (d: Device): string => d.hostname.trim() || '(équipement sans nom)';

/** Port unique valide pour ce modèle (nom court) ; null si illisible ou absent du modèle. */
export function singlePort(d: Device, iface: string): string | null {
  const ports = expandPortSpec(iface);
  if (!ports || ports.length !== 1) return null;
  const model = getModel(d.model);
  return !model || model.interfaces.includes(ports[0]) ? ports[0] : null;
}

/** Ports d'une plage valide pour ce modèle ; null si illisible ou si un port manque au modèle. */
export function portList(d: Device, spec: string): string[] | null {
  const ports = expandPortSpec(spec);
  if (!ports) return null;
  const model = getModel(d.model);
  return !model || ports.every((x) => model.interfaces.includes(x)) ? ports : null;
}
