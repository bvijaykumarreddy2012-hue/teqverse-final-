import React from 'react';
import { Layers } from 'lucide-react';

export type ModuleIconColor = string;

export interface ModuleIconProps {
  name: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  shadow?: boolean;
  className?: string;
  [key: string]: any;
}

export const ModuleIcon: React.FC<ModuleIconProps> = () => {
  return <Layers className="w-4 h-4" />;
};
