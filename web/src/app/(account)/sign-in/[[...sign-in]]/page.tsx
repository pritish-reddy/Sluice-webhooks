import { SignIn } from "@clerk/nextjs";
import { Brand } from "@/components/ui/brand";
import { ThemeToggle } from "@/components/ui/theme";
export const metadata = { title: "Sign in" };
export default function Page() {
  return (
    <main className="authScreen">
      <Brand />
      <ThemeToggle className="authTheme" />
      <SignIn routing="path" path="/sign-in" />
    </main>
  );
}
