import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "CommerceLab — Shop electronics, fashion, groceries & more", template: "%s · CommerceLab" },
  description: "CommerceLab is an online marketplace for phones, computers, fashion, home goods and groceries, delivered across Nigeria.",
};

// Every page depends on the session or live data, so render at request time. This also keeps
// `next build` from needing a database connection.
export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#12846b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
