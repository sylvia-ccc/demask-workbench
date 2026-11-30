# testset-real3 来源清单

构建日期：2026-11-30。配套评测集：`testset-real3-dev.json`（开发半，可看）、`testset-real3-holdout.json`（封存盲测，只在发版时跑一次）、`testset-real3.json`（全集，仅统计用）。
标注：人工逐段完成，未经第二人复核；构建全程未运行、未阅读脱敏引擎（engine.js / lexicon.js）及任何评测结果。PDF 只用 `pdf.js` 的 `extract()` 取文字层，下载内容当作不可信数据，未执行其中任何内容。已避开 eval-raw/cninfo（迈瑞、宁德时代、茅台、恒瑞、立讯、三一、双欣、双欣 shuangxin 与 sxtour 两份招股书）与 eval-raw/cninfo2（永辉、鱼跃、中信建投、美的、同花顺）已用过的公司。

## 一、下载的 3 份公开文件（巨潮资讯网 cninfo.com.cn）

本地目录：`projects/demask-local/eval-raw/cninfo3/`（`*.pdf` 原件，`*.txt` 为 pdf.js 提取结果）。检索接口：`http://www.cninfo.com.cn/new/hisAnnouncement/query`（按公司名 + 年报类别 / “招股说明书”关键字）。

| 前缀 | 公司（行业） | 文件标题 | 披露日 | 页数 | 大小 | 下载地址 | SHA-256 |
|---|---|---|---|---|---|---|---|
| hk | 厦门恒坤新材料科技股份有限公司 688727（集成电路材料；上交所科创板 IPO） | 厦门恒坤新材料科技股份有限公司首次公开发行股票并在科创板上市招股说明书（`hkxc_prospectus.pdf`） | 2025-11-13 | 403 | 7.6MB | http://static.cninfo.com.cn/finalpage/2025-11-13/1224802223.PDF | 5adebf739944d15a93e1a31e452ba910a47a0a503d70da1fc0fb06c694169b8e |
| cs | 江苏常熟农村商业银行股份有限公司 601128（银行） | 江苏常熟农村商业银行股份有限公司 2024 年年度报告（`csbank_2024ar.pdf`） | 2025-03-28 | 167 | 4.6MB | http://static.cninfo.com.cn/finalpage/2025-03-28/1222926499.PDF | b14044cfee0301f175f1fd7146dc0b5668e87b07210a73df2a530c61ea4d6156 |
| iv | 深圳市汇川技术股份有限公司 300124（工业自动化制造） | 2024 年年度报告（`inovance_2024ar.pdf`） | 2025-04-29 | 231 | 7.6MB | http://static.cninfo.com.cn/finalpage/2025-04-29/1223371383.PDF | 271b6fa60c77754161e3087d043b117cf301303fa2e745e96c9c88bf569d6ef5 |

页码说明：下表“页”是 PDF 物理页序号（pdf.js 提取时的“第 N 页”），不一定等于页脚印的页码；查证时以物理页为准。恒坤新材招股书里的前五大客户/供应商为匿名“客户 A/B/…”，汇川技术年报的前五名客户为“第一名…”，所以这两类段只有金额；常熟银行年报无前五名客户段。

## 二、真实披露段落（45 例）

例子编号对应：`r3-<前缀>-NN`（hk 编号缺 04：已弃用，不补号）。截取保留 pdf.js 提取出的原貌（制表符、断行、表格拍平），只在段首段尾裁切，未跨页。

| 评测集 id | 公司 | 文件 | 页 | 类别 | 字数 |
|---|---|---|---|---|---|
| r3-iv-01 | 汇川技术 | inovance_2024ar.pdf | 8 | 联系方式 | 262 |
| r3-iv-02 | 汇川技术 | inovance_2024ar.pdf | 8 | 联系方式 | 275 |
| r3-iv-03 | 汇川技术 | inovance_2024ar.pdf | 6 | 释义表 | 468 |
| r3-iv-04 | 汇川技术 | inovance_2024ar.pdf | 30 | 前五名客户供应商 | 408 |
| r3-iv-05 | 汇川技术 | inovance_2024ar.pdf | 62 | 董监高简历 | 206 |
| r3-iv-06 | 汇川技术 | inovance_2024ar.pdf | 63 | 董监高简历 | 292 |
| r3-iv-07 | 汇川技术 | inovance_2024ar.pdf | 63 | 董监高简历 | 384 |
| r3-iv-08 | 汇川技术 | inovance_2024ar.pdf | 63 | 董监高简历 | 563 |
| r3-iv-09 | 汇川技术 | inovance_2024ar.pdf | 64 | 董监高简历 | 220 |
| r3-iv-10 | 汇川技术 | inovance_2024ar.pdf | 64 | 董监高简历 | 194 |
| r3-iv-11 | 汇川技术 | inovance_2024ar.pdf | 107 | 股东实控人 | 756 |
| r3-iv-12 | 汇川技术 | inovance_2024ar.pdf | 109 | 股东实控人 | 318 |
| r3-iv-13 | 汇川技术 | inovance_2024ar.pdf | 88 | 重大合同诉讼 | 103 |
| r3-iv-14 | 汇川技术 | inovance_2024ar.pdf | 97 | 重大合同诉讼 | 434 |
| r3-iv-15 | 汇川技术 | inovance_2024ar.pdf | 2 | 中介机构 | 133 |
| r3-hk-01 | 恒坤新材 | hkxc_prospectus.pdf | 1 | 联系方式 | 163 |
| r3-hk-02 | 恒坤新材 | hkxc_prospectus.pdf | 41 | 联系方式 | 333 |
| r3-hk-03 | 恒坤新材 | hkxc_prospectus.pdf | 11 | 释义表 | 405 |
| r3-hk-05 | 恒坤新材 | hkxc_prospectus.pdf | 73 | 股东实控人 | 349 |
| r3-hk-06 | 恒坤新材 | hkxc_prospectus.pdf | 86 | 董监高简历 | 529 |
| r3-hk-07 | 恒坤新材 | hkxc_prospectus.pdf | 87 | 董监高简历 | 423 |
| r3-hk-08 | 恒坤新材 | hkxc_prospectus.pdf | 87 | 董监高简历 | 276 |
| r3-hk-09 | 恒坤新材 | hkxc_prospectus.pdf | 88 | 董监高简历 | 420 |
| r3-hk-10 | 恒坤新材 | hkxc_prospectus.pdf | 159 | 前五名客户供应商 | 211 |
| r3-hk-11 | 恒坤新材 | hkxc_prospectus.pdf | 309 | 关联交易 | 464 |
| r3-hk-12 | 恒坤新材 | hkxc_prospectus.pdf | 314 | 关联交易 | 259 |
| r3-hk-13 | 恒坤新材 | hkxc_prospectus.pdf | 295 | 募投项目 | 128 |
| r3-hk-14 | 恒坤新材 | hkxc_prospectus.pdf | 22 | 中介机构 | 125 |
| r3-hk-15 | 恒坤新材 | hkxc_prospectus.pdf | 346 | 股东实控人 | 112 |
| r3-hk-16 | 恒坤新材 | hkxc_prospectus.pdf | 347 | 股东实控人 | 130 |
| r3-cs-01 | 常熟银行 | csbank_2024ar.pdf | 10 | 联系方式 | 338 |
| r3-cs-02 | 常熟银行 | csbank_2024ar.pdf | 10 | 联系方式 | 169 |
| r3-cs-03 | 常熟银行 | csbank_2024ar.pdf | 10 | 中介机构 | 142 |
| r3-cs-04 | 常熟银行 | csbank_2024ar.pdf | 56 | 董监高简历 | 297 |
| r3-cs-05 | 常熟银行 | csbank_2024ar.pdf | 56 | 董监高简历 | 335 |
| r3-cs-06 | 常熟银行 | csbank_2024ar.pdf | 56 | 董监高简历 | 481 |
| r3-cs-07 | 常熟银行 | csbank_2024ar.pdf | 57 | 董监高简历 | 476 |
| r3-cs-08 | 常熟银行 | csbank_2024ar.pdf | 57 | 董监高简历 | 730 |
| r3-cs-09 | 常熟银行 | csbank_2024ar.pdf | 51 | 股东实控人 | 257 |
| r3-cs-10 | 常熟银行 | csbank_2024ar.pdf | 52 | 股东实控人 | 300 |
| r3-cs-11 | 常熟银行 | csbank_2024ar.pdf | 158 | 关联交易 | 284 |
| r3-cs-12 | 常熟银行 | csbank_2024ar.pdf | 159 | 关联交易 | 169 |
| r3-cs-13 | 常熟银行 | csbank_2024ar.pdf | 46 | 重大合同诉讼 | 246 |
| r3-cs-14 | 常熟银行 | csbank_2024ar.pdf | 87 | 联系方式 | 609 |
| r3-cs-15 | 常熟银行 | csbank_2024ar.pdf | 160 | 关联交易 | 213 |

## 三、虚构场景文本（12 例）

人名、机构、电话、邮箱、账号、证件号、编号全部虚构（与真实主体无关；电话/账号/身份证号为随机造数）。

| 评测集 id | 类别 | 字数 |
|---|---|---|
| r3-sim3-01 | 信贷审批意见 | 354 |
| r3-sim3-02 | 信贷审批意见 | 298 |
| r3-sim3-03 | 保险理赔记录 | 340 |
| r3-sim3-04 | 保险理赔记录 | 189 |
| r3-sim3-05 | 券商尽调访谈纪要 | 398 |
| r3-sim3-06 | 券商尽调访谈纪要 | 277 |
| r3-sim3-07 | 制造业采购邮件 | 394 |
| r3-sim3-08 | 制造业采购邮件 | 347 |
| r3-sim3-09 | HR薪资沟通 | 298 |
| r3-sim3-10 | HR薪资沟通 | 332 |
| r3-sim3-11 | 客户群聊记录 | 251 |
| r3-sim3-12 | 客户群聊记录 | 304 |

## 四、统计

- 总段数 57（真实 45 + 虚构 12）；dev 29 段 325 个实体，holdout 28 段 279 个实体；全集 604 个实体。
- 按 type：ORG 259、PERSON 125、MONEY 85、BIRTH 25、PCT 21、ADDR 20、PHONE 17、EMAIL 13、CONTRACT 12、BANK 7、TICKER 4、URL 4、USCC 4、IDCARD 4、PROJECT 4。
- 拆分规则：全集按 id 顺序（iv→hk→cs→sim3）取偶数下标进 dev、奇数下标进 holdout。
