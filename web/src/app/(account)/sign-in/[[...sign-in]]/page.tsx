import { SignIn } from "@clerk/nextjs";
import { AccountFrame } from "@/components/ui/account-frame";
export const metadata = { title: "Sign in" };
export default function Page() {
  return (
    <AccountFrame>
      <SignIn routing="path" path="/sign-in" />
    </AccountFrame>
  );
}
