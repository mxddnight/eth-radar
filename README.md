# ETH Radar

Dark-mode Ethereum, Solana, and gold intelligence dashboard. An ETH / SOL / GOLD switch at the top keeps the same layout. Live public APIs and RSS are proxied server-side; blocked feeds fall back to cached or labeled placeholder data.

Each asset includes a Structure Read for daily and 4H closed candles: regime, bias, key levels, Setup A status, and ATR(14) as a percent of price. The ETH tab also includes a GEX heat map of dollar gamma by strike and expiry. Live OKX ETH-USD option gamma and open interest are the primary feed; Deribit is the labeled fallback, with Black-Scholes gamma from live mark IV and Deribit's 8-hour delayed open interest. If both feeds fail, the last good map is shown as cached, or a labeled empty fallback with no invented gamma. GOLD uses Gold API XAU/USD spot, which updates about every 30 seconds, with the delayed World Gold Council LBMA Gold Price as a labeled fallback. 24h, 7d, and 52-week comparisons use that same gold print against LBMA daily history. CoinGecko supplies BTC/ETH/SOL gold ratios, and FRED supplies the U.S. 10-year yield and 10-year real yield.

```bash
npm install
npm run dev
```
