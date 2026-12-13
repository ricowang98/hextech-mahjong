#!/bin/bash
# 改完游戏后跑这个：打包 -> 同步源码和 docs/ -> 推送 -> Pages 自动更新
set -e
cd "$(dirname "$0")"

./build.sh

if [ ! -d .deploy/.git ]; then
  rm -rf .deploy
  git clone --depth 1 https://github.com/ricowang98/hextech-mahjong.git .deploy
fi

# 源码
for d in engine web test; do
  mkdir -p ".deploy/$d"
  rsync -a --delete --exclude .DS_Store "$d/" ".deploy/$d/"
done
cp build.sh deploy-github.sh README.md .deploy/
rm -f .deploy/index.html

# 发布产物
mkdir -p .deploy/docs
rsync -a --delete --exclude .DS_Store dist/ .deploy/docs/

cat > .deploy/.gitignore <<'IGN'
dist/
.deploy/
node_modules/
.DS_Store
IGN

cd .deploy
git config user.name "ricowang98"
git config user.email "ricowang98@users.noreply.github.com"
git add -A
if git diff --cached --quiet; then
  echo "线上已经是最新，无需更新"
  exit 0
fi
git commit -m "update $(date '+%Y-%m-%d %H:%M')"
git -c http.version=HTTP/1.1 push || {
  echo ""
  echo "推送失败：GitHub 网络波动。过一会儿重新跑 ./deploy-github.sh 即可（本地改动不会丢）。"
  exit 1
}
echo ""
echo "已更新：https://ricowang98.github.io/hextech-mahjong/"
