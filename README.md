# 暗夜狼人 · AI 语音法官与线下面杀助手

叶柱成（[Jonden-ye](https://github.com/Jonden-ye)）的 AI 辅助开发与产品落地案例。

[在线体验](https://werewolf.jondenye.cn/)（线上版本可能与本仓库不同）

## 解决什么问题

线下狼人杀的法官需要同时记规则、管理投票、控制音乐并提示玩家发言。本项目将这些任务整合到网页总控台，玩家用手机扫码参与，真人法官控制现场节奏。

「AI 法官」指语音播报体验：游戏裁决由服务端确定性规则引擎完成，运行时无需大模型 API Key。

## 主要功能

- 手机扫码入房、身份分发、角色配置与断线恢复。
- 真人法官不占玩家名额，拥有独立总控视图。
- 夜间行动、白天发言、上警竞选、放逐投票、平票 PK 与结算复盘。
- 线下面杀导演模式、法官演练、固定语音、场景音乐与播报队列。
- 自由发言不限时，手动确认阶段推进。
- SQLite 保存房间与战绩，按玩家身份裁剪接口与 WebSocket 信息。

## 技术架构

| 层次 | 技术 | 职责 |
| --- | --- | --- |
| 前端 | React 19 + TypeScript | 手机玩家界面与法官总控 |
| 后端 | Node.js + Express | 房间、权限与游戏操作 |
| 实时通信 | WebSocket | 状态同步与重连 |
| 规则 | 服务端规则引擎 | 行动结算、投票与胜负 |
| 数据 | Node 内置 SQLite | 房间状态与战绩持久化 |
| 音频 | Howler + 静态音频 | 台词队列与场景音乐 |

## 本地启动

推荐 Node.js 24 与 npm。

```bash
git clone https://github.com/Jonden-ye/night-werewolf.git
cd night-werewolf
npm ci
npm run build
npm start
```

访问 http://localhost:8790 。手机连接同一 Wi-Fi 后使用电脑局域网地址访问，需允许对应端口通过防火墙。默认数据写入 `data/`，可通过 `DATA_DIR` 环境变量调整。

## 验证与当前边界

2026-12-09：源代码版本 `adc62ad` 的类型检查、构建与 33 项基础测试通过（规则 12、房间接口 12、线下流程 7、音频 2）。测试使用独立临时数据库。

```bash
npm run typecheck
npm run build
npm test
```

PowerShell 下可显式隔离测试数据：

```powershell
$env:DATA_DIR = Join-Path $env:TEMP ('werewolf-test-' + [guid]::NewGuid())
npm test
```

- 尚未以本次检查证明 iPhone、Android、微信、蓝牙音箱、锁屏及来电中断体验通过。
- 音频需要浏览器允许播放，首次通常需要点击启用声音。
- 单进程 SQLite 架构不等于已经验证大规模公网并发。
- `verify:audio` 需要额外媒体工具与浏览器环境。
- 本仓库为独立展示快照，排除了玩家数据库、部署专用脚本、缓存与历史 Git 记录。

## 素材与许可

音频来源见 [素材清单](public/assets/audio/LICENSES.md)。第三方素材遵循各自许可。项目整体暂未授予开源许可证，公开展示不代表所有代码、美术和音频均可无限制商用。

