# 上传 GitHub 仓库

本仓库已初始化 Git 并生成初始提交。由于当前环境没有 GitHub CLI、GitHub Token 或已授权的 SSH 公钥，无法代替你登录并创建远程仓库。

## 方式 A：GitHub CLI（推荐）

```bash
cd /home/qhq/桌面/教具/逻辑门电流粒子模拟器
gh auth login
gh repo create currentstar-lab --public --source=. --remote=origin --push
```

## 方式 B：先在网页创建空仓库，再用 HTTPS 推送

1. 在 GitHub 网页新建空仓库（例如 `currentstar-lab`，不要勾选 README/License/.gitignore）。
2. 执行：

```bash
cd /home/qhq/桌面/教具/逻辑门电流粒子模拟器
git remote add origin https://github.com/<你的用户名>/currentstar-lab.git
git branch -M main
git push -u origin main
```

首次推送会提示输入用户名与 Personal Access Token（不是密码）。

## 方式 C：SSH

把 `~/.ssh/id_ed25519.pub` 添加到 GitHub → Settings → SSH and GPG keys，然后：

```bash
cd /home/qhq/桌面/教具/逻辑门电流粒子模拟器
git remote add origin git@github.com:<你的用户名>/currentstar-lab.git
git push -u origin main
```

## 推送后自动构建

`.github/workflows/build.yml` 会在 push / Pull Request 时自动：

- 运行 Python 单元测试
- 运行 Linux C++ 测试
- 交叉编译 Windows x64 / x86 可执行文件
- 构建 Android APK
- 上传构建产物为 GitHub Actions Artifacts
