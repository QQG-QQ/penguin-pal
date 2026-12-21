# PenguinPal

**1.7.2 · 企鹅小剧场**　右键企鹅打开「动作」，可点播 28 个新动作。双击打开投喂菜单，选择鱼饼、冰淇淋、糖葫芦或月饼。聊天里试试“跳个舞”“表演个魔术”。工作时企鹅会敲电脑、等确认和整理纸张，闲时根据作息、心情和体力挑选活动。关闭视频可使用逐帧回放。

启用 Codex 工作状态与通知后，较长的任务结束时可通过本机 Codex 查询官方账号剩余额度，自动查询至少间隔 15 分钟。剩余不超过 20%、10%、5% 时，企鹅会检查钱袋。也可以在 AI 工具中手动查看额度。方糖是长任务时的陪伴动作，按工作时长触发。

**1.7.1 · 双击打开文件与终端标签移回**　从系统托盘点「远程文件管理」，或打开「桌宠工具箱 → 远程文件」。默认左栏是本机，右栏是远程站点。双击或按回车进入目录、打开文件。选中行以蓝色高亮，Ctrl 多选、Shift 连选、空格切换选择，Ctrl+A 全选当前筛选结果。将选中项拖到另一栏，或点上传、下载。也可从 Windows 资源管理器拖到右栏。确认目标后，队列依次传输。

- 顶栏可选本地与远程双栏、远程目录树或仅远程列表，选择会自动保留。目录树从根目录按需展开。隐藏本地栏后，上传和下载时可以选择本地文件或目录。
- 首次连接请向服务器管理员核对 SHA-256 主机指纹。SSH 与 SFTP 共用站点，可以勾选「记住密码」保存到 Windows 凭据管理器。旧站点首次使用需要重新输入一次。密码留空时优先使用匹配站点的已存密码，否则使用 SSH Agent。新建连接并选择该站点后，可清除或更新密码。删除站点会同时清除其凭据。
- 关闭窗口会隐藏窗口，连接和队列会继续运行。重新打开可查看进度。断开站点请关闭对应标签。退出桌宠前请等待队列完成，未完成的任务不会自动恢复。
- SFTP 支持递归传输和单文件续传。取消或失败时，目标目录可能保留 `.penguin-*.part`。点队列中的重试，或重新连接后选择同一文件和目标目录。程序会逐段比对断点与源文件，匹配后接着写。比对失败时先核对断点内容。已有正式文件和目录不会被合并或覆盖，目录中断可用「同步」补齐缺失项。链接、目录联接和特殊文件不参与递归传输。
- 本地和 SFTP 的 UTF-8 文本、配置和源码可双击编辑，限 2 MiB。保存会校验原内容，检测到其他修改时拒绝覆盖。远程替换需要目录写权限，保留普通权限位，所有者、扩展属性等元数据可能变化。
- 常见文档、图片和压缩包用 Windows 默认应用打开。远程文件先下载到独立临时目录，超过 256 MiB 请手动下载。编辑 SFTP 副本后，先保存并关闭外部应用，再点「回传修改」确认覆盖。点「结束」不会回传，改过的副本将留在临时目录。其他协议仅支持文本预览和打开副本。
- 「同步」按内容比较当前两栏的整个目录树，包含隐藏文件，忽略界面筛选。最多扫描每侧一万项、64 层。默认双向补齐，内容冲突需手动选覆盖方向。定时补缺每 1 到 1440 分钟运行，跳过冲突，不删除任何一侧的文件，单侧删除的文件可能被补回。只在当前桌宠进程与站点连接存续期间有效。请选好工作目录，避免同步个人主目录或私密文件。
- FTP、显式 FTPS（默认端口 21）、WebDAV 和 S3 提供目录浏览和单文件上传下载。FTP 为明文，WebDAV 和 S3 需要 HTTPS。上传前会检查同名文件，避免多个客户端同时写同一路径。上述协议不保存登录信息。
- 用「+ SSH」或「+ 串口」在同一窗口新建标签。拖出已连接的标签或点移出图标可拆成独立窗口。把独立窗口的标签拖到远程文件管理主窗口的可见区域即可合并，也可以直接点「移回主窗口」。移回最后一个标签后，空窗口自动关闭。移动时保留原连接，最多回放最近 512 KiB 输出。手动关闭标签或独立窗口会断开其中的连接。返回文件管理或隐藏主窗口后连接保留。
- 首次打开串口默认 115200、8N1、无流控。成功连接后会记住端口参数和 SSH 站点。勾选「自动连接」后，新建相应类型的终端时尝试连接上次的配置。一个物理串口同时只能由一个会话占用。
- 直接在终端内键入和粘贴，回车发送 CR，方向键、Tab、退格、Ctrl+C 和 ANSI 颜色由终端处理。设备控制输入回显，顶栏调色板可切换地址和状态词的自动高亮。
- 删除是永久操作，仅支持单个文件或空目录。远程权限使用三位八进制，实际效果取决于服务器权限。此版本支持本地盘符和 POSIX 格式的远程路径。

**1.4.1 · 后台学习与显存管理**　自动整理等待 20 条记录或 30 分钟，专用引擎在整理结束后释放模型。智能调度支持单独选择学习模型、调整聊天保留时间，并显示当前任务和预计卸载时间。

**本地模型商店与智能调度**　从系统托盘打开「AI 工具 → 本地 AI」，可浏览 Ollama 和 Hugging Face 的 GGUF 模型，按本机配置选版本、对比评测、安装多个模型，让桌宠与 DeepSeek Harness 按任务自动选择。保留 Codex 和 DeepSeek。见[升级、部署与卸载说明](docs/local-ai.md)。

PenguinPal 基于 Tauri 2 + Vue 3 + Rust。默认以 **Codex 附属桌宠** 启动，提供本地互动、散步、拖放物理、音乐律动和任务状态提示。「聊聊」可在气泡中选择 Codex、DeepSeek 或本地模型对话，并联动陪伴记忆、心情、主动搭话与可选服务器同步；也可打开现有 Codex 窗口继续工作。

新模式的使用、联动安装、数据边界、验证命令和旧模式回退方法见 [Codex 附属桌宠指南](docs/codex-companion.md)。

绘图与微信的入口、资源占用及数据边界见[微信与心情绘图](docs/wechat-mood-art.md)。

下面保留独立助手模式的原有功能和开发文档；该模式需要显式开启 `legacy-assistant`，其中的私有 Codex、语音和电脑控制服务不在默认模式启动。

历史更新 `0.9.21`（普通表情默认二维动漫画风；按请求读取桌宠角色参考图；开放参考重绘与画风参数，隔离旧风格缓存，并兼容升级旧内置默认绘图配置）。本地演练独立执行，手动真发优先排队、可取消且防止重复点击；自动搭话先于下一批记忆整理检查。新增本机工作免打扰开关，默认沿用原策略；共享存档格式与 0.9.6 兼容。新增本地中文召回与解释、记忆强化及版本撤销、旧档案预览导入、七维心情与时间线、心情标记及动作联动、可调随机搭话、演练与手动真发；新增设置和状态随服务器同步与备份保存。多台电脑须都升级本版，旧版不能解析新增扩展字段。修复空闲秒数恒为零导致主动陪伴无法触发的问题，并协调后台同步竞争；主动消息错误可见，不再因未回应减频或暂停。与三个 DSH 插件的已实现能力和未移植部分见[功能对照](docs/companion-sync.md#与三个-dsh-插件的关系)。保留待机无缝循环及唯一待机动画持续播放。桌宠动作、连续视频、音乐律动和抛投按桌宠自己的开关运行，Windows 界面动画设置不再暂停桌宠；桌宠内的减少动态和安全模式继续使用静态预览并停止抛投。默认后台扫描全部可读取的本机 Codex 历史与归档，持久分批整理、原话来源回查，并同步长期记忆及近期对话。新增气泡内直接聊天、自动记忆、带依据的心情变化与主动搭话，并联动本地/SSH 服务器同步、全部本机 Codex 近期对话采集和校验备份导入导出，使用和边界见 [同步说明](docs/companion-sync.md)。修复跟随模式反复重启步行动画、全屏时无条件暂停移动及退出全屏后无法互动的问题；关闭“全屏隐藏”后可继续陪伴。新增音乐打碟与双彩灯：使用豆包 DJ2 原视频，Windows 本地检测播放音频、估计节拍并平滑调速；音乐律动统一跟随播放器及浏览器的实际声音，只保留开关。拖拽投掷、点击互动和 Codex 状态优先。使用方式和识别范围见 [音乐打碟说明](docs/music-dj.md)。保留原有豆包动作、24fps 视频/PNG 回退及旧版升级迁移，安装方式见 [安装与升级指南](docs/windows-companion-install.md)。

## 技术栈

- 前端：Vue 3 + TypeScript + Vite
- 客户端容器：Tauri 2
- 后端：Rust
- 动画：Lottie + 企鹅 PNG 资源
- 语音识别：Web Speech / 本地 Whisper (`whisper-rs`)
- 音频采集：cpal
- 旧助手内部桌面工具：Windows API / UI Automation

## 当前功能

### 桌宠体验

- 透明、置顶、无边框桌宠窗口
- 企鹅多状态展示：待机、聆听、思考、说话、警戒
- 可拖动，并自动记住主窗口位置
- 靠屏幕边缘自动停靠，支持左侧、右侧和顶部停靠状态
- 托盘图标与菜单：显示/隐藏、设置、退出
- 独立窗口视图：设置页、气泡消息、投研简报

### 聊天与模型

- 聊天输入、消息历史、今日回复历史
- 输入历史上/下切换
- Slash command：

```text
/help
/windows list
/window focus <title>
/clipboard read
/pending list
/confirm
/cancel
/type <text>
/hotkey <keys>
/click <x> <y> [button]
/model
/model list
/model set <name>
/history
/clear
/settings
```

- Provider 配置：
  - Mock
  - Codex CLI
  - OpenAI
  - Anthropic
  - OpenAI-compatible
- Codex CLI 私有运行时与私有登录目录
- Codex CLI 登录状态检测、启动登录、重新登录
- Codex 自动更新与手动更新

### 语音能力

- Web Speech 语音输入
- 本地 Whisper 语音识别
- 连续监听与按键说话模式
- 默认按键说话快捷键：`CommandOrControl+Alt+Space`
- 系统 TTS 语音播报回复
- Whisper 模型下载、加载、卸载、删除

支持的 Whisper 模型：

| 模型 | 大小 | 说明 |
| --- | --- | --- |
| Tiny | 75MB | 速度最快，准确率较低 |
| Base | 142MB | 推荐，平衡速度和准确率 |
| Small | 466MB | 准确率更高 |
| Medium | 1.5GB | 高准确率 |
| Large | 2.9GB | 最高准确率 |

模型文件保存在：

```text
%APPDATA%/com.penguinpal.app/whisper-models/
```

### 旧助手内部桌面工具

仅在显式启用的旧助手中使用。对外 HTTP 控制服务和外部 Agent 反应租约已移除，不再监听本机控制端口。内部工具仍通过主窗口 IPC 和权限确认调用。

内部工具能力：

- 列出窗口、聚焦窗口
- 打开白名单应用：记事本、计算器、资源管理器、画图、系统设置
- 读取剪贴板文本
- 输入单行文本
- 发送快捷键
- 截图当前活动窗口
- 滚动活动窗口或指定坐标
- 通过 Windows UI Automation 查找元素
- 读取元素文本
- 等待元素出现
- 点击坐标或 UI 元素
- 设置 UI 元素文本

高风险写操作会进入待确认流，用户确认后才会执行。

### Shell Agent 权限

Shell Agent 权限和桌面控制权限分离。可以独立开关：

- 命令执行
- 文件修改
- 文件删除
- 网络访问
- 系统级操作
- 权限有效时长

### 长期记忆

- 长期记忆管理面板
- 稳定记忆、候选记忆、冲突记忆
- 记忆刷新与维护
- 记忆导出和导入
- 删除记忆
- 提升候选记忆
- 解决冲突记忆
- 历史归档搜索与回忆预览

### 本地投研模式

- 独立投研简报窗口
- 自选股票 / ETF / 基金统一研究
- 每日启动弹出投研简报
- 气泡提醒
- AI 自动分析与分段展示
- 自选资产涨跌图表
- 名称输入与代码输入的 best-effort 解析
- 研究主题、习惯笔记、决策框架配置
- 联动长期记忆记录研究习惯

### Agent 路线能力

设置页中已经提供这些 Agent 能力入口：

- 插件 / MCP 工具目录扫描
- 文档导入本地知识库
- 文档内容写入长期记忆
- 浏览器自动化任务草案队列
- 本地语音闭环配置：唤醒词、本地 TTS、离线 LLM fallback

其中浏览器自动化目前主要是任务入口和队列能力，完整执行器仍属于后续扩展方向。

### 更新与健康检查

- 软件更新检查
- 打开适合当前平台的 GitHub Release 安装包
- 启动时自动检查软件更新开关
- 启动时自动更新 Codex 开关
- 健康检查：
  - Codex CLI
  - Whisper 模型
  - 麦克风
  - 插件 / MCP 工具层
  - 文档记忆
  - 浏览器自动化入口
  - 本地语音闭环
  - 长期记忆

软件更新发布仓库：

```text
https://github.com/QQG-QQ/penguin-pal/releases
```

## 快速开始

### 环境要求

- Node.js 20+
- Rust stable，建议 1.78+
- Windows 10 1903+，当前目标平台
- Visual Studio Build Tools，包含 Desktop C++ 与 Windows SDK
- LLVM/Clang + CMake，供 `whisper-rs` 使用，首次构建时可自动安装

### 安装依赖

```bash
npm install
```

### 开发运行

```bash
npm run tauri:dev
```

首次运行会自动准备项目私有 Codex 运行时，并自动检测/安装 LLVM 与 CMake 到 `src-tauri/` 下。MSVC 编译器和 Windows SDK 仍需通过 Visual Studio Build Tools 预先安装。

如果 PowerShell 执行策略拦截了脚本，可改用：

```bash
npx.cmd tauri dev
```

### 前端开发

```bash
npm run dev
```

该命令只启动 Vite 前端。没有 Tauri 后端时，部分能力会进入浏览器调试 fallback。

### 构建前端

```bash
npm run build
```

### 仅编译后端

```bash
cd src-tauri

# 首次需要安装 LLVM 和 CMake
powershell -ExecutionPolicy Bypass -File setup-llvm.ps1
powershell -ExecutionPolicy Bypass -File setup-cmake.ps1

# 编译
cargo build
```

### 打包构建

```bash
npm run tauri:build
```

如果 Windows `release` 打包阶段出现这类错误：

- `failed to mmap rmeta metadata`
- `found invalid metadata files`
- `页面文件太小，无法完成操作`

可先清理 release 构建产物后重试：

```bash
cd src-tauri
cargo clean --release

cd ..
npm run tauri:build
```

当前打包脚本在 Windows 发布模式下会自动改成单并发 Cargo，以降低 `rmeta` 损坏和分页文件压力导致的编译失败概率。如果仍然报相同错误，需要增大 Windows 虚拟内存，也就是页面文件。

## 目录结构

```text
penguin-pal/
├─ src/                       # Vue 前端
│  ├─ App.vue                 # 主界面与交互编排
│  ├─ components/             # UI 组件
│  ├─ lib/                    # 前端桥接、命令解析、模型目录、桌宠布局
│  └─ types/                  # TypeScript 类型
├─ src-tauri/                 # Rust + Tauri 后端
│  ├─ src/
│  │  ├─ agent/               # Agent 路由、规划、执行、测试循环
│  │  ├─ ai/                  # Provider、guardrails、AI 记忆
│  │  ├─ audio/               # Whisper、录音、TTS、模型管理
│  │  ├─ codex_config/        # Codex 私有配置
│  │  ├─ control/             # 本地控制服务与 Windows 控制适配
│  │  ├─ memory/              # 长期记忆存储、检索、维护
│  │  ├─ permission/          # 权限授予与检查
│  │  ├─ rule_engine/         # 规则生成与解析
│  │  ├─ security/            # 审计、OAuth、安全策略
│  │  ├─ shell_agent/         # Shell Agent 权限与执行器
│  │  ├─ lib.rs               # Tauri 命令入口与主流程
│  │  ├─ main.rs              # 程序入口
│  │  ├─ tray.rs              # 托盘逻辑
│  │  └─ window.rs            # 窗口行为
│  ├─ capabilities/           # Tauri 权限能力配置
│  ├─ resources/              # 内置资源，例如 Codex 运行时
│  ├─ setup-llvm.ps1          # LLVM 安装脚本
│  ├─ setup-cmake.ps1         # CMake 安装脚本
│  └─ tauri.conf.json         # Tauri 配置
├─ docs/                      # 设计与接口文档
├─ penguin/                   # 企鹅图像资源
├─ public/animations/         # Lottie 动画
├─ scripts/                   # 构建、运行时准备和发布脚本
└─ package.json
```

## 安全边界

- AI API 调用由 Rust 后端发起，避免前端直接暴露密钥
- API Key 默认只保留在运行期内存中，不写入磁盘明文
- 桌面动作必须通过白名单动作网关
- 高风险动作必须人工确认，并写入审计日志
- 本地控制层按权限等级区分只读、低风险写、高风险写
- 已移除旧助手对外 HTTP 控制接口及外部 Agent 反应租约
- 旧助手 Doctor 诊断覆盖 MCP 和应用数据目录，并提供脱敏摘要
- Tauri WebView 启用显式 CSP，默认禁止外部脚本、框架和对象内容
- Shell Agent 权限独立控制，默认不授予任意命令能力
- Codex CLI 即使使用内置私有运行时，也不能绕过 PenguinPal 的动作网关

## 构建依赖说明

`whisper-rs` 需要 LLVM/Clang、CMake、MSVC C++ 工具链和 Windows SDK。项目已配置本地自动安装 LLVM/CMake：

- `npm run tauri:dev`：自动检测并安装 LLVM、CMake，并准备开发用 Codex 私有运行时
- `cargo build`：需先运行 `setup-llvm.ps1` 和 `setup-cmake.ps1`

安装位置已加入 `.gitignore`：

- LLVM：`src-tauri/.llvm/`，约 400MB
- CMake：`src-tauri/.cmake/`，约 50MB
- 开发私有 Codex 运行时：`src-tauri/.codex-runtime/`

## 相关文档

- [Windows 安装与启动](docs/windows-companion-install.md)
- [桌宠反应协议](docs/pet-reactions.md)
- [桌宠内置 Codex 运行时](docs/embedded-codex-runtime.md)
- [Windows 烟测基线](docs/windows-smoke-baseline.md)
- [角色形象再生成说明](docs/character-regeneration.md)
- [Codex 开发衔接说明](CODEX_GUIDE.md)

## 许可证

PenguinPal 采用 [MIT + NO CLAUDE License（MITNC-1.0）](LICENSE)，协议来自 [the-shop/mitnc](https://github.com/the-shop/mitnc)。除 Anthropic, PBC 及协议列明的其他排除对象外，用户可按协议使用、修改、分发和销售本项目。第三方组件和素材遵循各自的许可证。
