import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Contact MoodFlip | Support',
  description: 'Contact MoodFlip with questions about the self-help tool, your account, or a purchase.',
  alternates: {
    canonical: 'https://moodflip.coach/contact',
  },
};

export default function ContactLayout({ children }: { children: ReactNode }) {
  return children;
}
