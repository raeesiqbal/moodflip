import { permanentRedirect } from 'next/navigation';

export default function LegacyLonelyGuide() {
  permanentRedirect('/moods/feeling-lonely');
}
