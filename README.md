# ETH Radar

Dark-mode Ethereum, Solana, and gold intelligence dashboard. An ETH / SOL / GOLD switch at the top keeps the same layout. Live public APIs and RSS are proxied server-side; blocked feeds fall back to cached or labeled placeholder data.

Each asset includes a Structure Read for daily and 4H closed candles: regime, bias, key levels, Setup A status, and ATR(14) as a percent of price. GOLD uses the delayed World Gold Council LBMA Gold Price for XAU/USD, CoinGecko for BTC/ETH/SOL gold ratios, and FRED for the U.S. 10-year yield and 10-year real yield.

```bash
npm install
npm run dev
```
