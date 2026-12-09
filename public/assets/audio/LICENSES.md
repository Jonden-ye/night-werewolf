# 暗夜狼人 V3.0 音频资源来源与授权清单 (`LICENSES.md`)

生成/核查日期：2026-12-07（北京时间）  
静态资源目录：`public/assets/audio/`  
索引与校验清单：`public/assets/audio/manifest.json`

本目录仅托管经过授权核查与人工/工具审听的纯静态 MP3 音频文件。**生产服务器不部署任何 TTS、ASR 或音乐生成模型，也不在游戏运行时调用外部生成接口。**

---

## 一、六场景背景音乐（`public/assets/audio/bgm/`）

全部曲目均选自 [OpenGameArt.org](https://opengameart.org/) 明确标记为 **CC0 1.0 Universal (Public Domain Dedication)** 的纯器乐作品（无歌词、无突兀惊吓音效），并在开发机使用 FFmpeg 完成首尾等功率交叉淡化（3.0s–3.5s 无缝循环接缝处理）、统一响度校准（`-20.9` 至 `-22.5 LUFS`）及 `112 kbps` 双声道 MP3 编码。

| 授权记录 ID | 场景 ID / 名称 | 文件路径 | 原始曲名 | 作者 | 许可证 | 来源链接 | 获取日期 | 修改说明 | 署名义务 |
|---|---|---|---|---|---|---|---|---|---|
| `oga-medieval-exploration` | `lobby` · 古堡序章 | `/assets/audio/bgm/lobby.mp3` | *Medieval: Exploration* | RandomMind | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/medieval-exploration | 2026-12-07 | 截取 72s 器乐段落，做 3.0s 首尾无缝交叉淡化并校准至 -21.4 LUFS | 无强制署名义务（本表致谢原作者） |
| `oga-night-of-the-streets` | `night` · 暗夜降临 | `/assets/audio/bgm/night.mp3` | *Night of the Streets [Horror/Suspense]* | nene | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/night-of-the-streets-horrorsuspense | 2026-12-07 | 截取 76s 低频弦乐与风声段落，做 3.5s 首尾无缝交叉淡化并校准至 -22.5 LUFS | 无强制署名义务（本表致谢原作者） |
| `oga-rise-of-the-early-dawn` | `dawn` · 黎明曙光 | `/assets/audio/bgm/dawn.mp3` | *Rise Of The Early Dawn* | Umplix | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/rise-of-the-early-dawn | 2026-12-07 | 截取 68s 暖色木管弦乐段落，做 3.0s 首尾无缝交叉淡化并校准至 -21.5 LUFS | 无强制署名义务（本表致谢原作者） |
| `oga-lament-warriors-soul` | `vote` · 放逐审判 | `/assets/audio/bgm/vote.mp3` | *Fantasy: Lament for a Warrior's Soul* | RandomMind | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/fantasy-lament-for-a-warriors-soul | 2026-12-07 | 截取 68s 克制缓拍鼓点与拨弦段落，做 3.0s 首尾无缝交叉淡化并校准至 -21.4 LUFS | 无强制署名义务（本表致谢原作者） |
| `oga-fantasy-orchestral-theme` | `good_win` · 好人凯旋 | `/assets/audio/bgm/good_win.mp3` | *Fantasy Orchestral Theme* | Joth | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/fantasy-orchestral-theme | 2026-12-07 | 截取 46s 起 64s 温暖管弦高潮段，做 3.0s 首尾无缝交叉淡化并校准至 -20.9 LUFS | 无强制署名义务（本表致谢原作者） |
| `oga-sad-orchestral-theme` | `wolf_win` · 血月终章 | `/assets/audio/bgm/wolf_win.mp3` | *Sad orchestral theme* | AlaNDGT | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://opengameart.org/content/sad-orchestral-theme | 2026-12-07 | 截取 54s 起 64s 暗调弦乐与钢琴终曲段，做 3.0s 首尾无缝交叉淡化并校准至 -21.0 LUFS | 无强制署名义务（本表致谢原作者） |

---

## 二、游戏短音效（`public/assets/audio/sfx/`）

短音效仅在指定法官主控设备播放（播报语音期间自动屏蔽/降级，玩家手机静音），全部采用 **CC0 1.0 Universal** 授权素材与项目自制程序化谐波合成音频：

| 授权记录 ID | 音效 ID / 用途 | 文件路径 | 来源与作者 | 许可证 | 来源链接 | 获取日期 | 修改说明 | 署名义务 |
|---|---|---|---|---|---|---|---|---|
| `kenney-ui-audio` | `deal` · 发牌轻响 | `/assets/audio/sfx/deal.mp3` | Kenney *UI Audio* (`switch10.wav`) | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://kenney.nl/assets/ui-audio · [镜像](https://github.com/Calinou/kenney-ui-audio) | 2026-12-07 | 3.8 kHz 低通柔化、增益校准并转 96 kbps 单声道 MP3 | 无强制署名义务 |
| `self-cc0-synth` | `nightfall` · 夜幕低垂 | `/assets/audio/sfx/nightfall.mp3` | 本项目开发机 Python/NumPy 程序化谐波合成（D 小调低频弦风过渡） | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | 本地原创生成（`public/assets/audio/sfx/nightfall.mp3`） | 2026-12-07 | 1.2 kHz 低通包络与 200ms 尾部静音，转 96 kbps 单声道 MP3 | 自有公有领域 |
| `self-cc0-synth` | `daybreak` · 破晓晨钟 | `/assets/audio/sfx/daybreak.mp3` | 本项目开发机 Python/NumPy 程序化谐波合成（D4 古铜晨钟泛音列） | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | 本地原创生成（`public/assets/audio/sfx/daybreak.mp3`） | 2026-12-07 | 指数自然衰减与 200ms 尾部静音，转 96 kbps 单声道 MP3 | 自有公有领域 |
| `kenney-interface-sounds` | `vote_open` · 开启投票 | `/assets/audio/sfx/vote_open.mp3` | Kenney *Interface Sounds* (`bong_001.wav`) | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://kenney.nl/assets/interface-sounds · [镜像](https://github.com/Calinou/kenney-interface-sounds) | 2026-12-07 | 电平衰减 -3 dB、补静音保护，转 96 kbps 单声道 MP3 | 无强制署名义务 |
| `kenney-interface-sounds` | `vote_close` · 封票落定 | `/assets/audio/sfx/vote_close.mp3` | Kenney *Interface Sounds* (`bong_001.wav`) | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | https://kenney.nl/assets/interface-sounds · [镜像](https://github.com/Calinou/kenney-interface-sounds) | 2026-12-07 | 下移纯四度音高以形成沉稳落槌感，转 96 kbps 单声道 MP3 | 无强制署名义务 |
| `self-cc0-synth` | `victory` · 终局揭晓 | `/assets/audio/sfx/victory.mp3` | 本项目开发机 Python/NumPy 程序化谐波合成（D4/A4 → D5 五度八度和弦钟声） | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | 本地原创生成（`public/assets/audio/sfx/victory.mp3`） | 2026-12-07 | 双音柔和衰减与 220ms 尾部静音，转 96 kbps 单声道 MP3 | 自有公有领域 |

---

## 三、法官固定配音（`public/assets/audio/voice/`，授权记录 ID：`qwen3-tts-dark-master`）

- **选定音色：** 第三轮用户确认的 A 套原创虚构音色「暗夜之主」（原创纯文本音色描述生成，**未采集、未上传任何真人配音员或公众人物录音，未模仿任何真实人物**）。
- **模型代码与权重许可：**
  - 代码库：[QwenLM/Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) — **Apache-2.0**
  - 音色设计模型权重：[Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) — **Apache-2.0**
  - 音色延续克隆模型权重：[Qwen/Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base) — **Apache-2.0**（以本批原创生成的 `werewolf_A_dark_master_ref.wav` 为唯一参考干声保持全套说话人一致）
- **生成环境与输出权属说明：**
  - 音频于 2026-12-07 通过 [Qwen 官方 Hugging Face Space](https://huggingface.co/spaces/Qwen/Qwen3-TTS) 离线合成，后期仅在开发机使用 FFmpeg 执行首尾呼吸杂音修剪、`-23.5 ± 0.5 LUFS` 响度统一、60ms 前导静音与 300ms 尾部静音（防蓝牙音箱吞尾字），输出 24 kHz 单声道 96 kbps 干声 MP3。
  - 按 `voice_samples/LICENSES.md` 口径区分模型许可证与托管输出条款：Apache-2.0 为模型代码与开放权重许可证；通过 Hugging Face Space 托管推理所得音频遵守 [Hugging Face 服务条款](https://huggingface.co/terms-of-service) 及届时适用的 AI 合成内容标识规范。正式公开发布前如切换为自有 GPU 离线运行开放权重或阿里云百炼商用账号，可更新本节发布记录。
- **审核状态（共 47 条固定台词）：**
  - **`approved`（27 条流程话术）：** 已逐条完成人工/多模态全长听审、ASR 文本一致性复核、首尾波形包络检查及 SHA-256 哈希固化，现已部署于 `public/assets/audio/voice/*.mp3`。
  - `witch_open` 使用同一份「暗夜之主」参考干声，经 Qwen3-TTS Base 1.7B 单独合成。
  - `day_speech` 从「暗夜之主」原录音中保留完整首句，统一响度并添加尾部静音。
  - **`approved`（20 条玩家发言点名 `speak_1.mp3` – `speak_20.mp3`）：** 由同音色「暗夜之主」干声母带 `audio (2).wav` 按静音边界精准切分，统一做 `-23.5 LUFS` 双遍响度校准、60ms 前导静音与 300ms 尾部静音，输出 24 kHz 单声道 96 kbps MP3。

---

## 四、前端音频播放库授权

| 组件 | 版本 | 许可证 | 来源链接 |
|---|---|---|---|
| `howler` (Howler.js) | 2.2.x | **MIT License** | https://github.com/goldfire/howler.js |
