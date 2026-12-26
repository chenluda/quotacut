// 模拟 web/app.js 的 importJson + normalizeProject 校验逻辑
import { readFileSync } from "node:fs";

const file = process.argv[2] || new URL("./yichengyiwei-3min.json", import.meta.url).pathname;
const imported = JSON.parse(readFileSync(file, "utf8"));
const errors = [];
const check = (cond, msg) => { if (!cond) errors.push(msg); };

// importJson 的硬校验
check(imported.project && typeof imported.project === "object", "缺 project 对象");
check(Array.isArray(imported.shots), "shots 不是数组");
check(Array.isArray(imported.platforms), "platforms 不是数组");

// normalizeProject / normalizeRoles 等价检查
const roles = imported.project?.roles;
check(Array.isArray(roles), "project.roles 不是数组");
(roles || []).forEach((r, i) => check(r.id && r.name, `roles[${i}] 缺 id/name`));
check(Number(imported.project?.targetDuration) > 0, "targetDuration 无效");

// 分镜字段与时长账
const shotIds = new Set();
let seconds = 0;
imported.shots.forEach((s, i) => {
  check(s.id && !shotIds.has(s.id), `shots[${i}] id 缺失或重复`);
  shotIds.add(s.id);
  check(Number.isFinite(s.number) && s.type && s.platformId, `shots[${i}] 缺 number/type/platformId`);
  check(["待生成", "已生成待质检", "可用", "需重拍"].includes(s.status), `shots[${i}] status 非法: ${s.status}`);
  seconds += Number(s.seconds) || 0;
});

// 平台额度账
imported.platforms.forEach((p, i) => {
  check(p.id && p.name, `platforms[${i}] 缺 id/name`);
  check(Number.isFinite(p.freeCredits) && Number.isFinite(p.costPerShot), `platforms[${i}] 额度字段非数字`);
  check((p.spentCredits || 0) <= p.freeCredits, `platforms[${i}] 已花超过额度`);
});

// 资产元数据：绑定关系 + 无本地路径/隐私字段
const assets = imported.assets || [];
assets.forEach((a, i) => {
  check(a.id && a.name, `assets[${i}] 缺 id/name`);
  check(!a.shotId || shotIds.has(a.shotId), `assets[${i}] 绑定了不存在的镜头 ${a.shotId}`);
  check(!("path" in a) && !("sha256" in a) && !("contactSheet" in a), `assets[${i}] 含本地路径/哈希字段`);
});
const raw = JSON.stringify(imported);
check(!new RegExp(["@g" + "mail", "chen" + "luda"].join("|")).test(raw), "含私人信息");

if (errors.length) {
  console.error("校验失败:\n" + errors.map((e) => "- " + e).join("\n"));
  process.exit(1);
}
const usable = imported.shots.filter((s) => s.status === "可用").length;
console.log(`校验通过: ${imported.shots.length} 镜（可用 ${usable}），分镜合计 ${seconds}s / 目标 ${imported.project.targetDuration}s，` +
  `${imported.platforms.length} 平台，${assets.length} 条资产记录，成片 ${imported.finalDuration ?? "?"}s`);
