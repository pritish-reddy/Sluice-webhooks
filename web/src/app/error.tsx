"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="panel mt-12" role="alert">
      <p>We couldn’t load this page. Check your connection and try again.</p>
      <button className="link mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
