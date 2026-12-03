import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'AgentFlow AI | Business operations, connected', description: 'Intelligent business automation for Nexa Digital Solutions. Fictional demonstration business.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
