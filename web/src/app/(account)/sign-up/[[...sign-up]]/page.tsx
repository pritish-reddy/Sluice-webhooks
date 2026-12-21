import { SignUp } from "@clerk/nextjs";
import { Brand } from "@/components/ui/brand";
export const metadata = { title: "Create account" };
export default function Page() {
  return (
    <main className="authScreen">
      <Brand />
      <SignUp routing="path" path="/sign-up" />
    </main>
  );
}
