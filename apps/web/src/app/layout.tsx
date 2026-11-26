import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap"
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap"
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap"
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#090b1a",
  colorScheme: "dark"
};

export const metadata: Metadata = {
  title: {
    default: "PlanForge v2 — Full-Stack AI Architecture & Execution Studio",
    template: "%s · PlanForge v2"
  },
  description:
    "Ubah ide produk menjadi PRD terukur dengan diagram Mermaid, API contracts, React Flow roadmap, Kanban tasks, Auto-Sync Chat, dan 1-klik MCP Connect ke AI coding agent.",
  keywords: [
    "PlanForge",
    "AI PRD generator",
    "MCP worker",
    "React Flow roadmap",
    "software architecture studio",
    "BYOK AI planner"
  ],
  openGraph: {
    title: "PlanForge v2 — Full-Stack AI Architecture & Execution Studio",
    description:
      "Rancang PRD, ERD, API Contracts, Roadmap Graph, dan Kanban Tasks siap eksekusi 1-klik ke AI coding agent via MCP.",
    type: "website",
    locale: "id_ID",
    siteName: "PlanForge v2"
  },
  twitter: {
    card: "summary_large_image",
    title: "PlanForge v2 — AI Architecture & Execution Studio",
    description:
      "PRD + Mermaid + React Flow Roadmap + Kanban Tasks + Auto-Sync Cascade + 1-Klik MCP Connect."
  },
  robots: {
    index: true,
    follow: true
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`dark ${plusJakarta.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-[100dvh] antialiased">{children}</body>
    </html>
  );
}
