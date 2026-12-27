  /* ============ النافذة ============ */

  function defaultDate(){
    var t = todayISO();
    if (view.month === todayMonth()) return t;
    var day = Math.min(Number(t.slice(8, 10)), 28);
    return view.month + "-" + pad(day);
  }

  function renderCatPick(selected){
    el.catPick.innerHTML = "";
    CATS.forEach(function(c){
      var b = document.createElement("button");
      b.type = "button";
      b.className = c.id === selected ? "active" : "";
      var dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = c.color;
      b.appendChild(dot);
      b.appendChild(document.createTextNode(c.name));
      b.addEventListener("click", function(){
        renderCatPick(c.id);
        el.catPick.dataset.value = c.id;
      });
      el.catPick.appendChild(b);
    });
    el.catPick.dataset.value = selected;
  }

  function openSheet(item){
    editingId = item ? item.id : null;
    el.sheetTitle.textContent = item ? "تعديل البند" : "بند جديد";
    el.fName.value = item ? item.name : "";
    el.fAmount.value = item ? String(item.amount) : "";
    el.fDate.value = item && item.date ? item.date : defaultDate();
    el.fNote.value = item ? (item.note || "") : "";
    el.fNote.hidden = !(item && item.note);
    el.noteToggle.textContent = el.fNote.hidden ? "＋ ملاحظة" : "－ ملاحظة";
    el.deleteBtn.hidden = !item;
    el.errBox.classList.remove("show");
    el.errBox.textContent = "";
    var cat = item ? item.cat : (view.cat || state.lastCat || "food");
    renderCatPick(cat);
    el.overlay.classList.add("open");
    setTimeout(function(){ el.fName.focus(); }, 80);
  }

  function closeSheet(){
    el.overlay.classList.remove("open");
    editingId = null;
  }

  function showErr(msg){
    el.errBox.textContent = msg;
    el.errBox.classList.add("show");
  }

  function submitForm(ev){
    if (ev) ev.preventDefault();
    var name = el.fName.value.trim();
    var amount = parseAmount(el.fAmount.value);
    var date = el.fDate.value || defaultDate();
    var cat = el.catPick.dataset.value || "other";
    var note = el.fNote.value.trim();

    if (!name) { showErr("اكتبي اسم البند"); el.fName.focus(); return; }
    if (!isFinite(amount) || amount <= 0) { showErr("اكتبي مبلغ صحيح أكبر من صفر"); el.fAmount.focus(); return; }

    if (editingId) {
      state.items.forEach(function(it){
        if (it.id === editingId) {
          it.name = name; it.amount = amount; it.date = date; it.cat = cat; it.note = note;
        }
      });
      toast("اتعدّل");
    } else {
      state.items.push({ id: uid(), name: name, amount: amount, date: date, cat: cat, note: note });
      toast("اتضاف");
    }
    state.lastCat = cat;
    view.month = date.slice(0, 7);
    save();
    render();
    closeSheet();
  }

  function deleteItem(){
    if (!editingId) return;
    if (!confirm("تمسحي البند ده؟")) return;
    state.items = state.items.filter(function(it){ return it.id !== editingId; });
    save();
    render();
    closeSheet();
    toast("اتمسح");
  }

  /* ============ الميزانية ============ */

  function editBudget(){
    var current = state.budget ? String(state.budget) : "";
    var answer = prompt("ميزانية الشهر بالجنيه (سيبيه فاضي لو مش عايزة ميزانية):", current);
    if (answer === null) return;
    var v = parseAmount(answer);
    if (!answer.trim() || !isFinite(v) || v <= 0) {
      state.budget = null;
      save(); render();
      toast("اتشالت الميزانية");
      return;
    }
    state.budget = Math.round(v);
    save(); render();
    toast("اتحفظت الميزانية");
  }

  /* ============ التصدير ============ */

  function download(filename, blob){
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function exportBackup(){
    var data = { app: "مصاريفي", v: 2, exportedAt: new Date().toISOString(), budget: state.budget, items: state.items };
    download("masareefi-backup-" + todayISO() + ".json",
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }));
    toast("اتحفظت النسخة");
  }

  function importBackup(file){
    var reader = new FileReader();
    reader.onload = function(){
      try {
        var data = JSON.parse(String(reader.result));
        var incoming = Array.isArray(data) ? data : (data && data.items);
        if (!Array.isArray(incoming)) throw new Error("bad");
        var existing = {};
        state.items.forEach(function(it){ existing[it.id] = true; });
        var added = 0;
        incoming.forEach(function(it){
          if (!it || typeof it.name !== "string") return;
          var amount = Number(it.amount);
          if (!isFinite(amount)) return;
          var id = it.id || uid();
          if (existing[id]) return;
          existing[id] = true;
          state.items.push({
            id: id, name: it.name, amount: amount, date: it.date || todayISO(),
            cat: it.cat && catById(it.cat).id === it.cat ? it.cat : guessCat(it.name),
            note: typeof it.note === "string" ? it.note : ""
          });
          added++;
        });
        if (!state.budget && data && typeof data.budget === "number" && data.budget > 0) state.budget = data.budget;
        save(); render();
        toast(added ? ("اتضاف " + added + " بند من النسخة") : "مفيش بنود جديدة في النسخة");
      } catch (e) {
        alert("الملف ده مش نسخة احتياطية صحيحة.");
      }
    };
    reader.readAsText(file);
  }

  /* ============ إكسل حقيقي (xlsx) ============ */

  var CRC_TABLE = (function(){
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8){
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStore(files){
    var enc = new TextEncoder();
    var chunks = [], central = [], offset = 0;
    files.forEach(function(f){
      var nameBytes = enc.encode(f.name);
      var data = f.data;
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);
      dv.setUint16(8, 0, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      chunks.push(local, data);

      var cen = new Uint8Array(46 + nameBytes.length);
      var dv2 = new DataView(cen.buffer);
      dv2.setUint32(0, 0x02014b50, true);
      dv2.setUint16(4, 20, true);
      dv2.setUint16(6, 20, true);
      dv2.setUint16(8, 0x0800, true);
      dv2.setUint32(16, crc, true);
      dv2.setUint32(20, data.length, true);
      dv2.setUint32(24, data.length, true);
      dv2.setUint16(28, nameBytes.length, true);
      dv2.setUint32(42, offset, true);
      cen.set(nameBytes, 46);
      central.push(cen);

      offset += local.length + data.length;
    });

    var centralSize = central.reduce(function(s, c){ return s + c.length; }, 0);
    var end = new Uint8Array(22);
    var dv3 = new DataView(end.buffer);
    dv3.setUint32(0, 0x06054b50, true);
    dv3.setUint16(8, files.length, true);
    dv3.setUint16(10, files.length, true);
    dv3.setUint32(12, centralSize, true);
    dv3.setUint32(16, offset, true);
    return new Blob(chunks.concat(central, [end]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function xmlEsc(s){
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }

  function cell(ref, value, isNumber){
    if (isNumber) return '<c r="' + ref + '"><v>' + value + "</v></c>";
    return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(value) + "</t></is></c>";
  }

  function colName(i){
    var s = "";
    i = i + 1;
    while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }

  function buildSheet(items){
    var rows = [];
    var head = ["البند", "المبلغ", "التاريخ", "التصنيف", "ملاحظة"];
    var r1 = "";
    head.forEach(function(h, i){ r1 += cell(colName(i) + "1", h, false); });
    rows.push('<row r="1">' + r1 + "</row>");

    items.forEach(function(it, idx){
      var r = idx + 2;
      var line = "";
      line += cell("A" + r, it.name, false);
      line += cell("B" + r, it.amount, true);
      line += cell("C" + r, it.date, false);
      line += cell("D" + r, catById(it.cat).name, false);
      line += cell("E" + r, it.note || "", false);
      rows.push('<row r="' + r + '">' + line + "</row>");
    });

    var last = items.length + 1;
    var tr = last + 1;
    var totalLine = cell("A" + tr, "الإجمالي", false) +
      '<c r="B' + tr + '"><f>SUM(B2:B' + last + ')</f></c>';
    rows.push('<row r="' + tr + '">' + totalLine + "</row>");

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="14" customWidth="1"/>' +
      '<col min="3" max="3" width="14" customWidth="1"/><col min="4" max="4" width="16" customWidth="1"/>' +
      '<col min="5" max="5" width="34" customWidth="1"/></cols>' +
      "<sheetData>" + rows.join("") + "</sheetData></worksheet>";
  }

  function exportXlsx(){
    var items = monthItems().slice().sort(function(a, b){ return a.date < b.date ? -1 : 1; });
    if (!items.length) { toast("مفيش بنود في الشهر ده"); return; }
    var enc = new TextEncoder();
    var sheetName = "مصاريف " + monthLabel(view.month);
    var files = [
      { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          "</Types>") },
      { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          "</Relationships>") },
      { name: "xl/workbook.xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="' + xmlEsc(sheetName.slice(0, 28)) + '" sheetId="1" r:id="rId1"/></sheets></workbook>') },
      { name: "xl/_rels/workbook.xml.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          "</Relationships>") },
      { name: "xl/worksheets/sheet1.xml", data: enc.encode(buildSheet(items)) }
    ];
    download("masareefi-" + view.month + ".xlsx", zipStore(files));
    toast("اتصدّر ملف Excel");
  }

  /* ============ مشاركة الملخص ============ */

  function summaryText(){
    var items = monthItems();
    var total = items.reduce(function(s, it){ return s + it.amount; }, 0);
    var sums = {};
    items.forEach(function(it){ sums[it.cat] = (sums[it.cat] || 0) + it.amount; });
    var top = Object.keys(sums).sort(function(a, b){ return sums[b] - sums[a]; }).slice(0, 3);

    var lines = [];
    lines.push("مصاريف " + monthLabel(view.month));
    lines.push("الإجمالي: " + fmt(total) + " جنيه — " + items.length + " بند");
    if (top.length) {
      lines.push("أكتر حاجات صرفتها:");
      top.forEach(function(id){ lines.push("• " + catById(id).name + ": " + fmt(sums[id]) + " جنيه"); });
    }
    if (state.budget) {
      var left = state.budget - total;
      lines.push(left >= 0 ? ("فاضل من الميزانية: " + fmt(left) + " من " + fmt(state.budget))
                           : ("عدّيت الميزانية بـ " + fmt(-left)));
    }
    return lines.join("\n");
  }

  function shareSummary(){
    var text = summaryText();
    if (navigator.share) {
      navigator.share({ text: text }).catch(function(){});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function(){ toast("اتنسخ الملخص"); },
        function(){ alert(text); });
      return;
    }
    alert(text);
  }

  /* ============ الأحداث ============ */

  el.prevMonth.addEventListener("click", function(){
    view.month = addMonths(view.month, -1);
    view.cat = null;
    render();
  });

  el.nextMonth.addEventListener("click", function(){
    if (view.month >= todayMonth()) return;
    view.month = addMonths(view.month, 1);
    view.cat = null;
    render();
  });

  el.monthLabel.addEventListener("click", function(){
    if (view.month !== todayMonth()) { view.month = todayMonth(); view.cat = null; render(); }
  });

  el.budgetEdit.addEventListener("click", editBudget);
  el.budgetBox.addEventListener("click", function(ev){
    if (ev.target === el.budgetText || ev.target === el.budgetBox) editBudget();
  });

  el.addBtn.addEventListener("click", function(){ openSheet(null); });
  el.cancelBtn.addEventListener("click", closeSheet);
  el.form.addEventListener("submit", submitForm);
  el.deleteBtn.addEventListener("click", deleteItem);
  el.xlsxBtn.addEventListener("click", exportXlsx);
  el.shareBtn.addEventListener("click", shareSummary);
  el.exportBtn.addEventListener("click", exportBackup);
  el.importBtn.addEventListener("click", function(){ el.fileInput.click(); });
  el.fileInput.addEventListener("change", function(){
    var f = el.fileInput.files && el.fileInput.files[0];
    if (f) importBackup(f);
    el.fileInput.value = "";
  });

  el.noteToggle.addEventListener("click", function(){
    el.fNote.hidden = !el.fNote.hidden;
    el.noteToggle.textContent = el.fNote.hidden ? "＋ ملاحظة" : "－ ملاحظة";
    if (!el.fNote.hidden) el.fNote.focus();
  });

  el.fName.addEventListener("keydown", function(ev){
    if (ev.key === "Enter") { ev.preventDefault(); el.fAmount.focus(); }
  });

  el.searchInput.addEventListener("input", function(){
    var v = el.searchInput.value;
    clearTimeout(el.searchInput._t);
    el.searchInput._t = setTimeout(function(){ view.q = v; renderList(); }, 140);
  });

  el.sortBtn.addEventListener("click", function(){
    view.sort = view.sort === "date" ? "amount" : "date";
    el.sortBtn.textContent = view.sort === "date" ? "الأحدث" : "الأكبر مبلغًا";
    renderList();
  });

  el.list.addEventListener("click", function(ev){
    var li = ev.target.closest("li.item");
    if (!li) return;
    var id = li.dataset.id;
    var item = null;
    state.items.forEach(function(it){ if (it.id === id) item = it; });
    if (item) openSheet(item);
  });

  el.overlay.addEventListener("click", function(ev){
    if (ev.target === el.overlay) closeSheet();
  });

  document.addEventListener("keydown", function(ev){
    if (ev.key === "Escape" && el.overlay.classList.contains("open")) closeSheet();
  });

  /* ============ التشغيل ============ */

  load();
  view.month = todayMonth();
  render();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function(){
      navigator.serviceWorker.register("./sw.js").catch(function(){});
    });
  }
})();
