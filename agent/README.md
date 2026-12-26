# quotacut-agent · 额度拼片台 Agent 版

给 Muse 操作的跨平台免费额度视频资产库与拼片工具。网页版 quotacut（Codex 生成）负责对外展示和人工规划；本 CLI 负责 agent 的实际生产：额度台账、任务包、资产入库、首中尾帧质检图、ffmpeg 拼片、报告与看板导出。

```bash
QA="python3 ~/workspace/tools/quotacut-agent/quotacut_agent.py"
$QA init <项目目录> --name 一城一味EP5 --target 180
$QA quota <项目目录> set --platform jimeng --name 即梦 --credits 40 --cost 35 --seconds 5 --expires 2026-12-26T23:59
$QA shot <项目目录> add --type 人物对白 --scene 场景 --action-text 动作 --dialogue 台词 --platform jimeng
$QA quota <项目目录> plan
$QA taskpack <项目目录> jimeng        # 导出任务包，agent 拿去浏览器生成
$QA ingest <项目目录> clip.mp4 --shot 1 --platform jimeng --cost 35
$QA qc <项目目录> 1 pass               # 或 fail --tags 分屏,乱码
$QA check <项目目录>
$QA assemble <项目目录>                # output/final.mp4
$QA report <项目目录>                  # output/report.md + dashboard.html
$QA validate <项目目录>
$QA import-web <项目目录> quotacut-project.json   # 导入网页版导出的项目
```

已实测（2026-12-26）：合成双片段（含无音频片段）全流程跑通，成片 720×1280/48kHz；真实素材《一城一味》EP4 入库 25.3s 并生成首中尾帧质检图。重复入库按哈希幂等跳过；无音频片段自动补静音轨；拼片做响度归一。

限制：工具不登录任何平台、不自动领取/生成额度；生成由 agent 在各平台网页完成，登录扫码与付费批准找用户。

> 整合版说明（1.1.0）：新增 `export-web` 命令导出网页版可导入 JSON；
> 与网页版共用项目 JSON 同步。统一说明见上级目录 README.md。
