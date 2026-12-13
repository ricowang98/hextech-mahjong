# 海克斯日麻 · Hextech Mahjong

立直麻将 + 海克斯强化的网页游戏。你坐东家，另外三家是 AI，每局开始三选一抽强化。

**在线玩：** https://ricowang98.github.io/hextech-mahjong/

- 纯前端，无需后端
- 日麻规则：摸打、吃碰杠、立直、一发、里宝、流局、被飞
- 番符点数计算（与 Python 日麻库交叉验证过 9000+ 手牌）

## 本地跑

```bash
node server.mjs          # http://127.0.0.1:8787/
```

或者直接打静态包：

```bash
./build.sh               # 生成 dist/
cd dist && python3 -m http.server 8000
```

## 更新线上

改完 `engine/` 或 `web/` 之后：

```bash
./deploy-github.sh
```

它会重新打包、同步源码和 `docs/`、提交并推送到 GitHub。GitHub Pages 从 `docs/` 发布，大约 1 分钟后生效，链接不变。

## 仓库结构

```
hextech-mahjong/
├── engine/          # 规则引擎源码（牌、向听、番符、对局、AI、卡池）
├── web/             # 界面源码（ui.js / app.js / style.css）
├── test/            # 测试与自对弈
├── build.sh         # 打包 -> dist/
├── docs/            # 打包产物，GitHub Pages 的发布目录
└── server.mjs       # 本地静态服务器
```

## 测试

```bash
node test/selfplay.mjs 20        # 自对弈，查崩溃和规则错误
node test/augments-test.mjs      # 强化卡效果
node test/compare.mjs            # 番符与 Python 参考实现对比（需要 .oracle）
```

旧的小程序 / 线下房间版本已经归档到工作区的 `archive/`，不再维护。
