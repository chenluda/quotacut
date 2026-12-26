#!/usr/bin/env python3
"""QuotaCut Agent: free-quota video asset library + stitcher for AI agents.

State lives in <project>/project.json. Video files live in <project>/assets/.
No network, no credentials, no platform automation: generation happens outside
this tool (agent drives each platform's web UI), this tool schedules quota,
exports task packs, ingests clips, records QC and assembles the final cut.
"""
import argparse, hashlib, html, json, shutil, subprocess, sys
from datetime import datetime, timezone
from pathlib import Path

QC_KEYS = ["identity", "split", "prop", "food", "accent"]
FAIL_TAGS = {"人物漂移": "严格保持角色锁定描述，脸型发型服装不得变化",
             "分屏": "单一完整画面，禁止分屏、禁止画中画",
             "重复人物": "画面中恰好两人，禁止重复人物、禁止多余人物",
             "道具缺失": "标志道具全程可见，不得消失",
             "食物画错": "食物保持真实种类与大小，不得变形",
             "乱码": "无可读文字，招牌只作模糊背景",
             "口音不对": "台词用原生音频，本地主角带当地口音普通话，外来主角标准普通话"}

def now(): return datetime.now(timezone.utc).isoformat()
def die(msg, code=3): print(json.dumps({"ok": False, "error": msg}, ensure_ascii=False)); sys.exit(code)
def out(obj, as_json):
    print(json.dumps(obj, ensure_ascii=False, indent=2) if as_json else obj.get("message", json.dumps(obj, ensure_ascii=False, indent=2)))

def load(proj: Path):
    f = proj / "project.json"
    if not f.exists(): die(f"project not found: {f} (run init first)", 2)
    return json.loads(f.read_text(encoding="utf-8"))

def save(proj: Path, state):
    state["updatedAt"] = now()
    (proj / "project.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

def platform(state, pid): return next((p for p in state["platforms"] if p["id"] == pid), None)
def shot(state, num): return next((s for s in state["shots"] if s["number"] == num), None)
def asset_for(state, shot_id): return next((a for a in state["assets"] if a.get("shotId") == shot_id and a.get("status") == "可用" and a.get("path")), None)

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0: die(f"command failed: {' '.join(map(str, cmd))}\n{r.stderr[-1500:]}")
    return r.stdout

def probe(path: Path):
    raw = run(["ffprobe", "-v", "error", "-show_entries",
               "format=duration:stream=codec_type,width,height,r_frame_rate,sample_rate",
               "-of", "json", str(path)])
    d = json.loads(raw)
    v = next((s for s in d["streams"] if s["codec_type"] == "video"), {})
    a = next((s for s in d["streams"] if s["codec_type"] == "audio"), None)
    return {"duration": float(d["format"].get("duration", 0)),
            "width": v.get("width", 0), "height": v.get("height", 0),
            "hasAudio": a is not None}

def contact_sheet(src: Path, dest: Path, duration: float):
    """First/middle/last frames side by side, for agent visual QC."""
    times = [min(0.2, duration / 10), duration / 2, max(0, duration - 0.15)]
    parts = []
    for i, t in enumerate(times):
        p = dest.with_name(f"{dest.stem}-{i}.png")
        run(["ffmpeg", "-y", "-v", "error", "-ss", str(t), "-i", str(src),
             "-frames:v", "1", "-vf", "scale=360:-2", str(p)])
        parts.append(p)
    run(["ffmpeg", "-y", "-v", "error", "-i", str(parts[0]), "-i", str(parts[1]),
         "-i", str(parts[2]), "-filter_complex", "hstack=inputs=3", str(dest)])
    for p in parts: p.unlink(missing_ok=True)
    return dest

def build_prompt(state, s):
    roles = state["project"].get("roles", [])
    lines = [state["project"].get("stylePrefix", "")]
    if s["type"] in ("人物对白", "人物动作"):
        for i, r in enumerate(roles, 1):
            lines.append(f"角色{i} {r['name']}：{r.get('description','')} 负面约束：{r.get('negative','')}")
    else:
        lines.append("本镜为非人物镜头，不要擅自添加人物特写。")
    lines.append(f"镜头{s['number']}｜{s['type']}｜目标{s['seconds']}秒。场景：{s['scene']}。动作：{s['action']}。")
    if s.get("propState"): lines.append(f"道具承接：{s['propState']}")
    lines.append(f"台词用原生音频自然说出：{s['dialogue']} 不要字幕。" if s.get("dialogue")
                 else "无台词，保留环境声，不要字幕。")
    if s.get("retakeFix"): lines.append(f"重拍修正：{s['retakeFix']}")
    lines.append(f"统一负面约束：{state['project'].get('negative','')}")
    return "\n".join(x for x in lines if x)

def cmd_init(a):
    proj = Path(a.dir); (proj / "assets").mkdir(parents=True, exist_ok=True)
    (proj / "qc").mkdir(exist_ok=True); (proj / "output").mkdir(exist_ok=True)
    if (proj / "project.json").exists() and not a.force: die("project.json exists (use --force)", 2)
    state = {"project": {"name": a.name, "targetDuration": a.target,
             "stylePrefix": "日漫赛璐璐风，墨线平涂，干净线条，非写实非3D非水彩，竖屏9:16。",
             "negative": "禁止分屏，恰好两人，禁止重复人物，无可读文字，无字幕，禁止多余手指，禁止改变角色服装发型。",
             "roles": [], "budgetCaps": {}},
             "platforms": [], "shots": [], "assets": [], "createdAt": now()}
    save(proj, state); out({"ok": True, "message": f"initialized {proj}", "dir": str(proj)}, a.json)

def cmd_import_web(a):
    proj = Path(a.dir); data = json.loads(Path(a.file).read_text(encoding="utf-8"))
    state = load(proj) if (proj / "project.json").exists() else None
    if state is None:
        (proj / "assets").mkdir(parents=True, exist_ok=True); (proj / "qc").mkdir(exist_ok=True); (proj / "output").mkdir(exist_ok=True)
        state = {"assets": [], "createdAt": now()}
    state["project"] = {**data.get("project", {}), "budgetCaps": state.get("project", {}).get("budgetCaps", {})}
    state["platforms"] = [{**p, "spentCredits": p.get("spentCredits", 0)} for p in data.get("platforms", [])]
    state["shots"] = data.get("shots", [])
    known = {x.get("id") for x in state.get("assets", [])}
    for x in data.get("assets", []):
        if x.get("id") not in known:
            state.setdefault("assets", []).append({**x, "metadataOnly": True})
    save(proj, state)
    out({"ok": True, "message": f"imported {len(state['shots'])} shots, {len(state['platforms'])} platforms (video files must be re-ingested)",
         "shots": len(state["shots"]), "platforms": len(state["platforms"])}, a.json)

def cmd_quota(a):
    proj = Path(a.dir); state = load(proj)
    if a.action == "set":
        p = platform(state, a.platform)
        if p is None:
            p = {"id": a.platform, "name": a.name or a.platform, "spentCredits": 0}
            state["platforms"].append(p)
        for k, v in [("freeCredits", a.credits), ("costPerShot", a.cost), ("secondsPerShot", a.seconds),
                     ("expiresAt", a.expires), ("watermark", a.watermark), ("commercial", a.commercial)]:
            if v is not None: p[k] = v
        save(proj, state); out({"ok": True, "message": f"quota set {a.platform}", "platform": p}, a.json); return
    rows = []
    for p in sorted(state["platforms"], key=lambda x: x.get("expiresAt", "9999")):
        left = max(0, p.get("freeCredits", 0) - p.get("spentCredits", 0))
        shots = left // max(1, p.get("costPerShot", 1))
        assigned = [s for s in state["shots"] if s.get("platformId") == p["id"] and s.get("status") != "可用"]
        rows.append({"platform": p["id"], "name": p.get("name"), "creditsLeft": left,
                     "spent": p.get("spentCredits", 0), "canShoot": shots,
                     "secondsCapacity": shots * p.get("secondsPerShot", 0),
                     "assignedPending": len(assigned), "expiresAt": p.get("expiresAt"),
                     "watermark": p.get("watermark"), "commercial": p.get("commercial"),
                     "overAssigned": len(assigned) > shots})
    msg = "\n".join(f"{r['name']}: 剩{r['creditsLeft']}积分 可拍{r['canShoot']}镜/{r['secondsCapacity']}秒 "
                    f"待拍{ r['assignedPending']}镜 过期{r['expiresAt']}" + (" ⚠超分配" if r["overAssigned"] else "") for r in rows)
    out({"ok": True, "message": msg or "no platforms", "quota": rows}, a.json)

def cmd_shot(a):
    proj = Path(a.dir); state = load(proj)
    if a.action == "add":
        num = a.number or (max([s["number"] for s in state["shots"]], default=0) + 1)
        if shot(state, num): die(f"shot {num} exists", 2)
        s = {"id": f"shot-{num}", "number": num, "type": a.type, "scene": a.scene, "action": a.action_text,
             "dialogue": a.dialogue or "", "seconds": a.seconds, "platformId": a.platform or "",
             "propState": a.prop or "", "status": "待生成", "qc": {}}
        state["shots"].append(s); state["shots"].sort(key=lambda x: x["number"])
        save(proj, state); out({"ok": True, "message": f"shot {num} added", "shot": s}, a.json); return
    rows = [{"number": s["number"], "type": s["type"], "platform": s.get("platformId"),
             "seconds": s["seconds"], "status": s["status"], "scene": s["scene"]} for s in state["shots"]]
    out({"ok": True, "message": "\n".join(f"镜{r['number']} {r['type']} @{r['platform']} {r['seconds']}s {r['status']} {r['scene']}" for r in rows),
         "shots": rows}, a.json)

def cmd_taskpack(a):
    proj = Path(a.dir); state = load(proj)
    shots = [s for s in state["shots"] if s.get("platformId") == a.platform and s["status"] in ("待生成", "需重拍")]
    p = platform(state, a.platform) or {}
    budget = sum(p.get("costPerShot", 0) for _ in shots)
    pack = {"platform": a.platform, "generatedAt": now(), "budgetCredits": budget,
            "stopConditions": ["登录/验证码/实名找用户", "实际扣费超预算上限立即停", "平台风控警告立即停并报告"],
            "shots": [{"number": s["number"], "type": s["type"], "seconds": s["seconds"],
                       "prompt": build_prompt(state, s),
                       "expectedFile": f"shot-{s['number']:02d}-{a.platform}.mp4"} for s in shots]}
    (proj / f"taskpack-{a.platform}.json").write_text(json.dumps(pack, ensure_ascii=False, indent=2), encoding="utf-8")
    md = [f"# 任务包 {p.get('name', a.platform)} 预算{budget}积分", ""]
    for s in pack["shots"]:
        md += [f"## 镜{s['number']} {s['type']} {s['seconds']}s 回存为 {s['expectedFile']}", "```text", s["prompt"], "```", ""]
    (proj / f"taskpack-{a.platform}.md").write_text("\n".join(md), encoding="utf-8")
    out({"ok": True, "message": f"{len(shots)} shots, budget {budget} credits -> taskpack-{a.platform}.md",
         "shots": len(shots), "budgetCredits": budget}, a.json)

def cmd_ingest(a):
    proj = Path(a.dir); state = load(proj); src = Path(a.file)
    if not src.exists(): die(f"file not found: {src}", 2)
    s = shot(state, a.shot)
    if not s: die(f"shot {a.shot} not found", 2)
    p = platform(state, a.platform)
    cap = state["project"].get("budgetCaps", {}).get(a.platform)
    if p is not None and cap is not None and p.get("spentCredits", 0) + a.cost > cap and not a.allow_over:
        die(f"budget cap exceeded for {a.platform}: spent {p.get('spentCredits',0)} + {a.cost} > cap {cap}")
    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    if any(x.get("sha256") == digest for x in state["assets"]):
        out({"ok": True, "message": "duplicate asset, skipped (idempotent)", "duplicate": True}, a.json); return
    dest = proj / "assets" / f"shot-{a.shot:02d}-{a.platform}-{digest[:8]}{src.suffix.lower()}"
    shutil.copy2(src, dest)
    meta = probe(dest)
    sheet = contact_sheet(dest, proj / "qc" / f"shot-{a.shot:02d}-contact.png", meta["duration"])
    asset = {"id": f"asset-{digest[:12]}", "name": dest.name, "path": str(dest.relative_to(proj)),
             "sha256": digest, "shotId": s["id"], "platformId": a.platform, "credits": a.cost,
             "watermark": a.watermark, "commercial": a.commercial, "status": "已生成待质检",
             "contactSheet": str(sheet.relative_to(proj)), "createdAt": now(), **meta}
    state["assets"].append(asset)
    s["status"] = "已生成待质检"
    if p is not None: p["spentCredits"] = p.get("spentCredits", 0) + a.cost
    save(proj, state)
    out({"ok": True, "message": f"ingested shot {a.shot}: {meta['duration']:.1f}s {meta['width']}x{meta['height']} "
         f"audio={meta['hasAudio']} contact={sheet}", "asset": asset}, a.json)

def cmd_qc(a):
    proj = Path(a.dir); state = load(proj); s = shot(state, a.shot)
    if not s: die(f"shot {a.shot} not found", 2)
    asset = next((x for x in state["assets"] if x.get("shotId") == s["id"]), None)
    if a.verdict == "pass":
        s["qc"] = {k: True for k in QC_KEYS}; s["status"] = "可用"; s.pop("retakeFix", None)
        if asset: asset["status"] = "可用"
        msg = f"shot {a.shot} QC passed"
    else:
        tags = [t.strip() for t in (a.tags or "").split(",") if t.strip()]
        s["qc"] = {k: False for k in QC_KEYS}; s["status"] = "需重拍"
        s["retakeFix"] = "；".join(FAIL_TAGS.get(t, t) for t in tags) or (a.notes or "")
        if asset: asset["status"] = "需重拍"
        msg = f"shot {a.shot} QC failed -> retake queue; fix: {s['retakeFix']}"
    s["qcNotes"] = a.notes or ""; s["qcAt"] = now()
    save(proj, state); out({"ok": True, "message": msg, "status": s["status"]}, a.json)

def warnings(state):
    w = []
    seq = [(s, asset_for(state, s["id"])) for s in state["shots"]]
    missing = [s for s, a in seq if not a]
    if missing: w.append(f"{len(missing)}镜缺可用片段: " + ",".join(str(s['number']) for s in missing))
    ready = [(s, a) for s, a in seq if a]
    for s, a in ready:
        if a.get("commercial") in ("不可商用", "待确认"): w.append(f"镜{s['number']}商用状态:{a.get('commercial')}")
        if a.get("watermark") in ("有水印", "未知"): w.append(f"镜{s['number']}水印:{a.get('watermark')}")
    for (s1, a1), (s2, a2) in zip(ready, ready[1:]):
        if s1["type"] in ("人物对白", "人物动作") and s2["type"] in ("人物对白", "人物动作") \
           and a1["platformId"] != a2["platformId"]:
            w.append(f"镜{s1['number']}→{s2['number']}相邻人物镜跨平台({a1['platformId']}→{a2['platformId']})一致性高风险")
    dur = sum(a["duration"] for _, a in ready)
    target = state["project"].get("targetDuration", 0)
    if target and dur < target: w.append(f"时长缺口: 已可用{dur:.0f}s / 目标{target}s")
    return w, dur

def cmd_check(a):
    state = load(Path(a.dir)); w, dur = warnings(state)
    out({"ok": True, "message": "\n".join("⚠ " + x for x in w) or "✓ 无警告",
         "warnings": w, "readyDuration": dur}, a.json)

def cmd_assemble(a):
    proj = Path(a.dir); state = load(proj)
    seq = [(s, asset_for(state, s["id"])) for s in state["shots"]]
    ready = [(s, x) for s, x in seq if x]
    if not ready: die("no QC-passed assets to assemble")
    if a.dry_run:
        out({"ok": True, "message": f"dry-run: {len(ready)} clips, {sum(x['duration'] for _,x in ready):.1f}s",
             "clips": [x["name"] for _, x in ready]}, a.json); return
    tmp = proj / "output" / "normalized"; tmp.mkdir(parents=True, exist_ok=True)
    parts = []
    for i, (s, x) in enumerate(ready, 1):
        src = proj / x["path"]; part = tmp / f"part-{i:02d}.mp4"; parts.append(part)
        vf = ("scale=720:1280:force_original_aspect_ratio=decrease,"
              "pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30")
        if x.get("hasAudio"):
            run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vf", vf,
                 "-af", "aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11",
                 "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                 "-c:a", "aac", "-ac", "2", "-ar", "48000", str(part)])
        else:  # silent track so concat keeps a uniform audio stream
            run(["ffmpeg", "-y", "-v", "error", "-i", str(src),
                 "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                 "-vf", vf, "-map", "0:v", "-map", "1:a", "-shortest",
                 "-c:v", "libx264", "-preset", "medium", "-crf", "20",
                 "-c:a", "aac", "-ac", "2", "-ar", "48000", str(part)])
    lst = tmp / "concat.txt"
    lst.write_text("\n".join(f"file '{p.name}'" for p in parts), encoding="utf-8")
    final = proj / "output" / "final.mp4"
    run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-c", "copy", str(final)])
    meta = probe(final)
    sheet = contact_sheet(final, proj / "output" / "final-contact.png", meta["duration"])
    out({"ok": True, "message": f"assembled {len(parts)} clips -> {final} ({meta['duration']:.1f}s) contact={sheet}",
         "final": str(final), "duration": meta["duration"], "clips": len(parts)}, a.json)

def cmd_report(a):
    proj = Path(a.dir); state = load(proj); w, dur = warnings(state)
    spent = {p["id"]: p.get("spentCredits", 0) for p in state["platforms"]}
    lines = [f"# {state['project'].get('name','')} 进度报告", "",
             f"- 已可用时长 {dur:.0f}s / 目标 {state['project'].get('targetDuration',0)}s",
             f"- 镜头 {sum(1 for s in state['shots'] if s['status']=='可用')}/{len(state['shots'])} 已通过质检",
             "- 各平台已花积分: " + (", ".join(f"{k}={v}" for k, v in spent.items()) or "无"),
             "", "## 警告"] + (["- " + x for x in w] or ["- 无"])
    (proj / "output" / "report.md").write_text("\n".join(lines), encoding="utf-8")
    esc = lambda x: html.escape(str(x or ""))
    pname = {p["id"]: p.get("name", p["id"]) for p in state["platforms"]}
    caps = state["project"].get("budgetCaps", {})
    quota_rows = "".join(
        f"<tr><td>{esc(p.get('name', p['id']))}</td><td>{p.get('freeCredits',0)-p.get('spentCredits',0)}</td>"
        f"<td>{p.get('spentCredits',0)}</td><td>{caps.get(p['id'],'—')}</td>"
        f"<td>{p.get('costPerShot','—')} 积分/{p.get('secondsPerShot','—')}s</td>"
        f"<td>{esc(p.get('expiresAt','—'))}</td><td>{esc(p.get('watermark'))} · 商用{esc(p.get('commercial'))}</td></tr>"
        for p in state["platforms"])
    cards = ""
    for s in sorted(state["shots"], key=lambda x: x["number"]):
        asset = next((x for x in reversed(state["assets"]) if x["shotId"] == s["id"]), None)
        cls = "ok" if s["status"] == "可用" else "bad" if s["status"] == "需重拍" else "wait"
        meta = (f"{asset['duration']:.1f}s · {asset.get('credits',0)} 积分" if asset else "未入库")
        note = f"<p class=note>质检：{esc(s.get('qcNotes'))}</p>" if s.get("qcNotes") else ""
        fix = f"<p class=note>重拍修正：{esc(s.get('retakeFix'))}</p>" if s.get("retakeFix") else ""
        cards += (f"<article class='card {cls}'><header><b>镜{s['number']}</b>"
                  f"<span>{esc(s['status'])}</span></header><h3>{esc(s['scene'])}</h3>"
                  f"<p>{esc(s['action'])}</p><p class=meta>{esc(s['type'])} · "
                  f"{esc(pname.get(s.get('platformId'), s.get('platformId')))} · {meta}</p>{note}{fix}</article>")
    warn_items = "".join(f"<li>{esc(x)}</li>" for x in w) or "<li>无</li>"
    passed = sum(1 for s in state["shots"] if s["status"] == "可用")
    dash = (f"<!doctype html><html lang=zh-CN><meta charset=utf-8>"
            f"<meta name=viewport content='width=device-width,initial-scale=1'>"
            f"<title>{esc(state['project'].get('name',''))} · 工作记录</title>"
            "<style>*{box-sizing:border-box}body{margin:0;background:#151311;color:#fff8ef;"
            "font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;padding:24px}"
            "h1{margin:0 0 6px}.sub{color:#cbb9a6}.stats{display:flex;gap:12px;flex-wrap:wrap;margin:18px 0}"
            ".stat{border:1px solid #5b473d;border-radius:12px;padding:14px 18px;min-width:140px}"
            ".stat b{font-size:26px;display:block}.stat span{color:#cbb9a6;font-size:13px}"
            "table{width:100%;border-collapse:collapse;margin:8px 0 22px}th,td{border-bottom:1px solid #3d2f28;"
            "padding:9px;text-align:left;font-size:14px}th{color:#cbb9a6}"
            ".grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}"
            ".card{border:1px solid #5b473d;border-left:5px solid #8a7364;border-radius:12px;padding:14px}"
            ".card.ok{border-left-color:#58b368}.card.bad{border-left-color:#e05d44}.card.wait{border-left-color:#e0b44c}"
            ".card header{display:flex;justify-content:space-between}.card h3{margin:10px 0 6px}"
            ".card p{margin:6px 0;line-height:1.55}.meta,.note{color:#cbb9a6;font-size:13px}"
            "ul{line-height:1.7;color:#e8d9c8}</style>"
            f"<h1>{esc(state['project'].get('name',''))}</h1>"
            f"<p class=sub>QuotaCut 工作记录 · 更新于 {esc(state.get('updatedAt',''))}（UTC）</p>"
            f"<section class=stats><div class=stat><b>{dur:.0f}s</b><span>已可用 / 目标 "
            f"{state['project'].get('targetDuration',0)}s</span></div>"
            f"<div class=stat><b>{passed}/{len(state['shots'])}</b><span>镜头通过质检</span></div>"
            f"<div class=stat><b>{sum(spent.values())}</b><span>已花积分（各平台合计）</span></div></section>"
            "<h2>额度账</h2><table><tr><th>平台</th><th>剩余</th><th>已花</th><th>预算上限</th>"
            f"<th>单镜成本</th><th>过期</th><th>水印/商用</th></tr>{quota_rows}</table>"
            f"<h2>镜头记录</h2><section class=grid>{cards}</section>"
            f"<h2>警告</h2><ul>{warn_items}</ul></html>")
    (proj / "dashboard.html").write_text(dash, encoding="utf-8")
    out({"ok": True, "message": "\n".join(lines), "warnings": w, "readyDuration": dur, "spent": spent}, a.json)

def cmd_export_web(a):
    """Export agent project state as web-app importable JSON.

    Field alignment with web/app.js: top-level {project, platforms, shots,
    assets}; importJson requires project object + shots/platforms arrays and
    runs normalizeProject(project). Video blobs never travel: assets are
    metadata only (no local paths, hashes or contact-sheet locations), so
    the web UI shows the full work record and asks for re-ingest to preview.
    """
    proj = Path(a.dir); state = load(proj)
    project = {k: state["project"].get(k) for k in
               ("name", "targetDuration", "stylePrefix", "negative", "roles", "budgetCaps")}
    platforms = []
    for p in state["platforms"]:
        platforms.append({
            "id": p["id"], "name": p.get("name", p["id"]),
            "freeCredits": p.get("freeCredits", 0),
            "spentCredits": p.get("spentCredits", 0),
            "costPerShot": p.get("costPerShot", 0),
            "secondsPerShot": p.get("secondsPerShot", 0),
            "expiresAt": p.get("expiresAt"),
            "watermark": p.get("watermark", "未知"),
            "commercial": p.get("commercial", "待确认"),
            "note": p.get("note", "agent 导出：额度账为记录值，以平台页面为准"),
        })
    shots = []
    for s in sorted(state["shots"], key=lambda x: x["number"]):
        shots.append({
            "id": s["id"], "number": s["number"], "type": s["type"],
            "scene": s.get("scene", ""), "action": s.get("action", ""),
            "dialogue": s.get("dialogue", ""), "seconds": s.get("seconds", 0),
            "platformId": s.get("platformId", ""), "propState": s.get("propState", ""),
            "status": s.get("status", "待生成"), "qc": s.get("qc", {}),
            "qcNotes": s.get("qcNotes", ""), "retakeFix": s.get("retakeFix", ""),
        })
    assets = []
    for x in state["assets"]:
        assets.append({
            "id": x["id"], "name": x.get("name", ""), "shotId": x.get("shotId", ""),
            "platformId": x.get("platformId", ""), "credits": x.get("credits", 0),
            "watermark": x.get("watermark", "未知"), "commercial": x.get("commercial", "待确认"),
            "status": x.get("status", "已生成待质检"), "duration": x.get("duration", 0),
            "width": x.get("width", 0), "height": x.get("height", 0),
            "hasAudio": x.get("hasAudio"), "createdAt": x.get("createdAt"),
            "metadataOnly": True,
        })
    payload = {"project": project, "platforms": platforms, "shots": shots, "assets": assets,
               "exportedAt": now(), "source": "quotacut-agent export-web"}
    if a.final_duration is not None:
        payload["finalDuration"] = a.final_duration
    if a.note:
        payload["note"] = a.note
    dest = Path(a.output) if a.output else proj / "quotacut-web.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    out({"ok": True, "message": f"exported {len(shots)} shots, {len(platforms)} platforms, "
         f"{len(assets)} asset records -> {dest}",
         "file": str(dest), "shots": len(shots), "platforms": len(platforms),
         "assets": len(assets)}, a.json)

def cmd_validate(a):
    proj = Path(a.dir); state = load(proj); problems = []
    for s in state["shots"]:
        if s["status"] == "可用" and not asset_for(state, s["id"]):
            problems.append(f"shot {s['number']} marked usable without asset")
    for x in state["assets"]:
        if x.get("path") and not (proj / x["path"]).exists(): problems.append(f"asset file missing: {x['path']}")
    out({"ok": not problems, "message": "\n".join(problems) or "✓ valid", "problems": problems}, a.json)
    if problems: sys.exit(3)

def main():
    ap = argparse.ArgumentParser(prog="quotacut-agent")
    sub = ap.add_subparsers(dest="cmd", required=True)
    def add(name, fn):
        p = sub.add_parser(name); p.add_argument("dir"); p.add_argument("--json", action="store_true")
        p.set_defaults(fn=fn); return p
    p = add("init", cmd_init); p.add_argument("--name", default="未命名项目"); p.add_argument("--target", type=int, default=180); p.add_argument("--force", action="store_true")
    p = add("import-web", cmd_import_web); p.add_argument("file")
    p = add("quota", cmd_quota); p.add_argument("action", choices=["set", "list", "plan"])
    p.add_argument("--platform"); p.add_argument("--name"); p.add_argument("--credits", type=int)
    p.add_argument("--cost", type=int); p.add_argument("--seconds", type=int); p.add_argument("--expires")
    p.add_argument("--watermark"); p.add_argument("--commercial")
    p = add("shot", cmd_shot); p.add_argument("action", choices=["add", "list"])
    p.add_argument("--number", type=int); p.add_argument("--type", default="人物对白"); p.add_argument("--scene", default="")
    p.add_argument("--action-text", dest="action_text", default=""); p.add_argument("--dialogue")
    p.add_argument("--seconds", type=int, default=8); p.add_argument("--platform"); p.add_argument("--prop")
    p = add("taskpack", cmd_taskpack); p.add_argument("platform")
    p = add("ingest", cmd_ingest); p.add_argument("file"); p.add_argument("--shot", type=int, required=True)
    p.add_argument("--platform", required=True); p.add_argument("--cost", type=int, default=0)
    p.add_argument("--watermark", default="未知"); p.add_argument("--commercial", default="待确认")
    p.add_argument("--allow-over", action="store_true")
    p = add("qc", cmd_qc); p.add_argument("shot", type=int); p.add_argument("verdict", choices=["pass", "fail"])
    p.add_argument("--notes"); p.add_argument("--tags")
    add("check", cmd_check)
    p = add("assemble", cmd_assemble); p.add_argument("--dry-run", action="store_true")
    add("report", cmd_report); add("validate", cmd_validate)
    p = add("export-web", cmd_export_web); p.add_argument("--output")
    p.add_argument("--final-duration", type=float); p.add_argument("--note")
    a = ap.parse_args(); a.fn(a)

if __name__ == "__main__":
    main()
