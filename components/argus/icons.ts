import {
  Braces,
  Cpu,
  Crosshair,
  Database,
  FileLock,
  FingerprintPattern,
  MessageSquare,
  ScanLine,
} from 'lucide-react';

/**
 * Icon registry for the A.R.G.U.S. copy dictionary.
 *
 * Copy objects stay serialisable: they carry an icon key, and the section
 * components resolve it here. Keeping the map explicit means the dictionary
 * can cross the server/client boundary without importing React components.
 */
export const ARGUS_ICONS = {
  fingerprint: FingerprintPattern,
  braces: Braces,
  'file-lock': FileLock,
  crosshair: Crosshair,
  message: MessageSquare,
  scan: ScanLine,
  cpu: Cpu,
  database: Database,
} as const;

export type ArgusIcon = keyof typeof ARGUS_ICONS;
