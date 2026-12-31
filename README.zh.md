<p align="center"><a href="README.md">English</a> · <a href="README.ru.md">Русский</a> · <b>简体中文</b></p>

<h1 align="center">Rubaduck</h1>

<p align="center"><b>让 Claude Code 的后台代理不超出五小时额度。</b><br>
随时看到还能容纳几个代理，放不下的先排队，正在工作的代理变成一只只鸭子。</p>

<p align="center">
<img alt="版本 0.3.1，测试版" src="https://img.shields.io/badge/version-0.3.1%20test-blue">
<a href="LICENSE"><img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-green"></a>
<img alt="Claude Code 2.1.333 或更新版本" src="https://img.shields.io/badge/Claude%20Code-2.1.333%2B-orange">
</p>

<p align="center"><a href="#安装">安装</a> · <a href="#三种模式">模式</a> · <a href="#验证到了什么程度">测试结果</a> · <a href="docs/how-it-works.md">工作原理</a> · <a href="docs/faq.md">常见问题</a> · <a href="CHANGELOG.md">更新日志</a></p>

<p align="center"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/ducks-dark.svg">
  <img alt="示意图：桌面应用的输入框上站着鸭子，代表 3 个会话和 4 个代理" src="docs/ducks-light.svg" width="640">
</picture></p>

> [!NOTE]
> **这是一个测试版。** 它按本页所述的方式设计，测试也全部通过。`auto` 模式还没有在实际使用中验证过。因此 Rubaduck 一开始处于 `log` 模式：在你另选模式之前，它只做记录，不拦任何代理。

## 为什么需要它

代理开得太多，五小时额度可能在任务做到一半时就用完了；开得太少，窗口结束时可能只用掉一半。Rubaduck 会了解你的代理工作一小时要花多少额度，并告诉你在重置前还能容纳几个。在 `auto` 模式下，它还会把放不下的代理先拦住，稍后再启动。

它适合使用带五小时额度的 Claude 订阅（例如 Pro 或 Max）、并且 Claude Code 会运行后台代理的用户。

## 你会得到什么

- **终端和 VS Code 中的一行数字：** `本会话 2 · 共 4 · 会话 3`，即本会话的代理数、全部代理数和打开的会话数。在终端中，`manual` 和 `auto` 模式下这一行以额度开头，显示当前用量和预计重置时的用量：`40% → 重置时 85%`。桌面应用没有这一行：那里有鸭子，数字用 `/rubaduck` 命令查看。
- **带理由的建议：** 还能再加几个代理，或者为什么不该再加。
- **`auto` 模式下的队列：** 放不下的新后台代理先排队等待。Rubaduck 稍后原样启动它。
- **用完之前先提醒：** 在 `auto` 模式下，如果有代理在工作、而预测显示额度将会用完，就请 Claude 保存工作。
- **本周能用到何时：** 按最近一天的速度，如果重置前就会到达每周停止线（98%），告诉你大约是什么时候。
- **鸭子：** 每个会话是一只翅膀上系着带子的鸭子，它的代理站在旁边。在桌面应用里，它们站在输入框的边上，在 VS Code 里站在输入框上方；终端里只显示文字。

`≈` 或“约”表示这是 Rubaduck 自己估算的数；状态行中 `→` 后面的预测值同样是估算。

## 安装

需要 Claude Code **2.1.333 或更新版本**。命令中的 `<owner>/<repo>` 请按本页网址填写：

```
/plugin install rubaduck --marketplace <owner>/<repo>
```

在终端中：`claude plugin install rubaduck --marketplace <owner>/<repo>`。

然后开启一个新会话。Rubaduck 默认说英语；要用中文或俄语，请在终端命令后加上 `--config language=zh` 或 `--config language=ru`。在更旧的 Claude Code 上，插件保持关闭，并用一行提示请你更新。

以前用过 Rubato（本插件的旧名称）？请先用 `claude plugin uninstall rubato@rubato` 卸载它，否则两个副本会同时调度。旧记录不会带过来：Rubaduck 会重新学习。

## 第一分钟

开启一个新会话。Rubaduck 处于 `log` 模式：只做记录，不拦任何代理，也不发起任何模型回合。终端和 VS Code 显示 `本会话 0 · 共 0 · 会话 1`；桌面应用的输入框上有一只睡着的鸭子。输入 `/rubaduck`：

```
Rubaduck: log (仅记录)
五小时窗口：已用 4%，5 小时 00 分钟后重置
本周：已用 30%
正在了解这里的工作消耗：在同一窗口的观察期间用掉 10 个百分点之前不给建议。
代理：本会话 0 · 共 0 · 会话 1
再有 3 个预测准确的窗口后，会建议开启 auto。
```

在会话的第一次回答之前，Claude Code 不会报告用量，`/rubaduck` 也会如实说明。

## 三种模式

| 模式 | Rubaduck 做什么 | 它发起的模型回合 |
|---|---|---|
| `/rubaduck log` | 只做记录（初始模式） | 无 |
| `/rubaduck manual` | 给出建议，不拦代理 | 无 |
| `/rubaduck auto` | 放不下的新后台代理先排队，有空位时启动 | 少量；它们会消耗额度 |

同一个设置文件夹下的所有会话共用一个模式。下面是测试台上 `auto` 模式的 `/rubaduck`（数字是虚构的）：

```
Rubaduck: auto
五小时窗口：已用 40%，2 小时 56 分钟后重置
本周：已用 30%
按此速度，重置时约为 85% ± 11（目标 92%）
代理：本会话 1 · 共 1 · 会话 1
现在可容纳：≈1 个
不要增加代理：重置时 ≈85%，再加一个就超过目标 92%
排队中：3 个
  1. review the parser (已等 1 分钟)
  2. write tests for the loader (已等 1 分钟)
  3. update the docs (已等 1 分钟)
本窗口由 Rubaduck 自己发起的回合：0
```

当预测连续 3 个窗口都准确时，输入框上方会出现按钮建议开启 `auto`。你也可以自己开启。出现问题时它会自动切回 `log`，并说明原因：见[故障排查](docs/troubleshooting.md#back-to-log)。

**哪些会排队，哪些不会。** 只有对话本身新启动的后台代理会排队。前台代理、分叉代理、远程代理、带名称的代理、通过消息恢复的代理、由其他代理、工作流或插件启动的代理，以及用 `claude -p` 的运行，都不会被拦。队列只存在于它所在的会话：关闭会话队列就丢失，并会告知你。

**运行中的代理。** Rubaduck 自己不会停止任何代理。接近额度上限时，`auto` 会请 Claude 保存工作，并停止来不及完成的代理。

Claude Code 本身（自 2.1.234 起）可以在额度重置后继续会话。这不是本插件的功能。

## 命令

| 命令 | 作用 |
|---|---|
| `/rubaduck` | 用了多少、有几个代理在运行、哪些在排队 |
| `/rubaduck report` | 目前的记录：按模式列出的窗口、预测误差（按之后实际工作的时长计算）、队列做了什么 |
| `/rubaduck pause [分钟]` | 放行队列，一段时间内不拦任何代理（不填则为 60 分钟） |
| `/rubaduck run N`、`/rubaduck drop N` | 启动或移除队列中的一个代理 |
| `/rubaduck plan <文件>`、`/rubaduck plan off` | 指定你同意过的任务清单，以便得到提醒；取消它 |
| `/rubaduck chart` | 每次重置时剩余多少 |
| `/rubaduck room on` 或 `off` | 桌面应用和 VS Code 中的鸭子；设为 `off` 后不再显示 |
| `/rubaduck share [文件]` | 只有数字，可附在问题报告里；不发送任何内容 |
| `/rubaduck forget` | 清除 Rubaduck 保存的内容 |

五小时额度用完后，队列会一直等到重置，只有 `run` 例外。

设置（`claude plugin configure rubaduck@rubaduck` 可列出）：重置时的目标 92%（50 到 99）；同时最多代理数 5（0 到 64）；每周停止线 98%；语言 `en`、`ru` 或 `zh`。

## 验证到了什么程度

| 项目 | 状态 |
|---|---|
| 测试 | 全部 698 项在 Claude Code 2.1.333 和 2.1.358、Linux 上通过 |
| 模拟窗口 | 2,400 个，结果见下 |
| `log` 和 `manual` | 早期版本中在 Linux 上实际使用过 |
| `auto` 与真实窗口的对比 | **尚未进行** |
| Windows 和 macOS | **尚未试过** |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/simulated-dark.svg">
  <img alt="模拟的五小时窗口，三组设置各 600 个：重置时用掉的额度百分比。具体数字见下表" src="docs/simulated-light.svg" width="872">
</picture>

插件本身的代码在虚构的工作上运行，上报的百分比比实际情况晚几分钟：

| 目标、最多代理数、延迟 | 结束时距目标在 −7 到 +3 个百分点内 | 中位数 | 额度提前用完 |
|---|---|---|---|
| 50%，5 个代理，5 分钟 | 95% 的窗口 | 51% | 600 个中 0 个 |
| 92%，7 个代理，5 分钟 | 85% | 93% | 600 个中 0 个 |
| 92%，5 个代理，5 分钟（默认设置） | 32% | 80% | 600 个中 0 个 |
| 92%，7 个代理，10 分钟 | 44% | 95% | 600 个中 1 个 |

- 在默认设置下，五个代理常常不够达到目标。先起作用的是上限；想要更多就把它调高。
- 队列只能拦住经过它的代理。当有九个代理绕过队列一直在工作时，301 个窗口中有 299 个额度提前用完。其中 298 个在此之前至少 25 分钟就请 Claude 保存了工作。
- 真实的工作与虚构的不同。方法详见：[测试](docs/tests.md)。

## 它做不到什么

- 它不知道单个代理或对话的花费，无论按 token 还是按金钱。它只学习一小时工作的平均消耗。
- 没装插件的会话里的代理，它看不到。这样的会话本身记为 `看不到`。
- 不统计其他设置文件夹的会话，也不统计其他电脑上的工作。
- 百分比来自 Claude Code，可能滞后。运行中的代理可能让窗口超过目标。
- 72 分钟没有任何活动迹象的会话会被视为已关闭：它仍在运行的代理不再计数，于是可能多启动同样数量的新代理。如果 Claude Code 无法列出打开的会话，12 分钟后就会如此。

## 关闭与删除

- 不拦任何代理：`/rubaduck log`。停用插件：`claude plugin disable rubaduck@rubaduck`。
- 删除：先关闭其他会话（打开着的会话会再次写入记录），在最后一个会话中输入 `/rubaduck forget`，然后

```
claude plugin uninstall rubaduck@rubaduck
claude plugin marketplace remove rubaduck
```

代码的一份副本会留在 Claude Code 的插件缓存中。

## 你的数据

一切都留在你的电脑上，位于 Claude Code 的设置文件夹中。插件本身不发起任何网络请求。它只保存数字和随机的会话标记：不保存提示词、任务内容、路径、名称或账户。它读取和保存哪些内容，见[隐私说明](docs/privacy.md)。

## 告诉我们

请提交 issue：你期望什么、实际发生了什么、Claude Code 版本和操作系统。要分享你的数字，运行 `/rubaduck share` 并使用 “Share your log” 表单。请不要附上提示词、路径和名称。

[路线图](ROADMAP.md) · [参与贡献](CONTRIBUTING.md) · [安全](SECURITY.md) · [MIT 许可证](LICENSE)
