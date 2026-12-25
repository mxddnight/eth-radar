import type { Bias, Regime, SetupStatus, StructureLevels, TimeframeRead } from "./types";

export type Candle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const DAY_SEC = 86_400;
const H4_SEC = 14_400;

export function closedCandles(candles: Candle[], intervalSec: number, nowSec = Math.floor(Date.now() / 1000)): Candle[] {
  return candles.filter((candle) => candle.time + intervalSec <= nowSec);
}

function sma(values: number[], period: number, end: number): number | null {
  if (end + 1 < period) return null;
  let sum = 0;
  for (let i = end - period + 1; i <= end; i += 1) sum += values[i];
  return sum / period;
}

export function emaSeries(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  const seed = sma(values, period, period - 1);
  if (seed === null) return out;
  out[period - 1] = seed;
  const k = 2 / (period + 1);
  let prev = seed;
  for (let i = period; i < values.length; i += 1) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

function trueRange(candles: Candle[], i: number): number {
  const high = candles[i].high;
  const low = candles[i].low;
  if (i === 0) return high - low;
  const prev = candles[i - 1].close;
  return Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev));
}

export function atrSeries(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(candles.length).fill(null);
  if (candles.length < period + 1) return out;
  let sum = 0;
  for (let i = 1; i <= period; i += 1) sum += trueRange(candles, i);
  let prev = sum / period;
  out[period] = prev;
  for (let i = period + 1; i < candles.length; i += 1) {
    prev = (prev * (period - 1) + trueRange(candles, i)) / period;
    out[i] = prev;
  }
  return out;
}

export function adxSeries(candles: Candle[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(candles.length).fill(null);
  if (candles.length < period * 2) return out;

  const tr: number[] = [0];
  const plusDM: number[] = [0];
  const minusDM: number[] = [0];
  for (let i = 1; i < candles.length; i += 1) {
    const up = candles[i].high - candles[i - 1].high;
    const down = candles[i - 1].low - candles[i].low;
    plusDM.push(up > down && up > 0 ? up : 0);
    minusDM.push(down > up && down > 0 ? down : 0);
    tr.push(trueRange(candles, i));
  }

  let smTR = 0;
  let smPlus = 0;
  let smMinus = 0;
  for (let i = 1; i <= period; i += 1) {
    smTR += tr[i];
    smPlus += plusDM[i];
    smMinus += minusDM[i];
  }

  const dx: Array<number | null> = Array(candles.length).fill(null);
  const writeDx = (i: number) => {
    const plusDI = smTR === 0 ? 0 : (100 * smPlus) / smTR;
    const minusDI = smTR === 0 ? 0 : (100 * smMinus) / smTR;
    const denom = plusDI + minusDI;
    dx[i] = denom === 0 ? 0 : (100 * Math.abs(plusDI - minusDI)) / denom;
  };
  writeDx(period);

  for (let i = period + 1; i < candles.length; i += 1) {
    smTR = smTR - smTR / period + tr[i];
    smPlus = smPlus - smPlus / period + plusDM[i];
    smMinus = smMinus - smMinus / period + minusDM[i];
    writeDx(i);
  }

  let adxSeed = 0;
  let dxCount = 0;
  for (let i = period; i < period * 2; i += 1) {
    if (dx[i] === null) return out;
    adxSeed += dx[i] as number;
    dxCount += 1;
  }
  if (dxCount < period) return out;
  let prev = adxSeed / period;
  out[period * 2 - 1] = prev;
  for (let i = period * 2; i < candles.length; i += 1) {
    prev = (prev * (period - 1) + (dx[i] as number)) / period;
    out[i] = prev;
  }
  return out;
}

type Swing = { index: number; price: number };

function findSwings(candles: Candle[], leftRight: number): { highs: Swing[]; lows: Swing[] } {
  const highs: Swing[] = [];
  const lows: Swing[] = [];
  for (let i = leftRight; i < candles.length - leftRight; i += 1) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - leftRight; j <= i + leftRight; j += 1) {
      if (j === i) continue;
      if (candles[j].high >= candles[i].high) isHigh = false;
      if (candles[j].low <= candles[i].low) isLow = false;
    }
    if (isHigh) highs.push({ index: i, price: candles[i].high });
    if (isLow) lows.push({ index: i, price: candles[i].low });
  }
  return { highs, lows };
}

function avwapFrom(candles: Candle[], start: number): number | null {
  let pv = 0;
  let vol = 0;
  for (let i = start; i < candles.length; i += 1) {
    const typical = (candles[i].high + candles[i].low + candles[i].close) / 3;
    const volume = candles[i].volume > 0 ? candles[i].volume : 1;
    pv += typical * volume;
    vol += volume;
  }
  return vol > 0 ? pv / vol : null;
}

function isoWeekKey(unixSec: number): string {
  const date = new Date(unixSec * 1000);
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

function priorWeekRange(daily: Candle[]): { high: number; low: number } {
  if (daily.length === 0) return { high: 0, low: 0 };
  const last = daily[daily.length - 1];
  const currentWeek = isoWeekKey(last.time);
  const prior = daily.filter((candle) => isoWeekKey(candle.time) !== currentWeek);
  const weeks = new Map<string, Candle[]>();
  for (const candle of prior) {
    const key = isoWeekKey(candle.time);
    const list = weeks.get(key) ?? [];
    list.push(candle);
    weeks.set(key, list);
  }
  const keys = [...weeks.keys()].sort();
  const lastWeek = keys.length ? weeks.get(keys[keys.length - 1]) ?? [] : daily.slice(-7);
  const source = lastWeek.length ? lastWeek : daily.slice(-7);
  return {
    high: Math.max(...source.map((c) => c.high)),
    low: Math.min(...source.map((c) => c.low)),
  };
}

function regimeOf(close: number, ema20: number, ema50: number, adx: number): Regime {
  const oneSide = (close > ema20 && close > ema50) || (close < ema20 && close < ema50);
  return oneSide && adx > 20 ? "Trend" : "Chop";
}

function biasOf(close: number, ema200: number, lastSwingHigh: number | null, lastSwingLow: number | null): Bias {
  const aboveEma = close > ema200;
  const belowEma = close < ema200;
  const heldLow = lastSwingLow === null || close >= lastSwingLow;
  const heldHigh = lastSwingHigh === null || close <= lastSwingHigh;
  const brokeHigh = lastSwingHigh !== null && close > lastSwingHigh;
  const brokeLow = lastSwingLow !== null && close < lastSwingLow;
  if (aboveEma && heldLow && (brokeHigh || lastSwingLow !== null)) return "Bullish";
  if (belowEma && heldHigh && (brokeLow || lastSwingHigh !== null)) return "Bearish";
  return "Neutral";
}

type NamedLevel = { name: string; price: number };

function setupA(
  candles: Candle[],
  levels: NamedLevel[],
  atr: number,
): { status: SetupStatus; label: string; level: string | null } {
  if (candles.length < 3 || levels.length === 0) {
    return { status: "Watching", label: "Watching", level: null };
  }
  const lookback = candles.slice(-16);
  const tol = Math.max(atr * 0.15, lookback[lookback.length - 1].close * 0.001);

  let breakIndex = -1;
  let broken: NamedLevel | null = null;
  let direction: "up" | "down" | null = null;

  for (let i = 1; i < lookback.length; i += 1) {
    const prev = lookback[i - 1].close;
    const close = lookback[i].close;
    for (const level of levels) {
      if (prev <= level.price && close > level.price) {
        breakIndex = i;
        broken = level;
        direction = "up";
      } else if (prev >= level.price && close < level.price) {
        breakIndex = i;
        broken = level;
        direction = "down";
      }
    }
  }

  if (!broken || direction === null || breakIndex < 0) {
    return { status: "Watching", label: "Watching", level: null };
  }

  const after = lookback.slice(breakIndex + 1);
  if (after.length === 0) {
    return { status: "Broke", label: `Broke ${broken.name}`, level: broken.name };
  }

  let retestIndex = -1;
  for (let i = 0; i < after.length; i += 1) {
    const candle = after[i];
    if (candle.low <= broken.price + tol && candle.high >= broken.price - tol) {
      retestIndex = i;
    }
  }

  const last = lookback[lookback.length - 1];
  const stillBeyond = direction === "up" ? last.close > broken.price : last.close < broken.price;
  if (!stillBeyond) {
    return { status: "Watching", label: "Watching", level: null };
  }
  if (retestIndex < 0) {
    return { status: "Broke", label: `Broke ${broken.name}`, level: broken.name };
  }
  const afterRetest = after.slice(retestIndex + 1);
  const held =
    afterRetest.length > 0 &&
    (direction === "up" ? last.close > broken.price + tol : last.close < broken.price - tol);
  if (held) {
    return { status: "Retest held", label: `Retest held ${broken.name}`, level: broken.name };
  }
  return { status: "Retesting", label: `Retesting ${broken.name}`, level: broken.name };
}

function lastValue(series: Array<number | null>): number | null {
  for (let i = series.length - 1; i >= 0; i -= 1) {
    if (series[i] !== null) return series[i];
  }
  return null;
}

export function readTimeframe(
  timeframe: "1D" | "4H",
  candles: Candle[],
  dailyClosed: Candle[],
): TimeframeRead {
  if (candles.length < 210) {
    throw new Error(`${timeframe} needs at least 210 closed candles`);
  }
  const closes = candles.map((c) => c.close);
  const ema20s = emaSeries(closes, 20);
  const ema50s = emaSeries(closes, 50);
  const ema200s = emaSeries(closes, 200);
  const atrs = atrSeries(candles, 14);
  const adxs = adxSeries(candles, 14);
  const last = candles[candles.length - 1];
  const ema20 = lastValue(ema20s);
  const ema50 = lastValue(ema50s);
  const ema200 = lastValue(ema200s);
  const atr = lastValue(atrs);
  const adx = lastValue(adxs);
  if (ema20 === null || ema50 === null || ema200 === null || atr === null || adx === null) {
    throw new Error(`${timeframe} indicators incomplete`);
  }

  const swings = findSwings(candles, 3);
  const majors = findSwings(candles, 5);
  const lastSwingHigh = swings.highs.at(-1)?.price ?? null;
  const lastSwingLow = swings.lows.at(-1)?.price ?? null;
  const majorLow = majors.lows.at(-1);
  const majorHigh = majors.highs.at(-1);
  const priorDay = dailyClosed[dailyClosed.length - 1];
  if (!priorDay) throw new Error("Prior day candle missing");
  const week = priorWeekRange(dailyClosed);

  const levels: StructureLevels = {
    priorDayHigh: priorDay.high,
    priorDayLow: priorDay.low,
    priorWeekHigh: week.high,
    priorWeekLow: week.low,
    avwapSwingLow: majorLow ? avwapFrom(candles, majorLow.index) : null,
    avwapSwingHigh: majorHigh ? avwapFrom(candles, majorHigh.index) : null,
    lastSwingHigh,
    lastSwingLow,
  };

  const named: NamedLevel[] = [
    { name: "prior day high", price: levels.priorDayHigh },
    { name: "prior day low", price: levels.priorDayLow },
    { name: "prior week high", price: levels.priorWeekHigh },
    { name: "prior week low", price: levels.priorWeekLow },
  ];
  if (levels.avwapSwingLow !== null) named.push({ name: "AVWAP swing low", price: levels.avwapSwingLow });
  if (levels.avwapSwingHigh !== null) named.push({ name: "AVWAP swing high", price: levels.avwapSwingHigh });

  const setup = setupA(candles, named, atr);
  const interval = timeframe === "1D" ? DAY_SEC : H4_SEC;

  return {
    timeframe,
    regime: regimeOf(last.close, ema20, ema50, adx),
    bias: biasOf(last.close, ema200, lastSwingHigh, lastSwingLow),
    adx,
    ema20,
    ema50,
    ema200,
    atr,
    atrPct: last.close ? (atr / last.close) * 100 : 0,
    close: last.close,
    closedAt: new Date((last.time + interval) * 1000).toISOString(),
    levels,
    setupStatus: setup.status,
    setupLabel: setup.label,
    setupLevel: setup.level,
  };
}

export function buildStructureRead(dailyRaw: Candle[], h4Raw: Candle[], nowSec = Math.floor(Date.now() / 1000)) {
  const daily = closedCandles(dailyRaw, DAY_SEC, nowSec);
  const h4 = closedCandles(h4Raw, H4_SEC, nowSec);
  return {
    daily: readTimeframe("1D", daily, daily),
    h4: readTimeframe("4H", h4, daily),
  };
}
