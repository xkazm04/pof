/* eslint-disable @next/next/no-img-element, @next/next/no-html-link-for-pages -- static export, and the way home must be a full load */
// The body of the two error pages (app/error.tsx, app/global-error.tsx). Styles: `.house` in app/globals.css.

export function ErrorNotice({ retry }: { retry: () => void }) {
  return (
    <main className="house">
      <img src="/art/poof.svg" alt="Poof!" width={248} height={104} />
      <h1>That page broke</h1>
      <p role="alert">Something on this page stopped working. Try again, or go back to the start.</p>
      <button type="button" onClick={() => retry()}>
        Try again
      </button>
      <a href="/">Back to Poof</a>
    </main>
  );
}
