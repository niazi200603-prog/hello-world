import type { ReactNode } from 'react';
import CallManager from '../../components/CallManager';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <CallManager />
    </>
  );
}
