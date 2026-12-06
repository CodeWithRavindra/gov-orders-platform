import { PolicyPageShell } from '@/components/portal/PolicyPageShell';

export default function TermsPage() {
  return (
    <PolicyPageShell
      title="Terms & Conditions"
      subtitle="Rules governing citizen access, departmental publishing, and acceptable use of the Bharat Orders portal."
      sections={[
        {
          heading: '1. Portal Usage',
          body: 'Citizens and researchers may browse, search, print, and download published public circulars for lawful informational and administrative reference purposes.',
        },
        {
          heading: '2. Authorized Publishing & Verification',
          body: 'Only authenticated Government Officials, Translation Reviewers, and Super Administrators may upload, edit, approve, or publish circulars. Public records reflect the verification and approval statuses recorded by the platform backend.',
        },
        {
          heading: '3. Translation Reference',
          body: 'Translated versions are provided to improve regional language accessibility alongside original source files. Where interpretation requires statutory certainty, please inspect the linked original source document.',
        },
        {
          heading: '4. Misuse & Rate Limits',
          body: 'Automated scraping that degrades public availability, unauthorized credential probing, or submission of abusive enquiry/feedback content may be blocked by security controls and rate limiting.',
        },
      ]}
    />
  );
}
