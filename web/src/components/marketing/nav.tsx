"use client";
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
} from "lucide-react";
import { Brand, repo } from "../ui/brand";
const features = [
  {
    title: "Delivery trace",
    summary: "Follow a publication to its destination",
    id: "trace",
    icon: Route,
  },
  {
    title: "Developer tools",
    summary: "Build your first API request",
    id: "publish",
    icon: Terminal,
  },
  {
    title: "Delivery history",
    summary: "Inspect failures and replay safely",
    id: "inspect",
    icon: ScanSearch,
  },
];
function Product({ mobile = false }: { mobile?: boolean }) {
  return (
    <Menu.Root>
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
          className="popup w-[min(340px,92vw)]"
          align={mobile ? "end" : "start"}
          sideOffset={14}
          collisionPadding={10}
        >
          {features.map(({ title, id, summary, icon: Icon }) => (
            <Menu.Item key={id} asChild>
              <a className="menuItem" href={"#" + id}>
                <Icon size={20} />
                <span>
                  {title}
                  <small>{summary}</small>
                </span>
              </a>
            </Menu.Item>
          ))}
          {mobile && (
            <>
              <Menu.Separator className="my-1 border-t border-slate-200" />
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
      {!signed && <Link href="/sign-in">Sign in</Link>}
      <Link className="btn primary" href={signed ? "/dashboard" : "/sign-up"}>
        {signed ? "Dashboard" : "Get started"}
        <ArrowRight size={16} />
      </Link>
      <div className="mobileLinks">
        <Product mobile />
      </div>
    </nav>
  );
}
