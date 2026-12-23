'use client';
// The same notice when the root layout itself fails: this file replaces the layout, so it brings the document, the
// fonts and the stylesheets with it.
import { ErrorNotice } from '@m/content/ErrorNotice';
import { fontVariables } from '@m/fonts';
import '@m/tokens.css';
import './globals.css';

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <title>Something went wrong · Poof</title>
        <ErrorNotice retry={retry} />
      </body>
    </html>
  );
}
