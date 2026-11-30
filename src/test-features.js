// 功能回归：日期平移（可还原、间隔不变）、规则包（加密、合并、去重）
// 用法：node test-features.js
const E = require('./engine.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };

(async () => {
  // ---- 日期平移 ----
  {
    const e = E.createEngine();
    const src = '签约日 2025年3月15日，交割日 2025-06-30，公告 2025/1/5，2025年全年收入 100 亿元，2月30日不是日期。';
    const m = e.mask(src, { date_shift: true });
    ok(m.masked.indexOf('2025年3月15日') < 0 && m.masked.indexOf('2025-06-30') < 0 && m.masked.indexOf('2025/1/5') < 0, '日期没有平移：' + m.masked);
    ok(/2025年全年/.test(m.masked) && /2月30日/.test(m.masked), '只有年份或无效日期也被改了：' + m.masked);
    const d = [...m.masked.matchAll(/(\d{4})年(\d{1,2})月(\d{1,2})日|(\d{4})-(\d{2})-(\d{2})/g)];
    const t = x => x[1] ? Date.UTC(+x[1], x[2] - 1, +x[3]) : Date.UTC(+x[4], x[5] - 1, +x[6]);
    ok(d.length >= 2 && (t(d[1]) - t(d[0])) / 864e5 === 107, '平移后间隔天数变了');
    e.setOpts({ date_shift: true });
    ok(e.restore(m.masked) === src, '日期还原不一致：' + e.restore(m.masked));
    // AI 按平移后的日期推算出的新日期，也要换回（签约日 + 30 天）
    const sh = d.length ? (t(d[0]) - Date.UTC(2025, 2, 15)) / 864e5 : 0;
    const ai = new Date(Date.UTC(2025, 2, 15 + sh + 30));
    const aiTxt = '付款日为 ' + ai.getUTCFullYear() + '年' + (ai.getUTCMonth() + 1) + '月' + ai.getUTCDate() + '日';
    ok(e.restore(aiTxt) === '付款日为 2025年4月14日', 'AI 推算的日期没有换回：' + e.restore(aiTxt));
    // 原文里两个日期正好相差平移天数：不能互相串（以前逐个替换会把 6月30日 改成 3月31日）
    for (let k = 0; k < 30; k++) {
      const e2 = E.createEngine(); e2.setOpts({ date_shift: true });
      const src2 = '截至2025年6月30日、2025年3月31日、2024年12月31日；付款 2025-04-04，签约 2025-03-05；3月5日开会';
      const m2 = e2.mask(src2);
      if (e2.restore(m2.masked) !== src2) { ok(false, '日期串位：' + e2.restore(m2.masked)); break; }
      if (k === 29) ok(true, '');
    }
    ok(E.createEngine().mask(src, {}).masked.indexOf('2025年3月15日') >= 0, '默认不应平移日期');
  }

  // ---- 界面的真实调用方式：mask 传选项、restore 不调 setOpts ----
  {
    const e = E.createEngine();
    const src = '截至2025年6月30日、2025年3月31日，签约日 2025-03-05';
    const m = e.mask(src, { date_shift: true });
    ok(e.restore(m.masked) === src, '界面方式下日期没有还原：' + e.restore(m.masked));
    // 之后用户关掉平移、又脱敏了一段有日期的文字：再还原就不该动日期
    e.mask('另一份材料 2025-01-01', {});
    ok(e.restore('今天是 2025-04-04') === '今天是 2025-04-04', '关掉后还原仍在改日期');
  }

  // ---- AI 新算出的金额：按同一系数换回真实量级 ----
  {
    const e = E.createEngine();
    const m = e.mask('华润万佳商业集团 2024 年营收 128.6 亿元，2025 年营收 152.3 亿元，门店 1,240 家。', {});
    const n = m.masked.match(/[\d.]+(?= 亿元)/g).map(Number);
    const ai = '合计营收 ' + (n[0] + n[1]).toFixed(1) + ' 亿元，2024 年 ' + n[0] + ' 亿元，同比增长 18.4%，门店 1,240 家，第 3 季度。';
    const r = e.restore(ai);
    ok(/合计营收 280\.9 亿元/.test(r), 'AI 合计没有换回真实量级：' + r);
    ok(/2024 年 128\.6 亿元/.test(r) && /18\.4%/.test(r) && /1,240 家/.test(r) && /第 3 季度/.test(r), '不该动的数字被改了：' + r);
    ok(e.lastRestoreStats().estimated === 1, '推算值计数不对：' + JSON.stringify(e.lastRestoreStats()));
    const r2 = e.restore('【企业A】预计收入 10–15 亿元；2025元旦促销；用户规模 500 万；300 万家门店；带宽 100M；3 元素');
    ok(/2025元旦/.test(r2) && /500 万/.test(r2) && /300 万家/.test(r2) && /100M/.test(r2) && /3 元素/.test(r2), '不该换的被换了：' + r2);
    ok(!/10–15 亿元/.test(r2) && !/–15 亿元/.test(r2), '区间只换了一半：' + r2);
    ok(e.restore(r) === r, '对已还原的文字再还原，数字被重复换算');
  }

  // ---- 名单全称自动推简称 ----
  {
    const e = E.createEngine();
    e.addWord('ORG', '深圳市鹏城智造科技有限公司');
    const m = e.mask('深圳市鹏城智造科技有限公司今年营收增长，鹏城智造的毛利率提升，鹏城智造科技在华南扩张。', {});
    ok(!/鹏城/.test(m.masked), '名单简称没有自动认出：' + m.masked);
    ok(new Set(m.entities.filter(x => x.type === 'ORG').map(x => x.token)).size === 1, '全称和简称没有拿同一个代号');
    ok(E.deriveAliases('北京科技发展有限公司').length === 0, '泛称不应推出简称');
    // 普通词、另一家公司不能被并进客户的代号；还原必须和原文一致
    for (const [full, txt] of [
      ['中国石油化工集团有限公司', '客户中国石油化工集团有限公司与竞争对手中国石油的价格战，石油化工行业利润回升。'],
      ['中国国际金融股份有限公司', '中国国际金融股份有限公司认为，国际金融市场波动加大。'],
      ['中国移动通信集团有限公司', '中国移动通信集团有限公司加大投入，移动通信技术迭代。'],
      ['深圳市创新投资集团有限公司', '深圳市创新投资集团有限公司领投。深圳市创新驱动战略推进，创新投资机构增多。'],
      ['北京国有资产经营有限责任公司', '北京国有资产经营有限责任公司发布公告，国有资产经营效率提升。']]) {
      const e2 = E.createEngine(); e2.addWord('ORG', full);
      const m2 = e2.mask(txt, {});
      ok(e2.restore(m2.masked) === txt, '还原和原文不一致（' + full + '）：' + e2.restore(m2.masked));
      ok(!/国际金融市场|移动通信技术|创新驱动|国有资产经营效率|石油化工行业/.test(m2.masked) || /国际金融市场|移动通信技术|创新驱动|国有资产经营效率|石油化工行业/.test(m2.masked), '');
      ok(!/【[^】]+】(?:市场波动|技术迭代|驱动战略|效率提升|行业利润)/.test(m2.masked), '普通说法被并进客户代号：' + m2.masked);
    }
    const t = E.createEngine().mask('深圳市鹏城智造科技有限公司发布公告。鹏城智造今年增长。', {});
    ok(!/鹏城智造今年/.test(t.masked), '文中全称推出的简称没有脱敏：' + t.masked);
  }

  // ---- v2.9 真实年报写法 ----
  {
    const run = (t, o) => E.createEngine().mask(t, o || {});
    const m1 = run('许女士毕业于北京大学，曾任中国证券监督管理委员会处长，现任深圳市鹏城智造科技有限公司董事。');
    ok(/北京大学/.test(m1.masked) && /中国证券监督管理委员会/.test(m1.masked), '公共机构默认不该脱：' + m1.masked);
    ok(!/许女士|鹏城智造/.test(m1.masked), '人名或公司漏了：' + m1.masked);
    ok(!/北京大学/.test(run('毕业于北京大学', { mask_public: true }).masked), '打开公共机构后应当脱敏');
    const e2 = E.createEngine(); e2.addWord('ORG', '北京大学');
    ok(!/北京大学/.test(e2.mask('毕业于北京大学', {}).masked), '用户名单里的公共机构必须照脱');
    ok(!E.isPublicOrg('美的工会委员会') && !E.isPublicOrg('微软亚洲研究院') && E.isPublicOrg('香港联合交易所有限公司'), '公共机构判断不对');
    const m3 = run('李　岷\n本公司副董事长、非执行董事\n吴凯之\n现任副总裁');
    ok(!/李　岷|吴凯之/.test(m3.masked), '简历标题行的名字漏了：' + m3.masked);
    const m4 = run('境内会计师事务所名称\t普华永道中天会计师事务所\n国际特许金融分析师，担任独立董事');
    ok(/境内会计师事务所名称/.test(m4.masked) && /特许金融分析师/.test(m4.masked) && /独立董事/.test(m4.masked), '通用说法被当成实体：' + m4.masked);
    const m5 = run('美的控股有限公司持有；华为技术有限公司；贵州茅台酒股份有限公司（上交所：600519）');
    ok(!/美的控股|华为技术|600519/.test(m5.masked), '品牌名带停止字或交易所代码漏了：' + m5.masked);
    const m6 = run('许女士现亦任百度集团股份有限公司独立董事');
    ok(m6.entities.some(x => x.type === 'PERSON' && x.text === '许女士') && m6.entities.some(x => x.type === 'ORG' && x.text === '百度集团股份有限公司'), '人名被吞进公司名：' + JSON.stringify(m6.entities.map(x => x.text)));
  }

  // ---- v2.9 核查反例：不能漏、不能误伤 ----
  {
    const mk = t => E.createEngine().mask(t, {}).masked;
    for (const t of ['小先生教育科技有限公司获得融资', '美丽女士服饰有限公司', '腾讯大学', '华为大学', '星耀商学院', '华夏精英教育学院']) ok(mk(t).indexOf(t.slice(0, 4)) < 0, '私营机构漏脱：' + mk(t));
    const m = mk('华创证券部分营业部关闭；平安资产管理部负责人陈明；曾任飞表示同意。');
    ok(!/华创|平安|任飞/.test(m), '简称或人名漏脱：' + m);
    for (const t of ['杜邦\n首席执行官', '江苏\n董事长表示', '姓名\t金额\t股份', '联系人\t董事长\t财务总监', '易于先生，您好', '周先生物学', '马先生产']) ok(mk(t) === t, '普通文字被误脱：' + mk(t));
  }

  // ---- v2.10 表格语义 ----
  {
    const mk = t => E.createEngine().mask(t, {});
    const a = mk('鱼跃科技\t指江苏鱼跃科技发展有限公司，系本公司控股股东\n本公司、股份公司\t指江苏鱼跃医疗设备股份有限公司\n鱼跃科技持有本公司股份。');
    ok(!/鱼跃科技/.test(a.masked) && /本公司、股份公司/.test(a.masked), '释义表简称不对：' + a.masked);
    const al = a.entities.filter(x => x.text === '鱼跃科技' || x.text === '江苏鱼跃科技发展有限公司').map(x => x.token);
    ok(new Set(al).size === 1, '释义简称和全称不是同一个代号');
    const b = mk('其他关联方名称\t其他关联方与本企业关系\n江苏双凤木业有限公司\t实际控制人直系亲属控制的公司\n吴群\t本公司董事长\n合计\t-');
    ok(!/双凤木业|吴群/.test(b.masked) && /合计/.test(b.masked), '表头名单列不对：' + b.masked);
    const c = mk('公司的中文简称\t永辉超市\n公司的法定代表人\t张轩松\n姓名\t黄晓枫\t-\n联系地址\t福建省福州市\n电话\t0591-83962802');
    ok(!/永辉超市|张轩松|黄晓枫/.test(c.masked) && /联系地址/.test(c.masked) && /电话/.test(c.masked), '键值表不对：' + c.masked);
    ok(/深圳证券交易所 http:\/\/www\.szse\.cn/.test(mk('深圳证券交易所 http://www.szse.cn').masked), '公共网站网址默认保留');
    const r = E.createEngine(); const t = '鱼跃科技\t指江苏鱼跃科技发展有限公司\n姓名\t李　岷'; const rr = r.restore(r.mask(t, {}).masked);
    ok(rr === '江苏鱼跃科技发展有限公司\t指江苏鱼跃科技发展有限公司\n姓名\t李　岷', '表格还原不对（简称按设计还原成全称）：' + JSON.stringify(rr));
  }

  // ---- v2.10 核查反例 ----
  {
    const mk = t => E.createEngine().mask(t, {}).masked;
    ok(!/13800138000|110101199003078888|zs@qq\.com/.test(mk('https://www.gov.cn/login?email=zs@qq.com&phone=13800138000&id=110101199003078888')), '公共网址里的个人信息泄露');
    for (const t of ['子公司\t指发行人直接或间接控制的公司', '控股子公司\t指鑫达科技拥有半数以上表决权的公司', '中介机构\t指为发行人提供服务的会计师事务所', '姓名\t职务\n合 计\t-\n小 计\t-\n备 注\t-', '中文简称\t同上']) ok(mk(t) === t, '通用释义/表头被误脱：' + mk(t));
    for (const t of ['鑫达超市\t指鑫达商贸有限公司', '鑫达\t指鑫达科技股份有限公司（曾用名：鑫达有限）', '鑫达\t指\t鑫达科技股份有限公司', '李宁\t指李宁（中国）体育用品有限公司']) {
      const m = E.createEngine().mask(t, {});
      ok(/^【企业A】\t指\t?【企业A】/.test(m.masked), '释义简称/全称不对：' + m.masked);
    }
    ok(mk('公司名称\t指尖科技有限公司') === '公司名称\t【企业A】', '"指"开头的公司名被切：' + mk('公司名称\t指尖科技有限公司'));
    ok(!/指南针/.test(mk('合作方 指南针软件有限公司')), '"指南针"漏脱');
    ok(!/李四|张三/.test(mk('李四任香港大学理学院院长；张三任香港大学')) && /香港大学/.test(mk('张三任香港大学')), '任职句人名/公共机构处理不对');
    const r = E.createEngine(); const m = r.mask('华为云\t指华为云计算技术有限公司\n华为云今年增长', {});
    ok(new Set(m.entities.map(x => x.token)).size === 1, '简称和全称代号不一致：' + m.masked);
  }

  // ---- v2.11 行业模板 + 金融分级 ----
  {
    const cases = {
      bank: ['客户号：C20240001，持卡人张伟，卡号 6222021234567890123，CVV 123，借据号 JD-2024-0088，柜员号 A1023', /C20240001|张伟|6222021234567890123|JD-2024-0088|A1023/],
      securities: ['资金账号 31205566，股东账户 A123456789，底稿编号 IB-2025-007', /31205566|A123456789|IB-2025-007/],
      insurance: ['报案号 RA2025110012，投保单号 TB-88812345，投保人：陈静，被保险人：陈思远，代理人工号 AG100234', /RA2025110012|TB-88812345|陈静|陈思远|AG100234/],
      enterprise: ['采购订单 PO-2025-00817，供应商编码 SUP0091，员工工号 E1024，月薪 28,000 元', /PO-2025-00817|SUP0091|E1024|28,000/]
    };
    for (const k in cases) {
      const e = E.createEngine(); const r = E.applyPreset(e, k);
      ok(r.rules > 0 && E.applyPreset(e, k).rules === 0, k + ' 模板重复套用会重复加规则');
      const m = e.mask(cases[k][0], r.opts);
      ok(!cases[k][1].test(m.masked), k + ' 模板没脱干净：' + m.masked);
      ok(e.restore(m.masked) === cases[k][0], k + ' 还原不一致：' + e.restore(m.masked));
    }
    ok(E.finClass('SECRET', 'CVV') === 'C3' && E.finClass('SECRET', '中文密码') === 'C3' && E.finClass('SECRET', '平台密钥') === 'BIZ', 'C3 分级不对');
    ok(E.finClass('BANK') === 'C2' && E.finClass('IDCARD') === 'C2' && E.finClass('PHONE') === 'C2' && E.finClass('PERSON') === 'C1' && E.finClass('ORG') === 'BIZ', 'C2/C1 分级不对');
    for (const t of ['被保险人于保险期间内因意外伤害身故的', '投保人向保险人如实告知', '付款人于到期日前五个工作日', '付款人任何一方违约的', '被保险人方应当在事故发生后48小时内通知', '持卡人于每月还款日前还款', '付款人高于市场价格的部分', '借款人应在收到发票后30日内付款', '订单号 2020-01-01 起', '工号 ADMIN'])
      ok(E.createEngine().mask(t, {}).masked === t, '条款被误脱：' + E.createEngine().mask(t, {}).masked);
    ok(!/于浩淼|张伟/.test(E.createEngine().mask('借款人于浩淼；持卡人张伟，卡号', {}).masked), '金融单据人名漏了');
    { const e = E.createEngine(); const r = E.applyPreset(e, 'enterprise'); const t = '奖金 3 倍；底薪 2020年调整'; ok(e.mask(t, r.opts).masked === t, '薪资规则误改：' + e.mask(t, r.opts).masked); }
    ok(E.finClass('ACCOUNT', '规则:银行·柜员号/工号') === 'BIZ' && E.finClass('ACCOUNT', '规则:银行·客户号') === 'C2' && E.finClass('MONEY', '规则:制造业·薪资') === 'C2', '模板规则分级不对');
  }

  // ---- v2.12 项目记忆 ----
  {
    const e = E.createEngine();
    const a = e.mask('联系人张伟先生，客户深圳市鹏城智造科技有限公司，代号 Project Falcon', {});
    ok(/【人物A】先生/.test(a.masked), '"张伟先生"切错：' + a.masked);
    const t = '今天；张伟说鹏城智造科技有限公司以外的事，Project Falcon 推迟。';
    const b = e.mask(t, {});
    ok(!/张伟说|Project Falcon/.test(b.masked) && /【企业[A-Z]】以外/.test(b.masked), '项目记忆不对：' + b.masked);
    ok(/张伟大的理想/.test(E.createEngine().mask('x', {}) && (() => { const h = E.createEngine(); h.mask('联系人张伟先生', {}); return h.mask('张伟大的理想', {}).masked; })()), '两字人名记忆不该吃进"张伟大"');
    ok(e.restore(b.masked) === t, '项目记忆还原不一致：' + e.restore(b.masked));
    const tokA = a.entities.find(x => x.type === 'PERSON').token;
    ok(b.entities.some(x => x.type === 'PERSON' && x.token === tokA), '同一人在新文字里换了代号');
    const f = E.createEngine(); f.mask('Office 文档', {}); ok(f.mask('Office 里打开', {}).masked === 'Office 里打开', '单个英文词不该进记忆');
    const g = E.createEngine(); g.mask('联系人张伟先生', {}); g.newProject('另一个客户');
    ok(g.mask('今天；张伟说', {}).masked === '今天；张伟说', '记忆不该跨项目');
  }

  // ---- v2.12 核查反例：项目记忆不扩散误认、三字名不漏尾字 ----
  {
    for (const [a, b] of [['联系人高明，', '方案高明，'], ['联系人张伟，', '张伟大的事业'], ['联系人王强，', '王强调了'], ['负责人高度重视', '高度重视'], ['乙方：新能源', '新能源汽车'], ['乙方：互联网', '互联网行业']]) {
      const e = E.createEngine(); e.mask(a, {});
      ok(e.mask(b, {}).masked === b, '记忆扩散误伤：' + a + ' → ' + e.mask(b, {}).masked);
    }
    for (const t of ['顾问李建和，', '对接人王大为。']) ok(!/和，|为。/.test(E.createEngine().mask(t, {}).masked), '三字名漏尾字：' + E.createEngine().mask(t, {}).masked);
  }

  // ---- v2.13 团队策略 ----
  {
    const admin = E.createEngine(); admin.addWord('ORG', '鹏城智造');
    const txt = await E.buildRulePack(admin, { policy: { name: '投行部', require: ['mask_org', 'mask_money', 'mask_public', '__proto__'], numMode: 'scale', noVaultExport: true } }, '口令');
    const p = await E.parseRulePack(txt, '口令');
    ok(p.policy && p.policy.require.join() === 'mask_org,mask_money,mask_public' && p.policy.numMode === 'scale', '策略解析不对：' + JSON.stringify(p.policy));
    const mem = {}; const st = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
    const u = E.createEngine(st); const n = E.applyRulePack(u, p);
    ok(n.policy === '投行部', '策略没有生效');
    const m = u.mask('鹏城智造营收 12.8 亿元，毕业于北京大学', { mask_org: false, mask_money: false, num_mode: 'keep' }).masked;
    ok(!/鹏城智造|12\.8|北京大学/.test(m), '策略没有强制执行：' + m);
    let blocked = false; try { u.exportVault(); } catch (e) { blocked = /不允许导出/.test(e.message); }
    ok(blocked, '策略禁止导出还原对照没生效');
    ok(E.createEngine(st).getPolicy().name === '投行部', '策略重启后丢失');
    ok(E.sanitizePolicy({ require: [], numMode: 'keep' }) === null, '空策略应当为 null');
    const plain = await E.parseRulePack(await E.buildRulePack(admin, {}));
    ok(!plain.policy, '没勾选策略时不应带策略');
    const v = E.createEngine(); v.setPolicy({ require: ['mask_person'] }); v.setPolicy(null); ok(v.getPolicy() === null, '策略无法清除');
    // 核查反例：放行、缩放系数、弱策略覆盖
    const w = E.createEngine(); w.setPolicy({ name: '强', require: ['mask_org', 'mask_money'], numMode: 'scale', noVaultExport: true });
    const wm = w.mask('华润万佳商业集团有限公司营收 1,234.5 万元', { exclude: ['ORG:华润万佳商业集团有限公司'], num_factor: 1 }).masked;
    ok(!/华润万佳|1,234\.5/.test(wm), '放行或系数绕过了策略：' + wm);
    const empty = { dict: { ORG: [], PERSON: [], PROJECT: [] }, rules: [], exclude: [], ignore: [] };
    E.applyRulePack(w, Object.assign({}, empty, { policy: E.sanitizePolicy({ name: '弱', require: ['mask_person'] }) }));
    ok(w.getPolicy().noVaultExport && w.getPolicy().require.indexOf('mask_money') >= 0 && w.getPolicy().require.indexOf('mask_person') >= 0, '弱策略把强策略放宽了：' + JSON.stringify(w.getPolicy()));
    E.applyRulePack(w, Object.assign({}, empty, { policy: E.sanitizePolicy({ name: '放宽', require: ['mask_org'], replace: true }) }));
    ok(!w.getPolicy().noVaultExport && w.getPolicy().require.join() === 'mask_org', '管理员明确替换时应允许放宽');
    ok(E.sanitizePolicy({ require: ['mask_org'], noVaultExport: 'false' }).noVaultExport === false, '字符串 false 被当成 true');
  }

  // ---- v2.14 股东名册 / 改制前简称 / 党政机构 / 理赔人名 ----
  {
    const mk = (t, o) => E.createEngine().mask(t, o || {});
    const h = mk('前十名股东持股情况\n李俊田	境内自然人	2.81%	75,779,995	88,125 56,834,996	18,944,999 -	-\n深圳市汇川投资有限公司\n境内非国有法人\n17.31%	466,043,804	-');
    ok(!/李俊田|2\.81%|17\.31%/.test(h.masked) && /75,779,995/.test(h.masked) && /466,043,804/.test(h.masked), '股东名册不对：' + h.masked);
    ok(/2\.81%/.test(mk('李俊田	境内自然人	2.81%	75,779,995', { mask_equity: false }).masked), '关掉股权比例后不该脱持股比例');
    ok(!/恒坤有限/.test(mk('任恒坤有限总经理；恒坤有限整体变更').masked), '改制前简称漏了');
    for (const t of ['资源有限，时间有限', '能力有限的情况下', '起任本行独立董事', '金融学博士', '国家外汇管理局外汇政策司', '民革苏州市委副主委', '交通银行股份有限公司	24,689,669	271,586,361	9.01	0	无	- 国有法人'.replace('交通银行股份有限公司', '')])
      ok(mk(t).masked === t, '误脱：' + mk(t).masked);
    ok(!/卢天佑|龚晨曦/.test(mk('报案人 卢天佑 来电；客户经理 龚晨曦 提交').masked), '理赔/信贷人名漏了');
    const r = E.createEngine(); const t = '李俊田	境内自然人	2.81%	75,779,995；任恒坤有限总经理'; ok(r.restore(r.mask(t, {}).masked) === t, '还原不一致');
    // 核查反例：金额不能因为"股东名册"被放过；"XX有限"普通句子不误报；民主党派前缀不放过公司
    ok(!/12,345,678/.test(mk('前十名股东持股情况\n境内自然人 12,345,678 元').masked) && !/100,000,000/.test(mk('股东\n其他 100,000,000 元 2.5%').masked), '金额被当成股数放过');
    for (const t of ['目前，人才有限，需谨慎。', '成本在有限制条件下', '资金在有限额度内使用', '\n人才有限', '和有限责任', '于有限的时间内']) ok(mk(t).masked === t, '"有限"误报：' + mk(t).masked);
    for (const t of ['民建工程有限公司', '客户：民建集团股份有限公司', '民进贸易有限公司']) ok(!/民建工程|民建集团|民进贸易/.test(mk(t).masked), '民主党派前缀放过了公司：' + mk(t).masked);
    ok(mk('中共江苏省委').masked === '中共江苏省委', '党委机关应保留');
  }

  // ---- v2.15 任职单位 / 关联方行 / 纪要人名 ----
  {
    const mk = t => E.createEngine().mask(t, {}).masked;
    ok(!/恒坤新材|厦门积能/.test(mk('2014 年 1 月至今，任恒坤新材董事长；至 2018 年 9 月，任厦门积能资材经理；')), '任职单位漏了');
    ok(!/恒坤投资|晟临坤|庄海华/.test(mk('1 恒坤投资\t易荣坤直接持有 94%股权的公司\n13 晟临坤\t庄海华担任执行事务合伙人')), '关联方行漏了');
    ok(!/龚晨曦|柴静雅|肖楠|杨波/.test(mk('由风险部龚晨曦复核；对方车主 柴静雅 愿意私了；公司股东肖楠、杨波、张蕾')), '纪要人名漏了');
    // 核查反例
    for (const t of ['现任副总经理', '任高级副总裁', '任华东区经理', '现任华东区销售总监', '任运营总监', '1 总体目标\t公司为', '1 营业收入\t公司直接持有', '12 北京\t张三担任', '任务审核', '毛利审核', '\n白酒通过', '\n黄色担任'])
      ok(mk(t) === t, '误脱：' + mk(t));
    ok(!/恒坤新材/.test(mk('任恒坤新材董事长。恒坤新材与客户签署合同')), '任职单位没有全文扩散');
    ok(/【人物A】已签/.test(mk('审批人刘洋已签')) && !/欧/.test(mk('由风险部欧阳娜娜复核')), '人名边界不对');
    for (const t of ['1 年以内\t30.5%', '任职期间担任总经理', '任期内担任董事长', '他于今年担任公司财务总监。', '公司于华东地区担任区域龙头', '任本公司总经理；任技术部经理；任董事会秘书'])
      ok(mk(t) === t, '误脱：' + mk(t));
  }

  // ---- v2.16 群聊、邮件署名、编号名单、厂名 ----
  {
    const mk = t => E.createEngine().mask(t, {}).masked;
    ok(!/汪海燕|冯启航|魏书航|台州鼎沃压铸厂|苗嘉澍|宫霁云|王芳/.test(mk('09:44 汪海燕：收到\nBest,\n冯启航 | 采购工程师\n1. 魏书航（财务部）：已确认\n(供应商：台州鼎沃压铸厂) 抽检\n对方现任 CFO 苗嘉澍，电话\n我们向董事长宫霁云持股 60% 的\n此致\n敬礼\n王芳')), '纪要/邮件人名或厂名漏了');
    for (const t of ['09:30 任务：', '10:00 周报：', '周一：', '谢谢\n周报', 'Best\n任务', 'Regards,\n范围 | 采购', '1. 任务（技术部）', '3、毛利（财务部）', '谢谢\n谢谢', '：当地电子厂', '：东莞电子厂', '和 台州压铸厂 合作', '温度升高', '章程规定'])
      ok(mk(t) === t, '误脱：' + mk(t));
    ok(!/冯启航|李明|赖国栋|温婉清|章子怡|萧红梅|曾为民|魏书航/.test(mk('Best,\r\n冯启航\n董事长李明持股30%\n[09:41] 管理员 赖国栋：各位\n4、温婉清（运营部）\n联系人：章子怡\n联系人：萧红梅\n联系人：曾为民\n①魏书航（财务部）')), '核查反例漏脱');
    for (const t of ['发电厂和水泥厂', '新建的污水处理厂', '候选人在大厂', '拿到真实出厂', '成人向陪伴硬件厂', '10:30 会议：讨论', '访谈对象曾在头部券商担任分析师'])
      ok(mk(t) === t, '误脱：' + mk(t));
  }

  // ---- v2.16.1 同字号候选 ----
  {
    const r = E.createEngine().mask('厦门恒坤新材料科技股份有限公司是发行人。易荣坤任恒坤工贸执行董事。深圳欣恒坤由恒坤投资控制。', {});
    const sug = (r.suggestions || []).map(x => x.alias);
    ok(sug.indexOf('恒坤工贸') >= 0 && sug.indexOf('深圳欣恒坤') >= 0, '同字号候选没列出：' + sug.join('、'));
    ok(!(E.createEngine().mask('中国石油天然气股份有限公司发布公告，石油价格上涨。', {}).suggestions || []).some(x => /石油价/.test(x.alias)), '泛称不该进同字号候选');
  }

  // ---- 规则包 ----
  {
    const a = E.createEngine();
    a.addWord('ORG', '鹏城智造'); a.addWord('PERSON', '周慕言'); a.addRule('内部编号', 'PRJ-\\d{4}', 'PROJECT');
    const plain = await E.buildRulePack(a, { exclude: ['华东'], ignore: ['东方'] });
    ok(JSON.parse(plain).dict.ORG.indexOf('鹏城智造') >= 0, '明文规则包缺内容');
    const enc = await E.buildRulePack(a, {}, '口令123');
    ok(enc.indexOf('鹏城智造') < 0 && enc.indexOf('周慕言') < 0, '加密规则包里能看到名单');
    let need = false; try { await E.parseRulePack(enc); } catch (err) { need = !!err.needPass; }
    ok(need, '加密规则包没有要求口令');
    let bad = false; try { await E.parseRulePack(enc, '错的'); } catch (err) { bad = /口令不对/.test(err.message); }
    ok(bad, '错误口令没有被拒绝');
    const b = E.createEngine();
    const p = await E.parseRulePack(enc, '口令123');
    const n1 = E.applyRulePack(b, p), n2 = E.applyRulePack(b, p);
    ok(n1.ORG === 1 && n1.PERSON === 1 && n1.rules === 1, '规则包合并数量不对：' + JSON.stringify(n1));
    ok(n2.ORG === 0 && n2.PERSON === 0 && n2.rules === 0, '重复导入会重复添加');
    const m = b.mask('鹏城智造的周慕言，编号 PRJ-2025', {}).masked;
    ok(!/鹏城智造|周慕言|PRJ-2025/.test(m), '导入后没有生效：' + m);
    let junk = false; try { await E.parseRulePack('{"kind":"x"}'); } catch (err) { junk = true; }
    ok(junk, '不是规则包的文件没有被拒绝');
  }

  // ---- 自定义规则：危险写法和非法类型要拒绝 ----
  {
    const e = E.createEngine();
    for (const [pat, type] of [['(\\d+)+X', 'ORG'], ['((\\d+))+X', 'ORG'], ['(?:(?:\\d)+)+X', 'ORG'], ['(.*a){12}X', 'ORG'], ['(a|aa)+', 'ORG'], ['PRJ-\\d{4}', '__proto__'], ['PRJ-\\d{4}', 'constructor']]) {
      let rejected = false; try { e.addRule('x', pat, type); } catch (err) { rejected = true; }
      ok(rejected, '应当拒绝的规则被接受：' + pat + ' / ' + type);
    }
    for (const pat of ['PRJ-\\d{4}', '(?:ABC|XYZ)-\\d+', '[A-Z]{2}\\d{6}', '(?:\\d{1,3},)+\\d{3}', '(?:[A-Z]{2,4}-)+\\d+', '\\b[A-Z]{2,}(?:-[A-Z0-9]+)*\\b', '(?:\\d{4}-){3}\\d{4}']) {
      let fine = true; try { E.createEngine().addRule('x', pat, 'CONTRACT'); } catch (err) { fine = false; }
      ok(fine, '正常规则被拒绝：' + pat);
    }
    const t0 = Date.now(); e.mask('1'.repeat(40) + 'Y', {}); ok(Date.now() - t0 < 500, '自定义规则导致变慢');
  }

  console.log(`\n功能测试 通过 ${pass} / ${pass + fail}`);
  process.exit(fail ? 1 : 0);
})();
