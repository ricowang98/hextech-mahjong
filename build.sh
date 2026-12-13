#!/bin/bash
# 把 web/ + engine/ 打成一个可以直接拖给 Netlify 的静态包
set -e
cd "$(dirname "$0")"

rm -rf dist
mkdir -p dist
cp -R web engine dist/
rm -f dist/web/dev.html dist/web/probe4.html

cat > dist/index.html <<'HTML'
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=./web/">
<title>海克斯日麻</title>
</head>
<body style="background:#070b10;color:#e8f6f3;font-family:sans-serif;padding:40px;text-align:center">
<p>正在进入… 如果没有跳转，<a href="./web/" style="color:#3ff0d8">点这里</a></p>
</body>
</html>
HTML

echo "dist/ 已生成：$(pwd)/dist"
du -sh dist
