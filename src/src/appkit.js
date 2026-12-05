import { createAppKit } from '@reown/appkit';
import { EthersAdapter } from '@reown/appkit-adapter-ethers';
import { base } from '@reown/appkit/networks';

const projectId = import.meta.env.VITE_REOWN_PROJECT_ID;
if (!projectId) throw new Error('Missing VITE_REOWN_PROJECT_ID. Configure it in Vercel.');

export const appKit = createAppKit({
  adapters: [new EthersAdapter()],
  networks: [base],
  defaultNetwork: base,
  enableWalletConnect: true,
  enableInjected: true,
  enableEIP6963: true,
  allWallets: 'SHOW',
  experimental_preferUniversalLinks: true,
  debug: true,
  showWallets: true,
  projectId,
  metadata: {
    name: 'PPC — Portfolio Clarity',
    description: 'Read-only Base tokenized-stock portfolio intelligence',
    url: 'https://ppc-portfolio-clarity.vercel.app',
    icons: ['https://ppc-portfolio-clarity.vercel.app/favicon.svg']
  },
  themeMode: 'dark',
  themeVariables: {
    '--w3m-accent': '#c5f27b',
    '--w3m-color-mix': '#0b0e0d',
    '--w3m-color-mix-strength': 24,
    '--w3m-border-radius-master': '0px'
  },
  features: { analytics: false, email: false, socials: [] }
});
