import { createAppKit } from "@reown/appkit";
import { EthersAdapter } from "@reown/appkit-adapter-ethers";
import { base } from "@reown/appkit/networks";

const projectId =
  process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ||
  "5918c78cd3a96bce3c5844506d6cdba7";

if (!projectId) throw new Error("Missing Reown project ID");

let initialThemeMode = "light";
try {
  initialThemeMode = window.localStorage.getItem("ppc:theme") === "dark" ? "dark" : "light";
} catch {}

const appKit = createAppKit({
  adapters: [new EthersAdapter()],
  networks: [base],
  defaultNetwork: base,
  enableWalletConnect: true,
  enableInjected: true,
  enableEIP6963: true,
  allWallets: "SHOW",
  // Prefer app deep links over universal links for mobile wallet handoff.
  // Universal links can open a second browser context and strand the dApp modal.
  experimental_preferUniversalLinks: false,
  debug: false,
  showWallets: true,
  projectId,
  metadata: {
    name: "PPC — Portfolio Clarity",
    description: "Tokenized-equity DEX aggregation, non-custodial trading and AI portfolio intelligence on Base",
    url: window.location.origin,
    icons: [new URL("/favicon.svg", window.location.origin).toString()],
  },
  // Initialize from the saved app preference; AppShell keeps later changes synchronized.
  themeMode: initialThemeMode,
  themeVariables: {
    "--w3m-accent": "#245bd6",
    "--w3m-color-mix": "#f5f7fa",
    "--w3m-color-mix-strength": 10,
    "--w3m-border-radius-master": "8px",
  },
  features: { analytics: false, email: false, socials: [] },
});

export { appKit };
