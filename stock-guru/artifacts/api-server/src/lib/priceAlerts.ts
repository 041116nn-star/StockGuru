import { randomUUID } from "crypto";

export type AlertDirection = "above" | "below";

export interface PriceAlert {
  id: string;
  symbol: string;
  targetPrice: number;
  direction: AlertDirection;
  createdAt: string;
  triggeredAt?: string;
}

const alerts: PriceAlert[] = [];

export function getAlerts(): PriceAlert[] {
  return alerts;
}

export function getAlertsForSymbol(symbol: string): PriceAlert[] {
  return alerts.filter((a) => a.symbol === symbol.toUpperCase().trim());
}

export function addAlert(
  symbol: string,
  targetPrice: number,
  direction: AlertDirection,
): PriceAlert {
  const upper = symbol.toUpperCase().trim();
  const alert: PriceAlert = {
    id: randomUUID(),
    symbol: upper,
    targetPrice,
    direction,
    createdAt: new Date().toISOString(),
  };
  alerts.unshift(alert);
  return alert;
}

export function removeAlert(id: string): boolean {
  const idx = alerts.findIndex((a) => a.id === id);
  if (idx === -1) return false;
  alerts.splice(idx, 1);
  return true;
}

export interface AlertCheckResult {
  alert: PriceAlert;
  currentPrice: number;
  triggered: boolean;
}

export function checkAlerts(
  prices: Array<{ symbol: string; price: number }>,
): AlertCheckResult[] {
  const results: AlertCheckResult[] = [];
  for (const { symbol, price } of prices) {
    const symbolAlerts = getAlertsForSymbol(symbol);
    for (const alert of symbolAlerts) {
      const triggered =
        alert.direction === "above"
          ? price >= alert.targetPrice
          : price <= alert.targetPrice;
      results.push({ alert, currentPrice: price, triggered });
    }
  }
  return results;
}
