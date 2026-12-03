import Workspace from '@/components/workspace';
import { notFound } from 'next/navigation';
export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!['assistant','leads','appointments','knowledge','automations','executions','settings'].includes(section)) notFound();
  return <Workspace section={section} />;
}
