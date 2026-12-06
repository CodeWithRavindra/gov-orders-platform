import { redirect } from 'next/navigation';
import { getServerSession } from '@/lib/serverApi';
import { AiAssistantClient } from '@/components/portal/AiAssistantClient';

export const dynamic = 'force-dynamic';

export default async function CitizenAssistantPage({ searchParams }) {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/citizen/assistant');
  }

  return (
    <AiAssistantClient
      initialUser={user}
      initialOrderId={searchParams?.orderId || ''}
      initialLanguage={searchParams?.lang || 'auto'}
    />
  );
}
