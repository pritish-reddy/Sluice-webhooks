import Link from "next/link";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme";
import { ArrowUpRight } from "lucide-react";

export function AccountFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="authScreen accountFrame">
      <header>
        <Brand />
        <ThemeToggle />
      </header>
      <svg
        aria-hidden
        className="accountLines"
        viewBox="0 0 1200 525"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="accountInk">
            <stop stopColor="var(--blue)" />
            <stop offset="1" stopColor="var(--violet)" />
          </linearGradient>
        </defs>
        <g fill="none" stroke="url(#accountInk)" strokeOpacity=".32">
          {Array.from({ length: 44 }, (_, i) => (
            <path
              key={i}
              d={`M-50 ${35 + i * 4} C260 ${425 - i * 6} 390 ${290 + i * 9} 600 315 S985 ${100 + i * 6} 1250 ${10 + i * 5}`}
            />
          ))}
        </g>
      </svg>
      <div className="accountBody">{children}</div>
      <footer>
        <Link href="/">Back to Sluice</Link>
        <Link href="/docs/authentication">
          Authentication guide <ArrowUpRight size={15} />
        </Link>
      </footer>
    </main>
  );
}
