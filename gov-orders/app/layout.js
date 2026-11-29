import './globals.css';
import { ToastProvider } from '@/components/ui/ToastProvider';

export const metadata = {
  title: 'Bharat Orders – Multilingual Government Orders Platform',
  description: 'Official circulars and government orders, translated, verified, and published in your state and your language.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
