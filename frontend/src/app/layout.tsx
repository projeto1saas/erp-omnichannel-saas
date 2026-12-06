import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ERP Omnichannel Pro AI",
  description: "ERP Completo com Motor Tributário Dinâmico e IA para Marketplaces",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
