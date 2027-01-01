import { SignUp } from "@clerk/nextjs";
import { AccountFrame } from "@/components/ui/account-frame";
export const metadata = { title: "Create account" };
export default function Page() {
  return (
    <AccountFrame>
      <SignUp routing="path" path="/sign-up" />
    </AccountFrame>
  );
}
