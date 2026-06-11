import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "wouter";

interface Message {
  role: "user" | "ai";
  text: string;
}

function ParsedResponse({ text }: { text: string }) {
  const sections = text.split(/(?=\*\*[🏢📍📈🎯💡⚠️🔮📋])/u);
  if (!sections.length) return <span>{text}</span>;

  return (
    <>
      {sections.map((raw, i) => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        const titleMatch = trimmed.match(/^\*\*([^*]+)\*\*\n?([\s\S]*)/);
        if (!titleMatch) return <p key={i}>{trimmed}</p>;

        const sectionTitle = titleMatch[1].trim();
        const body = (titleMatch[2] || "").trim();

        if (sectionTitle.includes("Company")) {
          return (
            <div className="sg-section" key={i} style={{ marginBottom: 18 }}>
              <div style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "10px 14px", background: "var(--accent-dim)",
                border: "1px solid var(--accent)", borderRadius: 10,
              }}>
                <span style={{ fontSize: "1.3rem" }}>🏢</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: "1.05rem", color: "var(--accent)" }}>{body}</div>
                  <div style={{ fontSize: "0.75rem", color: "var(--muted)", marginTop: 2 }}>Company overview</div>
                </div>
              </div>
            </div>
          );
        }

        if (sectionTitle.includes("Current Price")) {
          const priceMatch = body.match(/\$?([\d,.]+)/);
          const dateMatch = body.match(/as of (.+)/i);
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              <div className="sg-price-value">{priceMatch ? `$${priceMatch[1]}` : body}</div>
              {dateMatch && <div className="sg-price-date">as of {dateMatch[1]}</div>}
            </div>
          );
        }

        if (sectionTitle.includes("Price Direction")) {
          const dirMatch = body.match(/^(UP|DOWN|SAME)/i);
          const rest = body.replace(/^(UP|DOWN|SAME)\s*[—–\/\-]\s*/i, "");
          const dir = dirMatch?.[1]?.toUpperCase();
          const badgeClass = dir === "UP" ? "badge-up" : dir === "DOWN" ? "badge-down" : "badge-same";
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              {dir && <span className={`sg-direction-badge ${badgeClass}`}>{dir}</span>}
              <span>{rest}</span>
            </div>
          );
        }

        if (sectionTitle.includes("Target Range")) {
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              <div className="sg-target-range">{body}</div>
            </div>
          );
        }

        if (sectionTitle.includes("Key Reasoning") || sectionTitle.includes("Risk Factors")) {
          const items = body.split("\n").filter((l) => l.trim().match(/^\d+\./));
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              {items.length > 0 ? (
                <ul className="sg-reasoning-list">
                  {items.map((item, j) => (
                    <li key={j}>{item.replace(/^\d+\.\s*/, "")}</li>
                  ))}
                </ul>
              ) : (
                <p>{body}</p>
              )}
            </div>
          );
        }

        if (sectionTitle.includes("Confidence Level")) {
          const confMatch = body.match(/^(HIGH|MEDIUM|LOW)/i);
          const rest = body.replace(/^(HIGH|MEDIUM|LOW)\s*[—–\/\-]\s*/i, "");
          const level = confMatch?.[1]?.toUpperCase();
          const confClass = level === "HIGH" ? "conf-high" : level === "LOW" ? "conf-low" : "conf-medium";
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              {level && <span className={`sg-confidence-badge ${confClass}`}>{level}</span>}
              <span>{rest}</span>
            </div>
          );
        }

        if (sectionTitle.includes("Disclaimer")) {
          return (
            <div className="sg-section" key={i}>
              <div className="sg-section-title">{sectionTitle}</div>
              <p className="sg-disclaimer">{body}</p>
            </div>
          );
        }

        return (
          <div className="sg-section" key={i}>
            <div className="sg-section-title">{sectionTitle}</div>
            <p>{body}</p>
          </div>
        );
      })}
    </>
  );
}

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const chatAreaRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingQ = useRef<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      window.history.replaceState({}, "", "/");
      pendingQ.current = q;
      setInput(q);
    }
  }, []);

  useEffect(() => {
    if (pendingQ.current && input === pendingQ.current) {
      const q = pendingQ.current;
      pendingQ.current = null;
      setTimeout(() => sendQuestion(q), 100);
    }
  }, [input]);

  useEffect(() => {
    if (chatAreaRef.current) {
      chatAreaRef.current.scrollTop = chatAreaRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const sendQuestion = useCallback(async (questionOverride?: string) => {
    const question = (questionOverride ?? input).trim();
    if (!question || isLoading) return;

    setIsLoading(true);
    setInput("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    setMessages((prev) => [...prev, { role: "user", text: question }]);

    try {
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (data.error) {
        setMessages((prev) => [...prev, { role: "ai", text: `Error: ${data.error}` }]);
      } else {
        setMessages((prev) => [...prev, { role: "ai", text: data.answer }]);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [...prev, { role: "ai", text: `Network error: ${msg}` }]);
    } finally {
      setIsLoading(false);
      textareaRef.current?.focus();
    }
  }, [input, isLoading]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendQuestion();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
  };

  const askSample = (q: string) => {
    setInput(q);
    sendQuestion(q);
  };

  return (
    <div className="sg-chat-layout">
      <nav className="sg-nav">
        <div className="sg-logo">📈 Stock Guru</div>
        <div className="sg-nav-links">
          <button className="sg-nav-btn active">Chat</button>
          <Link href="/watchlist" className="sg-nav-btn">Watchlist</Link>
          <Link href="/debug" className="sg-nav-btn">Debug</Link>
        </div>
      </nav>

      <div className="sg-chat-area" ref={chatAreaRef}>
        {messages.length === 0 && !isLoading ? (
          <div className="sg-empty-state">
            <div className="sg-empty-title">📈 Stock Guru</div>
            <div className="sg-empty-sub">
              Ask any question about a stock — I'll pull live data, news, and historical prices to give you a plain-English prediction.
            </div>
            <div className="sg-sample-questions">
              <button className="sg-sample-btn" onClick={() => askSample("Will Apple stock go up next month?")}>
                Will Apple stock go up next month?
              </button>
              <button className="sg-sample-btn" onClick={() => askSample("What will Tesla's price be in 2 weeks?")}>
                What will Tesla's price be in 2 weeks?
              </button>
              <button className="sg-sample-btn" onClick={() => askSample("Is Microsoft a good buy right now?")}>
                Is Microsoft a good buy right now?
              </button>
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg, i) => (
              <div key={i} className={`sg-message ${msg.role}`}>
                <div className="sg-avatar">{msg.role === "user" ? "👤" : "🤖"}</div>
                <div className="sg-bubble">
                  {msg.role === "ai" ? <ParsedResponse text={msg.text} /> : msg.text}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="sg-message ai">
                <div className="sg-avatar">🤖</div>
                <div className="sg-bubble sg-loading-bubble">
                  <div className="sg-dots">
                    <div className="sg-dot" />
                    <div className="sg-dot" />
                    <div className="sg-dot" />
                  </div>
                  <div className="sg-loading-text">Fetching live data…</div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="sg-input-bar">
        <div className="sg-input-row">
          <textarea
            ref={textareaRef}
            className="sg-textarea"
            placeholder="Ask about any stock… (Enter to send, Shift+Enter for newline)"
            rows={1}
            value={input}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            disabled={isLoading}
          />
          <button
            className="sg-send-btn"
            onClick={() => sendQuestion()}
            disabled={isLoading || !input.trim()}
          >
            Send
          </button>
        </div>
        <div className="sg-input-hint">Powered by Groq + Alpha Vantage · Free tier: 25 API calls/day</div>
      </div>
    </div>
  );
}
