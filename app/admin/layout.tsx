import type { ReactNode } from "react";
import { DraftSessionProvider } from "./draft-session";
import { SiteFooter } from "../site-chrome";
import "./admin.css";
import "./responsive.css";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <DraftSessionProvider>
      {children}
      <SiteFooter />
    </DraftSessionProvider>
  );
}
