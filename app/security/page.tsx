import { requireUser } from "../lib/auth";
import SecurityClient from "./security-client";
import "./security.css";
export default async function SecurityPage() {
  const user = await requireUser("/security");
  return <SecurityClient enabled={Boolean(user.mfaEnabled)} />;
}
