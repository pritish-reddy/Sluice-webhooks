import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return <div className="mt-12 flex justify-center"><SignIn routing="path" path="/sign-in" /></div>;
}
