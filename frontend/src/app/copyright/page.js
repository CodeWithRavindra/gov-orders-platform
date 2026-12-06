import { PolicyPageShell } from '@/components/portal/PolicyPageShell';

export default function CopyrightPage() {
  return (
    <PolicyPageShell
      title="Copyright Policy"
      subtitle="Attribution and reproduction guidelines for documents hosted on this Bharat Orders instance."
      sections={[
        {
          heading: '1. Public Circulars & Original Files',
          body: 'Published circulars, gazette notices, and official documents remain attributed to their respective issuing departments and jurisdictions listed on each document detail page.',
        },
        {
          heading: '2. Accurate Attribution',
          body: 'When quoting or redistributing circulars accessed through this portal, please cite the order reference number, issuing department, and publication date without altering the verified text.',
        },
        {
          heading: '3. Software & Portal Design',
          body: 'Portal layout, multilingual translation tools, and reader components are provided under the repository license and configurable deployment terms of the host organization.',
        },
      ]}
    />
  );
}
