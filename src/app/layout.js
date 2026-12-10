import "./globals.css";
import "./type-scale.css";
import AppShell from "./components/AppShell";

export const metadata = {
  title: "PPC — Portfolio Intelligence · Built on Base",
  description: "Live market observations, verified tokenized-stock discovery and read-only portfolio intelligence on Base.",
  applicationName: "PPC Portfolio Clarity",
  metadataBase: new URL("https://ppc-portfolio-clarity.vercel.app"),
  openGraph: {
    type: "website",
    siteName: "PPC — Portfolio Clarity",
    title: "PPC — Know what you hold. See the full picture.",
    description: "Evidence-backed tokenized-stock intelligence and user-controlled action on Base."
  },
  twitter: {
    card: "summary",
    title: "PPC — Portfolio Clarity",
    description: "Evidence-backed tokenized-stock intelligence and user-controlled action on Base."
  }
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9fc" };

export default function RootLayout({ children }) {
  const themeBootstrap = `(function(){try{var theme=localStorage.getItem("ppc:theme")==="dark"?"dark":"light";var root=document.documentElement;root.dataset.theme=theme;root.style.colorScheme=theme;}catch(e){document.documentElement.dataset.theme="light";document.documentElement.style.colorScheme="light";}})();`;
  return <html lang="en" data-theme="light" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeBootstrap}} /></head><body><AppShell>{children}</AppShell></body></html>;
}
