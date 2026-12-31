"use strict";
// Run from a local copy of index.html with this script appended.
(async () => {
  function check(ok,label) { if (!ok) throw Error(label); }
  try {
    check($("cards").children.length===5 && $("point") && trades.length===32,"demo");
    $("balance").value="1000";
    $("balance").dispatchEvent(new Event("input"));
    check($("cards").lastChild.textContent.includes("10,85"),"balance");
    $("next").click();
    check($("history").rows[1].cells[0].textContent==="11","pagination");
    const dt=new DataTransfer();
    dt.items.add(new File(["Прибыль;Валюта;Комиссия\n10,25;USD;-1\nabc;USD;0\n-5;EUR;0"],"trial.csv"));
    $("file").files=dt.files;
    await $("file").onchange({target:$("file")});
    check(!$("importer").hidden && $("issues").textContent.includes("Строка 3"),"preview");
    $("map-profit").value="2";
    $("map-profit").dispatchEvent(new Event("change"));
    check($("apply").disabled,"duplicate");
    $("map-profit").value="0";
    $("map-profit").dispatchEvent(new Event("change"));
    $("apply").click();
    check($("currency").length===2 && curve[1]===9.25 && !$("warning").hidden,"groups");
    $("currency").value="EUR";
    $("currency").dispatchEvent(new Event("change"));
    check(curve[1]===-5 && $("point") && $("balance").value==="","switch");
    $("settings").click();
    $("cancel").click();
    check(!$("report").hidden && curve[1]===-5,"cancel");
    $("example").click();
    check(curve.at(-1)===955,"restore");
    document.title="PASS";
  } catch(e) {document.title="FAIL "+e.message;}
})();
