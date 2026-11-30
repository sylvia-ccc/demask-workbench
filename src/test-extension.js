// 浏览器扩展端到端测试：在真实 Chromium 里加载 build/extension，测弹窗脱敏/还原、就地脱敏（textarea 与富文本）、选中还原窗口。
// 需要本机有 Playwright：NODE_PATH=<含 playwright 的 node_modules> node test-extension.js
// 说明：测试副本额外加了 <all_urls> 权限，用来在没有真人按键的情况下模拟 activeTab；发布包不含这个权限。
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };

(async () => {
  const src = path.join(__dirname, '..', 'build', 'extension');
  const ext = fs.mkdtempSync(path.join(os.tmpdir(), 'demask-ext-'));
  for (const n of fs.readdirSync(src)) fs.copyFileSync(path.join(src, n), path.join(ext, n));
  const man = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  ok(!man.host_permissions && !man.content_scripts, '发布包不应申请网站常驻权限');
  ok(/connect-src 'none'/.test(man.content_security_policy.extension_pages), '扩展页面应禁止联网');
  man.host_permissions = ['<all_urls>'];
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(man));

  const page = '<!doctype html><meta charset=utf-8><textarea id=t></textarea><div id=r contenteditable=true style="min-height:40px"></div><div id=pm contenteditable=true style="min-height:40px"></div><script>document.getElementById("pm").addEventListener("paste",e=>e.preventDefault())</script><p id=ans>【企业A】预计营收增长，【人物A】负责。</p>';
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(page); }).listen(0);
  const url = 'http://127.0.0.1:' + srv.address().port + '/';

  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'demask-prof-')), {
    channel: 'chromium', headless: true, args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];

  // 1) 弹窗：脱敏 → 还原
  const pop = await ctx.newPage();
  await pop.goto('chrome-extension://' + id + '/popup.html');
  const SRC = '深圳市鹏城智造科技有限公司 2024 年营收 128.6 亿元，联系人周慕言先生 13812345678。';
  await pop.fill('#src', SRC);
  await pop.click('#doMask');
  await pop.waitForFunction(() => document.querySelector('#out').value.length > 0);
  const masked = await pop.inputValue('#out');
  ok(!/鹏城|周慕言|13812345678|128\.6/.test(masked), '弹窗脱敏不干净：' + masked);
  await pop.click('.tab[data-t=restore]');
  await pop.fill('#ai', masked);
  await pop.click('#doRestore');
  await pop.waitForFunction(() => document.querySelector('#back').value.length > 0);
  ok((await pop.inputValue('#back')) === SRC, '弹窗还原不一致：' + (await pop.inputValue('#back')));

  // 2) 名单 + 模板
  await pop.click('.tab[data-t=set]');
  await pop.fill('#names', '安特尔\n人:冯晓光');
  await pop.click('#addNames');
  await pop.waitForFunction(() => /已加入/.test(document.querySelector('#namesInfo').textContent));
  await pop.selectOption('#preset', 'bank');
  await pop.click('#applyPreset');
  await pop.waitForFunction(() => /已套用/.test(document.querySelector('#presetInfo').textContent));
  const r2 = await sw.evaluate(async () => (await doMask('安特尔的冯晓光，客户号 C20240001')).masked);
  ok(!/安特尔|冯晓光|C20240001/.test(r2), '名单或模板没生效：' + r2);

  // 3) 就地脱敏：textarea 与富文本
  const web = await ctx.newPage();
  await web.goto(url);
  await web.bringToFront();
  await web.fill('#t', '华润万家的周慕言，手机 13812345678');
  await web.focus('#t');
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await maskActiveInput(tab); });
  const tv = await web.inputValue('#t');
  ok(!/周慕言|13812345678/.test(tv) && /【/.test(tv), '输入框就地脱敏失败：' + tv);
  await web.click('#r');
  await web.keyboard.type('客户周慕言 13900001111');
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await maskActiveInput(tab); });
  const rv = await web.innerText('#r');
  ok(!/周慕言|13900001111/.test(rv) && /【/.test(rv), '富文本就地脱敏失败：' + rv);

  // 3b) 编辑器拦截粘贴但不插入：要退回插入文字，并且回读校验
  await web.click('#pm');
  await web.keyboard.type('联系人周慕言，手机 13700002222');
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await maskActiveInput(tab); });
  const pv = await web.innerText('#pm');
  ok(!/13700002222/.test(pv) && /【/.test(pv), '拦截粘贴的编辑器没处理好：' + pv);

  // 4) 选中还原：结果只在扩展窗口里，网页 DOM 里没有真实内容
  await web.evaluate(t => { document.querySelector('#ans').textContent = t; const s = getSelection(); const r = document.createRange(); r.selectNodeContents(document.querySelector('#ans')); s.removeAllRanges(); s.addRange(r); }, masked);
  const waitWin = ctx.waitForEvent('page');
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await restoreSelection(tab); });
  const res = await waitWin;
  await res.waitForLoadState();
  await res.waitForFunction(() => document.querySelector('#txt').value.length > 0);
  ok((await res.inputValue('#txt')) === SRC, '选中还原窗口内容不对：' + (await res.inputValue('#txt')));
  ok(!/鹏城|周慕言/.test(await web.content()), '真实内容被写进了 AI 网页');
  ok(Object.keys(await sw.evaluate(async () => chrome.storage.session.get(null))).length === 0, '还原结果读完后应从会话存储删除');

  // 4b) 团队规则包：在标签页里导入加密规则包，策略锁定开关、禁止导出还原对照
  const E = require('./engine.js');
  const admin = E.createEngine(); admin.addWord('ORG', '龙腾精工');
  const packPath = path.join(ext, '..', 'demask-pack-' + Date.now() + '.json');
  fs.writeFileSync(packPath, await E.buildRulePack(admin, { policy: { name: '投行部', require: ['mask_public'], noVaultExport: true } }, 'pw'));
  const tabp = await ctx.newPage();
  await tabp.goto('chrome-extension://' + id + '/popup.html#tab');
  tabp.on('dialog', dlg => dlg.accept('pw'));
  await tabp.setInputFiles('#packFile', packPath);
  await tabp.waitForFunction(() => /已导入/.test(document.querySelector('#packInfo').textContent), null, { timeout: 10000 });
  ok(await tabp.isDisabled('[data-k=mask_public]') && await tabp.isChecked('[data-k=mask_public]'), '策略没有锁定开关');
  ok(/投行部/.test(await tabp.innerText('#policy')), '没有显示团队策略');
  const pm = await sw.evaluate(async () => (await doMask('龙腾精工的毕业于北京大学')).masked);
  ok(!/龙腾精工|北京大学/.test(pm), '规则包名单或策略没生效：' + pm);
  const ex = await sw.evaluate(async () => { try { (await getEng()).exportVault(); return 'ok'; } catch (e) { return e.message; } });
  ok(/不允许导出/.test(ex), '策略没禁止导出还原对照');

  // 5) 重启后台后还原对照还在
  const persisted = await sw.evaluate(async () => { await flushNow(); const r = await chrome.storage.local.get('demask.store'); return Object.keys(r['demask.store'] || {}).length; });
  ok(persisted > 0, '还原对照没有存下来');

  await ctx.close(); srv.close();
  console.log(`\n扩展测试 通过 ${pass} / ${pass + fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
