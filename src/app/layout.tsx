import type { Metadata } from "next";
import "./globals.css";
import { SidebarNav } from "@/components/SidebarNav";
import { MenuMobile } from "@/components/MenuMobile";

export const viewport = { width: "device-width", initialScale: 1 };

export const metadata: Metadata = {
  title: "Resumido",
  applicationName: "Resumido",
  appleWebApp: { title: "Resumido", capable: true, statusBarStyle: "black-translucent" },
  description: "Notas fiscais, certificados e relatórios",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <MenuMobile />
        <div className="app-shell-sidebar">
          <aside className="sidebar">
            <div className="sidebar-logo"><img src="/logo-resumido-escuro.svg" alt="Resumido" height={30} style={{ display: "block" }} /></div>
            <SidebarNav />
          </aside>
          <div className="app-content">
            <main className="app-main">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
