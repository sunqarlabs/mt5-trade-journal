# Measuring closed-trade performance without floating-point drift

*A methods note for MT5 Trade Journal. SUNQAR LABS, December 2026.*

## Abstract

Trade statistics look simple, yet two reports built from the same MetaTrader 5 history often disagree in the last digits, in the win rate, or in the drawdown. This note states the exact definitions MT5 Trade Journal uses, explains the three places where reports usually diverge (money arithmetic, what counts as a trade, and the drawdown denominator), and gives a 32-trade control example that any implementation can be checked against. It describes the measuring tool only. It contains no trading strategy and makes no claim about profitability.

## 1. Scope

The input is one rectangular CSV in which every row is one closed trade with all of its costs. The tool does not pair entries with exits, does not spread an opening commission across partial closes, and does not convert currencies. These are deliberate limits: each of them needs assumptions that change the result, and a measuring tool should not make them silently.

## 2. Definitions

For trade *i* with profit *pᵢ*, commission *cᵢ* and swap *sᵢ* (costs carry their own sign, a charge is negative):

- **Net result of a trade:** *nᵢ = pᵢ + cᵢ + sᵢ*
- **Gross profit:** *G = Σ pᵢ* over all counted rows, losses included
- **Net result:** *N = Σ nᵢ*
- **Win rate:** share of rows with *nᵢ > 0* among all counted rows. A row with *nᵢ = 0* is counted in the denominator and is neither a win nor a loss.
- **Equity curve:** *S₀ = 0*, *Sₖ = Sₖ₋₁ + nₖ*, in order of close time. One step is one trade.
- **Running peak:** *Pₖ = max(S₀ … Sₖ)*
- **Money drawdown:** *Dₖ = Pₖ − Sₖ*; the report shows *max Dₖ*
- **Percent drawdown**, given the balance *B* before the first counted trade: *dₖ = 100 · (Pₖ − Sₖ) / (B + Pₖ)*; the report shows *max dₖ*

The two maxima are independent: the deepest fall in money and the deepest fall in percent can happen at different trades.

## 3. Where reports diverge

### 3.1 Money arithmetic

Binary floating point cannot represent most decimal fractions, so a running sum of values such as 0.1 or −3.50 accumulates error. Over thousands of trades the error reaches the displayed cents and, more importantly, can flip the test *nᵢ > 0* for a trade whose true net result is exactly zero.

MT5 Trade Journal parses every amount from its text form straight into an integer number of millionths of the account unit and does all sums in integers. Up to six decimal places are accepted. Every intermediate sum is checked against the exact-integer range of JavaScript (about 9 billion account units at this scale), and the report stops with an error instead of rounding silently.

### 3.2 What counts as a trade

A raw MT5 export mixes deals of different kinds: entries, exits, balance operations, credits. Counting an entry row as a trade halves the win rate and distorts every average. When the type and entry columns are mapped, the tool keeps only buy/sell rows that are closing deals and reports each rejected row with its line number and reason. When those columns are absent, it cannot tell, and the documentation says so.

### 3.3 The drawdown denominator

Percent drawdown is reported in at least three ways in practice: relative to the initial balance, relative to the peak of the equity curve alone, and relative to the peak of the account balance. They give different numbers for the same history. The tool uses the peak account balance, *B + Pₖ*, because it answers the question a trader actually asks: what share of the money I had at the top did I give back. It therefore refuses to show a percentage until *B* is entered, and clears *B* when the currency changes.

### 3.4 Order of trades

Net result and win rate do not depend on order. Drawdown does. The tool sorts by close time, keeps file order for equal timestamps, and treats all timestamps as one time zone. If no time column is mapped, the file order is used and must already be chronological.

### 3.5 Mixed currencies

Summing USD and EUR results is meaningless without rates, and rates are an assumption. Each currency code gets its own report. Rows without a code are grouped together with a warning.

## 4. Control example

The repository ships a synthetic history, `example.csv`:

| Quantity | Value |
| --- | --- |
| Trades | 32 |
| Winning trades | 19 |
| Gross profit | 1 093 USD |
| Net result | 955 USD |
| Maximum drawdown | 156.25 USD |
| Maximum drawdown at *B* = 1 000 USD | 10.85 % |

`node tests.js` reproduces these numbers and also checks import, column mapping, error reporting, currency separation and numeric limits.

## 5. Limits

- Closed trades only. Floating profit and intra-trade excursions are not measured, so the true worst moment of an account can be deeper than the reported drawdown.
- Deposits and withdrawals inside the period break the percent drawdown. Use one account and a period without them.
- Costs other than commission and swap are not subtracted.
- A result measured on past trades says nothing by itself about future trades.

## 6. Tools

Plain HTML, CSS and JavaScript, no build step, no server, no network requests (enforced by a Content-Security-Policy with `connect-src 'none'`). Tests run on Node.js with no packages.
