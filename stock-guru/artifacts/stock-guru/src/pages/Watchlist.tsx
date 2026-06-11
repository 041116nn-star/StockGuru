import { useState, useEffect, useRef, useCallback } from "react";
import { Link } from "wouter";

interface WatchlistEntry {
  symbol: string;
  name?: string;
  addedAt: string;
  buyPrice?: number;
  shares?: number;
}

interface PriceData {
  loading?: boolean;
  error?: string;
  price?: number;
  change?: number;
  changePercent?: string;
}

interface Verdict {
  symbol: string;
  name?: string;
  signal: "BUY" | "HOLD" | "SELL" | "UNKNOWN";
  confidence: string;
  verdict: string;
  price?: number | null;
  change?: number | null;
  changePercent?: string | null;
  sparkline?: number[];
  error?: string;
}

function Sparkline({ prices, width = 220, height = 52 }: { prices: number[]; width?: number; height?: number }) {
  if (!prices || prices.length < 2) return null;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;
  const pad = 3;
  const innerH = height - pad * 2;
  const pts = prices.map((p, i) => {
    const x = (i / (prices.length - 1)) * width;
    const y = pad + innerH - ((p - min) / range) * innerH;
    return [x, y] as [number, number];
  });
  const isUp = prices[prices.length - 1] >= prices[0];
  const color = isUp ? "#00d084" : "#ff4d4d";
  const fillId = `sg-fill-${isUp ? "up" : "dn"}`;
  const polyPts = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lastX, lastY] = pts[pts.length - 1];
  const areaPath = `M${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L")}L${width},${height}L0,${height}Z`;

  return (
    <svg
      width={width} height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${fillId})`} />
      <polyline
        points={polyPts}
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={lastX.toFixed(1)} cy={lastY.toFixed(1)} r="3" fill={color} />
    </svg>
  );
}

interface Alert {
  id: string;
  symbol: string;
  targetPrice: number;
  direction: "above" | "below";
}

interface TriggeredAlert {
  triggered: boolean;
  alert: Alert;
  currentPrice: number;
}

interface AlertInput {
  price: string;
  dir: "above" | "below";
}

function fmt(isoDate: string) {
  try { return new Date(isoDate).toLocaleDateString(); } catch { return ""; }
}
function fmtDateTime(isoDate: string) {
  try { return new Date(isoDate).toLocaleString(); } catch { return ""; }
}
function changePillClass(change: number) {
  if (change > 0) return "change-up";
  if (change < 0) return "change-down";
  return "change-flat";
}
function changeSign(n: number) { return n > 0 ? "+" : ""; }
function signalClass(s: string) {
  return ({ BUY: "sig-buy", HOLD: "sig-hold", SELL: "sig-sell", UNKNOWN: "sig-unknown" } as Record<string, string>)[s] ?? "sig-unknown";
}
function cardSignalClass(s: string) {
  return ({ BUY: "signal-buy", HOLD: "signal-hold", SELL: "signal-sell" } as Record<string, string>)[s] ?? "";
}

function PnlBadge({ currentPrice, buyPrice, shares }: { currentPrice: number; buyPrice: number; shares?: number }) {
  const pnlPct = ((currentPrice - buyPrice) / buyPrice) * 100;
  const pnlAbs = shares != null ? (currentPrice - buyPrice) * shares : null;
  const totalVal = shares != null ? currentPrice * shares : null;
  const isUp = pnlPct >= 0;
  const color = isUp ? "var(--accent)" : "var(--red)";
  const bg = isUp ? "var(--accent-dim)" : "var(--red-dim)";
  const border = isUp ? "var(--accent)" : "var(--red)";

  return (
    <div style={{
      background: bg, border: `1px solid ${border}`, borderRadius: 8,
      padding: "8px 12px", marginTop: 8,
    }}>
      <div style={{ fontSize: "0.72rem", color: "var(--muted)", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>
        Portfolio P&amp;L · Buy price: ${buyPrice.toFixed(2)}{shares != null ? ` · ${shares} shares` : ""}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontFamily: "var(--mono)", fontWeight: 700, fontSize: "1rem", color }}>
          {changeSign(pnlPct)}{pnlPct.toFixed(2)}%
        </span>
        {pnlAbs != null && (
          <span style={{ fontFamily: "var(--mono)", fontSize: "0.85rem", color }}>
            {pnlAbs >= 0 ? "+" : ""}${pnlAbs.toFixed(2)}
          </span>
        )}
        {totalVal != null && (
          <span style={{ fontFamily: "var(--mono)", fontSize: "0.8rem", color: "var(--muted)" }}>
            Value: ${totalVal.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}

export default function Watchlist() {
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [priceData, setPriceData] = useState<Record<string, PriceData>>({});
  const [verdicts, setVerdicts] = useState<Record<string, Verdict>>({});
  const [alertsMap, setAlertsMap] = useState<Record<string, Alert>>({});
  const [tickerInput, setTickerInput] = useState("");
  const [buyPriceInput, setBuyPriceInput] = useState("");
  const [sharesInput, setSharesInput] = useState("");
  const [openAlertForms, setOpenAlertForms] = useState<Set<string>>(new Set());
  const [openPnlForms, setOpenPnlForms] = useState<Set<string>>(new Set());
  const [pnlInputs, setPnlInputs] = useState<Record<string, { buyPrice: string; shares: string }>>({});
  const [alertInputs, setAlertInputs] = useState<Record<string, AlertInput>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryData, setSummaryData] = useState<{ verdicts: Verdict[]; generatedAt: string; tickerCount: number } | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [triggeredAlerts, setTriggeredAlerts] = useState<TriggeredAlert[]>([]);
  const [toastMsg, setToastMsg] = useState("");
  const [toastType, setToastType] = useState("");
  const [toastVisible, setToastVisible] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const showToast = useCallback((msg: string, type = "", duration = 2800) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    setToastType(type);
    setToastVisible(true);
    toastTimerRef.current = setTimeout(() => setToastVisible(false), duration);
  }, []);

  const loadAlerts = async () => {
    try {
      const res = await fetch("/api/alerts");
      const data: Alert[] = await res.json();
      const map: Record<string, Alert> = {};
      for (const a of data) map[a.symbol] = a;
      setAlertsMap(map);
      return map;
    } catch { return {}; }
  };

  const checkAlerts = useCallback(async (prices: Record<string, PriceData>, alerts: Record<string, Alert>) => {
    const priceList = Object.entries(prices)
      .filter(([, p]) => p && !p.loading && !p.error && p.price != null)
      .map(([symbol, p]) => ({ symbol, price: p.price! }));
    if (!priceList.length || !Object.keys(alerts).length) { setTriggeredAlerts([]); return; }
    try {
      const res = await fetch("/api/alerts/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: priceList }),
      });
      const results: TriggeredAlert[] = await res.json();
      const triggered = results.filter((r) => r.triggered);
      setTriggeredAlerts(triggered);
      if (triggered.length > 0) {
        const first = triggered[0];
        showToast(`🔔 ${first.alert.symbol} is ${first.alert.direction} $${Number(first.alert.targetPrice).toFixed(2)}!`, "alert-toast", 5000);
      }
    } catch {}
  }, [showToast]);

  const loadPrices = useCallback(async (wl: WatchlistEntry[], alerts: Record<string, Alert>) => {
    setRefreshing(true);
    const initPrices: Record<string, PriceData> = {};
    for (const e of wl) initPrices[e.symbol] = { loading: true };
    setPriceData(initPrices);
    const results: Record<string, PriceData> = {};
    await Promise.all(wl.map(async (entry) => {
      const sym = entry.symbol;
      try {
        const res = await fetch(`/api/price/${sym}`);
        const data = await res.json();
        results[sym] = data.error ? { loading: false, error: data.error } : { loading: false, ...data };
      } catch (e) {
        results[sym] = { loading: false, error: String(e) };
      }
    }));
    setPriceData(results);
    setRefreshing(false);
    await checkAlerts(results, alerts);
  }, [checkAlerts]);

  const loadWatchlist = useCallback(async () => {
    try {
      const res = await fetch("/api/watchlist");
      const data: WatchlistEntry[] = await res.json();
      setWatchlist(data);
      return data;
    } catch {
      showToast("Failed to load watchlist", "error");
      return [];
    }
  }, [showToast]);

  useEffect(() => {
    (async () => {
      const [alerts, wl] = await Promise.all([loadAlerts(), loadWatchlist()]);
      if (wl.length > 0) loadPrices(wl, alerts);
    })();
  }, []);

  const addTicker = async () => {
    const raw = tickerInput.trim().toUpperCase();
    if (!raw) return;
    if (watchlist.find((e) => e.symbol === raw)) {
      showToast(`${raw} is already in your watchlist`);
      setTickerInput("");
      return;
    }
    const buyPrice = buyPriceInput ? parseFloat(buyPriceInput) : undefined;
    const shares = sharesInput ? parseFloat(sharesInput) : undefined;
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: raw, buyPrice, shares }),
      });
      const data = await res.json();
      if (data.error) { showToast(data.error, "error"); return; }
      setWatchlist((prev) => [data, ...prev]);
      setPriceData((prev) => ({ ...prev, [raw]: { loading: false, error: "Click Refresh Prices" } }));
      setTickerInput("");
      setBuyPriceInput("");
      setSharesInput("");
      showToast(`${raw} added to watchlist`, "success");
    } catch {
      showToast("Failed to add ticker", "error");
    }
  };

  const removeTicker = async (symbol: string) => {
    try {
      const res = await fetch(`/api/watchlist/${symbol}`, { method: "DELETE" });
      const data = await res.json();
      if (data.error) { showToast(data.error, "error"); return; }
      setWatchlist((prev) => prev.filter((e) => e.symbol !== symbol));
      setPriceData((prev) => { const n = { ...prev }; delete n[symbol]; return n; });
      setVerdicts((prev) => { const n = { ...prev }; delete n[symbol]; return n; });
      showToast(`${symbol} removed`);
    } catch {
      showToast("Failed to remove ticker", "error");
    }
  };

  const savePnl = async (sym: string) => {
    const inp = pnlInputs[sym] ?? { buyPrice: "", shares: "" };
    const buyPrice = parseFloat(inp.buyPrice);
    const shares = inp.shares ? parseFloat(inp.shares) : undefined;
    if (!buyPrice || buyPrice <= 0) { showToast("Enter a valid buy price", "error"); return; }
    try {
      await fetch(`/api/watchlist/${sym}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buyPrice, shares }),
      });
      setWatchlist((prev) => prev.map((e) =>
        e.symbol === sym ? { ...e, buyPrice, shares } : e
      ));
      setOpenPnlForms((prev) => { const n = new Set(prev); n.delete(sym); return n; });
      showToast(`P&L tracking set for ${sym}`, "success");
    } catch {
      showToast("Failed to save P&L settings", "error");
    }
  };

  const saveAlert = async (sym: string) => {
    const inp = alertInputs[sym] ?? { price: "", dir: "above" };
    const targetPrice = parseFloat(inp.price);
    if (!targetPrice || targetPrice <= 0) { showToast("Enter a valid target price", "error"); return; }
    const direction = inp.dir;
    if (alertsMap[sym]) {
      try { await fetch(`/api/alerts/${alertsMap[sym].id}`, { method: "DELETE" }); } catch {}
    }
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: sym, targetPrice, direction }),
      });
      const data: Alert = await res.json();
      if ((data as { error?: string }).error) { showToast((data as { error: string }).error, "error"); return; }
      setAlertsMap((prev) => ({ ...prev, [sym]: data }));
      setOpenAlertForms((prev) => { const n = new Set(prev); n.delete(sym); return n; });
      showToast(`Alert set: ${sym} ${direction} $${targetPrice.toFixed(2)}`, "success");
    } catch {
      showToast("Failed to save alert", "error");
    }
  };

  const deleteAlert = async (id: string, sym: string) => {
    try {
      await fetch(`/api/alerts/${id}`, { method: "DELETE" });
      setAlertsMap((prev) => { const n = { ...prev }; delete n[sym]; return n; });
      showToast(`Alert removed for ${sym}`);
    } catch {
      showToast("Failed to remove alert", "error");
    }
  };

  const toggleAlertForm = (sym: string) => {
    setOpenAlertForms((prev) => {
      const n = new Set(prev);
      if (n.has(sym)) n.delete(sym); else n.add(sym);
      return n;
    });
    if (!alertInputs[sym]) {
      const existing = alertsMap[sym];
      setAlertInputs((prev) => ({
        ...prev,
        [sym]: { price: existing ? String(existing.targetPrice) : "", dir: existing?.direction ?? "above" },
      }));
    }
  };

  const togglePnlForm = (sym: string, entry: WatchlistEntry) => {
    setOpenPnlForms((prev) => {
      const n = new Set(prev);
      if (n.has(sym)) n.delete(sym); else n.add(sym);
      return n;
    });
    if (!pnlInputs[sym]) {
      setPnlInputs((prev) => ({
        ...prev,
        [sym]: { buyPrice: entry.buyPrice ? String(entry.buyPrice) : "", shares: entry.shares ? String(entry.shares) : "" },
      }));
    }
  };

  const runSummary = async () => {
    if (watchlist.length === 0) { showToast("Add some tickers first!"); return; }
    setSummarizing(true);
    setSummaryData(null);
    setSummaryError("");
    try {
      const res = await fetch("/api/watchlist/summary");
      const data = await res.json();
      if (data.error) { setSummaryError(data.error); showToast("Summary failed", "error"); return; }
      const newPrices: Record<string, PriceData> = {};
      const newVerdicts: Record<string, Verdict> = {};
      for (const v of (data.verdicts || []) as Verdict[]) {
        if (v.price !== null && v.price !== undefined) {
          newPrices[v.symbol] = { price: v.price ?? undefined, change: v.change ?? undefined, changePercent: v.changePercent ?? undefined };
        }
        newVerdicts[v.symbol] = v;
      }
      setPriceData((prev) => ({ ...prev, ...newPrices }));
      setVerdicts((prev) => ({ ...prev, ...newVerdicts }));
      setWatchlist((prev) => prev.map((e) => {
        const v = newVerdicts[e.symbol];
        return v?.name ? { ...e, name: v.name } : e;
      }));
      setSummaryData(data);
      showToast("AI Summary complete!", "success");
      await checkAlerts({ ...priceData, ...newPrices }, alertsMap);
    } catch (e) {
      setSummaryError(`Network error: ${String(e)}`);
      showToast("Summary failed", "error");
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <div style={{ minHeight: "100%" }}>
      <nav className="sg-nav">
        <div className="sg-logo">📈 Stock Guru</div>
        <div className="sg-nav-links">
          <Link href="/" className="sg-nav-btn">Chat</Link>
          <button className="sg-nav-btn active">Watchlist</button>
          <Link href="/debug" className="sg-nav-btn">Debug</Link>
        </div>
      </nav>

      {triggeredAlerts.length > 0 && (
        <div className="sg-alert-bar">
          <div className="sg-alert-bar-inner">
            <div className="sg-alert-bar-title">🔔 Price Alerts Triggered</div>
            {triggeredAlerts.map((r, i) => (
              <div key={i} className="sg-alert-bar-item">
                <span className="sym">{r.alert.symbol}</span>
                <span>hit {r.alert.direction} ${Number(r.alert.targetPrice).toFixed(2)}</span>
                <span className="prices">Current: ${Number(r.currentPrice).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="sg-page">
        <div className="sg-page-header">
          <div className="sg-page-title">⭐ My Watchlist</div>
          <div className="sg-header-actions">
            <button className="sg-btn sg-btn-outline" onClick={() => loadPrices(watchlist, alertsMap)} disabled={refreshing}>
              {refreshing ? <><span className="sg-spinner" /> Loading…</> : "↻ Refresh Prices"}
            </button>
            <button className="sg-btn sg-btn-primary" onClick={runSummary} disabled={summarizing}>
              {summarizing ? <><span className="sg-spinner" style={{ borderTopColor: "#000" }} /> Analyzing…</> : "🤖 AI Summary"}
            </button>
          </div>
        </div>

        <div className="sg-add-form" style={{ flexWrap: "wrap", gap: 8 }}>
          <input
            className="sg-ticker-input"
            type="text"
            placeholder="Ticker, e.g. AAPL"
            maxLength={10}
            autoComplete="off"
            spellCheck={false}
            value={tickerInput}
            onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && addTicker()}
          />
          <input
            className="sg-ticker-input"
            type="number"
            placeholder="Buy price (optional)"
            step="0.01"
            min="0.01"
            style={{ width: 150, fontFamily: "inherit", textTransform: "none", letterSpacing: 0 }}
            value={buyPriceInput}
            onChange={(e) => setBuyPriceInput(e.target.value)}
          />
          <input
            className="sg-ticker-input"
            type="number"
            placeholder="Shares (optional)"
            step="any"
            min="0.001"
            style={{ width: 140, fontFamily: "inherit", textTransform: "none", letterSpacing: 0 }}
            value={sharesInput}
            onChange={(e) => setSharesInput(e.target.value)}
          />
          <button className="sg-btn sg-btn-primary" onClick={addTicker}>+ Add</button>
        </div>

        {(summaryData || summaryError || summarizing) && (
          <div className="sg-summary-panel">
            <div className="sg-summary-header">
              <div className="sg-summary-title">🤖 AI Batch Summary</div>
              {summaryData && (
                <div className="sg-summary-meta">
                  Generated {fmtDateTime(summaryData.generatedAt)} · {summaryData.tickerCount} ticker{summaryData.tickerCount !== 1 ? "s" : ""}
                </div>
              )}
            </div>
            {summarizing && (
              <div style={{ color: "var(--muted)", fontSize: "0.88rem", display: "flex", alignItems: "center", gap: 8, padding: "8px 0" }}>
                <span className="sg-spinner" />
                Fetching live prices and generating AI verdicts for {watchlist.length} ticker{watchlist.length > 1 ? "s" : ""}…
              </div>
            )}
            {summaryError && <div style={{ color: "var(--red)", fontSize: "0.88rem" }}>⚠ {summaryError}</div>}
            {summaryData && summaryData.verdicts.map((v, i) => {
              const priceStr = v.price != null ? `$${Number(v.price).toFixed(2)}` : "—";
              const chgClass = v.change != null ? changePillClass(v.change) : "";
              return (
                <div key={i} className="sg-summary-row" style={{ gridTemplateColumns: "80px 1fr 100px 70px 1fr" }}>
                  <div>
                    <div className="sg-sum-sym">{v.symbol}</div>
                    {v.name && <div style={{ fontSize: "0.72rem", color: "var(--muted)" }}>{v.name}</div>}
                  </div>
                  <div className="sg-sum-price">
                    {priceStr}
                    {v.change != null && (
                      <span className={`sg-change-pill ${chgClass}`}>
                        {changeSign(v.change)}{Number(v.change).toFixed(2)}
                      </span>
                    )}
                  </div>
                  <div />
                  <div>
                    {v.error
                      ? <span className="sg-signal-badge sig-unknown">ERROR</span>
                      : <span className={`sg-signal-badge ${signalClass(v.signal)}`}>{v.signal}</span>
                    }
                  </div>
                  <div className="sg-sum-verdict">
                    {v.error ? <span style={{ color: "var(--red)" }}>{v.error}</span> : v.verdict}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {watchlist.length === 0 ? (
          <div className="sg-empty-watchlist">
            <div className="empty-icon">⭐</div>
            <h3>Your watchlist is empty</h3>
            <p>Add stock tickers above to track live prices and get AI predictions at a glance.</p>
          </div>
        ) : (
          <div className="sg-ticker-grid">
            {watchlist.map((entry) => {
              const sym = entry.symbol;
              const price = priceData[sym];
              const verdict = verdicts[sym];
              const alert = alertsMap[sym];
              const currentPrice = price?.price;
              const isTriggered = alert && currentPrice != null &&
                ((alert.direction === "above" && currentPrice >= alert.targetPrice) ||
                 (alert.direction === "below" && currentPrice <= alert.targetPrice));

              let cardClass = "sg-ticker-card";
              if (verdict) cardClass += ` has-verdict ${cardSignalClass(verdict.signal)}`;
              if (isTriggered) cardClass += " alert-triggered";

              const alertInp = alertInputs[sym] ?? { price: alert ? String(alert.targetPrice) : "", dir: alert?.direction ?? "above" };
              const pnlInp = pnlInputs[sym] ?? { buyPrice: entry.buyPrice ? String(entry.buyPrice) : "", shares: entry.shares ? String(entry.shares) : "" };
              const displayName = entry.name ?? verdict?.name;

              return (
                <div key={sym} className={cardClass}>
                  {isTriggered && (
                    <div className="sg-alert-triggered-badge">
                      <div className="blink-dot" />
                      🔔 ALERT TRIGGERED
                    </div>
                  )}

                  <div className="sg-card-top">
                    <div>
                      <div className="sg-ticker-symbol">{sym}</div>
                      {displayName && (
                        <div style={{ fontSize: "0.8rem", color: "var(--text)", marginTop: 1, opacity: 0.8 }}>{displayName}</div>
                      )}
                      <div className="sg-ticker-added">Added {fmt(entry.addedAt)}</div>
                    </div>
                    <button className="sg-remove-btn" title="Remove from watchlist" onClick={() => removeTicker(sym)}>✕</button>
                  </div>

                  {price?.loading ? (
                    <div style={{ marginBottom: 10 }}><div className="sg-skeleton sg-price-placeholder" /></div>
                  ) : price?.error ? (
                    <div style={{ color: "var(--red)", fontSize: "0.82rem", marginBottom: 8 }}>⚠ {price.error}</div>
                  ) : currentPrice != null ? (
                    <>
                      <div className="sg-price-row">
                        <div className="sg-card-price">${Number(currentPrice).toFixed(2)}</div>
                        {price.change != null && (
                          <span className={`sg-change-pill ${changePillClass(price.change)}`}>
                            {changeSign(price.change)}{Number(price.change).toFixed(2)}
                            {price.changePercent != null && ` (${changeSign(parseFloat(String(price.changePercent).replace("%", "")))}${parseFloat(String(price.changePercent).replace("%", "")).toFixed(2)}%)`}
                          </span>
                        )}
                      </div>
                      {verdict?.sparkline && (
                        <div className="sg-sparkline-wrap">
                          <Sparkline prices={verdict.sparkline} />
                          <div className="sg-sparkline-label">7-day chart</div>
                        </div>
                      )}
                      {entry.buyPrice != null && (
                        <PnlBadge currentPrice={currentPrice} buyPrice={entry.buyPrice} shares={entry.shares} />
                      )}
                    </>
                  ) : (
                    <div style={{ marginBottom: 10 }}><div className="sg-skeleton sg-price-placeholder" /></div>
                  )}

                  {verdict && !verdict.error && (
                    <>
                      <div className="sg-signal-row" style={{ marginTop: 8 }}>
                        <span className={`sg-signal-badge ${signalClass(verdict.signal)}`}>{verdict.signal}</span>
                        <span className="sg-conf-badge">{verdict.confidence} confidence</span>
                      </div>
                      <div className="sg-verdict-text">{verdict.verdict}</div>
                    </>
                  )}

                  <div className="sg-card-footer">
                    <a className="sg-predict-link" href={`/?q=${encodeURIComponent(`Will ${sym} stock go up?`)}`}>
                      Ask AI about {sym} →
                    </a>

                    <div className="sg-alert-section">
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <button
                          className={`sg-alert-toggle-btn${alert ? " has-alert" : ""}`}
                          onClick={() => toggleAlertForm(sym)}
                        >
                          🔔 {alert ? "Edit alert" : "Set price alert"}
                        </button>
                        <button
                          className={`sg-alert-toggle-btn${entry.buyPrice != null ? " has-alert" : ""}`}
                          style={{ color: entry.buyPrice != null ? "var(--accent)" : undefined }}
                          onClick={() => togglePnlForm(sym, entry)}
                        >
                          📊 {entry.buyPrice != null ? "Edit P&L" : "Track P&L"}
                        </button>
                      </div>

                      {alert && !openAlertForms.has(sym) && (
                        <div className="sg-alert-existing">
                          <span className="sg-alert-desc">🔔 {alert.direction} ${Number(alert.targetPrice).toFixed(2)}</span>
                          <button className="sg-alert-delete-btn" onClick={() => deleteAlert(alert.id, sym)}>✕ Remove</button>
                        </div>
                      )}

                      {openAlertForms.has(sym) && (
                        <div className="sg-alert-form">
                          <div className="sg-alert-input-row">
                            <input
                              type="number" className="sg-alert-price-input"
                              placeholder="Target $" step="0.01" min="0.01"
                              value={alertInp.price}
                              onChange={(e) => setAlertInputs((prev) => ({ ...prev, [sym]: { ...alertInp, price: e.target.value } }))}
                            />
                            <div className="sg-dir-toggle">
                              <button
                                className={`sg-dir-btn${alertInp.dir === "above" ? " selected" : ""}`}
                                onClick={() => setAlertInputs((prev) => ({ ...prev, [sym]: { ...alertInp, dir: "above" } }))}
                              >↑ Above</button>
                              <button
                                className={`sg-dir-btn${alertInp.dir === "below" ? " selected" : ""}`}
                                onClick={() => setAlertInputs((prev) => ({ ...prev, [sym]: { ...alertInp, dir: "below" } }))}
                              >↓ Below</button>
                            </div>
                          </div>
                          <button className="sg-alert-save-btn" onClick={() => saveAlert(sym)}>Save Alert</button>
                        </div>
                      )}

                      {openPnlForms.has(sym) && (
                        <div className="sg-alert-form" style={{ marginTop: 8 }}>
                          <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginBottom: 4 }}>
                            Enter your buy price to track profit &amp; loss
                          </div>
                          <div className="sg-alert-input-row">
                            <input
                              type="number" className="sg-alert-price-input"
                              placeholder="Buy price $" step="0.01" min="0.01"
                              style={{ width: 110 }}
                              value={pnlInp.buyPrice}
                              onChange={(e) => setPnlInputs((prev) => ({ ...prev, [sym]: { ...pnlInp, buyPrice: e.target.value } }))}
                            />
                            <input
                              type="number" className="sg-alert-price-input"
                              placeholder="Shares (opt.)" step="any" min="0.001"
                              style={{ width: 110 }}
                              value={pnlInp.shares}
                              onChange={(e) => setPnlInputs((prev) => ({ ...prev, [sym]: { ...pnlInp, shares: e.target.value } }))}
                            />
                          </div>
                          <button className="sg-alert-save-btn" style={{ background: "var(--accent)" }} onClick={() => savePnl(sym)}>
                            Save P&amp;L
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className={`sg-toast${toastVisible ? " show" : ""}${toastType ? ` ${toastType}` : ""}`}>
        {toastMsg}
      </div>
    </div>
  );
}
