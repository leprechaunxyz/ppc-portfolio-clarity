export default function BaskfolioMark({ className, title = "Baskfolio" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      role="img"
      aria-label={title}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
    >
      <path d="M7 41H41" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="9" y="26" width="7" height="13" rx="1.5" fill="currentColor" />
      <rect x="20.5" y="19" width="7" height="20" rx="1.5" fill="currentColor" />
      <rect x="32" y="11" width="7" height="28" rx="1.5" fill="currentColor" />
      <path d="M7.5 23.5 18.5 17.5 25 20 40 6.5" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M30.5 6.5H40V16" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
