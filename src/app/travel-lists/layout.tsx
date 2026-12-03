import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { isAuthConfigured } from "@/lib/auth/config";

export default function TravelListsLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  if (process.env.NODE_ENV === "production" && !isAuthConfigured()) {
    notFound();
  }

  return children;
}
