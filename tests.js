"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const J = require("./journal");
let count=0;
function test(name,fn) {
  fn();
  console.log("✓",name);
  count++;
}
function read(csv) {
  const parsed = J.parse(csv);
  return J.convert(parsed,J.suggest(parsed.headers));
}
function stats(csv,balance=null) {
  const {groups,errors} = read(csv);
  assert.deepEqual(errors,[]);
  return J.stats([...groups.values()][0],balance===null?null:J.amount(balance));
}
test("Согласованность примера и контрольных сумм",()=>{
  const csv=fs.readFileSync(path.join(__dirname,"example.csv"),"utf8").trim();
  const script=fs.readFileSync(path.join(__dirname,"example.js"),"utf8");
  assert.equal(script.split(String.fromCharCode(96))[1].trim(),csv);
  const s=stats(csv);
  assert.deepEqual([s.count,s.gross,s.net,s.wins,s.losses,s.drawdown,s.rate,s.percent],
    [32,1093,955,19,12,156.25,59.375,null]);
});
test("BOM, CRLF, кавычки и разделители внутри поля",()=>{
  const p=J.parse('\uFEFFProfit,Symbol\r\n"2,50","A,""B""\r\nC"\r\n');
  assert.deepEqual(p.rows[0].cells,["2,50",'A,"B"\nC']);
});
test("Русские заголовки, десятичные запятые и знак расходов",()=>{
  const s=stats("Прибыль;Комиссия;Своп;Валюта счёта\n1 234,50;-4;0,5;RUB\n1;-2;0;RUB");
  assert.deepEqual([s.gross,s.net,s.wins,s.losses],[1235.5,1230,1,1]);
});
test("Сортировка по последнему Time и одинаковые метки",()=>{
  const s=stats("Time,Profit,Time\nx,3,2025.02.01 10:00:00\ny,-2,31.01.2025\nz,1,31.01.2025");
  assert.deepEqual(s.curve,[0,-2,-1,2]);
});
test("Независимые максимумы денежной и процентной просадки",()=>{
  const s=stats("Profit\n-50\n950\n-100","100");
  assert.equal(s.drawdown,100);
  assert.equal(s.percent,50);
  assert.throws(()=>stats("Profit\n1","0"));
});
test("Нулевой результат после расходов",()=>{
  const s=stats("Profit,Commission,Swap\n0.3,-0.2,-0.1");
  assert.deepEqual([s.net,s.wins,s.losses,s.rate],[0,0,0,0]);
});
test("Изоляция валют, в том числе пропущенной",()=>{
  const {groups}=read("Profit,Currency\n1,USD\n2,eur\n3,\n4,usd");
  assert.equal(groups.size,3);
  assert.equal(J.stats(groups.get("USD")).net,5);
  assert.equal(J.stats(groups.get(J.unknown)).net,3);
});
test("Дата, структура, сумма, комиссия и тип проверяются",()=>{
  const r=read("Profit,Close Time,Type,Commission\n2,2025-02-29,buy,0\n3,2025-02-28,balance,0\n4,x\nNaN,2024-02-29,sell,0\n5,2024-02-29,buy,\n6,2024-02-29,sell,-1");
  assert.equal(r.errors.length,5);
  assert.equal(r.groups.get(J.unknown)[0].line,7);
});
test("Ошибки кодировки и кавычек, пустой файл",()=>{
  for(const csv of ["","Profit\n", 'Profit\n"50','Profit\n5"2','Profit\n"1"2',"a\0\nb"]) assert.throws(()=>J.parse(csv));
});
test("Запрет повторного назначения и ручной выбор",()=>{
  const p=J.parse("A,B\n3,-1");
  assert.throws(()=>J.convert(p,J.suggest(p.headers)));
  assert.throws(()=>J.convert(p,{profit:0,swap:0}));
  assert.equal(J.convert(p,{profit:0,commission:1}).groups.get(J.unknown)[0].net,2000000);
});
test("Ограничения чисел",()=>{
  for(const n of ["","1e3","1,23.4","1 2","Infinity","3%","0.0000001","99999999999"]) assert.throws(()=>J.amount(n));
  assert.equal(J.amount("-2\u202f000,000001"),-2000000001);
});
test("Входы отбрасываются при наличии Entry",()=>{
  const r=read("Entry,Profit\nin,0\nout,20");
  assert.equal(r.errors.length,1);
  assert.equal(r.groups.get(J.unknown).length,1);
});
console.log("Пройдено тестов:",count);
