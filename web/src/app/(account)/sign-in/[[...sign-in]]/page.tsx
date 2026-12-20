import { SignIn } from "@clerk/nextjs";
import { Brand } from "@/components/ui/brand";
export const metadata = { title: "Sign in" };
export default function Page() {
  return (
    <main className="authScreen">
      <Brand />
      <SignIn routing="path" path="/sign-in" />
    </main>
  );
}
