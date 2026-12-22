import React from 'react';
import {
  BarChart3,
  BookOpen,
  Briefcase,
  Check,
  Cloud,
  Code2,
  Cpu,
  CreditCard,
  Database,
  FileText,
  Gift,
  Globe,
  Headphones,
  Layers,
  LayoutDashboard,
  Palette,
  RefreshCw,
  Rocket,
  Server,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Store,
  Zap,
} from 'lucide-react';

export function DynamicIcon({
  name,
  className = 'h-5 w-5',
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case 'briefcase':
      return <Briefcase className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'store':
      return <Store className={className} />;
    case 'shopping-cart':
      return <ShoppingCart className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'refresh':
      return <RefreshCw className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'gift':
      return <Gift className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'rocket':
      return <Rocket className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'server':
      return <Server className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'cloud':
      return <Cloud className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    case 'layout':
      return <LayoutDashboard className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'palette':
      return <Palette className={className} />;
    case 'bar-chart':
      return <BarChart3 className={className} />;
    case 'credit-card':
      return <CreditCard className={className} />;
    default:
      return <Check className={className} />;
  }
}

export function ClayIconBox({
  name,
  from = '#702BE8',
  to = '#3999F5',
  size = 'md',
}: {
  name: string;
  from?: string;
  to?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
      ? 'h-14 w-14 rounded-2xl'
      : 'h-11 w-11 rounded-[15px]';
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';

  return (
    <div
      className={`flex items-center justify-center text-white z-clay-icon shrink-0 ${dim}`}
      style={{
        background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)`,
      }}
    >
      <DynamicIcon name={name} className={iconSize} />
    </div>
  );
}
