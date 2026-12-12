import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { cookies } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import { CareFlowProvider } from "@/components/careflow-provider";
import { getSession } from "@/lib/auth";
import type { User } from "@/lib/careflow-client";
import "./globals.css";

const SESSION_COOKIE_NAME = "careflow_session";
const SSR_SESSION_TIMEOUT_MS = 350;

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "CareFlow — care that moves with you",
  description:
    "Discover local clinics, book appointments, join walk-in queues and track your turn with CareFlow.",
};

async function resolveInitialAuth(): Promise<{
  user: User | null;
  status: "loading" | "authenticated" | "unauthenticated";
}> {
  const cookieStore = await cookies();
  const hasSessionCookie = Boolean(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!hasSessionCookie) {
    return { user: null, status: "unauthenticated" };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const sessionUser = await Promise.race([
      getSession().catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          resolve(null);
        }, SSR_SESSION_TIMEOUT_MS);
      }),
    ]);

    if (sessionUser) {
      return { user: sessionUser, status: "authenticated" };
    }

    return { user: null, status: "loading" };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const initialAuth = await resolveInitialAuth();

  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <CareFlowProvider
          initialUser={initialAuth.user}
          initialAuthStatus={initialAuth.status}
        >
          {children}
        </CareFlowProvider>
        <Analytics />
      </body>
    </html>
  );
}
