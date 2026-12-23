'use client';
// What a visitor sees when a page of the site stops working: plain words, a way to try again and a way home, in the
// same frame as the not-found page. The way home is a full load on purpose: a broken client router cannot stop it.
import { ErrorNotice } from '@m/content/ErrorNotice';

export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorNotice retry={retry} />;
}
