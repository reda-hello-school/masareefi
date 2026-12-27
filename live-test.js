const puppeteer = require('/tmp/pp/node_modules/puppeteer-core');
const fs = require('fs');

const BASE = process.env.BASE || 'https://reda-hello-school.github.io/masareefi/';
const PROFILE = '/tmp/chrome-profile-live';
const DL = '/tmp/dl';

const results = [];
function ok(name, pass, info) {
  results.push({ name, pass });
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + (info !== undefined ? ' | ' + info : ''));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function totals(page) {
  return page.evaluate(() => ({
    grand: document.getElementById('grandTotal').textContent,
    month: document.getElementById('monthTotal').textContent,
    count: document.getElementById('countLabel').textContent,
    rows: document.querySelectorAll('li.item').length,
    stored: (() => { try { const d = JSON.parse(localStorage.getItem('reda_expenses_v1') || 'null'); return d && d.items ? d.items.length : -1; } catch (e) { return -2; } })()
  }));
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(DL, { recursive: true, force: true });
  fs.mkdirSync(DL, { recursive: true });
  const errors = [];

  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: PROFILE,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  let page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', async d => { await d.accept(); });
  const cdp = await page.target().createCDPSession();
  const bcdp = await browser.target().createCDPSession();
  await bcdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL, eventsEnabled: true });

  await page.goto(BASE, { waitUntil: 'networkidle2' });
  await sleep(1200);

  let t = await totals(page);
  ok('اللايف: الإجمالي 4,225 و12 بند', t.grand === '4,225' && t.count === '12', JSON.stringify(t));

  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'no-sw';
    const reg = await navigator.serviceWorker.getRegistration();
    return reg ? (reg.active ? 'active' : 'registered') : 'none';
  });
  ok('service worker مسجل', swReady === 'active' || swReady === 'registered', swReady);

  // إضافة
  await page.click('#addBtn'); await sleep(300);
  await page.type('#fName', 'فاكهة');
  await page.type('#fAmount', '125');
  await page.click('#saveBtn'); await sleep(400);
  t = await totals(page);
  ok('إضافة: 4,350 / 13', t.grand === '4,350' && t.count === '13', t.grand + '/' + t.count);

  // تعديل
  await page.evaluate(() => { Array.from(document.querySelectorAll('li.item')).find(l => l.innerText.includes('فاكهة')).click(); });
  await sleep(300);
  await page.evaluate(() => { document.getElementById('fAmount').value = ''; });
  await page.type('#fAmount', '200');
  await page.click('#saveBtn'); await sleep(400);
  t = await totals(page);
  ok('تعديل: 4,425', t.grand === '4,425', t.grand);

  // مسح
  await page.evaluate(() => { Array.from(document.querySelectorAll('li.item')).find(l => l.innerText.includes('فاكهة')).click(); });
  await sleep(300);
  await page.click('#deleteBtn'); await sleep(500);
  t = await totals(page);
  ok('مسح: 4,225 / 12', t.grand === '4,225' && t.count === '12', t.grand + '/' + t.count);

  // تصدير CSV
  await page.click('#csvBtn'); await sleep(1200);
  const csvFile = fs.readdirSync(DL).find(f => f.endsWith('.csv'));
  let csvHead = '';
  if (csvFile) csvHead = fs.readFileSync(DL + '/' + csvFile, 'utf8').split('\r\n').slice(0, 3).join(' ~ ');
  ok('CSV اتنزل وبيفتح بالعربي', !!csvFile && csvHead.includes('لحمة'), (csvFile || 'none') + ' :: ' + csvHead.slice(0, 80));

  // نسخة احتياطية
  await page.click('#exportBtn'); await sleep(1200);
  const jsonFile = fs.readdirSync(DL).find(f => f.endsWith('.json'));
  let jsonCount = -1;
  if (jsonFile) { try { jsonCount = JSON.parse(fs.readFileSync(DL + '/' + jsonFile, 'utf8')).items.length; } catch (e) {} }
  ok('النسخة الاحتياطية اتنزلت فيها 12 بند', jsonCount === 12, jsonFile + ' items=' + jsonCount);

  // صورة الشاشة الرئيسية 390
  await page.screenshot({ path: '/downloads/masareefi-live-390.png' });
  await page.screenshot({ path: '/downloads/masareefi-live-full.png', fullPage: true });
  const dims = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  ok('الشاشة 390 عرض', dims.w === 390, JSON.stringify(dims));

  // صورة نافذة الإضافة
  await page.click('#addBtn'); await sleep(400);
  await page.type('#fName', 'لحمة');
  await page.type('#fAmount', '800');
  await page.screenshot({ path: '/downloads/masareefi-sheet-390.png' });
  await page.click('#cancelBtn'); await sleep(300);

  // أوفلاين
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(e => errors.push('offline: ' + e.message));
  await sleep(1500);
  const off = await totals(page).catch(() => ({ grand: 'ERR' }));
  ok('أوفلاين على اللايف: بيفتح والبيانات موجودة', off.grand === '4,225', JSON.stringify(off));
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await page.reload({ waitUntil: 'networkidle2' }); await sleep(800);

  await browser.close();

  // فتح متصفح جديد بنفس البروفايل
  const b2 = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: PROFILE, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const p2 = await b2.newPage();
  await p2.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await p2.goto(BASE, { waitUntil: 'networkidle2' }); await sleep(900);
  const t2 = await totals(p2);
  ok('بعد إغلاق المتصفح وفتحه: البيانات موجودة', t2.grand === '4,225' && t2.count === '12', t2.grand + '/' + t2.count);
  await b2.close();

  console.log('\nأخطاء الصفحة: ' + (errors.length ? errors.join(' || ') : 'مفيش'));
  const failed = results.filter(r => !r.pass);
  console.log('النتيجة: ' + (results.length - failed.length) + '/' + results.length);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
