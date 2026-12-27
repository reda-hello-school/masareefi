(function(){
  "use strict";

  var KEY = "reda_expenses_v1";
  var BACKUP_KEY = "reda_expenses_v1_backup";
  var SEED_FLAG = "reda_expenses_seeded_v1";

  var AR_MONTHS = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];

  var CATS = [
    { id:"food",      name:"أكل وشرب", color:"#e07a3f" },
    { id:"home",      name:"بيت",      color:"#4a7bd1" },
    { id:"kids",      name:"أولاد",    color:"#9b59b6" },
    { id:"transport", name:"مواصلات",  color:"#0f9d8f" },
    { id:"health",    name:"صحة",      color:"#d1453b" },
    { id:"other",     name:"تاني",     color:"#7a847e" }
  ];

  var SEED = [
    ["لحمة", 800, "2026-12-27", "food"],
    ["جبن وحلاوة", 300, "2026-12-27", "food"],
    ["فينو", 100, "2026-12-27", "food"],
    ["عيش وفطار وسمنة", 200, "2026-12-27", "food"],
    ["بيض وجبنة رومي", 200, "2026-12-27", "food"],
    ["خضار", 30, "2026-12-27", "food"],
    ["تذاكر", 50, "2026-12-27", "kids"],
    ["مواصلات", 45, "2026-12-27", "transport"],
    ["بدون بند", 450, "2026-12-27", "other"],
    ["سمك وملزمة", 400, "2026-12-27", "food"],
    ["حضانة", 1350, "2026-12-27", "kids"],
    ["يونيفورم", 300, "2026-12-27", "kids"]
  ];

  var KEYWORDS = [
    ["food", ["لحم","جبن","حلاو","فينو","عيش","فطار","فطور","سمن","بيض","رومي","خضار","سمك","فاكه","اكل","أكل","مطعم","قهو","شاي","سكر","زيت","رز","مكرون","دجاج","فراخ","لبن","حليب","عصير","بقال","سوبر","جبنة","توابل","بطاطس"]],
    ["kids", ["حضان","يونيفورم","مدرس","تذاكر","كتب","كشكول","ادوات مدرس","شنطة","هدوم","لعبة","دوا للعيال"]],
    ["transport", ["مواصلات","تاكسي","اوبر","أوبر","بنزين","مترو","اتوبيس","أتوبيس","مواصلة","سرفيس","توك توك"]],
    ["home", ["كهربا","غاز","ايجار","إيجار","فاتورة","نت","انترنت","إنترنت","سباك","صيان","اثاث","أثاث","منظف","صابون","مسحوق","لمبة","مطبخ"]],
    ["health", ["دكتور","دوا","دواء","صيدلي","تحاليل","مستشف","علاج","كشف","اسنان","أسنان"]]
  ];

  var state = { items: [], budget: null };
  var view = { month: "", q: "", cat: null, sort: "date" };
  var editingId = null;

  var el = {};
  ["grandTotal","monthLabel","monthSub","countLabel","todayPill","todayTotal","budgetBox","budgetText",
   "budgetEdit","budgetBar","catRow","searchInput","sortBtn","listTitle","listHint","list","empty",
   "addBtn","overlay","sheetTitle","form","fName","fAmount","fDate","catPick","noteToggle","fNote",
   "errBox","saveBtn","cancelBtn","deleteBtn","xlsxBtn","shareBtn","exportBtn","importBtn","fileInput",
   "toast","prevMonth","nextMonth"].forEach(function(id){ el[id] = document.getElementById(id); });

  /* ============ تواريخ ============ */

  function pad(n){ return String(n).padStart(2, "0"); }

  function todayISO(){
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function todayMonth(){ return todayISO().slice(0, 7); }

  function addMonths(ym, delta){
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) - 1 + delta;
    y += Math.floor(m / 12);
    m = ((m % 12) + 12) % 12;
    return y + "-" + pad(m + 1);
  }

  function monthLabel(ym){
    var y = ym.slice(0, 4), m = Number(ym.slice(5, 7));
    return AR_MONTHS[m - 1] + " " + y;
  }

  function fmtDate(iso){
    if (!iso) return "";
    var p = iso.split("-");
    if (p.length !== 3) return iso;
    var d = Number(p[2]), m = Number(p[1]);
    if (!d || !m || m < 1 || m > 12) return iso;
    return d + " " + AR_MONTHS[m - 1];
  }

  /* ============ أرقام ============ */

  function normalizeDigits(s){
    var ar = "٠١٢٣٤٥٦٧٨٩", fa = "۰۱۲۳۴۵۶۷۸۹";
    return String(s).replace(/[٠-٩۰-۹]/g, function(ch){
      var i = ar.indexOf(ch);
      if (i < 0) i = fa.indexOf(ch);
      return i >= 0 ? String(i) : ch;
    });
  }

  function parseAmount(raw){
    var s = normalizeDigits(raw).replace(/[,\u066C\s]/g, "").replace(/[^\d.]/g, "");
    if (!s) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function fmt(n){
    var rounded = Math.round(n * 100) / 100;
    var parts = String(rounded).split(".");
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return parts.length > 1 ? intPart + "." + parts[1] : intPart;
  }

  function uid(){ return "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function toast(msg){
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function(){ el.toast.classList.remove("show"); }, 2200);
  }

  function catById(id){
    for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i];
    return CATS[CATS.length - 1];
  }

  function guessCat(name){
    var n = String(name || "");
    for (var i = 0; i < KEYWORDS.length; i++) {
      var list = KEYWORDS[i][1];
      for (var j = 0; j < list.length; j++) {
        if (n.indexOf(list[j]) >= 0) return KEYWORDS[i][0];
      }
    }
    return "other";
  }

  /* ============ تخزين ============ */

  function readStore(key){
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.items)) return null;
      return data;
    } catch (e) { return null; }
  }

  function normalizeItems(list){
    return list.filter(function(it){
      return it && typeof it.name === "string" && isFinite(Number(it.amount));
    }).map(function(it){
      return {
        id: it.id || uid(),
        name: it.name,
        amount: Number(it.amount),
        date: it.date || todayISO(),
        cat: it.cat && catById(it.cat).id === it.cat ? it.cat : guessCat(it.name),
        note: typeof it.note === "string" ? it.note : ""
      };
    });
  }

  function load(){
    var data = readStore(KEY) || readStore(BACKUP_KEY);
    if (data) {
      state.items = normalizeItems(data.items);
      state.budget = (typeof data.budget === "number" && data.budget > 0) ? data.budget : null;
      return;
    }
    var seeded = false;
    try { seeded = localStorage.getItem(SEED_FLAG) === "1"; } catch (e) {}
    if (!seeded) {
      state.items = SEED.map(function(r){
        return { id: uid(), name: r[0], amount: r[1], date: r[2], cat: r[3], note: "" };
      });
      try { localStorage.setItem(SEED_FLAG, "1"); } catch (e) {}
      save();
    } else {
      state.items = [];
    }
  }

  function save(){
    var payload = JSON.stringify({
      v: 2,
      savedAt: new Date().toISOString(),
      budget: state.budget,
      items: state.items
    });
    try { localStorage.setItem(KEY, payload); } catch (e) {}
    try { localStorage.setItem(BACKUP_KEY, payload); } catch (e) {}
  }

  /* ============ العرض ============ */

  function monthItems(){
    return state.items.filter(function(it){ return (it.date || "").slice(0, 7) === view.month; });
  }

  function visibleItems(){
    var q = view.q.trim();
    var list = monthItems().filter(function(it){
      if (view.cat && it.cat !== view.cat) return false;
      if (q && (it.name + " " + (it.note || "")).indexOf(q) < 0) return false;
      return true;
    });
    list.sort(function(a, b){
      if (view.sort === "amount") return b.amount - a.amount;
      if (a.date === b.date) return 0;
      return a.date < b.date ? 1 : -1;
    });
    return list;
  }

  function renderHeader(){
    var items = monthItems();
    var total = items.reduce(function(s, it){ return s + it.amount; }, 0);
    var isCurrent = view.month === todayMonth();

    el.monthLabel.textContent = monthLabel(view.month);
    el.monthSub.textContent = isCurrent ? "الشهر الحالي" : "اضغطي على الشهر ترجعي للشهر الحالي";
    el.monthSub.style.cursor = isCurrent ? "default" : "pointer";
    el.nextMonth.disabled = view.month >= todayMonth();

    el.grandTotal.textContent = fmt(total);
    el.countLabel.textContent = String(items.length);

    var todayTotal = 0, todayCount = 0;
    if (isCurrent) {
      var t = todayISO();
      state.items.forEach(function(it){
        if (it.date === t) { todayTotal += it.amount; todayCount++; }
      });
    }
    el.todayPill.hidden = !(isCurrent && todayCount > 0);
    el.todayTotal.textContent = fmt(todayTotal);

    renderBudget(total);
  }

  function renderBudget(total){
    if (!state.budget) {
      el.budgetText.textContent = "مفيش ميزانية محددة للشهر";
      el.budgetEdit.textContent = "حدديها";
      el.budgetBar.style.display = "none";
      return;
    }
    var left = state.budget - total;
    el.budgetBar.style.display = "block";
    el.budgetEdit.textContent = "تعديل";
    if (left >= 0) {
      el.budgetText.textContent = "صرفتي " + fmt(total) + " من " + fmt(state.budget) + " — فاضل " + fmt(left);
    } else {
      el.budgetText.textContent = "عدّيتي الميزانية بـ " + fmt(-left) + " من " + fmt(state.budget);
    }
    var pct = Math.min(100, Math.round(total / state.budget * 100));
    el.budgetBar.querySelector("i").style.width = pct + "%";
    el.budgetBar.classList.toggle("over", left < 0);
  }

  function renderCats(){
    var items = monthItems();
    var sums = {};
    items.forEach(function(it){ sums[it.cat] = (sums[it.cat] || 0) + it.amount; });

    el.catRow.innerHTML = "";
    if (!items.length) return;

    var allBtn = document.createElement("button");
    allBtn.className = "cat" + (view.cat ? "" : " active");
    allBtn.textContent = "الكل";
    allBtn.addEventListener("click", function(){ view.cat = null; render(); });
    el.catRow.appendChild(allBtn);

    CATS.forEach(function(c){
      if (!sums[c.id]) return;
      var b = document.createElement("button");
      b.className = "cat" + (view.cat === c.id ? " active" : "");
      var dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = c.color;
      b.appendChild(dot);
      b.appendChild(document.createTextNode(c.name));
      var amt = document.createElement("b");
      amt.textContent = fmt(sums[c.id]);
      b.appendChild(amt);
      b.addEventListener("click", function(){
        view.cat = (view.cat === c.id) ? null : c.id;
        render();
      });
      el.catRow.appendChild(b);
    });
  }

  function renderList(){
    var items = visibleItems();
    el.list.innerHTML = "";

    items.forEach(function(it){
      var c = catById(it.cat);
      var li = document.createElement("li");
      li.className = "item";
      li.dataset.id = it.id;

      var main = document.createElement("div");
      main.className = "item-main";

      var top = document.createElement("div");
      top.className = "item-top";
      var dot = document.createElement("span");
      dot.className = "item-dot";
      dot.style.background = c.color;
      var name = document.createElement("div");
      name.className = "item-name";
      name.textContent = it.name;
      top.appendChild(dot);
      top.appendChild(name);

      var date = document.createElement("div");
      date.className = "item-date";
      date.textContent = fmtDate(it.date) + " · " + c.name;

      main.appendChild(top);
      main.appendChild(date);

      if (it.note) {
        var note = document.createElement("div");
        note.className = "item-note";
        note.textContent = it.note;
        main.appendChild(note);
      }

      var amount = document.createElement("div");
      amount.className = "item-amount";
      amount.textContent = fmt(it.amount);
      var cur = document.createElement("span");
      cur.className = "cur";
      cur.textContent = "جنيه";
      amount.appendChild(cur);

      li.appendChild(main);
      li.appendChild(amount);
      el.list.appendChild(li);
    });

    var total = monthItems().length;
    el.listTitle.textContent = view.cat ? catById(view.cat).name : ("بنود " + monthLabel(view.month));
    el.listHint.textContent = view.q ? (items.length + " نتيجة") : "دوسي على أي بند تعدليه";

    if (!total) {
      el.empty.hidden = false;
      el.empty.innerHTML = "<b>مفيش بنود في الشهر ده</b>ابدأي تسجلي أول مصروف للشهر ده.";
      var b = document.createElement("button");
      b.textContent = "ضيفي بند";
      b.addEventListener("click", function(){ openSheet(null); });
      el.empty.appendChild(b);
    } else if (!items.length) {
      el.empty.hidden = false;
      el.empty.innerHTML = "<b>مفيش نتايج</b>مفيش بنود مطابقة للبحث أو التصنيف ده.";
      var b2 = document.createElement("button");
      b2.textContent = "امسحي الفلتر";
      b2.addEventListener("click", function(){
        view.q = ""; view.cat = null; el.searchInput.value = ""; render();
      });
      el.empty.appendChild(b2);
    } else {
      el.empty.hidden = true;
    }
  }

  function render(){
    renderHeader();
    renderCats();
    renderList();
  }
