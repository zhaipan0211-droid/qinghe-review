<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo.png">
  <img src="docs/assets/logo-white.png" width="96" height="96" alt="青禾">
</picture>

# 青禾 · 从聊天中更新任务表

**AI 找出变更，你对照原话做决定。**

<p>谁接手了任务？交期改了吗？还有什么没定？<br>导入任务表和聊天，核对后就能继续下一批。</p>

<p><img src="docs/assets/badges.svg" width="448" alt="Node.js 22.13+ · DeepSeek · 本机运行 · 人工确认"></p>

[使用此模板](https://github.com/zhaipan0211-droid/qinghe-review/generate) · [下载 ZIP](https://github.com/zhaipan0211-droid/qinghe-review/archive/refs/heads/main.zip) · [三步开始](#三步开始) · [图文演示](docs/guide.md) · [常见问题](#常见问题)

</div>

---

## 这句问话能改掉截止日吗？

> **合作方**　日历订阅可以在 5 月 15 日上线吗？<br>**项目负责人**　日历订阅还需要确认同步频率，先不安排交付日期。

日历订阅的截止日应保留为 **未定**。再看另一项任务，项目负责人明确把候补名单的交付日改到了 **5 月 13 日**。打开这条建议，可以同时看到原日期、新日期和那句决定改期的原话。

[![青禾核对页。左侧选任务，中间核对截止日，右侧查看负责人原话。](docs/assets/review.png)](docs/guide.md)

<sub>截图使用仓库内的虚构对话和预设建议。打开 [两批示例讲解](docs/guide.md) 可逐条核对。</sub>

## 青禾能做什么

<table>
  <tr>
    <td width="33%" valign="top"><h3>导入与预览</h3>先看任务和聊天是否读对。缺少列、编号重复或内容冲突时，定位到问题再继续。</td>
    <td width="33%" valign="top"><h3>对照原话</h3>按任务查看负责人、日期、安排与验收条件。点消息编号可回到原文、来源和时间。</td>
    <td width="33%" valign="top"><h3>逐项决定</h3>采纳、修改或否决每一处建议。确认前可以撤回，预览时再看哪些值会写入。</td>
  </tr>
  <tr>
    <td valign="top"><h3>留住疑问</h3>暂时找不到对应任务的线索单独保留。新消息给出答案后，可把上批疑问标为已解决。</td>
    <td valign="top"><h3>跨批次交接</h3>保留已确认的任务和交接备注。再导入一批聊天，相同编号、相同内容的记录会跳过。</td>
    <td valign="top"><h3>按用途导出</h3>用 JSON 继续处理，用 CSV 查看最新清单，用 Markdown 说明每次修改的理由和依据。</td>
  </tr>
</table>

## 从输入到交接

```mermaid
flowchart LR
    A["任务表与聊天"] --> B["检查格式和重复记录"]
    B --> C["AI 建议与原话"]
    C --> D["人工核对与预览"]
    D --> E["确认保存"]
    E -->|下一批聊天| B
```

| 阶段 | 青禾做什么 | 你来判断 |
| --- | --- | --- |
| 01　导入资料 | 校验表头、编号和历史记录 | 当前任务表是否为最新版本 |
| 02　核对建议 | 并排展示旧值、建议值与依据 | 发言是在提问、提议，还是已经拍板 |
| 03　保存结果 | 汇总待写入字段，保留原话和处理记录 | 哪些变更可以确认，哪些问题要交给下一批 |

## 开始之前

| 准备项 | 什么时候需要 |
| --- | --- |
| 电脑、浏览器和 [Node.js](https://nodejs.org/) 22.13 或更高版本 | 在本机运行。无需安装第三方运行依赖 |
| [DeepSeek](https://platform.deepseek.com/) 或兼容 Chat Completions 的模型服务 | 分析新聊天时需要 API 密钥，费用按服务商规则计算 |
| Codex、Claude Code、Gemini CLI 等能操作本机文件的工具 | 可选。想让 AI 带你操作时使用 |

## 三步开始

**① 获取项目**

点 [Use this template](https://github.com/zhaipan0211-droid/qinghe-review/generate) 在自己的 GitHub 账号下创建副本。只想试用，可以直接 [下载 ZIP](https://github.com/zhaipan0211-droid/qinghe-review/archive/refs/heads/main.zip) 并解压。

**② 在项目文件夹里启动**

用 AI 编程工具打开含 `package.json` 的目录，发送下面这句话。

```text
请先读 AGENTS.md，带我用青禾核对两批示例，先体验不需要密钥的部分。
```

也可以在这个目录打开终端，直接运行下面的命令。

```sh
npm start
```

打开 [http://127.0.0.1:4173](http://127.0.0.1:4173/)。如果终端显示其他端口，使用终端里的地址。

**③ 选择一种体验方式**

- **免密钥看结果**　点击左侧「任务表」，选择项目里的 [examples/reviewed.json](examples/reviewed.json)，再点「已保存结果」→「变更详情」。这里有两批预设决定，可以查到每次交接的依据。
- **自己核对一遍**　在同一目录另开终端，运行 `npm run setup` 配置密钥。在空工作区点「载入示例」→「开始分析」。保存后点「继续下一批」→「载入 B 批示例」。[跟着截图走一遍](docs/guide.md)

> [!IMPORTANT]
> 只在本机配置密钥，避免把密钥发到聊天或提交到 GitHub。分析时，青禾会把当前任务、新消息、待核实问题和上批摘要、决定及交接备注发送到你选择的模型服务。请只处理有权发送的资料。完整 JSON 和变更说明可能包含敏感内容，分享前请检查。

## 常见问题

<details>
<summary><b>导入示例结果后，为什么又显示跳过 5 条？</b></summary>

[示例结果](examples/reviewed.json) 已处理 A、B 两批。再次载入 B 批会识别出 5 条重复记录。若想从头分析，先备份自己的完整任务表，再在空工作区载入示例。也可以用新的浏览器配置文件独立体验。

</details>

<details>
<summary><b>自己的表格需要哪些列？</b></summary>

保存为 UTF-8 CSV，保留以下表头。列可以换序，编号要稳定且唯一。

| 文件 | 表头 |
| --- | --- |
| [任务表](examples/tasks.csv) | 编号、工作项、责任人、当前安排、截止日、验收条件 |
| [聊天 A](examples/chat-a.csv) · [聊天 B](examples/chat-b.csv) | 编号、时间、来源、内容 |

</details>

<details>
<summary><b>如何切换模型或端口？</b></summary>

首次配置运行 `npm run setup`。已有配置时可按 [.env.example](.env.example) 在本机编辑 `.env`。自定义服务设置 `PROVIDER=custom`、`API_BASE`、`MODEL` 和 `API_KEY`，地址不含末尾的 `/chat/completions`。修改后在「本地运行」中重新检测。修改 `PORT` 后需重启服务。

</details>

<details>
<summary><b>暂存、保存和换设备有什么区别？</b></summary>

暂存保留当前浏览器里的核对草稿。确认保存后才能下载包含本批决定的完整 JSON。在另一台电脑启动青禾后，把 JSON 作为任务表导入即可接续。CSV 只保留六列当前值。切换浏览器、端口或清理数据前，先下载完整任务表。

</details>

<details>
<summary><b>开发者如何运行测试和修改提示词？</b></summary>

```sh
git clone https://github.com/zhaipan0211-droid/qinghe-review.git
cd qinghe-review
npm test
npm start
```

测试可离线运行。服务只监听本机地址，适合单人使用。

| 位置 | 作用 |
| --- | --- |
| [server.mjs](server.mjs) · [model.mjs](model.mjs) | 本地 HTTP 服务、模型请求与响应解析 |
| [prompts](prompts) | 通过 `PROMPT_VERSION` 切换 v1 或 v2 |
| [public/core.mjs](public/core.mjs) | CSV、证据校验、去重、写入和历史恢复 |
| [public/app.mjs](public/app.mjs) | 导入、核对、暂存和导出 |
| [skills/qinghe-review](skills/qinghe-review/SKILL.md) | AI 操作向导 |
| [LICENSE-icons](LICENSE-icons) | 界面使用的 Lucide 图标许可 |

</details>

---

<div align="center">

[查看两批示例](docs/guide.md) · [查看任务表样例](examples/tasks.csv) · [查看操作向导](skills/qinghe-review/SKILL.md)

</div>
