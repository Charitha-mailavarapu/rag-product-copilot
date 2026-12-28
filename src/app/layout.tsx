import type { Metadata, Viewport } from "next";
import "@fontsource-variable/saira/wdth.css";
import "./styles.css";

export const metadata: Metadata = {
  title: "Blueprint",
  description: "Turns a vague request into a clear plan, with sources.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Runs before the page is drawn, so that it never flashes in the wrong colours.
const PRINT = `try{document.documentElement.dataset.print=localStorage.getItem("print")||"blue"}catch{}`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-print="blue" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: PRINT }} /></head>
      <body>{children}</body>
    </html>
  );
}
