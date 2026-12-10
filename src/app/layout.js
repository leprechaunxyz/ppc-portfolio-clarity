import "./globals.css";
import "./type-scale.css";
import AppShell from "./components/AppShell";

export const metadata = {
  title: "Baskfolio — Programmable Portfolios on Base",
  description: "Live market observations, verified tokenized-stock discovery and read-only portfolio intelligence on Base.",
  applicationName: "Baskfolio",
  metadataBase: new URL("https://ppc-portfolio-clarity.vercel.app"),
  openGraph: {
    type: "website",
    siteName: "Baskfolio",
    title: "Baskfolio — Build your stock basket. Choose how it works.",
    description: "Evidence-backed tokenized-stock intelligence and user-controlled action on Base."
  },
  twitter: {
    card: "summary",
    title: "Baskfolio",
    description: "Evidence-backed tokenized-stock intelligence and user-controlled action on Base."
  }
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9fc" };

export default function RootLayout({ children }) {
  const themeBootstrap = `(function(){try{var theme=localStorage.getItem("ppc:theme")==="dark"?"dark":"light";var root=document.documentElement;root.dataset.theme=theme;root.style.colorScheme=theme;}catch(e){document.documentElement.dataset.theme="light";document.documentElement.style.colorScheme="light";}})();`;
  return <html lang="en" data-theme="light" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeBootstrap}} /></head><body><AppShell>{children}</AppShell></body></html>;
}
