#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 src/engine.js 内联进 src/ui.html，产出可分发的单文件 HTML。

用法：python3 build.py
产物：../脱敏工作台.html（单文件，双击即用，无需联网与安装）
"""
import os, re
import time

VERSION = "v2.16.1"

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC_UI = os.path.join(HERE, "ui.html")
SRC_ENGINE = os.path.join(HERE, "engine.js")
SRC_LEXICON = os.path.join(HERE, "lexicon.js")
SRC_PDF = os.path.join(HERE, "pdf.js")
OUT = os.path.join(ROOT, "脱敏工作台.html")
OUT_INDEX = os.path.join(ROOT, "index.html")


def main():
    with open(SRC_UI, encoding="utf-8") as f:
        ui = f.read()
    with open(SRC_ENGINE, encoding="utf-8") as f:
        engine = f.read()
    with open(SRC_LEXICON, encoding="utf-8") as f:
        lexicon = f.read()
    with open(SRC_PDF, encoding="utf-8") as f:
        pdfjs = f.read()

    if "/*__ENGINE__*/" not in ui:
        raise SystemExit("ui.html 里找不到 /*__ENGINE__*/ 占位符")

    stamp = time.strftime("%Y-%m-%d")
    # 词库必须在引擎之前求值（引擎启动时会读取全局 DemaskLexicon）
    out = ui.replace("/*__ENGINE__*/", "/* 引擎内联于 " + stamp + " */\n" + lexicon + "\n" + pdfjs + "\n" + engine)
    out = out.replace("__VERSION__", VERSION)

    # 防御：内联后不能出现会提前闭合脚本的字符串
    if "</script" in (engine + lexicon + pdfjs).lower():
        raise SystemExit("engine.js 中含有 </script 字样，需转义后再内联")

    with open(OUT, "w", encoding="utf-8") as f:
        f.write(out)
    # GitHub Pages 的默认入口，内容与成品一致
    with open(OUT_INDEX, "w", encoding="utf-8") as f:
        f.write(out)

    kb = len(out.encode("utf-8")) / 1024
    print(f"已生成 {OUT}  ({kb:.0f} KB, {VERSION})")

    # 分发包：成品 HTML + 使用说明（文件名用 UTF-8 标记，Windows 解压不乱码）
    import zipfile
    zpath = os.path.join(ROOT, "脱敏工作台-分发包.zip")
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(zipfile.ZipInfo("脱敏工作台.html", date_time=time.localtime()[:6]), out.encode("utf-8"), zipfile.ZIP_DEFLATED)
        with open(os.path.join(HERE, "使用说明.txt"), encoding="utf-8") as f:
            z.writestr(zipfile.ZipInfo("使用说明.txt", date_time=time.localtime()[:6]), f.read().encode("utf-8"), zipfile.ZIP_DEFLATED)
        # 团队/服务器批量处理：命令行版（需要 Node.js 18+），和网页版同一个引擎
        for n in ("cli.js", "engine.js", "lexicon.js", "pdf.js"):
            with open(os.path.join(HERE, n), encoding="utf-8") as f:
                z.writestr(zipfile.ZipInfo("命令行版/" + n, date_time=time.localtime()[:6]), f.read().encode("utf-8"), zipfile.ZIP_DEFLATED)
        z.writestr(zipfile.ZipInfo("命令行版/使用方法.txt", date_time=time.localtime()[:6]), (
            "命令行批量处理（适合团队、内网服务器、定时任务；需要 Node.js 18 以上）\n\n"
            "1) 批量脱敏一个文件夹：\n   node cli.js mask 待处理文件夹 -o 输出文件夹 --vault 项目A.vault.json --names 客户名单.txt\n"
            "2) 只看会替换什么：\n   node cli.js scan 文件或文件夹\n"
            "3) 把 AI 返回的结果还原：\n   node cli.js restore AI结果文件夹 -o 还原文件夹 --vault 项目A.vault.json\n\n"
            "支持 txt/md/csv/tsv/json/log、pdf（输出文字）、docx/xlsx/pptx。\n"
            "名单每行一个，人名写成 人:张三，其余按机构。输出文件夹里有 脱敏记录.csv（不含原文）。\n"
            "vault 文件就是还原对照，请妥善保管，不要和脱敏文件一起发出。全程不联网。\n").encode("utf-8"), zipfile.ZIP_DEFLATED)

    # 浏览器扩展：extension/ + 引擎与词库（同一份代码），版本号与网页版一致
    ext_dir = os.path.join(ROOT, "extension")
    if os.path.isdir(ext_dir):
        import json, shutil
        man = json.load(open(os.path.join(ext_dir, "manifest.json"), encoding="utf-8"))
        nums = [int(x) for x in re.findall(r"\d+", VERSION)] + [0, 0, 0]
        man["version"] = ".".join(str(x) for x in nums[:3])
        epath = os.path.join(ROOT, "脱敏工作台-浏览器扩展.zip")
        with zipfile.ZipFile(epath, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("manifest.json", json.dumps(man, ensure_ascii=False, indent=2))
            for n in sorted(os.listdir(ext_dir)):
                if n in ("manifest.json", "make_icons.py") or n.startswith("."):
                    continue
                z.write(os.path.join(ext_dir, n), n)
            for n in ("engine.js", "lexicon.js"):
                z.write(os.path.join(HERE, n), n)
        # 开发用：解包目录，可在 chrome://extensions 里"加载已解压的扩展程序"
        build_dir = os.path.join(ROOT, "build", "extension")
        shutil.rmtree(build_dir, ignore_errors=True)
        os.makedirs(build_dir)
        with zipfile.ZipFile(epath) as z:
            z.extractall(build_dir)
        print("已生成 浏览器扩展.zip（" + man["version"] + "）")

    # 校验和：发布时附在 Release 里，用户可核对下载的文件没被篡改
    import hashlib
    with open(os.path.join(ROOT, "SHA256SUMS.txt"), "w", encoding="utf-8") as f:
        for name in ("脱敏工作台.html", "脱敏工作台-分发包.zip", "脱敏工作台-浏览器扩展.zip"):
            h = hashlib.sha256(open(os.path.join(ROOT, name), "rb").read()).hexdigest()
            f.write(f"{h}  {name}\n")
    print("已生成 分发包.zip 与 SHA256SUMS.txt")


if __name__ == "__main__":
    main()
