import { useState, useEffect, useRef } from "react";
import { Link } from "wouter";

interface HealthService {
  name: string;
  ok: boolean;
  ms: number;
  httpCode?: number;
  detail?: string;
  error?: string;
}

interface LogStep {
  ok: boolean;
  ms: number;
  label: string;
  detail?: string;
}

interface LogEntry {
  ok: boolean;
  question: string;
  ms: number;
  ts: string;
  steps?: LogStep[];
}

function fmt(ts: string) {
  try { return new Date(ts).toLocaleTimeString(); } catch { return ts; }
}

export default function Debug() {
  const [health, setHealth] = useState<HealthService[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [healthLoading, setHealthLoading] = useState(true);
  const [logsLoading, setLogsLoading] = useState(true);
  const [healthError, setHealthError] = useState("");
  const [logsError, setLogsError] = useState("");
  const [countdown, setCountdown] = useState(15);
  const [openLogs, setOpenLogs] = useState<Set<number>>(new Set());
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchHealth = async () => {
    setHealthLoading(true);
    setHealthError("");
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      setHealth(data);
    } catch (err: unknown) {
      setHealthError(err instanceof Error ? err.message : String(err));
    } finally {
      setHealthLoading(false);
    }
  };

  const fetchLogs = async () => {
    setLogsLoading(true);
    setLogsError("");
    try {
      const res = await fetch("/api/logs");
      const data = await res.json();
      setLogs(data);
    } catch (err: unknown) {
      setLogsError(err instanceof Error ? err.message : String(err));
    } finally {
      setLogsLoading(false);
    }
  };

  const startCountdown = () => {
    if (countdownRef.current) clearInterval(countdownRef.current);
    setCountdown(15);
    countdownRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          fetchHealth();
          fetchLogs();
          return 15;
        }
        return c - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    fetchHealth();
    fetchLogs();
    startCountdown();
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, []);

  const toggleLog = (i: number) => {
    setOpenLogs((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  };

  return (
    <div style={{ minHeight: "100%" }}>
      <nav className="sg-nav">
        <div className="sg-logo">📈 Stock Guru</div>
        <div className="sg-nav-links">
          <Link href="/" className="sg-nav-btn">Chat</Link>
          <Link href="/watchlist" className="sg-nav-btn">Watchlist</Link>
          <button className="sg-nav-btn active">Debug</button>
        </div>
      </nav>

      <div className="sg-debug-page">
        <h2 className="sg-section-heading">
          Service Health
          <span className="sg-countdown">refreshing in {countdown}s</span>
        </h2>

        <div className="sg-health-grid">
          {healthLoading && <div className="sg-loading-msg">Checking services…</div>}
          {healthError && <div className="sg-loading-msg" style={{ color: "var(--red)" }}>Failed to load: {healthError}</div>}
          {!healthLoading && !healthError && health.map((svc, i) => (
            <div key={i} className={`sg-health-card ${svc.ok ? "ok" : "err"}`}>
              <div className="sg-card-header">
                <div className={`sg-status-dot ${svc.ok ? "dot-ok" : "dot-err"}`} />
                <div className="sg-card-name">{svc.name}</div>
                <span className={`sg-badge ${svc.ok ? "ok" : "err"}`}>{svc.ok ? "OK" : "ERROR"}</span>
              </div>
              <div className="sg-card-meta">
                <span>{svc.ms}ms</span>
                {svc.httpCode && <span>HTTP {svc.httpCode}</span>}
              </div>
              {(svc.ok ? svc.detail : svc.error) && (
                <div className={`sg-card-detail${svc.ok ? "" : " error"}`}>
                  {svc.ok ? svc.detail : svc.error}
                </div>
              )}
            </div>
          ))}
        </div>

        <h2 className="sg-section-heading">
          Request Log <span style={{ color: "#555", fontSize: "0.75rem", letterSpacing: 0 }}>(last 20)</span>
        </h2>

        <div className="sg-log-list">
          {logsLoading && <div className="sg-loading-msg">Loading logs…</div>}
          {logsError && <div className="sg-loading-msg" style={{ color: "var(--red)" }}>Failed to load: {logsError}</div>}
          {!logsLoading && !logsError && logs.length === 0 && (
            <div className="sg-empty-msg">No requests yet. Go to Chat and ask a question!</div>
          )}
          {!logsLoading && !logsError && logs.map((entry, i) => (
            <div key={i} className="sg-log-row">
              <div className="sg-log-summary" onClick={() => toggleLog(i)}>
                <span className={`sg-badge ${entry.ok ? "ok" : "err"}`}>{entry.ok ? "OK" : "FAIL"}</span>
                <div className="sg-log-question" title={entry.question}>{entry.question}</div>
                <div className="sg-log-meta">
                  <span>{entry.ms}ms</span>
                  <span>{fmt(entry.ts)}</span>
                </div>
              </div>
              {openLogs.has(i) && (
                <div className="sg-log-steps">
                  {(entry.steps || []).map((step, j) => (
                    <div key={j} className={`sg-step-row${step.ok ? "" : " fail"}`}>
                      <span className="sg-step-icon">{step.ok ? "✓" : "✗"}</span>
                      <span className="sg-step-ms">{step.ms}ms</span>
                      <div style={{ flex: 1 }}>
                        <div className="sg-step-label">{step.label}</div>
                        {step.detail && <div className="sg-step-detail">{step.detail}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
