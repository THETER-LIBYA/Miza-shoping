import type { Metadata } from 'next';
import { ZarnixAdminPanel } from '@/components/admin/zarnix-admin-panel';

export const metadata: Metadata = {
  title: 'لوحة الإدارة | MIZA - ميزا شوب',
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function AdminPage() {
  return <ZarnixAdminPanel />;
}
