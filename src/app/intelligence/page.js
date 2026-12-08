import IntelligenceWorkspace from "../components/IntelligenceWorkspace";

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const allowed = ["research", "dossiers", "connections", "evidence", "signals"];
  return <IntelligenceWorkspace initialTab={allowed.includes(params?.tab) ? params.tab : "research"} initialSearchQuery={typeof params?.q === "string" ? params.q.slice(0,120) : ""} />;
}
