import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return <div className="mt-12 flex justify-center"><SignUp routing="path" path="/sign-up" /></div>;
}
