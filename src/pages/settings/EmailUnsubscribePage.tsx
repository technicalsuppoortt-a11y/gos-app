import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmailClient } from '../../lib/email/client';
import { translateText, useUILanguage } from '../../i18n/display';

export function EmailUnsubscribePage() {
  useUILanguage();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [status, setStatus] = useState<'working' | 'done' | 'error'>('working');
  const [detail, setDetail] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setDetail(translateText('This unsubscribe link is missing its token.'));
      return;
    }
    let active = true;
    EmailClient.unsubscribe(token)
      .then(result => {
        if (!active) return;
        setStatus('done');
        setDetail(result.email);
      })
      .catch(error => {
        if (!active) return;
        setStatus('error');
        setDetail(error instanceof Error ? error.message : translateText('Unsubscribe failed'));
      });
    return () => { active = false; };
  }, [token]);

  return (
    <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
      <section style={{ maxWidth: 460, width: '100%' }}>
        <h1>{translateText('Email preferences')}</h1>
        {status === 'working' && <p role="status">{translateText('Updating your email preference')}</p>}
        {status === 'done' && <p role="status">{translateText('You will no longer receive campaign email at')} {detail}.</p>}
        {status === 'error' && <p role="alert">{detail}</p>}
      </section>
    </main>
  );
}
