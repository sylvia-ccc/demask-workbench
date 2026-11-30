#!/usr/bin/env node
/* 脱敏工作台 · 命令行批量处理（给团队、内网服务器、定时任务用）
   和网页版用同一个引擎、同一份还原对照；全部在本机完成，不联网。

   用法：
     node cli.js mask <文件或文件夹...> -o <输出文件夹> [--vault 项目.vault.json] [--names 名单.txt]
                    [--public] [--date-shift] [--money keep|scale|bucket|hash] [--preset bank|securities|insurance|enterprise] [--pack 规则包.demask.json [--pack-pass 口令]]
     node cli.js restore <文件或文件夹...> -o <输出文件夹> --vault 项目.vault.json
     node cli.js scan <文件或文件夹...>        只检查，不输出文件：列出会被替换的内容

   支持：.txt .md .csv .tsv .json .log（输出同格式）、.pdf（输出 .txt）、.docx .xlsx .pptx（输出同格式，含批注/属性/修订清理）
   还原：.txt .md .csv .tsv .json .log 文本（AI 返回的结果）
   --vault   还原对照文件；不存在会新建。同一个项目的文件请用同一个 vault，代号才会一致
   --names   客户/标的/交易对手名单，每行一个；"人:张三" 表示人名，其余按机构
   --pack    管理员下发的规则包（名单、规则、团队策略）；带团队策略时，必选的识别类型和金额处理方式不能被参数关掉
   输出文件夹里会生成 脱敏记录.csv（不含原文，只有数量和校验码）
*/
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const E = require('./engine.js');

const TEXT_EXT = /\.(txt|md|csv|tsv|json|log)$/i;
const OFFICE_EXT = /\.(docx|xlsx|pptx|docm|xlsm|pptm)$/i;
const PDF_EXT = /\.pdf$/i;

function parseArgs(argv) {
  const a = { cmd: argv[0], inputs: [], out: null, vault: null, names: null, public: false, dateShift: false, money: null };
  for (let i = 1; i < argv.length; i++) {
    const x = argv[i];
    if (x === '-o' || x === '--out') a.out = argv[++i];
    else if (x === '--vault') a.vault = argv[++i];
    else if (x === '--names') a.names = argv[++i];
    else if (x === '--public') a.public = true;
    else if (x === '--date-shift') a.dateShift = true;
    else if (x === '--money') a.money = argv[++i];
    else if (x === '--preset') a.preset = argv[++i];
    else if (x === '--pack') a.pack = argv[++i];
    else if (x === '--pack-pass') a.packPass = argv[++i];
    else if (x === '-h' || x === '--help') a.cmd = 'help';
    else a.inputs.push(x);
  }
  return a;
}

function listFiles(inputs) {
  const out = [];
  const walk = p => {
    const st = fs.statSync(p);
    if (st.isDirectory()) { for (const n of fs.readdirSync(p).sort()) if (!n.startsWith('.')) walk(path.join(p, n)); }
    else out.push(p);
  };
  for (const p of inputs) walk(p);
  return out;
}

// 文件型存储：把引擎的项目和还原对照存进一个 json 文件
function fileStore(file) {
  let cache = {};
  if (file && fs.existsSync(file)) {
    try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error('还原对照文件读不出来：' + file); }
  }
  return {
    getItem: k => (k in cache ? cache[k] : null),
    setItem: (k, v) => { cache[k] = String(v); if (file) { fs.writeFileSync(file + '.tmp', JSON.stringify(cache)); fs.renameSync(file + '.tmp', file); } },
    removeItem: k => { delete cache[k]; }
  };
}

const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const ab = buf => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
const csvCell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

function safeName(eng, opts, base) {
  // 先用整个项目已知的原文逐个替换（文件名里的简称单看认不出来），再跑一遍识别
  let t = base;
  const known = eng.listVault().filter(v => v.orig && v.orig.length >= 2 && v.type !== 'MONEY' && v.type !== 'PCT').sort((x, y) => y.orig.length - x.orig.length);
  for (const v of known) if (t.indexOf(v.orig) >= 0) t = t.split(v.orig).join(v.token);
  return eng.mask(t, opts).masked.replace(/[\\/:*?"<>|【】]/g, '_').replace(/_+/g, '_').slice(0, 120) || '文件';
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (!a.cmd || a.cmd === 'help' || !['mask', 'restore', 'scan'].includes(a.cmd)) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*/, '').trim());
    process.exit(a.cmd === 'help' ? 0 : 1);
  }
  if (!a.inputs.length) { console.error('请给出要处理的文件或文件夹'); process.exit(1); }
  if (a.cmd !== 'scan' && !a.out) { console.error('请用 -o 指定输出文件夹'); process.exit(1); }
  if (a.cmd === 'restore' && !a.vault) { console.error('还原需要 --vault（脱敏时用的还原对照文件）'); process.exit(1); }
  if (a.cmd === 'restore' && !fs.existsSync(a.vault)) { console.error('找不到还原对照文件：' + a.vault); process.exit(1); }

  const eng = E.createEngine(fileStore(a.vault));
  const opts = {};
  if (a.public) opts.mask_public = true;
  if (a.dateShift) opts.date_shift = true;
  if (a.money) opts.num_mode = a.money;
  if (a.pack) {
    let pack;
    try { pack = await E.parseRulePack(fs.readFileSync(a.pack, 'utf8'), a.packPass || ''); }
    catch (e) { console.error('规则包读不了：' + e.message + (e.needPass ? '（请用 --pack-pass 提供口令）' : '')); process.exit(1); }
    const n = E.applyRulePack(eng, pack);
    console.log('已导入规则包「' + (pack.name || '未命名') + '」：企业 ' + n.ORG + '、人名 ' + n.PERSON + '、项目 ' + n.PROJECT + '、规则 ' + n.rules + (n.policy ? '；团队策略「' + n.policy + '」已生效' : ''));
  }
  if (a.preset) {
    if (!E.PRESETS[a.preset]) { console.error('没有这个行业模板：' + a.preset + '（可选 ' + Object.keys(E.PRESETS).join(' / ') + '）'); process.exit(1); }
    const r = E.applyPreset(eng, a.preset);
    Object.assign(opts, r.opts);
    console.log('已套用行业模板：' + E.PRESETS[a.preset].label);
  }
  eng.setOpts(opts);
  const pol = eng.getPolicy && eng.getPolicy();
  if (pol && pol.noVaultExport && a.vault && a.cmd === 'mask') console.log('提示：团队策略不允许把还原对照带离本机，' + a.vault + ' 请只留在这台电脑上');
  if (pol) console.log('团队策略「' + pol.name + '」生效中' + (pol.require.length ? '：必须脱敏 ' + pol.require.join(', ') : '') + (pol.numMode ? '；金额 ' + pol.numMode : ''));

  if (a.names) {
    let n = 0;
    for (const line of fs.readFileSync(a.names, 'utf8').split(/\r?\n/)) {
      const t = line.trim(); if (!t || t.startsWith('#')) continue;
      const m = /^(人|人名|PERSON)\s*[:：]\s*(.+)$/i.exec(t);
      try { if (m) eng.addWord('PERSON', m[2].trim()); else eng.addWord('ORG', t.replace(/^(机构|公司|ORG)\s*[:：]\s*/i, '')); n++; } catch (e) { }
    }
    console.log('已导入名单 ' + n + ' 个');
  }

  const files = listFiles(a.inputs);
  if (a.out) fs.mkdirSync(a.out, { recursive: true });
  const rows = [['时间', '原文件校验码(SHA-256前16位)', '输出文件', '替换数量', '各类数量', '金融分级(JR/T 0171)', '残留提示', '输出校验码(SHA-256)', '说明']];
  let ok = 0, bad = 0;

  for (const f of files) {
    const base = path.basename(f);
    const ext = path.extname(base);
    const stem = base.slice(0, base.length - ext.length);
    const buf = fs.readFileSync(f);
    try {
      if (a.cmd === 'restore') {
        if (!TEXT_EXT.test(base)) { console.log('跳过（还原只支持文本）：' + base); continue; }
        const txt = await E.extractText(base, ab(buf));
        const r = eng.restore(txt);
        const outName = stem + '-还原' + ext;
        fs.writeFileSync(path.join(a.out, outName), r);
        const st = eng.lastRestoreStats ? eng.lastRestoreStats() : {};
        console.log('还原 ' + base + ' → ' + outName + (st && st.estimated ? '（含 ' + st.estimated + ' 处 AI 推算的数字，已换回真实量级，请核对）' : ''));
        ok++;
        continue;
      }
      let outBuf, outName, ents = [], residual = [], note = '';
      if (OFFICE_EXT.test(base)) {
        const r = await E.maskOfficeFile(base, ab(buf), eng);
        outBuf = Buffer.from(await r.blob.arrayBuffer());
        outName = safeName(eng, opts, stem) + ext.toLowerCase();
        ents = { length: r.stats.entities };
        if (r.stats.warnings && r.stats.warnings.length) note = r.stats.warnings.join('；');
      } else if (TEXT_EXT.test(base) || PDF_EXT.test(base)) {
        const txt = await E.extractText(base, ab(buf));
        const m = eng.mask(txt, opts);
        ents = m.entities; residual = m.residual || [];
        if (a.cmd === 'scan') {
          const by = {};
          for (const x of ents) (by[x.type] = by[x.type] || new Set()).add(x.text);
          console.log('\n■ ' + base + '：' + ents.length + ' 处');
          for (const t in by) console.log('  ' + ((E.TYPES[t] && E.TYPES[t].label) || t) + '：' + [...by[t]].slice(0, 30).join('、') + (by[t].size > 30 ? ' …' : ''));
          ok++; continue;
        }
        outBuf = Buffer.from(m.masked, 'utf8');
        outName = safeName(eng, opts, stem) + (PDF_EXT.test(base) ? '.txt' : ext.toLowerCase());
        if (PDF_EXT.test(base)) note = 'PDF 已转为文字';
      } else { console.log('跳过（不支持的格式）：' + base); continue; }
      if (a.cmd === 'scan') { console.log('■ ' + base + '：Office 文件请用 mask 处理后查看'); continue; }
      let p = path.join(a.out, outName), k = 2;
      while (fs.existsSync(p)) p = path.join(a.out, outName.replace(/(\.[^.]+)$/, '-' + (k++) + '$1'));
      fs.writeFileSync(p, outBuf);
      const counts = {}, fin = {};
      if (Array.isArray(ents)) for (const x of ents) { counts[x.type] = (counts[x.type] || 0) + 1; const c = E.finClass(x.type, x.note); fin[c] = (fin[c] || 0) + 1; }
      rows.push([new Date().toISOString(), sha256(buf).slice(0, 16), path.basename(p), ents.length,
        Object.entries(counts).map(([t, n]) => ((E.TYPES[t] && E.TYPES[t].label) || t) + ' ' + n).join('；'),
        ['C3', 'C2', 'C1', 'BIZ'].filter(c => fin[c]).map(c => E.FIN_CLASS_LABEL[c] + ' ' + fin[c]).join('；'),
        residual.length, sha256(outBuf), note]);
      console.log('脱敏 ' + base + ' → ' + path.basename(p) + '（' + ents.length + ' 处' + (residual.length ? '，残留提示 ' + residual.length + ' 条，请人工看一眼' : '') + '）');
      ok++;
    } catch (e) {
      bad++;
      console.error('失败 ' + base + '：' + (e && e.message || e));
      if (a.cmd === 'mask') rows.push([new Date().toISOString(), sha256(buf).slice(0, 16), '', '', '', '', '', '', '失败：' + (e && e.message || e)]);
    }
  }
  if (eng.flushSave) eng.flushSave();
  if (a.cmd === 'mask') {
    const log = path.join(a.out, '脱敏记录.csv');
    const old = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').replace(/^﻿/, '').split('\n').slice(1).filter(Boolean) : [];
    fs.writeFileSync(log, '﻿' + [rows[0].map(csvCell).join(',')].concat(old, rows.slice(1).map(r => r.map(csvCell).join(','))).join('\n') + '\n');
    console.log('\n完成 ' + ok + ' 个，失败 ' + bad + ' 个。脱敏记录：' + log + (a.vault ? '\n还原对照：' + a.vault + '（请妥善保管，不要和脱敏文件一起发出）' : '\n提示：没有用 --vault，这批文件之后无法还原'));
  } else console.log('\n完成 ' + ok + ' 个，失败 ' + bad + ' 个');
  process.exit(bad ? 2 : 0);
}

main().catch(e => { console.error(e && e.stack || e); process.exit(1); });
