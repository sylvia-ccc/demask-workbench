// 生成扩展商店截图（1280×800）：弹窗脱敏、网页就地脱敏前后、还原结果窗口
// 用法：NODE_PATH=<含 playwright 的 node_modules> node make-store-shots.js   （需先 python3 build.py）
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { chromium } = require('playwright');

(async () => {
  const out = path.join(__dirname, '..', 'assets', 'store');
  fs.mkdirSync(out, { recursive: true });
  const src = path.join(__dirname, '..', 'build', 'extension');
  const ext = fs.mkdtempSync(path.join(os.tmpdir(), 'demask-shot-'));
  for (const n of fs.readdirSync(src)) fs.copyFileSync(path.join(src, n), path.join(ext, n));
  const man = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
  man.host_permissions = ['<all_urls>'];   // 仅截图用，模拟用户按快捷键的临时授权
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(man));

  const SAMPLE = '请帮我分析：深圳市鹏城智造科技有限公司 2024 年营收 128.6 亿元，毛利率 31.2%，同比增长 18.4%。项目负责人周慕言（13812345678）建议下季度追加投资 2.5 亿元，交易对手为华东精密机械有限公司。';
  const page = `<!doctype html><meta charset=utf-8><title>AI 助手</title>
<style>body{margin:0;font:15px/1.7 -apple-system,"PingFang SC",sans-serif;background:#f7f7f8;color:#202123}
.top{height:52px;border-bottom:1px solid #e5e5e5;background:#fff;display:flex;align-items:center;padding:0 24px;font-weight:600}
.wrap{max-width:860px;margin:40px auto;padding:0 20px}.msg{background:#fff;border:1px solid #e5e5e5;border-radius:12px;padding:16px 20px;margin-bottom:16px}
.who{font-size:12px;color:#8e8ea0;margin-bottom:4px}textarea{width:100%;height:130px;border:1px solid #d9d9e3;border-radius:12px;padding:14px;font:inherit;box-sizing:border-box;background:#fff}
.hint{position:fixed;right:24px;top:70px;background:#1f4091;color:#fff;padding:8px 14px;border-radius:8px;font-size:13px}</style>
<div class=top>AI 助手</div><div class=wrap>
<div class=msg id=ans style="display:none"><div class=who>AI</div><span id=ansT></span></div>
<textarea id=t></textarea></div><div class=hint id=hint>按 Alt+Shift+M：就地脱敏</div>`;
  const srv = http.createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(page); }).listen(0);
  const url = 'http://127.0.0.1:' + srv.address().port + '/';

  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'demask-prof-')), {
    channel: 'chromium', headless: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext]
  });
  let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];

  // 1) 弹窗：放在一块浅色背景中间
  const pop = await ctx.newPage();
  await pop.setViewportSize({ width: 1280, height: 800 });
  await pop.goto('chrome-extension://' + id + '/popup.html');
  await pop.fill('#src', SAMPLE);
  await pop.click('#doMask');
  await pop.waitForFunction(() => document.querySelector('#out').value.length > 0);
  await pop.addStyleTag({ content: 'html{background:linear-gradient(135deg,#eef3ff,#f9fbff)} body.popup{margin:60px auto;box-shadow:0 12px 40px rgba(31,64,145,.18);border-radius:12px;background:#fff} body.popup::before{content:"粘贴材料 → 一键脱敏 → 插入 AI 输入框";position:fixed;left:0;right:0;top:18px;text-align:center;font:600 20px -apple-system,"PingFang SC",sans-serif;color:#1f4091}' });
  await pop.screenshot({ path: path.join(out, '1-popup-mask.png') });

  // 2) 网页就地脱敏：前 / 后
  const web = await ctx.newPage();
  await web.setViewportSize({ width: 1280, height: 800 });
  await web.goto(url);
  await web.bringToFront();
  await web.fill('#t', SAMPLE);
  await web.focus('#t');
  await web.screenshot({ path: path.join(out, '2-inplace-before.png') });
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await maskActiveInput(tab); });
  await web.waitForFunction(() => /【/.test(document.querySelector('#t').value));
  await web.evaluate(() => { document.getElementById('hint').textContent = '已脱敏：客户名、人名、电话换成代号，金额等比缩放'; });
  await web.waitForTimeout(300);
  await web.screenshot({ path: path.join(out, '3-inplace-after.png') });

  // 3) AI 回答 → 选中还原 → 扩展窗口
  const masked = await web.inputValue('#t');
  const tok = (masked.match(/【企业[A-Z]】/) || ['【企业A】'])[0], ptok = (masked.match(/【人物[A-Z]】/) || ['【人物A】'])[0];
  const nums = masked.match(/[\d.]+(?= 亿元)/g) || ['79.5'];
  const ai = tok + ' 营收 ' + nums[0] + ' 亿元、毛利率 31.2%，盈利能力稳健。建议 ' + ptok + ' 关注应收账款周转，追加投资后预计年营收可达 ' + (Number(nums[0]) * 1.25).toFixed(1) + ' 亿元。';
  await web.evaluate(t => { const a = document.getElementById('ans'); a.style.display = 'block'; document.getElementById('ansT').textContent = t; const s = getSelection(); const r = document.createRange(); r.selectNodeContents(document.getElementById('ansT')); s.removeAllRanges(); s.addRange(r); document.getElementById('hint').textContent = '选中回答，按 Alt+Shift+R：还原'; }, ai);
  const waitWin = ctx.waitForEvent('page');
  await sw.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await restoreSelection(tab); });
  const res = await waitWin;
  await res.setViewportSize({ width: 1280, height: 800 });
  await res.waitForFunction(() => document.querySelector('#txt').value.length > 0);
  await res.addStyleTag({ content: 'body.result{background:#fff} body.result textarea{height:420px;font-size:16px}' });
  await res.screenshot({ path: path.join(out, '4-restore-window.png') });

  await ctx.close(); srv.close();
  console.log('已生成：' + fs.readdirSync(out).join('、'));
})().catch(e => { console.error(e); process.exit(1); });
