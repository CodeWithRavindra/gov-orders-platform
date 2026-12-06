import { PolicyPageShell } from '@/components/portal/PolicyPageShell';

export default function DisclaimerPage() {
  return (
    <PolicyPageShell
      title="Disclaimer"
      subtitle="Important accuracy, verification, and deployment configuration disclosures."
      sections={[
        {
          heading: '1. Configurable Portal Instance',
          body: 'Bharat Orders is a digital government information platform architecture. Unless explicitly configured and operated by a designated statutory authority, records hosted in an instance should be verified against the issuing department.',
        },
        {
          heading: '2. Source Document Precedence',
          body: 'While every published translation undergoes workflow tracking and reviewer sign-off prior to release, original source attachments (PDF/DOCX) stored alongside the circular remain the primary reference in case of ambiguity.',
        },
        {
          heading: '3. Service Availability',
          body: 'Reasonable efforts are made to keep public search, GridFS file downloads, and real-time updates available continuously, though temporary maintenance or upstream provider delays may occur.',
        },
      ]}
    />
  );
}
