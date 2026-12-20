"use client";
import { Highlight, Prism, themes } from "prism-react-renderer";
import { useState } from "react";
import { CopyButton } from "./copy";
import { apiBase } from "@/lib/api";
import { examples } from "@/lib/snippets";
Prism.languages.curl = {
  function: /^curl/,
  keyword: /--?[\w-]+/,
  string: /'[^']*'|"[^"]*"/,
};
export function Code({
  value,
  language = "json",
  children,
}: {
  value: string;
  language?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="codeBlock">
      <div className="codeBar">
        {children ?? <span className="pl-2">{language}</span>}
        <CopyButton value={value} />
      </div>
      <Highlight code={value} language={language} theme={themes.nightOwl}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre tabIndex={0}>
            <code>
              {tokens.map((line, i) => (
                <div key={i} {...getLineProps({ line })}>
                  {line.map((token, j) => (
                    <span key={j} {...getTokenProps({ token })} />
                  ))}
                </div>
              ))}
            </code>
          </pre>
        )}
      </Highlight>
    </div>
  );
}
export function PublisherCode({ body }: { body?: object }) {
  const snippets = examples(apiBase(), body);
  const [lang, set] = useState<keyof typeof snippets>("curl");
  return (
    <Code value={snippets[lang]} language={lang.toLowerCase()}>
      <div role="group" aria-label="Example language">
        {(Object.keys(snippets) as (keyof typeof snippets)[]).map((name) => (
          <button
            key={name}
            aria-pressed={name === lang}
            onClick={() => set(name)}
          >
            {name}
          </button>
        ))}
      </div>
    </Code>
  );
}
