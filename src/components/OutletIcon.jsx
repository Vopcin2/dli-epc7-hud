import React from 'react';
import {
  Cpu,
  Fan,
  HardDrive,
  Monitor,
  Network,
  Power,
  Router,
  Server,
  Shield,
  Zap
} from 'lucide-react';

const ICON_MAP = {
  router: Router,
  'hard-drive': HardDrive,
  server: Server,
  network: Network,
  cpu: Cpu,
  monitor: Monitor,
  zap: Zap,
  fan: Fan,
  shield: Shield,
  power: Power
};

export const ICON_OPTIONS = Object.keys(ICON_MAP);

export function OutletIcon({ name, size = 18 }) {
  const Component = ICON_MAP[name] || Zap;
  return <Component size={size} />;
}
