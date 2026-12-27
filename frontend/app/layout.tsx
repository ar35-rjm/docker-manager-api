import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import { Sidebar } from "@/components/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { EventsProvider } from "@/components/events-provider";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Docker Manager",
    template: "%s · Docker Manager",
  },
  description: "Manage Docker containers and images from a single place.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plexSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <ToastProvider>
          <EventsProvider>
            <div className="flex min-h-screen flex-col md:flex-row">
              <Sidebar />
              <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
                {children}
              </main>
            </div>
          </EventsProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
