import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { RailSyncProvider } from "@/components/RailSyncProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "RailSync — Real-Time Railway Availability & Reservation Sync",
  description:
    "Event-driven railway ticket reservation platform with PostgreSQL row-level locking, live SSE availability synchronization, and AI/ML demand & sell-out intelligence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090c11] text-[#eef2f7] selection:bg-sky-500/30 selection:text-sky-100">
        <RailSyncProvider>
          <div className="flex min-h-screen flex-col">
            <Navbar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
              {children}
            </main>
            <footer className="no-print border-t border-slate-800/70 bg-[#0b0f15] py-5 text-xs text-slate-400">
              <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
                <p>
                  <span className="font-semibold text-slate-200">RailSync</span>{" "}
                  · Real-Time Railway Ticket Availability &amp; Reservation Synchronization Prototype
                </p>
                <p className="font-mono-tabular text-[11px] text-slate-500">
                  ACID Row Locking (SELECT ... FOR UPDATE) · SSE Push Sync · Advisory AI/ML
                </p>
              </div>
            </footer>
          </div>
        </RailSyncProvider>
      </body>
    </html>
  );
}
