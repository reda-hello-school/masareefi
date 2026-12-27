const puppeteer = require('/tmp/pp/node_modules/puppeteer-core');
const fs = require('fs');
const { execSync } = require('child_process');

const BASE = process.env.BASE || 'http://127.0.0.1:8811/index.html';
const PROFILE = '/tmp/chrome-v2';
const DL = '/tmp/dl-v2';
const results = [];
function ok(name, pass, info) {
  results.push({ name, pass });
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + (info !== undefined ? ' | ' + info : ''));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function snap(page) {
  return page.evaluate(() => ({
    total: document.getElementById('grandTotal').textContent,
    count: document.getElementById('countLabel').textContent,
    month: document.getElementById('monthLabel').textContent,
    cats: Array.from(document.querySelectorAll('#catRow .cat')).map(b => b.innerText.replace(/\n/g, ' ')),
    rows: document.querySelectorAll('li.item').length,
    budget: document.getElementById('budgetText').textContent,
    barW: document.querySelector('#budgetBar i').style.width,
    empty: document.getElementById('empty').hidden ? '' : document.getElementById('empty').innerText.split('\n')[0]
  }));
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(DL, { recursive: true, force: true });
  fs.mkdirSync(DL, { recursive: true });
  const errors = [];

  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: PROFILE, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  let page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  let promptAnswer = null;
  page.on('dialog', async d => {
    if (d.type() === 'prompt') { await d.accept(promptAnswer === null ? '' : promptAnswer); }
    else await d.accept();
  });
  const bcdp = await browser.target().createCDPSession();
  await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true });

  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await sleep(600);
  let s = await snap(page);
  ok('فتح أول: 4,225 و12 بند', s.total === '4,225' && s.count === '12', JSON.stringify(s));
  ok('الشهر ديسمبر 2026', s.month === 'ديسمبر 2026', s.month);
  ok('شرائح التصنيفات فيها الإجماليات', s.cats.join('|') === 'الكل|أكل وشرب 2,030|أولاد 1,700|مواصلات 45|تاني 450', s.cats.join('|'));

  // إضافة بند بتصنيف
  await page.click('#addBtn'); await sleep(300);
  await page.type('#fName', 'صيدلية');
  await page.type('#fAmount', '150');
  const catBtns = await page.$$('#catPick button');
  await catBtns[4].click(); // صحة
  await page.click('#saveBtn'); await sleep(400);
  s = await snap(page);
  ok('إضافة: 4,375 و13 بند', s.total === '4,375' && s.count === '13', s.total + '/' + s.count);
  ok('تصنيف صحة ظهر في الشرائح', s.cats.some(c => c.indexOf('صحة 150') >= 0), s.cats.join('|'));

  // تعديل + ملاحظة
  await page.evaluate(() => { Array.from(document.querySelectorAll('li.item')).find(l => l.innerText.includes('صيدلية')).click(); });
  await sleep(300);
  await page.click('#noteToggle'); await sleep(200);
  await page.type('#fNote', 'دوا برد');
  await page.evaluate(() => { document.getElementById('fAmount').value = ''; });
  await page.type('#fAmount', '250');
  await page.click('#saveBtn'); await sleep(400);
  s = await snap(page);
  const noteShown = await page.evaluate(() => Array.from(document.querySelectorAll('li.item')).some(l => l.innerText.includes('دوا برد')));
  ok('تعديل: 4,475 والملاحظة ظاهرة', s.total === '4,475' && noteShown, s.total + '/' + noteShown);

  // مسح
  await page.evaluate(() => { Array.from(document.querySelectorAll('li.item')).find(l => l.innerText.includes('صيدلية')).click(); });
  await sleep(300); await page.click('#deleteBtn'); await sleep(500);
  s = await snap(page);
  ok('مسح: رجع 4,225', s.total === '4,225' && s.count === '12', s.total + '/' + s.count);

  // الشهر اللي فات
  await page.click('#prevMonth'); await sleep(400);
  s = await snap(page);
  ok('نوفمبر فاضي وحالته واضحة', s.month === 'نوفمبر 2026' && s.total === '0' && s.empty.indexOf('مفيش بنود') >= 0, JSON.stringify({ m: s.month, t: s.total, e: s.empty }));
  await page.click('#addBtn'); await sleep(300);
  const defDate = await page.$eval('#fDate', e => e.value);
  ok('تاريخ افتراضي في الشهر اللي بتراجعه', defDate.slice(0, 7) === '2026-11', defDate);
  await page.type('#fName', 'بند نوفمبر'); await page.type('#fAmount', '1000');
  await page.click('#saveBtn'); await sleep(500);
  s = await snap(page);
  ok('إضافة في نوفمبر: 1,000', s.total === '1,000' && s.month === 'نوفمبر 2026', s.total);

  // رجوع للشهر الحالي
  await page.evaluate(() => document.getElementById('monthLabel').click()); await sleep(400);
  s = await snap(page);
  ok('رجوع للشهر الحالي: 4,225', s.total === '4,225' && s.month === 'ديسمبر 2026', s.total);

  // ميزانية
  promptAnswer = '5000';
  await page.evaluate(() => document.getElementById('budgetEdit').click()); await sleep(500);
  s = await snap(page);
  ok('الميزانية: شريط 85%', s.barW === '85%' && s.budget.indexOf('فاضل 775') >= 0, s.budget + ' bar=' + s.barW);

  promptAnswer = '3000';
  await page.evaluate(() => document.getElementById('budgetEdit').click()); await sleep(500);
  s = await snap(page);
  ok('تجاوز الميزانية: بيقول عدّيتي', s.budget.indexOf('عدّيتي') >= 0 && s.barW === '100%', s.budget);
  promptAnswer = '5000';
  await page.evaluate(() => document.getElementById('budgetEdit').click()); await sleep(400);

  // بحث
  await page.type('#searchInput', 'لحمة'); await sleep(400);
  s = await snap(page);
  ok('البحث: نتيجة واحدة', s.rows === 1, 'rows=' + s.rows);
  await page.evaluate(() => { const i = document.getElementById('searchInput'); i.value = ''; i.dispatchEvent(new Event('input')); });
  await sleep(400);
  s = await snap(page);
  ok('بعد مسح البحث: 12 بند', s.rows === 12, 'rows=' + s.rows);

  // ترتيب
  await page.click('#sortBtn'); await sleep(300);
  const firstAfterSort = await page.evaluate(() => document.querySelector('li.item .item-amount').innerText);
  ok('الترتيب بالأكبر مبلغًا', firstAfterSort.indexOf('1,350') >= 0, firstAfterSort);
  await page.click('#sortBtn'); await sleep(300);

  // فلترة بتصنيف
  await page.evaluate(() => { Array.from(document.querySelectorAll('#catRow .cat')).find(b => b.innerText.includes('أولاد')).click(); });
  await sleep(400);
  s = await snap(page);
  ok('فلترة أولاد: 3 بنود', s.rows === 3, 'rows=' + s.rows);
  await page.evaluate(() => { Array.from(document.querySelectorAll('#catRow .cat')).find(b => b.innerText.trim() === 'الكل').click(); });
  await sleep(300);

  // تصدير Excel
  await page.click('#xlsxBtn'); await sleep(1500);
  const xlsx = fs.readdirSync(DL).find(f => f.endsWith('.xlsx'));
  let xlsxOk = false, xlsxInfo = 'none';
  if (xlsx) {
    try {
      const out = execSync(`python3 -c "
import zipfile,sys
z=zipfile.ZipFile('${DL}/${xlsx}')
names=z.namelist()
sheet=z.read('xl/worksheets/sheet1.xml').decode('utf-8')
print(len(names), 'SUM(B2:B13)' in sheet, sheet.count('<row'), 'لحمة' in sheet)
"`).toString().trim();
      xlsxInfo = out;
      xlsxOk = out.includes('True') && out.split(' ')[0] === '5';
    } catch (e) { xlsxInfo = 'ERR ' + e.message.slice(0, 80); }
  }
  ok('ملف xlsx سليم (5 أجزاء + معادلة SUM)', xlsxOk, xlsx || xlsxInfo);

  // نسخة احتياطية
  await page.click('#exportBtn'); await sleep(1200);
  const json = fs.readdirSync(DL).find(f => f.endsWith('.json'));
  let jcount = -1;
  if (json) { try { jcount = JSON.parse(fs.readFileSync(DL + '/' + json, 'utf8')).items.length; } catch (e) {} }
  ok('النسخة الاحتياطية: 13 بند', jcount === 13, json + ' ' + jcount);

  // مشاركة الملخص
  const shareText = await page.evaluate(async () => {
    let captured = '';
    navigator.share = async (d) => { captured = d.text; };
    document.getElementById('shareBtn').click();
    await new Promise(r => setTimeout(r, 200));
    return captured;
  });
  ok('ملخص المشاركة فيه الإجمالي والتصنيفات', shareText.indexOf('4,225') >= 0 && shareText.indexOf('أكل وشرب') >= 0, JSON.stringify(shareText.slice(0, 120)));

  // أوفلاين
  const cdp = await page.target().createCDPSession();
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(e => errors.push('offline: ' + e.message));
  await sleep(1200);
  s = await snap(page).catch(() => ({ total: 'ERR' }));
  ok('أوفلاين: بيفتح والبيانات موجودة', s.total === '4,225', s.total);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.reload({ waitUntil: 'networkidle2' }); await sleep(600);

  // ترحيل بيانات قديمة (v1 من غير تصنيفات)
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('reda_expenses_seeded_v1', '1');
    localStorage.setItem('reda_expenses_v1', JSON.stringify({ v: 1, items: [
      { id: 'old1', name: 'لحمة', amount: 500, date: '2026-12-10' },
      { id: 'old2', name: 'تاكسي', amount: 70, date: '2026-12-11' },
      { id: 'old3', name: 'حاجة غريبة', amount: 20, date: '2026-12-12' }
    ] }));
  });
  await page.reload({ waitUntil: 'networkidle2' }); await sleep(700);
  s = await snap(page);
  const cats = await page.evaluate(() => Array.from(document.querySelectorAll('#catRow .cat')).map(b => b.innerText.replace(/\n/g, ' ')));
  ok('بيانات قديمة: اتقرأت واتصنفت', s.total === '590' && s.count === '3' && cats.join('|').indexOf('أكل وشرب 500') >= 0 && cats.join('|').indexOf('مواصلات 70') >= 0, s.total + ' :: ' + cats.join('|'));

  await page.screenshot({ path: '/downloads/v2-390.png' });
  await browser.close();

  const b2 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: PROFILE, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const p2 = await b2.newPage();
  await p2.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await p2.goto(BASE, { waitUntil: 'networkidle2' }); await sleep(700);
  const s2 = await snap(p2);
  ok('بعد إعادة تشغيل المتصفح: البيانات موجودة', s2.total === '590' && s2.count === '3', s2.total + '/' + s2.count);
  await b2.close();

  console.log('\nأخطاء: ' + (errors.length ? errors.join(' || ') : 'مفيش'));
  const failed = results.filter(r => !r.pass);
  console.log('النتيجة: ' + (results.length - failed.length) + '/' + results.length);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
