# QuotaCut 额度拼片台

**在线版（打开就能用，预置真实案例）：https://chenluda.github.io/quotacut/**

![QuotaCut 工具界面](assets/tool-ui.png)

把各视频生成平台每天的**免费额度**，排成一条完整的长视频。

## 丢给你的 Agent 一句话

```text
把 https://github.com/chenluda/quotacut 克隆到本地，先读 README 和 agent/AGENT_PLAYBOOK.md，
用 agent/quotacut_agent.py 帮我建一个 3 分钟短剧项目：先分镜，再按各平台免费额度分配镜头，
人物对白镜锁定一个主力平台，风景/美食/背影/转场用其他平台免费额度；每条片段入库后
抽头/中/尾帧质检，最后拼片并汇报每个平台花了多少额度。不要自动登录或自动生成，
生成步骤导出任务包让我手动完成。
```

免费额度一次只能生成 5–20 秒，单看是碎片。QuotaCut 的做法是**先分镜、再分配额度**：
人物对白镜锁定一个主力平台保一致性，风景、美食、背影、转场这些不露脸的镜头，
交给其他平台的免费额度补位；每条片段生成后入库、逐镜质检，最后按镜号拼成长片。

> 工具只做调度、记账、质检和拼片。**不自动登录、不自动领取额度、不自动生成**——
> 生成在各平台网页里手动完成，额度、水印、商用规则以各平台官方页面为准。
> 所有数据只存在你自己的设备上，不上传任何服务器。

## 两个部件

| 部件 | 给谁用 | 入口 |
| --- | --- | --- |
| `web/` 网页版 | 人：看分镜、额度账、质检状态、资产记录 | 浏览器打开 `web/index.html`，或单文件版 `dist/quotacut-single.html` |
| `agent/` CLI | AI agent：在工作区里排额度、导任务包、入库、质检、拼片 | `python3 agent/quotacut_agent.py --help` |

## 网页版怎么打开

- **最简单**：双击 `dist/quotacut-single.html`，单文件内嵌全部代码和真实案例数据，无需联网。
- **目录版**：浏览器打开 `web/index.html`（`case-data.js` 提供预置案例）。
- 打开默认就是下面的真实案例；点「载入《一城一味》真实案例」可随时恢复。
- 自己的项目：改分镜和台账即可，数据自动存浏览器 localStorage，视频文件存 IndexedDB；
  导出页可下载 Markdown 制作包、ffmpeg 拼接脚本和项目 JSON。

## Agent 怎么用

```bash
QA="python3 agent/quotacut_agent.py"
$QA init ./my-film --name 我的短剧 --target 180
$QA quota ./my-film set --platform flow --name "Google Flow" --credits 50 --cost 10 --seconds 8
$QA shot ./my-film add --number 1 --type 风景空镜 --scene 洱海清晨 --action-text 日出扎染布飘动 --seconds 8 --platform flow
$QA quota ./my-film plan          # 额度够拍几镜、哪笔先过期
$QA taskpack ./my-film flow       # 导出该平台任务包（提示词+预算+回存文件名）
# …去平台手动生成，下载片段后：
$QA ingest ./my-film shot-01-flow.mp4 --shot 1 --platform flow --cost 10
$QA qc ./my-film 1 pass           # 或 qc 1 fail --tags 乱码,分屏
$QA check ./my-film               # 缺镜/水印/商用/跨平台人物镜警告
$QA assemble ./my-film            # ffmpeg 统一规格拼接 + 响度归一
$QA report ./my-film              # 进度报告 + dashboard.html 工作记录看板
```

完整操作规程见 `agent/AGENT_PLAYBOOK.md`。依赖：Python 3.10+ 标准库、ffmpeg/ffprobe。

## 两者如何同步

项目 JSON 是共同语言，两个方向都通：

- **Agent → 网页**：`$QA export-web ./my-film --output my-film.json`
  导出网页版可直接导入的 JSON（项目设定、额度账含已花积分、分镜与质检状态、
  资产元数据）。在网页版「导出 → 从 JSON 恢复」选择该文件即可看完整工作记录。
  视频文件本身不进 JSON，网页端预览需重新导入视频文件。
- **网页 → Agent**：网页版「导出 → 项目 JSON」下载后，
  `$QA import-web ./my-film quotacut-project.json` 导入继续排产。

## 真实案例：《一城一味》三分钟特辑

`examples/yichengyiwei-3min.json` 是真实制作记录（由 agent 导出后补角色卡与台词），
网页版已预置为默认项目：

- 大理 / 西安 / 苏州三城，每城一对成年主角、一种食物，赛璐璐日漫风
- **27 个镜头全可用**：15 个人物镜在即梦生成（35 积分/5 秒），
  12 条风景/美食/背影插入镜用 Google Flow 额度生成（10 积分/8 秒）
- 分镜合计 171 秒 + 片头片尾卡约 9 秒，**成片 178.8 秒**
- 额度账：Flow 共花 **150 积分**（试作 30 + 扩充 120），即梦余额 17 积分未动
- 30 条资产记录含 3 条质检打回的试作镜——打回原因和重拍修正都在记录里

校验案例文件：`node examples/validate-case.mjs`

## 已知限制

- 不自动生成：每个平台都要手动登录、粘贴提示词、下载片段；这是合规边界，不是缺陷。
- 免费额度数字（Flow 约 50/天、即梦每日随机约 40 等）是 2026-12 实测/调研口径，
  平台随时会改，台账里标注了「示例」，用前请按官方页面核对。
- 免费档输出普遍带水印或限商用，发布/变现前逐镜确认水印与商用状态（工具会警告）。
- 网页版资产预览需要视频文件在本机；导入的案例资产是元数据记录，不能直接播放。
- 跨平台人物一致性靠流程纪律（人物镜锁主力平台、插入镜不露脸），工具只能警告不能保证。
- Agent 拼片为硬切加统一规格；交叉淡化、声音桥等精细剪辑需另行处理。

## 目录

```
quotacut/
├── web/          网页版（index.html / styles.css / app.js / case-data.js）
├── agent/        CLI + AGENT_PLAYBOOK.md + tests/
├── examples/     真实案例 JSON + 校验脚本
├── dist/         quotacut-single.html（单文件）/ quotacut-share.zip（分享包）
├── README.md / CHANGELOG.md / share-copy.md
```
