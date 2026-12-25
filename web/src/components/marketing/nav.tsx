"use client";
import { useRef } from "react";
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
  CodeXml,
  SlidersHorizontal,
  LayoutDashboard,
} from "lucide-react";
import { Brand, repo } from "../ui/brand";
import { ThemeToggle } from "../ui/theme";
import { HolidayToggle } from "./holiday-mode";
import { HolidayStringLights } from "./holiday-ui";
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
];
function Product({ mobile = false }: { mobile?: boolean }) {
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
                destination.current = id;
              }}
              asChild
            >
              <a className="menuItem" href={"#" + id}>
                <Icon aria-hidden size={20} />
                <span>
                  {title}
                  <small>{summary}</small>
                </span>
              </a>
            </Menu.Item>
          ))}
          {mobile && (
            <>
              <Menu.Separator className="menuSeparator" />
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
        <Product />
        <Link href="/docs">Docs</Link>
        <a href={repo} className="navLink">
          GitHub <ArrowUpRight size={15} />
        </a>
      </div>
      <div className="ml-auto" />
      <ThemeToggle />
      <HolidayToggle />
      {!signed && <Link href="/sign-in">Sign in</Link>}
      <Link className="btn primary" href={signed ? "/dashboard" : "/sign-up"}>
        {signed ? "Dashboard" : "Get started"}
        <ArrowRight size={16} />
      </Link>
      <div className="mobileLinks">
        <Product mobile />
      </div>
      <HolidayStringLights />
    </nav>
  );
}
