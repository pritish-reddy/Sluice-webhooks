import { SignUp } from "@clerk/nextjs";
import { Brand } from "@/components/ui/brand";
import { ThemeToggle } from "@/components/ui/theme";
export const metadata = { title: "Create account" };
export default function Page() {
  return (
    <main className="authScreen">
      <Brand />
      <ThemeToggle className="authTheme" />
      <SignUp routing="path" path="/sign-up" />
    </main>
  );
}
