"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Menu as MenuIcon,
  Route,
  ScanSearch,
  Terminal,
  BookOpen,
  LogIn,
  CodeXml,
  SlidersHorizontal,
  LayoutDashboard,
} from "lucide-react";
import { Brand, repo } from "../ui/brand";
import { ThemeToggle } from "../ui/theme";
const features = [
  {
    title: "Dashboard preview",
    summary: "Inspect a delivery and its timing",
    id: "showcase",
    icon: LayoutDashboard,
  },
  {
    title: "Delivery trace",
    summary: "Follow an event to three receivers",
    id: "trace",
    icon: Route,
  },
  {
    title: "Routing and security",
    summary: "Explore keys, endpoints and signatures",
    id: "features",
    icon: SlidersHorizontal,
  },
  {
    title: "Developer tools",
    summary: "Build a publisher request",
    id: "publish",
    icon: Terminal,
  },
  {
    title: "Delivery history",
    summary: "Replay a failed example delivery",
    id: "inspect",
    icon: ScanSearch,
  },
] as const;
const previews = {
  trace: "M2 12H18C28 12 24 4 36 4H46M18 12H46M18 12C28 12 24 20 36 20H46",
  showcase: "M2 5H46M2 12H32M2 19H40",
  features: "M8 10V8A6 6 0 1 1 20 10M5 10H23V22H5ZM30 9H46M30 16H40",
  publish: "M14 5L6 12L14 19M31 5L39 12L31 19M26 2L20 22",
  inspect: "M5 12H42M10 7V17M25 7V17M40 7V17",
} as const;

function Product({
  mobile = false,
  signed,
}: {
  mobile?: boolean;
  signed: boolean;
}) {
  const [active, setActive] = useState("");
  // When navigating within this document, let the fragment receive focus.
  const destination = useRef<string | null>(null);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className={mobile ? "iconBtn" : "navLink"}
        aria-label={mobile ? "Open navigation" : "Product"}
      >
        {mobile ? (
          <MenuIcon size={22} />
        ) : (
          <>
            Product <ChevronDown size={15} />
          </>
        )}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          onCloseAutoFocus={(event) => {
            if (destination.current) {
              event.preventDefault();
              document
                .getElementById(destination.current)
                ?.focus({ preventScroll: true });
              destination.current = null;
            }
          }}
          className="popup productMenu"
          align={mobile ? "end" : "start"}
          sideOffset={14}
          collisionPadding={10}
        >
          {features.map(({ title, id, summary, icon: Icon }) => (
            <Menu.Item
              key={id}
              onSelect={() => {
                setActive(id);
                destination.current = id;
              }}
              asChild
            >
              <a
                className="menuItem"
                aria-current={active === id ? "location" : undefined}
                href={"#" + id}
              >
                <Icon aria-hidden size={20} />
                <span>
                  {title}
                  <small>{summary}</small>
                </span>
                <svg
                  className="menuPreview"
                  viewBox="0 0 48 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden
                >
                  <path d={previews[id]} />
                </svg>
              </a>
            </Menu.Item>
          ))}
          {mobile && (
            <>
              <Menu.Separator className="menuSeparator" />
              {!signed && (
                <Menu.Item asChild>
                  <Link className="menuItem mobileSignIn" href="/sign-in">
                    <LogIn size={19} />
                    Sign in
                  </Link>
                </Menu.Item>
              )}
              <Menu.Item asChild>
                <Link className="menuItem" href="/docs">
                  <BookOpen size={19} />
                  Documentation
                </Link>
              </Menu.Item>
              <Menu.Item asChild>
                <a className="menuItem" href={repo}>
                  <CodeXml size={19} />
                  GitHub
                </a>
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
export function Navigation({ signed }: { signed: boolean }) {
  return (
    <nav aria-label="Main" className="floatNav">
      <Brand />
      <div className="desktopLinks">
        <Product signed={signed} />
        <Link href="/docs">Docs</Link>
        <a href={repo} className="navLink">
          GitHub <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="ml-auto" />
      <ThemeToggle />
      {!signed && <Link href="/sign-in">Sign in</Link>}
      <Link className="btn primary" href={signed ? "/dashboard" : "/sign-up"}>
        {signed ? "Dashboard" : "Get started"}
        <ArrowRight size={16} />
      </Link>
      <div className="mobileLinks">
        <Product mobile signed={signed} />
      </div>
    </nav>
  );
}
