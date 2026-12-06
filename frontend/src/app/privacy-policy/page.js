import { PolicyPageShell } from '@/components/portal/PolicyPageShell';

export default function PrivacyPolicyPage() {
  return (
    <PolicyPageShell
      title="Privacy Policy"
      subtitle="How Bharat Orders collects, stores, and protects session, citizen preference, and enquiry records."
      effectiveNote="Policy applies to Bharat Orders portal accounts, Google OAuth sessions, and public enquiry forms."
      sections={[
        {
          heading: '1. Information Collected',
          body: 'When browsing public circulars, no personal login is required. If you sign in with official credentials or Google OAuth, the portal stores your name, verified email address, assigned role, and your saved dashboard preferences (preferred language, followed states, bookmarks, reading history, and search history) in MongoDB.',
        },
        {
          heading: '2. Session Cookies & Security',
          body: 'Authentication uses HTTP-only, HMAC-signed session cookies to prevent unauthorized client-side script access. OAuth logins use temporary state cookies solely to protect against cross-site request forgery during sign-in.',
        },
        {
          heading: '3. Public Enquiries & Document Feedback',
          body: 'Details submitted through the Contact Enquiry form or Document Feedback form are retained only to investigate reported issues, resolve public questions, and maintain transparent governance audit logs.',
        },
        {
          heading: '4. Audit & Data Control',
          body: 'Citizens can clear their saved search history or update notification preferences from the Citizen Dashboard at any time. Staff and administrative actions are logged in append-only audit records.',
        },
      ]}
    />
  );
}
