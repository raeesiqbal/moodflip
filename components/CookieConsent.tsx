'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ANALYTICS_CONSENT_EVENT, ANALYTICS_CONSENT_KEY, analyticsAvailable, resolveAnalyticsRegion } from '@/lib/analytics';
import styles from './CookieConsent.module.css';

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!analyticsAvailable()) return;
    let active = true;
    let required = true;
    const refresh = () => {
      try { setVisible(required && !['accepted', 'essential_only'].includes(window.localStorage.getItem(ANALYTICS_CONSENT_KEY) || '')); }
      catch { setVisible(false); }
    };
    const reopen = () => setVisible(true);
    void resolveAnalyticsRegion().then((value) => {
      if (!active) return;
      required = value;
      refresh();
    });
    window.addEventListener('moodflip:open-analytics-choices', reopen);
    window.addEventListener('storage', refresh);
    return () => {
      active = false;
      window.removeEventListener('moodflip:open-analytics-choices', reopen);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const choose = (accepted: boolean) => {
    try {
      window.localStorage.setItem(ANALYTICS_CONSENT_KEY, accepted ? 'accepted' : 'essential_only');
    } catch { setVisible(false); return; }
    window.dispatchEvent(new Event(ANALYTICS_CONSENT_EVENT));
    setVisible(false);
  };

  if (!visible) return null;
  return (
    <div role="region" aria-label="Cookie choices" data-cookie-consent className={styles.banner}>
      <h2 className={styles.heading}>Cookies</h2>
      <p className={styles.copy}>
        MoodFlip uses cookies to improve the site and show ads. Your moods and personal details stay private.{' '}
        <Link href="/privacy" className="underline">Privacy Policy</Link>
      </p>
      <div className={styles.actions}>
        <button type="button" onClick={() => choose(true)}
          className={styles.button}>Accept</button>
        <button type="button" onClick={() => choose(false)}
          className={styles.button}>Reject</button>
      </div>
    </div>
  );
}
