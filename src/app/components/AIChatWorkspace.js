"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "ppc-ai-chat-v1";
const STARTER_PROMPTS = [
  "Help me build a diligence framework for a tokenized equity.",
  "Challenge an investment thesis and identify its weakest assumptions.",
  "Explain the key risks I should assess before considering a Base asset."
];

function readConversation() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(value)
      ? value.filter(item => item && ["user", "assistant"].includes(item.role) && typeof item.content === "string").slice(-24)
      : [];
  } catch {
    return [];
  }
}

export default function AIChatWorkspace() {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    setMessages(readConversation());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-24)));
    } catch {
      setError("This browser could not save the conversation locally.");
    }
  }, [messages, ready]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function sendMessage(value = draft) {
    const content = value.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user", content }].slice(-24);
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The AI response could not be loaded.");
      setMessages(current => [...current, { role: "assistant", content: payload.answer }].slice(-24));
    } catch (failure) {
      setError(failure.message || "The AI service is temporarily unavailable.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function resetChat() {
    if (busy) return;
    setMessages([]);
    setError("");
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  }

  return (
    <section className="ppc-ai-workspace" style={{ maxWidth: 1180, margin: "0 auto", paddingBottom: 36 }}>
      <header style={{ padding: "34px 0 20px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 18, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "var(--accent, #245bd6)", fontSize: 10, fontWeight: 800, letterSpacing: ".16em" }}>PPC AI · RESEARCH COPILOT</div>
          <h1 style={{ fontSize: 34, letterSpacing: "-.04em", margin: "8px 0" }}>AI Workspace</h1>
          <p style={{ color: "var(--text-secondary, #64748b)", maxWidth: 720, margin: 0 }}>Think through companies, tokenized equities, digital assets and market theses. Start with any question; Watchlist is optional.</p>
        </div>
        <button type="button" onClick={resetChat} disabled={busy || !messages.length} style={{ border: "1px solid var(--border, #dbe3ee)", borderRadius: 999, background: "transparent", color: "var(--text-secondary, #64748b)", padding: "9px 14px", fontSize: 11, cursor: busy || !messages.length ? "not-allowed" : "pointer", opacity: busy || !messages.length ? .45 : 1 }}>New chat</button>
      </header>

      <div style={{ border: "1px solid var(--border, #dbe3ee)", borderRadius: 18, background: "var(--surface, #fff)", minHeight: 420, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div aria-live="polite" style={{ flex: 1, padding: "clamp(16px, 3vw, 28px)", display: "flex", flexDirection: "column", gap: 18 }}>
          {!messages.length && (
            <div style={{ maxWidth: 720, margin: "auto", width: "100%", padding: "36px 0" }}>
              <div style={{ width: 44, height: 44, borderRadius: 14, display: "grid", placeItems: "center", background: "rgba(36,91,214,.10)", color: "var(--accent, #245bd6)", fontSize: 22, marginBottom: 18 }}>✳</div>
              <h2 style={{ fontSize: 22, letterSpacing: "-.03em", margin: "0 0 8px" }}>What are we investigating?</h2>
              <p style={{ color: "var(--text-secondary, #64748b)", fontSize: 13, lineHeight: 1.65, margin: "0 0 22px" }}>Use this space to test a thesis, understand a company, map risks or plan your next research steps.</p>
              <div style={{ display: "grid", gap: 9 }}>
                {STARTER_PROMPTS.map(prompt => <button key={prompt} type="button" onClick={() => sendMessage(prompt)} disabled={busy} style={{ textAlign: "left", border: "1px solid var(--border, #dbe3ee)", borderRadius: 12, background: "var(--surface-muted, #f7f9fc)", color: "var(--text, #172235)", padding: "13px 15px", font: "inherit", fontSize: 12, lineHeight: 1.5, cursor: "pointer" }}>{prompt}<span style={{ color: "var(--accent, #245bd6)", marginLeft: 8 }}>↗</span></button>)}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <article key={index} style={{ alignSelf: message.role === "user" ? "flex-end" : "stretch", width: message.role === "user" ? "fit-content" : "100%", maxWidth: message.role === "user" ? "min(86%, 680px)" : "100%" }}>
              <div style={{ color: "var(--text-secondary, #64748b)", fontSize: 9, fontWeight: 800, letterSpacing: ".12em", textTransform: "uppercase", margin: "0 0 7px", textAlign: message.role === "user" ? "right" : "left" }}>{message.role === "user" ? "You" : "PPC AI"}</div>
              <div style={{ border: message.role === "user" ? "1px solid rgba(36,91,214,.18)" : "1px solid var(--border, #e3e8ef)", background: message.role === "user" ? "rgba(36,91,214,.08)" : "var(--surface-muted, #f8fafc)", color: "var(--text, #172235)", borderRadius: 14, padding: "13px 15px", fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.content}</div>
            </article>
          ))}

          {busy && <div role="status" style={{ color: "var(--text-secondary, #64748b)", fontSize: 12, display: "flex", alignItems: "center", gap: 9 }}><span style={{ color: "var(--accent, #245bd6)" }}>●</span> Thinking through your question…</div>}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={event => { event.preventDefault(); sendMessage(); }} style={{ borderTop: "1px solid var(--border, #e3e8ef)", padding: "14px clamp(14px, 3vw, 24px) 12px", background: "var(--surface, #fff)" }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10, border: "1px solid var(--border, #cbd5e1)", borderRadius: 14, padding: 8, background: "var(--surface-muted, #f8fafc)" }}>
            <textarea ref={inputRef} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} rows={2} maxLength={6000} placeholder="Ask a question, challenge an idea, or start an investigation…" aria-label="Message PPC AI" style={{ flex: 1, minWidth: 0, resize: "vertical", border: 0, outline: 0, background: "transparent", color: "var(--text, #172235)", font: "inherit", fontSize: 13, lineHeight: 1.55, padding: "7px 8px" }} />
            <button type="submit" disabled={busy || !draft.trim()} style={{ flex: "0 0 auto", border: 0, borderRadius: 10, background: "var(--accent, #245bd6)", color: "#fff", padding: "11px 15px", fontSize: 11, fontWeight: 750, cursor: busy || !draft.trim() ? "not-allowed" : "pointer", opacity: busy || !draft.trim() ? .5 : 1 }}>{busy ? "…" : "Send ↗"}</button>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", padding: "9px 3px 0", color: "var(--text-secondary, #8794a6)", fontSize: 10 }}><span>Enter to send · Shift + Enter for a new line</span><span>{draft.length}/6,000</span></div>
          {error && <p role="alert" style={{ color: "#b45309", fontSize: 11, margin: "10px 3px 0" }}>{error}</p>}
        </form>
      </div>

      <p style={{ color: "var(--text-secondary, #8794a6)", fontSize: 10, lineHeight: 1.6, marginTop: 12 }}>AI analysis is not live market data or a verified source record. Confirm current facts against primary sources. PPC AI can help prepare research and trade considerations, but it cannot sign, approve or submit transactions. Conversation history is saved in this browser only.</p>
    </section>
  );
}
