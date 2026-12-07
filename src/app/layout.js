import "./globals.css";
import AppShell from "./components/AppShell";

export const metadata = {
  title: "PPC — Portfolio Intelligence · Built on Base",
  description: "Read-only portfolio intelligence for supported tokenized stocks on Base. Map verified holdings, follow issuer developments and review market context.",
  applicationName: "PPC Portfolio Clarity",
  metadataBase: new URL("https://ppc-portfolio-clarity.vercel.app"),
  openGraph: {
    type: "website",
    siteName: "PPC — Portfolio Clarity",
    title: "PPC — Know what you hold. See the full picture.",
    description: "Read-only portfolio intelligence for supported tokenized stocks on Base."
  },
  twitter: {
    card: "summary",
    title: "PPC — Portfolio Clarity",
    description: "Read-only portfolio intelligence for supported tokenized stocks on Base."
  }
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f9fc" };

export default function RootLayout({ children }) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:`try{document.documentElement.dataset.theme=localStorage.getItem("ppc:theme")==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`}} /></head><body><AppShell>{children}</AppShell></body></html>;
}
