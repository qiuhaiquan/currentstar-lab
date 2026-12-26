# CurrentStar Lab 更新服务器

部署于 `qhq-webside.cc:18765`，端口经检查未被占用（服务器已有 80/443/3000/3001/3081/8080/8091/18765 之外等多种服务）。

## 文件结构

```text
/home/qhq/currentstar-updates/
├── server.py              # 更新服务（stdlib HTTP，带 CORS 与 Range）
├── manifest.json          # 版本清单
└── files/
    ├── 2.0.0/{web,windows-x64,windows-x86,android,python}/...
    └── 2.1.0/{web,windows-x64,windows-x86,android,python}/...
```

## 接口

- `GET /health` → 健康检查
- `GET /manifest.json` → 版本与平台文件清单（`Cache-Control: no-store`）
- `GET /files/<version>/<platform>/<file>` → 下载产物
- `GET /plugins/` → 网页版插件市场（浏览、搜索、ZIP / 清单+JS / Git 仓库上传）
- `GET /plugins/developer.html` → 插件开发者 API 文档
- `GET /plugins/marketplace.json` → 插件市场清单
- `GET /plugins/packages/<id>/<file>` → 服务器托管的已上传插件文件
- `POST /api/plugins/upload` → 上传插件（`type: zip / files / repo`，自动更新市场清单）
- `GET /api/plugins/fetch?url=<encoded>` → 远程 Git 插件文件代理（仅允许 GitHub / Gitee / GitLab / jsDelivr 等常见域名，最大 2MB）

客户端默认地址：`http://qhq-webside.cc:18765`

## systemd 服务

`/etc/systemd/system/currentstar-update.service`：

```ini
[Unit]
Description=CurrentStar Lab Update Server
After=network.target

[Service]
Type=simple
User=qhq
WorkingDirectory=/home/qhq/currentstar-updates
ExecStart=/usr/bin/python3 /home/qhq/currentstar-updates/server.py --host 0.0.0.0 --port 18765 --root /home/qhq/currentstar-updates
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

使用 `scripts/deploy_update_server.sh` 可重复部署。

发布/更新版本使用 `scripts/publish_update.py`（示例）：

```bash
python3 scripts/publish_update.py --version 2.1.0 --channel stable \
  --notes '版本说明' --released-at 2026-12-26 \
  --artifact web=web/index.html \
  --artifact android=android/CurrentStarLab-android.apk \
  --artifact windows-x64=release/CurrentStarLab-win64.exe \
  --artifact windows-x86=release/CurrentStarLab-win32.exe \
  --artifact python=release/currentstar_lab-2.1.0-py3-none-any.whl
```

注意：2.0.0 的 Web / Python 包已重新发布为内置设置页与更新器的版本，确保在应用内切回旧版后仍能再次切换。生成其他历史版本 Web 包可使用：

```bash
python3 scripts/inject_web_plugins.py --version 2.0.0 --output /tmp/index-2.0.0.html
```
