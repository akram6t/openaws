import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ConnectionProvider } from "@/lib/connection";
import { ToastProvider } from "@/components/ui";
import { AppShell } from "@/components/AppShell";

const sans = localFont({ src: "./fonts/GeistVF.woff", variable: "--font-sans", weight: "100 900" });
const mono = localFont({ src: "./fonts/GeistMonoVF.woff", variable: "--font-mono", weight: "100 900" });

export const metadata: Metadata = {
  title: "LocalStack Console",
  description: "AWS-style management console for LocalStack",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable} antialiased`}>
        <ConnectionProvider>
          <ToastProvider>
            <AppShell>{children}</AppShell>
          </ToastProvider>
        </ConnectionProvider>
      </body>
    </html>
  );
}
