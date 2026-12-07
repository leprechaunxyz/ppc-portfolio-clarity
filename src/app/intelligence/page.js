import IntelligenceWorkspace from "../components/IntelligenceWorkspace";

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const allowed = ["research", "signals", "dossiers", "connections", "evidence"];
  const initialTab = allowed.includes(params?.tab) ? params.tab : "research";
  return <IntelligenceWorkspace initialTab={initialTab} />;
}
