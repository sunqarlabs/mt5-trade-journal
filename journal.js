"use strict";
const Journal = (() => {
  const fields = {
    profit: ["Прибыль", "profit", "gross profit", "p/l", "pnl", "прибыль/убыток", "валовая прибыль"],
    commission: ["Комиссия", "commission", "commissions", "comm"],
    swap: ["Своп", "swap", "swaps", "свопы"],
    currency: ["Валюта", "currency", "account currency", "deposit currency", "валюта счета", "валюта депозита", "ccy"],
    time: ["Время закрытия", "close time", "closing time", "time close", "date closed", "дата закрытия", "время", "time", "дата", "date"],
    symbol: ["Символ", "symbol", "инструмент", "тикер", "актив", "instrument"],
    type: ["Тип", "type", "side", "операция", "направление сделки", "deal type"],
    entry: ["Вход", "entry", "direction", "направление", "вход/выход", "deal entry"]
  };
  const normalize = s => s.trim().toLowerCase().replace(/ё/g,"е").replace(/[\s_.-]/g,"");
  function suggest(headers) {
    const names = headers.map(normalize);
    const result = {};
    for (const [key, aliases] of Object.entries(fields)) {
      result[key] = -1;
      for (const alias of aliases) {
        const name = normalize(alias);
        const i = key === "time" ? names.lastIndexOf(name) : names.indexOf(name);
        if (i >= 0) { result[key] = i; break; }
      }
    }
    return result;
  }

  function parse(text, sep = "") {
    if (text.includes("\u0000") || text.includes("\ufffd")) throw Error("Сохраните CSV в кодировке UTF-8.");
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (!sep) {
      const header = text.trimStart().split("\n",1)[0].replace(/"[^"]*"/g,"");
      sep = header.split(";").length > header.split(",").length ? ";" : ",";
    }
    let row = [], cell = "", quoted = false, closed = false, line = 1, start = 1;
    const rows = [];
    function fail() { throw Error("Ошибка кавычек в строке " + start + ". Проверьте разделитель."); }
    for (let i = 0; i <= text.length; i++) {
      const c = text[i] ?? "\n";
      if (quoted) {
        if (c === '"') {
          if (text[i+1] === '"') { cell += '"'; i++; }
          else { quoted = false; closed = true; }
        } else {
          if (c === "\n") line++;
          cell += c;
        }
      } else if (c === sep || c === "\n") {
        row.push(cell.trim());
        if (row.length > 100) throw Error("Допустимо до 100 столбцов.");
        cell = ""; closed = false;
        if (c === "\n") {
          if (row.length > 1 || row[0]) rows.push({line:start, cells:row});
          if (rows.length > 50001) throw Error("Допустимо до 50 000 сделок.");
          row = []; start = ++line;
        }
      } else if (c === '"') {
        if (cell.trim() || closed) fail();
        quoted = true; cell = "";
      } else if (closed && !/\s/.test(c)) fail();
      else cell += c;
    }
    if (quoted) fail();
    const headers = rows.shift()?.cells;
    if (!headers || !headers.some(Boolean) || !rows.length) throw Error("Нужны заголовок и хотя бы одна сделка.");
    return {headers, rows, sep};
  }

  // Денежные операции выполняются в миллионных долях единицы счёта.
  const scale = 1000000;
  function amount(value) {
    const s = value.trim().replace(/[\u00a0\u202f]/g," ");
    if (!/^[+-]?(?:\d+|\d{1,3}(?: \d{3})+)(?:[.,]\d{1,6})?$/.test(s)) throw Error("ожидается число");
    const [whole, frac=""] = s.replace(/[ +\-]/g,"").split(/[.,]/);
    const n = Number(whole + frac.padEnd(6,"0"));
    if (!Number.isSafeInteger(n)) throw Error("слишком большая сумма");
    return s.startsWith("-") ? -n : n;
  }
  function timestamp(s) {
    const m = /^(\d{4}|\d{2})([.\/-])(\d\d)\2(\d{4}|\d{2})(?:[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?)?$/.exec(s);
    if (!m || m[1].length === m[4].length) throw Error("неверная дата");
    const [y,d] = m[1].length === 4 ? [+m[1],+m[4]] : [+m[4],+m[1]];
    const t = Date.UTC(y,+m[3]-1,d,+(m[5]||0),+(m[6]||0),+(m[7]||0),Number((m[8]||"").padEnd(3,"0")));
    const date = new Date(t);
    if (y < 1000 || date.getUTCFullYear() !== y || date.getUTCMonth()+1 !== +m[3] || date.getUTCDate() !== d)
      throw Error("неверная дата или время");
    return t;
  }
  const unknown = "Без валюты";
  function convert({headers,rows}, map) {
    const indices = Object.values(map).filter(i => i >= 0);
    if (!(map.profit >= 0)) throw Error("Выберите столбец прибыли.");
    if (new Set(indices).size !== indices.length) throw Error("Один столбец выбран несколько раз.");
    const groups = new Map(), errors = [];
    for (const {cells,line} of rows) {
      try {
        if (cells.length !== headers.length) throw Error("число полей отличается от заголовка");
        const get = key => cells[map[key]] ?? "";
        const money = key => {
          if (!(map[key] >= 0)) return 0;
          try { return amount(get(key)); }
          catch (e) { throw Error(fields[key][0] + " — " + e.message); }
        };
        if (map.type >= 0 && !/^(buy|sell|покупка|продажа|купить|продать|long|short)$/i.test(get("type")))
          throw Error("неизвестный тип или неторговая операция");
        if (map.entry >= 0 && !/^(out|out by|out_by|выход|выход по|закрытие)$/i.test(get("entry")))
          throw Error("ожидается закрытие сделки");
        const currency = get("currency").toUpperCase() || unknown;
        if (currency !== unknown && !/^[A-ZА-Я0-9]{2,10}$/.test(currency)) throw Error("неверный код валюты");
        const trade = {line, time:get("time"), order:map.time >= 0 ? timestamp(get("time")) : line,
          symbol:get("symbol"), type:get("type"), profit:money("profit"), commission:money("commission"), swap:money("swap")};
        trade.net = trade.profit + trade.commission + trade.swap;
        if (!Number.isSafeInteger(trade.net)) throw Error("слишком большая сумма");
        if (!groups.has(currency)) groups.set(currency,[]);
        groups.get(currency).push(trade);
      } catch (e) { errors.push("Строка " + line + " — " + e.message); }
    }
    for (const trades of groups.values()) trades.sort((a,b) => a.order-b.order);
    return {groups, errors};
  }
  function stats(trades, balance = null) {
    if (balance !== null && !(balance > 0)) throw Error("Баланс должен быть положительным.");
    let gross=0, net=0, peak=0, drawdown=0, wins=0, losses=0, percent=balance === null ? null : 0;
    const curve = [0];
    for (const t of trades) {
      gross += t.profit;
      net += t.net;
      peak = Math.max(peak,net);
      const drop = peak-net;
      if (![gross,net,drop,peak+(balance||0)].every(Number.isSafeInteger)) throw Error("Суммы превышают допустимый диапазон.");
      drawdown = Math.max(drawdown,drop);
      if (balance !== null) percent = Math.max(percent,100*drop/(balance+peak));
      wins += t.net > 0;
      losses += t.net < 0;
      curve.push(net/scale);
    }
    return {count:trades.length, gross:gross/scale, net:net/scale, drawdown:drawdown/scale,
      percent, wins, losses, rate:trades.length ? 100*wins/trades.length : 0, curve};
  }
  return {parse, suggest, convert, stats, amount, fields, scale, unknown};
})();
if (typeof module !== "undefined") module.exports = Journal;
