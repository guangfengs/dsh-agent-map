# dsh-agent-map

**一眼看清 Agent 正在干什么、刚刚干完了什么。**

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 右侧边栏里的一个标签页：把当前会话画成一张**实时地图**——上下文核心周围九个站点，每次工具调用有光点飞出、结果回来时有光点返回；第二个页面把这一轮画成**流程图**；下方是刚发生的事件流。

[中文](#中文) · [English](#english)

[![npm](https://img.shields.io/npm/v/dsh-agent-map.svg)](https://www.npmjs.com/package/dsh-agent-map)
[![CI](https://github.com/guangfengs/dsh-agent-map/actions/workflows/ci.yml/badge.svg)](https://github.com/guangfengs/dsh-agent-map/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/dsh-agent-map.svg)](./LICENSE)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-3b82f6)](#环境要求)

![右侧边栏里的地图 / The map in the right sidebar](docs/preview.png)

---

## 中文

### 为什么用它

- **不用翻日志。** 一轮工作长什么样，地图上一眼就有：谁在忙、忙了多久、卡在哪一步。
- **失败和长调用会自己冒出来。** 失败的调用把站点标红，标题栏保留计数，直到你下一次发消息；运行中的站点有时钟指针，调用越久弧越长。
- **上下文和 token 就在眼前。** 中间的数字是上一次模型回复占用的上下文，标题栏是本次会话累计用掉的 token（悬停看输入/输出明细）。
- **安静。** 空闲时没有任何定时器和动画在跑。不联网、数据不出本机、运行时零依赖。

### 你会看到什么

- **九个站点** — 你、文件、终端、网络、子代理、技能、记忆、工具、钩子。每次工具调用都会走到对应站点；钩子、命令和子代理也会点亮自己的站点，看到的是一轮工作的形状，而不是一条扁平日志。
- **脉冲** — 调用开始时一道光沿连线飞出，运行期间连线持续流动，结果返回时一个光点飞回核心并在站点上激起一圈涟漪。并发调用会在连线旁标 `×N`。
- **站点配色** — 亮起的站点和它的连线使用自己的颜色，忙起来的会话可以只看颜色。
- **时钟指针** — 运行中的站点外有两条细指针，内圈一分钟一圈、外圈十分钟一圈，长调用一眼看出更长的弧。
- **上下文核心** — 配置了窗口大小时显示进度环（70% 变琥珀、90% 变红）。
- **流程图页** — 当前这一轮画成一张图：上面是你的提示词，中间是模型，两边是它用到的站点。一条线代表一个方向的往来，重复走同一段会加粗并标 `×N`，实线是调用、虚线是返回；每个框里写着站名、工具、最后的参数和耗时。
- **事件流** — 一行一个事件，`●` 运行中、`·` 完成、`✕` 失败、`◆` 模型，右侧是耗时和 token 增量。
- **暂停动效** — 暂停后是真的静止：没有脉冲和扫光，时钟指针停在当前进度。系统开启「减弱动效」时默认就是暂停状态。

流程图页长这样：

![流程图 / The flow page](docs/preview-flow.png)

跟随应用主题，暗色模式：

![暗色模式 / Dark mode](docs/preview-dark.png)

### 安装

```sh
dsh plugin --profile <profile> add dsh-agent-map
```

已发布到 npm（[`dsh-agent-map`](https://www.npmjs.com/package/dsh-agent-map)），上面这一行就够了；也可以加 `github:guangfengs/dsh-agent-map` 直接从本仓库安装同一个 bundle。

重启宿主（Host 半边要注册一个会话投影），打开右侧边栏，点 **+** 选择「活动地图」。DSH 桌面版的**插件**页面里也能看到这个 bundle，可以直接开关。

标签页按会话独立：每个会话有自己的地图，面板会记住它是否展开过。窄到 360px 的侧边栏也能用：

![窄侧边栏 / Narrow sidebar](docs/preview-narrow.png)

### 配置

Bundle 补丁接受两个选项：

```yaml
- insert:
    - id: dsh-agent-map
      name: dsh-agent-map
      config:
        rows: 120          # 投影中保留的活动行数
        contextWindow: 0   # 上下文环使用的 token 窗口；0 表示显示原始数字
```

### 实现

Host 半边注册一个会话投影单元（`agentMap`），把持久会话日志——轮次、步骤、工具调用与结果、模型选择、上下文压缩、后台任务、钩子、命令、子代理——折叠成一个很小、有上限的纯 JSON 状态。浏览端订阅这个投影并渲染，自己从不重扫会话日志。

折叠函数是纯函数，有 17 项单元测试（`npm test`），CI 在 Node 18 / 20 / 22 上跑。

### 常见问题

- **会拖慢会话吗？** 投影有上限（默认 120 行），每个事件只做一次线性的折叠；面板空闲时不跑任何定时器。
- **数据会上传吗？** 不会。没有任何网络请求；提示词和命令的片段只保存在本机的投影检查点和面板里。
- **语言怎么切？** 跟随宿主语言，中英都支持。

### 环境要求

- DSH `0.2.2-rc.5` 或更新版本（用到右侧边栏标签 API 和投影的 `wire` 契约）。
- 带右侧边栏的宿主（`dsh web`、DSH 桌面版）。

### 反馈

有问题或想要的功能，请开 [issue](https://github.com/guangfengs/dsh-agent-map/issues)。

### 许可

MIT。

---

## English

### Why

- **No log digging.** The shape of a turn is on screen at a glance: who is busy, for how long, and where it is stuck.
- **Failures and long calls announce themselves.** A failed call marks its station red and the header keeps a count until your next message; a running station has clock hands, so a longer call draws a longer arc.
- **Context and tokens in view.** The number in the middle is the context the last model response occupied; the header shows the tokens this session has used so far (hover for the input/output split).
- **Quiet.** An idle panel runs no timers and no animations. No network access, no data leaves the machine, and no runtime dependencies.

### What you see

- **Stations** — you, files, shell, web, agents, skills, memory, tools, hooks. Every tool call is routed to the station it belongs to, and hooks, commands and subagents light up their own, so a session looks like a shape of work rather than a flat log.
- **Pulses** — a comet flies down the spoke when a call starts; the spoke keeps flowing while it runs, a dot comes back when the result lands, and the station ripples on arrival. Concurrent calls fly side by side with a `×N` badge.
- **Tinted stations** — a lit station and its spoke take their own hue, so a busy session reads by colour as well as by shape.
- **Clock hands** — around a running station, one hand sweeps a minute and one sweeps ten, so a long call reads as a longer arc.
- **Context core** — with a window size configured, a ring shows how full it is: amber past 70%, red past 90%.
- **Flow page** — the current turn as a graph: your prompt across the top, the model in the middle, every station it used beside it. A wire is one direction of travel; it thickens with reuse and carries a `×N` count, solid for calls and dashed for replies. Each box says what happened in it — station, tools, last argument, time.
- **Feed** — one row per event with `●` running, `·` done, `✕` failed, `◆` model, plus duration and token growth.
- **Pause motion** — pausing really stops the motion: no pulses, no sweeps, and the clock hands stay at the elapsed arc. With the system's reduced-motion setting on, the panel starts paused.

The flow page:

![The flow page](docs/preview-flow.png)

It follows the app theme, so dark mode looks like this:

![Dark mode](docs/preview-dark.png)

### Install

```sh
dsh plugin --profile <profile> add dsh-agent-map
```

Published on npm as [`dsh-agent-map`](https://www.npmjs.com/package/dsh-agent-map); `github:guangfengs/dsh-agent-map` installs the same bundle straight from this repository.

Then restart the host — it registers a session projection — open the right sidebar, press **+** and pick **Agent map**. In DSH Desktop the package also shows up on the **Plugins** page as a bundle you can switch on and off.

The tab is per session: each session keeps its own map, and the pane remembers whether it was open. The narrow layout holds up in a 360 px sidebar:

![Narrow sidebar](docs/preview-narrow.png)

### Configuration

The bundle patch accepts two options:

```yaml
- insert:
    - id: dsh-agent-map
      name: dsh-agent-map
      config:
        rows: 120          # activity rows kept in the projection
        contextWindow: 0   # token window for the context ring; 0 shows the raw count
```

### How it works

The Host half registers one session projection unit (`agentMap`) that folds the durable session log — turns, steps, tool calls and results, model selection, compaction, background jobs, hooks, commands and subagents — into a small, bounded, plain-JSON state. The browser half subscribes to that projection and renders it; it never rescans the session log itself.

The fold is a pure function with 17 unit tests (`npm test`), run by CI on Node 18, 20 and 22.

### FAQ

- **Does it slow the session down?** The projection is bounded (120 rows by default) and each event costs one linear fold; an idle panel runs no timers.
- **Is anything uploaded?** No. There are no network requests; snippets of prompts and commands stay in the local projection checkpoint and the panel.
- **How do I change the language?** It follows the host, in Chinese and English.

### Requirements

- DSH `0.2.2-rc.5` or newer (the sidebar tab API and the projection `wire` contract it uses).
- A browser host with the right sidebar (`dsh web`, DSH Desktop).

### Feedback

Open an [issue](https://github.com/guangfengs/dsh-agent-map/issues) for bugs and feature requests.

### License

MIT.
