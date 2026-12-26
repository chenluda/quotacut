(() => {
  "use strict";

  const STORAGE_KEY = "quotacut-state-v1";
  const DB_NAME = "quotacut-assets-v1";
  const DB_VERSION = 2;
  const STORE_NAME = "assets";
  const FRAME_STORE_NAME = "frameReferences";
  const SAMPLE_PROJECT_NAME = "一城一味·三分钟特辑";

  const dom = {};
  let state;
  let assets = [];
  let frameReferences = [];
  let currentView = "dashboard";
  let sequenceUrls = [];
  let sequenceIndex = 0;
  let sequencePlaying = false;
  const shotFrameDrafts = {};

  const platformSeeds = [
    { id: "flow", name: "Google Flow", freeCredits: 50, spentCredits: 0, costPerShot: 10, secondsPerShot: 8, expiresAt: tomorrowAt(19, 12), watermark: "无水印", commercial: "待确认", note: "实测口径示例：免费约50积分/天，Veo Lite 10积分/8秒720p；以平台页面为准" },
    { id: "jimeng", name: "即梦", freeCredits: 40, spentCredits: 0, costPerShot: 35, secondsPerShot: 5, expiresAt: tonightAt(23, 59), watermark: "未知", commercial: "待确认", note: "实测口径示例：每日免费积分随机约40、午夜过期；会员人物镜35积分/5秒" },
    { id: "capcut", name: "CapCut", freeCredits: 0, spentCredits: 0, costPerShot: 60, secondsPerShot: 12, expiresAt: tomorrowAt(18, 0), watermark: "视套餐", commercial: "待确认", note: "示例：免费任务积分因账号而异；实测一镜约60积分/12秒，以平台页面为准" },
    { id: "pixverse", name: "PixVerse", freeCredits: 30, spentCredits: 0, costPerShot: 15, secondsPerShot: 5, expiresAt: tonightAt(23, 59), watermark: "有水印", commercial: "不可商用", note: "调研示例：约30积分/天、540p带水印；以平台页面为准" },
    { id: "vidu", name: "Vidu", freeCredits: 40, spentCredits: 0, costPerShot: 10, secondsPerShot: 5, expiresAt: tomorrowAt(8, 0), watermark: "有水印", commercial: "不可商用", note: "调研示例：约40积分/月、540p带水印；以平台页面为准" },
    { id: "kling", name: "可灵", freeCredits: 0, spentCredits: 0, costPerShot: 10, secondsPerShot: 5, expiresAt: tonightAt(23, 59), watermark: "未知", commercial: "待确认", note: "免费额度口径不固定，示例占位；以平台页面为准" }
  ];

  /**
   * 生成一个接近当日/次日的本地日期时间，用于示例台账的过期排序。
   * 示例数据明确标注为参考值，用户需要按平台官方页面自行修正。
   */
  function tonightAt(hour, minute) {
    const date = new Date();
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
  }

  function tomorrowAt(hour, minute) {
    const date = new Date();
    date.setDate(date.getDate() + 1);
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
  }

  /**
   * 返回示例项目的完整分镜骨架，人物镜集中到即梦，非人物镜分散给其他平台。
   * 这样新用户打开页面即可观察“先分镜、后调度”的工作方式。
   */
  function createSampleShots() {
    const specs = [
      ["人物对白", "老城清晨，巷口早餐摊", "阿禾掀开蒸笼，朝镜头笑", "阿禾：这座城的早晨，从一口热气开始。", 15, "jimeng"],
      ["人物动作", "老城清晨，巷口早餐摊", "阿禾把热豆浆递给小满，动作自然", "小满：你又记得我不加糖。", 15, "jimeng"],
      ["美食特写", "早餐摊木桌", "油条落进碗里，豆浆轻轻晃动，蒸汽上升", "", 15, "flow"],
      ["人物对白", "骑楼下的早餐摊", "小满咬一口油条，和阿禾并肩看街上人流", "小满：原来好吃的不是味道，是有人一起吃。", 15, "jimeng"],
      ["风景空镜", "老城骑楼街", "晨光穿过骑楼，电动车与行人从画面前景经过", "", 15, "pixverse"],
      ["人物动作", "小巷转角", "阿禾带着小满拐进一条有藤蔓的小巷", "阿禾：下一站，去找这座城最香的角落。", 15, "jimeng"],
      ["美食特写", "小巷深处的手工面馆", "面条被拉起，汤面上的葱花与辣油清晰可见", "", 15, "vidu"],
      ["人物对白", "手工面馆木桌", "两人坐在窗边，老板把面端上桌，恰好两人入镜", "小满：这一碗，像把下午也煮热了。", 15, "jimeng"],
      ["风景空镜", "河岸旧码头", "风吹动河面与晾晒的布旗，远处船缓慢驶过", "", 15, "flow"],
      ["人物动作", "河岸旧码头", "阿禾和小满沿河慢走，镜头从背后平稳跟拍", "", 15, "jimeng"],
      ["美食特写", "夜市摊位", "糖画在灯下成形，手部动作清楚，成品完整", "", 15, "vidu"],
      ["转场", "夜市灯牌与城市夜色", "镜头从糖画的橙色灯光抬起，转到整条夜市街", "", 15, "capcut"]
    ];
    return specs.map((item, index) => ({
      id: `shot-${index + 1}`,
      number: index + 1,
      type: item[0],
      scene: item[1],
      action: item[2],
      dialogue: item[3],
      seconds: item[4],
      platformId: item[5],
      status: "待生成",
      qc: {}
    }));
  }

  /**
   * 返回角色卡的稳定默认结构，保证新增角色与旧项目迁移后都能安全渲染。
   */
  function normalizeRole(role = {}, index = 0) {
    return {
      id: role.id || `role-${Date.now()}-${index}-${Math.random().toString(16).slice(2)}`,
      name: role.name || `角色 ${index + 1}`,
      description: role.description || "",
      negative: role.negative || "",
      referenceImage: role.referenceImage || ""
    };
  }

  /**
   * 将旧版 roleCards 对象或新版 roles 数组统一为可增删的角色数组。
   * 旧项目中的 A/B 角色只迁移数据，不改变角色名称、描述和参考图。
   */
  function normalizeRoles(project, fallbackRoles) {
    const hasRolesArray = Array.isArray(project?.roles);
    const legacyCards = project?.roleCards && typeof project.roleCards === "object" ? project.roleCards : null;
    const source = hasRolesArray
      ? project.roles
      : legacyCards
        ? Object.entries(legacyCards).map(([key, role]) => ({ ...role, id: role.id || `role-${key}` }))
        : fallbackRoles;
    return source.map((role, index) => normalizeRole(role, index));
  }

  /**
   * 合并项目设置并完成角色卡兼容迁移，供本地读取和 JSON 导入共用。
   */
  function normalizeProject(project) {
    const fallbackProject = createDefaultState().project;
    const normalized = { ...fallbackProject, ...(project || {}) };
    normalized.roles = normalizeRoles(project, fallbackProject.roles);
    delete normalized.roleCards;
    return normalized;
  }

  function createDefaultState() {
    // 分享包预置真实案例（web/case-data.js 或单文件内嵌），打开即可看完整工作记录。
    if (typeof window !== "undefined" && window.QUOTACUT_CASE) {
      return JSON.parse(JSON.stringify(window.QUOTACUT_CASE));
    }
    return {
      project: {
        name: SAMPLE_PROJECT_NAME,
        targetDuration: 180,
        stylePrefix: "日漫赛璐璐风，墨线平涂，干净线条，非写实非3D非水彩，竖屏9:16，治愈系中国城市风景与食物。",
        roles: [
          { id: "role-a", name: "本地主角", description: "成年，固定发型与服装，标志道具全程可见；带轻微当地方言口音的普通话。", negative: "发型服装不变，道具始终可见。", referenceImage: "" },
          { id: "role-b", name: "外来主角", description: "成年，固定发型与服装；标准普通话。", negative: "无胡须，发型服装不变。", referenceImage: "" }
        ],
        negative: "禁止分屏，恰好两人，禁止重复人物，无可读文字，无字幕，禁止多余手指，禁止改变角色服装发型。"
      },
      platforms: platformSeeds.map((platform) => ({ ...platform })),
      shots: createSampleShots(),
      assets: []
    };
  }

  /**
   * 读取 localStorage 中的项目状态，并对旧版本缺失字段做兼容补全。
   * 视频 Blob 不进入 localStorage，避免超出配额；视频元数据仍可随项目导出。
   */
  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!saved) return createDefaultState();
      const fallback = createDefaultState();
      return {
        ...fallback,
        ...saved,
        project: normalizeProject(saved.project),
        platforms: Array.isArray(saved.platforms) ? saved.platforms : fallback.platforms,
        shots: Array.isArray(saved.shots) ? saved.shots : fallback.shots
      };
    } catch (error) {
      return createDefaultState();
    }
  }

  // 导入/预置案例的资产只有元数据（无视频 Blob）：合并进资产库展示记录，
  // 本机已入库的同 id 资产优先。预览与拼片只用带 Blob 的资产。
  function mergeMetadataAssets(metadataAssets) {
    if (!Array.isArray(metadataAssets)) return;
    const known = new Set(assets.map((asset) => asset.id));
    metadataAssets.forEach((asset) => {
      if (asset && asset.id && !known.has(asset.id)) assets.push({ ...asset, metadataOnly: true });
    });
  }

  function persistState(message = "本地保存已开启") {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    dom.saveStatus.textContent = message;
    window.clearTimeout(persistState.timer);
    persistState.timer = window.setTimeout(() => {
      dom.saveStatus.textContent = "本地保存已开启";
    }, 1800);
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME, { keyPath: "id" });
        if (!database.objectStoreNames.contains(FRAME_STORE_NAME)) database.createObjectStore(FRAME_STORE_NAME, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function readAssets() {
    try {
      const database = await openDatabase();
      assets = await new Promise((resolve, reject) => {
        const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
      database.close();
    } catch (error) {
      assets = [];
      toast("浏览器未能打开 IndexedDB，视频将无法持久保存。", "warning");
    }
  }

  /**
   * 读取镜头主动上传的头帧/尾帧参考图，图片与视频资产分开保存以避免挤占项目 JSON。
   */
  async function readFrameReferences() {
    try {
      const database = await openDatabase();
      frameReferences = await new Promise((resolve, reject) => {
        const request = database.transaction(FRAME_STORE_NAME, "readonly").objectStore(FRAME_STORE_NAME).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
      database.close();
    } catch (error) {
      frameReferences = [];
      toast("浏览器未能读取镜头首尾帧参考图。", "warning");
    }
  }

  /**
   * 写入单张镜头参考帧，头帧与尾帧通过 position 字段区分。
   */
  async function putFrameReference(frameReference) {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = database.transaction(FRAME_STORE_NAME, "readwrite").objectStore(FRAME_STORE_NAME).put(frameReference);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    database.close();
  }

  /**
   * 删除某个镜头的所有主动上传首尾帧，避免删除镜头后留下孤立图片。
   */
  async function deleteFrameReferencesForShot(shotId) {
    const database = await openDatabase();
    const store = database.transaction(FRAME_STORE_NAME, "readwrite").objectStore(FRAME_STORE_NAME);
    await Promise.all(["head", "tail"].map((position) => new Promise((resolve, reject) => {
      const request = store.delete(`${shotId}-${position}`);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    })));
    database.close();
    frameReferences = frameReferences.filter((item) => item.shotId !== shotId);
  }

  /**
   * 清空全部镜头主动上传的首尾帧参考图。
   */
  async function clearFrameReferences() {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = database.transaction(FRAME_STORE_NAME, "readwrite").objectStore(FRAME_STORE_NAME).clear();
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    database.close();
    frameReferences = [];
  }

  async function putAsset(asset) {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(asset);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    database.close();
  }

  async function deleteAsset(id) {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).delete(id);
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    database.close();
  }

  async function clearAssets() {
    const database = await openDatabase();
    await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).clear();
      request.onsuccess = resolve;
      request.onerror = () => reject(request.error);
    });
    database.close();
  }

  function cacheDom() {
    [
      "saveStatus", "clearDataButton", "metricTargetDuration", "metricProjectName", "metricReadyDuration", "metricReadyCount",
      "metricQuotaShots", "metricQuotaSeconds", "metricStoryboardProgress", "metricStoryboardCount", "dashboardQuotaList",
      "platformGrid", "addPlatformButton", "loadSampleButton", "copyAllPromptsButton", "addShotButton", "projectNameInput",
      "targetDurationInput", "stylePrefixInput", "addRoleButton", "roleCardsList", "negativeInput", "shotCountLabel", "shotList",
      "videoInput", "dropzone", "assetSearchInput", "assetPlatformFilter", "assetStatusFilter", "assetTypeFilter", "assetGrid",
      "playSequenceButton", "stitchDuration", "stitchTarget", "stitchGap", "stitchGapHint", "stitchShotProgress",
      "stitchProgressBar", "sequenceTag", "sequenceList", "warningCount", "warningList", "previewVideo", "previewEmpty",
      "exportMarkdownButton", "exportBashButton", "exportPowerShellButton", "exportJsonButton", "jsonInput", "toastStack",
      "platformDialog", "platformForm", "platformDialogTitle", "platformIdInput", "platformNameInput", "platformCreditsInput",
      "platformCostInput", "platformSecondsInput", "platformExpiryInput", "platformWatermarkInput", "platformCommercialInput",
      "platformNoteInput", "cancelPlatformButton", "shotDialog", "shotForm", "shotDialogTitle", "shotIdInput",
      "shotNumberInput", "shotTypeInput", "shotSecondsInput", "shotPlatformInput", "shotSceneInput", "shotActionInput",
      "shotDialogueInput", "shotHeadFrameInput", "shotTailFrameInput", "shotHeadFramePreview", "shotTailFramePreview", "cancelShotButton"
    ].forEach((id) => { dom[id] = document.getElementById(id); });
  }

  function init() {
    cacheDom();
    state = loadState();
    bindEvents();
    Promise.all([readAssets(), readFrameReferences()]).then(() => { mergeMetadataAssets(state.assets); renderAll(); });
  }

  function bindEvents() {
    document.querySelectorAll("[data-view-link]").forEach((element) => {
      element.addEventListener("click", () => showView(element.dataset.viewLink));
    });
    dom.clearDataButton.addEventListener("click", clearAllData);
    dom.loadSampleButton.addEventListener("click", loadSampleProject);
    dom.addPlatformButton.addEventListener("click", () => openPlatformDialog());
    dom.platformForm.addEventListener("submit", savePlatformFromForm);
    dom.cancelPlatformButton.addEventListener("click", () => dom.platformDialog.close());
    dom.addShotButton.addEventListener("click", () => openShotDialog());
    dom.shotForm.addEventListener("submit", saveShotFromForm);
    dom.cancelShotButton.addEventListener("click", cancelShotDialog);
    dom.shotHeadFrameInput.addEventListener("change", () => updateShotFrameDraft("head", dom.shotHeadFrameInput.files?.[0]));
    dom.shotTailFrameInput.addEventListener("change", () => updateShotFrameDraft("tail", dom.shotTailFrameInput.files?.[0]));
    dom.copyAllPromptsButton.addEventListener("click", copyAllPrompts);
    dom.videoInput.addEventListener("change", (event) => handleFiles(event.target.files));
    ["dragenter", "dragover"].forEach((eventName) => dom.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dom.dropzone.classList.add("is-dragging");
    }));
    ["dragleave", "drop"].forEach((eventName) => dom.dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dom.dropzone.classList.remove("is-dragging");
    }));
    dom.dropzone.addEventListener("drop", (event) => handleFiles(event.dataTransfer.files));
    [dom.assetSearchInput, dom.assetPlatformFilter, dom.assetStatusFilter, dom.assetTypeFilter].forEach((element) => element.addEventListener("input", renderAssets));
    dom.playSequenceButton.addEventListener("click", playSequence);
    dom.exportMarkdownButton.addEventListener("click", () => downloadFile("quotacut-制作包.md", buildMarkdown(), "text/markdown"));
    dom.exportBashButton.addEventListener("click", () => downloadFile("quotacut-stitch.sh", buildBashScript(), "text/plain"));
    dom.exportPowerShellButton.addEventListener("click", () => downloadFile("quotacut-stitch.ps1", buildPowerShellScript(), "text/plain"));
    dom.exportJsonButton.addEventListener("click", exportJson);
    dom.jsonInput.addEventListener("change", importJson);
    [dom.projectNameInput, dom.targetDurationInput, dom.stylePrefixInput, dom.negativeInput].forEach((element) => {
      element.addEventListener("change", updateProjectFromForm);
    });
    dom.addRoleButton.addEventListener("click", addRole);
  }

  function showView(view) {
    currentView = view;
    document.querySelectorAll(".view").forEach((section) => section.classList.toggle("is-visible", section.dataset.view === view));
    document.querySelectorAll(".view-tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.viewLink === view));
    if (view === "stitch") renderStitch();
    if (view === "assets") renderAssets();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderAll() {
    renderDashboard();
    renderLedger();
    renderProjectSettings();
    renderShots();
    renderAssets();
    renderStitch();
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function formatDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "未设置";
    return date.toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  }

  function getPlatform(id) {
    return state.platforms.find((platform) => platform.id === id);
  }

  function getShot(id) {
    return state.shots.find((shot) => shot.id === id);
  }

  /**
   * 判断镜头是否已有本地首帧或尾帧参考图，提示词只描述状态，不自动上传到生成平台。
   */
  function hasFrameReference(shotId, position) {
    return Boolean(frameReferences.find((item) => item.shotId === shotId && item.position === position)?.dataUrl);
  }

  function platformRemaining(platform) {
    return Math.max(0, (Number(platform.freeCredits) || 0) - (Number(platform.spentCredits) || 0));
  }

  function platformShots(platform) {
    return Math.floor(platformRemaining(platform) / Math.max(1, Number(platform.costPerShot) || 1));
  }

  function platformSeconds(platform) {
    return platformShots(platform) * Math.max(0, Number(platform.secondsPerShot) || 0);
  }

  function isExpiringSoon(platform) {
    const hours = (new Date(platform.expiresAt).getTime() - Date.now()) / 36e5;
    return hours >= 0 && hours <= 12;
  }

  function renderDashboard() {
    const readyAssets = assets.filter((asset) => asset.status === "可用");
    const readySeconds = readyAssets.reduce((sum, asset) => sum + Number(asset.duration || 0), 0);
    const totalShots = state.shots.length;
    const usableShots = state.shots.filter((shot) => shot.status === "可用").length;
    const totalQuotaShots = state.platforms.reduce((sum, platform) => sum + platformShots(platform), 0);
    const totalQuotaSeconds = state.platforms.reduce((sum, platform) => sum + platformSeconds(platform), 0);
    dom.metricTargetDuration.textContent = formatDuration(state.project.targetDuration);
    dom.metricProjectName.textContent = state.project.name;
    dom.metricReadyDuration.textContent = formatDuration(readySeconds);
    dom.metricReadyCount.textContent = `${readyAssets.length} 条片段 / ${usableShots} 镜`;
    dom.metricQuotaShots.innerHTML = `${totalQuotaShots} <small>镜</small>`;
    dom.metricQuotaSeconds.textContent = `${totalQuotaSeconds} 秒额度`;
    dom.metricStoryboardProgress.textContent = `${totalShots ? Math.round((usableShots / totalShots) * 100) : 0}%`;
    dom.metricStoryboardCount.textContent = `${usableShots} / ${totalShots} 镜已可用`;
    const platforms = [...state.platforms].sort((a, b) => new Date(a.expiresAt) - new Date(b.expiresAt)).slice(0, 4);
    dom.dashboardQuotaList.innerHTML = platforms.length ? platforms.map((platform) => `
      <div class="quota-snapshot-row">
        <div><div class="quota-name"><i></i>${escapeHtml(platform.name)}</div><div class="quota-meta">${formatDate(platform.expiresAt)} 到期 · ${platform.secondsPerShot} 秒/镜</div></div>
        <div class="quota-shots">${platformShots(platform)}<small>约 ${platformSeconds(platform)} 秒</small></div>
      </div>`).join("") : `<div class="empty-state">还没有平台额度，去额度台账添加。</div>`;
  }

  function renderLedger() {
    const platforms = [...state.platforms].sort((a, b) => new Date(a.expiresAt) - new Date(b.expiresAt));
    dom.platformGrid.innerHTML = platforms.length ? platforms.map((platform) => {
      const expiring = isExpiringSoon(platform);
      const commercialClass = platform.commercial === "可商用" ? "tag-green" : platform.commercial === "不可商用" ? "tag-yellow" : "";
      return `<article class="platform-card ${expiring ? "is-expiring" : ""}">
        <div class="platform-top"><div><div class="platform-name">${escapeHtml(platform.name)}</div><p class="platform-note">${escapeHtml(platform.note || "示例，以平台页面为准")}</p></div><div class="platform-actions"><button class="mini-button" data-action="edit-platform" data-id="${platform.id}">编辑</button><button class="mini-button" data-action="delete-platform" data-id="${platform.id}">删除</button></div></div>
        <div class="platform-quota"><strong>${platformShots(platform)}<small>镜</small></strong><span>≈ ${platformSeconds(platform)} 秒</span></div>
        <div class="platform-details">
          <div class="detail-item"><span>额度 / 已花 / 剩余</span><strong>${platform.freeCredits} / ${Number(platform.spentCredits) || 0} / ${platformRemaining(platform)}</strong></div>
          <div class="detail-item"><span>每镜消耗</span><strong>${platform.costPerShot} 积分 / ${platform.secondsPerShot} 秒</strong></div>
          <div class="detail-item"><span>过期时间</span><strong>${formatDate(platform.expiresAt)}</strong></div>
          <div class="detail-item"><span>水印 / 商用</span><strong>${escapeHtml(platform.watermark)} · <span class="tag ${commercialClass}">${escapeHtml(platform.commercial)}</span></strong></div>
        </div>
      </article>`;
    }).join("") : `<div class="empty-state">还没有平台，点击右上角添加第一条额度。</div>`;
    dom.platformGrid.querySelectorAll("[data-action='edit-platform']").forEach((button) => button.addEventListener("click", () => openPlatformDialog(button.dataset.id)));
    dom.platformGrid.querySelectorAll("[data-action='delete-platform']").forEach((button) => button.addEventListener("click", () => deletePlatform(button.dataset.id)));
    renderDashboard();
    refreshPlatformOptions();
  }

  function renderProjectSettings() {
    dom.projectNameInput.value = state.project.name;
    dom.targetDurationInput.value = state.project.targetDuration;
    dom.stylePrefixInput.value = state.project.stylePrefix;
    dom.roleCardsList.innerHTML = state.project.roles.length
      ? state.project.roles.map((role, index) => renderRoleCard(role, index)).join("")
      : `<div class="empty-state">还没有角色卡，点击“新增角色”建立第一个角色。</div>`;
    dom.roleCardsList.querySelectorAll("[data-role-field]").forEach((element) => {
      element.addEventListener("change", () => updateRoleField(element.dataset.roleId, element.dataset.roleField, element.value));
    });
    dom.roleCardsList.querySelectorAll("[data-action='update-role-reference']").forEach((element) => {
      element.addEventListener("change", () => updateRoleReference(element.dataset.roleId, element.files?.[0]));
    });
    dom.roleCardsList.querySelectorAll("[data-action='clear-role-reference']").forEach((button) => {
      button.addEventListener("click", () => clearRoleReference(button.dataset.roleId));
    });
    dom.roleCardsList.querySelectorAll("[data-action='delete-role']").forEach((button) => {
      button.addEventListener("click", () => removeRole(button.dataset.roleId));
    });
    dom.negativeInput.value = state.project.negative;
  }

  /**
   * 渲染一个可独立编辑、上传参考图和删除的角色卡。
   */
  function renderRoleCard(role, index) {
    const referenceImage = role.referenceImage
      ? `<img src="${escapeHtml(role.referenceImage)}" alt="${escapeHtml(role.name)}参考图" />`
      : "<span>暂无参考图</span>";
    return `<article class="character-card ${index % 2 ? "character-card-blue" : "character-card-orange"}">
      <div class="character-card-header">
        <span class="character-card-index">${String(index + 1).padStart(2, "0")}</span>
        <strong>${escapeHtml(role.name || `角色 ${index + 1}`)}</strong>
        <span class="tag">可新增</span>
        <button class="mini-button role-delete-button" data-action="delete-role" data-role-id="${escapeHtml(role.id)}" type="button">删除</button>
      </div>
      <div class="reference-image-row">
        <div class="reference-image-preview">${referenceImage}</div>
        <div class="reference-image-actions">
          <label class="button button-ghost upload-button">上传角色参考图<input data-action="update-role-reference" data-role-id="${escapeHtml(role.id)}" type="file" accept="image/*" hidden /></label>
          <button class="mini-button" data-action="clear-role-reference" data-role-id="${escapeHtml(role.id)}" type="button">清除图片</button>
        </div>
      </div>
      <label class="field"><span>角色名</span><input data-role-field="name" data-role-id="${escapeHtml(role.id)}" type="text" value="${escapeHtml(role.name)}" /></label>
      <label class="field"><span>外观 / 身份 / 固定道具</span><textarea data-role-field="description" data-role-id="${escapeHtml(role.id)}" rows="3">${escapeHtml(role.description)}</textarea></label>
      <label class="field"><span>角色负面约束</span><textarea data-role-field="negative" data-role-id="${escapeHtml(role.id)}" rows="2" placeholder="如：无胡须、发型不变、道具始终可见">${escapeHtml(role.negative)}</textarea></label>
    </article>`;
  }

  function renderShots() {
    dom.shotCountLabel.textContent = `${state.shots.length} 个镜头`;
    dom.shotList.innerHTML = state.shots.length ? state.shots.map((shot, index) => {
      const platform = getPlatform(shot.platformId);
      const statusClass = shot.status === "可用" ? "state-usable" : shot.status === "已生成待质检" ? "state-qc" : "";
      return `<article class="shot-card">
        <div class="shot-number">${String(index + 1).padStart(2, "0")}</div>
        <div class="shot-main"><strong>${escapeHtml(shot.type)}</strong><small>${escapeHtml(shot.dialogue || "无台词 · 画面叙事")}</small></div>
        <div class="shot-scene">${escapeHtml(shot.scene)}<small>${escapeHtml(shot.action)}</small></div>
        <div class="shot-seconds">${shot.seconds}s</div>
        <div class="shot-platform"><span>${escapeHtml(platform?.name || "未分配")}</span><small class="shot-state ${statusClass}"><i></i>${escapeHtml(shot.status)}</small></div>
        <div class="shot-actions"><button class="mini-button" data-action="qc-shot" data-id="${shot.id}">质检</button><button class="mini-button" data-action="prompt-shot" data-id="${shot.id}" title="复制提示词">复制</button><button class="mini-button" data-action="edit-shot" data-id="${shot.id}">编辑</button><button class="mini-button" data-action="move-up" data-id="${shot.id}" ${index === 0 ? "disabled" : ""}>↑</button><button class="mini-button" data-action="move-down" data-id="${shot.id}" ${index === state.shots.length - 1 ? "disabled" : ""}>↓</button><button class="mini-button" data-action="delete-shot" data-id="${shot.id}">删</button></div>
      </article>`;
    }).join("") : `<div class="empty-state">还没有镜头，先添加一个镜头骨架。</div>`;
    dom.shotList.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => handleShotAction(button.dataset.action, button.dataset.id)));
  }

  function renderAssets() {
    refreshAssetPlatformFilter();
    const query = dom.assetSearchInput.value.trim().toLowerCase();
    const platformFilter = dom.assetPlatformFilter.value;
    const statusFilter = dom.assetStatusFilter.value;
    const typeFilter = dom.assetTypeFilter.value;
    const filtered = assets.filter((asset) => {
      const shot = getShot(asset.shotId);
      const haystack = `${asset.name} ${shot?.number || ""} ${getPlatform(asset.platformId)?.name || ""}`.toLowerCase();
      if (query && !haystack.includes(query)) return false;
      if (platformFilter !== "all" && asset.platformId !== platformFilter) return false;
      if (statusFilter === "usable" && asset.status !== "可用") return false;
      if (statusFilter === "qc" && asset.status !== "已生成待质检") return false;
      if (statusFilter === "unused" && asset.shotId) return false;
      if (typeFilter !== "all" && shot?.type !== typeFilter) return false;
      return true;
    });
    dom.assetGrid.innerHTML = filtered.length ? filtered.map(renderAssetCard).join("") : `<div class="empty-state">暂无匹配资产。先导入一个视频，或调整筛选条件。</div>`;
    dom.assetGrid.querySelectorAll("[data-action='delete-asset']").forEach((button) => button.addEventListener("click", () => removeAsset(button.dataset.id)));
    dom.assetGrid.querySelectorAll("[data-action='bind-asset']").forEach((select) => select.addEventListener("change", () => bindAsset(select.dataset.id, select.value)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-platform']").forEach((select) => select.addEventListener("change", () => updateAssetField(select.dataset.id, "platformId", select.value)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-status']").forEach((select) => select.addEventListener("change", () => updateAssetStatus(select.dataset.id, select.value)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-watermark']").forEach((select) => select.addEventListener("change", () => updateAssetField(select.dataset.id, "watermark", select.value)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-commercial']").forEach((select) => select.addEventListener("change", () => updateAssetField(select.dataset.id, "commercial", select.value)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-credits']").forEach((input) => input.addEventListener("change", () => updateAssetField(input.dataset.id, "credits", Number(input.value) || 0)));
    dom.assetGrid.querySelectorAll("[data-action='update-asset-frame']").forEach((input) => {
      input.addEventListener("change", () => updateAssetFrame(input.dataset.id, input.dataset.frame, input.files?.[0]));
    });
  }

  function renderAssetCard(asset) {
    const shot = getShot(asset.shotId);
    const platform = getPlatform(asset.platformId);
    const shotOptions = [`<option value="">未绑定镜头</option>`].concat(state.shots.map((item) => `<option value="${item.id}" ${item.id === asset.shotId ? "selected" : ""}>${String(item.number).padStart(2, "0")} · ${escapeHtml(item.type)}</option>`)).join("");
    const thumb = asset.thumbnail
      ? `<div class="asset-frames"><figure><img src="${asset.thumbnail}" alt="视频头帧缩略图" /><figcaption>头帧</figcaption></figure><figure>${asset.midThumbnail ? `<img src="${asset.midThumbnail}" alt="视频中帧缩略图" />` : `<span class="asset-thumb-placeholder">···</span>`}<figcaption>中帧</figcaption></figure><figure>${asset.tailThumbnail ? `<img src="${asset.tailThumbnail}" alt="视频尾帧缩略图" />` : `<span class="asset-thumb-placeholder">···</span>`}<figcaption>尾帧</figcaption></figure></div>`
      : `<span class="asset-thumb-placeholder">${asset.metadataOnly ? "记录" : "▶"}</span>`;
    return `<article class="asset-card">
      <div class="asset-thumb">${thumb}<span class="asset-badge">${formatDuration(asset.duration)} · ${asset.width || "?"}×${asset.height || "?"}</span></div>
      <div class="asset-content">
        <span class="asset-name" title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</span>
        <div class="asset-meta"><span>${shot ? `镜 ${String(shot.number).padStart(2, "0")} · ${escapeHtml(shot.type)}` : "尚未绑定镜头"}</span><span>${platform ? escapeHtml(platform.name) : "来源待填"}</span></div>
        <div class="asset-binding"><label>绑定镜头</label><select data-action="bind-asset" data-id="${asset.id}">${shotOptions}</select></div>
        <div class="asset-binding"><label>来源平台</label><select data-action="update-asset-platform" data-id="${asset.id}"><option value="">待填写</option>${state.platforms.map((item) => `<option value="${item.id}" ${item.id === asset.platformId ? "selected" : ""}>${escapeHtml(item.name)}</option>`).join("")}</select></div>
        <div class="asset-actions"><div><select data-action="update-asset-status" data-id="${asset.id}" aria-label="资产状态"><option ${asset.status === "已生成待质检" ? "selected" : ""}>已生成待质检</option><option ${asset.status === "可用" ? "selected" : ""}>可用</option><option ${asset.status === "需重拍" ? "selected" : ""}>需重拍</option></select></div><button class="mini-button" data-action="delete-asset" data-id="${asset.id}">删除</button></div>
        <div class="asset-meta"><span>水印 <select data-action="update-asset-watermark" data-id="${asset.id}" aria-label="资产水印"><option ${asset.watermark === "无水印" ? "selected" : ""}>无水印</option><option ${asset.watermark === "有水印" ? "selected" : ""}>有水印</option><option ${asset.watermark === "未知" ? "selected" : ""}>未知</option></select></span><span>商用 <select data-action="update-asset-commercial" data-id="${asset.id}" aria-label="资产商用状态"><option ${asset.commercial === "可商用" ? "selected" : ""}>可商用</option><option ${asset.commercial === "不可商用" ? "selected" : ""}>不可商用</option><option ${asset.commercial === "待确认" ? "selected" : ""}>待确认</option></select></span></div>
        <div class="asset-meta"><span>消耗积分 <input data-action="update-asset-credits" data-id="${asset.id}" type="number" min="0" value="${Number(asset.credits) || 0}" aria-label="资产消耗积分" /></span><span>质检状态随镜头</span></div>
        <div class="frame-upload-row"><label class="mini-upload">替换头帧<input data-action="update-asset-frame" data-frame="thumbnail" data-id="${asset.id}" type="file" accept="image/*" hidden /></label><label class="mini-upload">替换中帧<input data-action="update-asset-frame" data-frame="midThumbnail" data-id="${asset.id}" type="file" accept="image/*" hidden /></label><label class="mini-upload">替换尾帧<input data-action="update-asset-frame" data-frame="tailThumbnail" data-id="${asset.id}" type="file" accept="image/*" hidden /></label></div>
        <div class="asset-storage-note">头 / 中 / 尾帧图片已存浏览器 IndexedDB</div>
      </div>
    </article>`;
  }

  function renderStitch() {
    const sequence = state.shots.map((shot) => ({ shot, asset: assets.find((asset) => asset.shotId === shot.id && asset.status === "可用") })).filter((item) => item.asset);
    const duration = sequence.reduce((sum, item) => sum + Number(item.asset.duration || 0), 0);
    const missing = state.shots.filter((shot) => !sequence.some((item) => item.shot.id === shot.id));
    const target = Number(state.project.targetDuration) || 0;
    const gap = target - duration;
    dom.stitchDuration.textContent = formatDuration(duration);
    dom.stitchTarget.textContent = `目标 ${formatDuration(target)}`;
    dom.stitchGap.textContent = gap >= 0 ? `-${formatDuration(gap)}` : `+${formatDuration(Math.abs(gap))}`;
    dom.stitchGapHint.textContent = gap >= 0 ? "还缺片段" : "超过目标时长";
    dom.stitchShotProgress.textContent = `${sequence.length} / ${state.shots.length}`;
    dom.stitchProgressBar.style.width = `${state.shots.length ? Math.min(100, (sequence.length / state.shots.length) * 100) : 0}%`;
    dom.sequenceTag.textContent = `${sequence.length} 个可拼`;
    dom.sequenceList.innerHTML = state.shots.length ? state.shots.map((shot, index) => {
      const item = sequence.find((entry) => entry.shot.id === shot.id);
      return `<div class="sequence-item ${item ? "" : "is-missing"}"><span class="sequence-index">${String(index + 1).padStart(2, "0")}</span><div><strong>${escapeHtml(shot.type)} · ${escapeHtml(shot.scene)}</strong><small>${item ? escapeHtml(item.asset.name) : "缺失可用片段"}</small></div><span class="sequence-duration">${item ? formatDuration(item.asset.duration) : `${shot.seconds}s`}</span></div>`;
    }).join("") : `<div class="empty-state">还没有分镜。</div>`;
    const warnings = buildWarnings(sequence, missing);
    dom.warningCount.textContent = warnings.length;
    dom.warningList.innerHTML = warnings.length ? warnings.map((warning) => `<div class="warning-item ${warning.ok ? "is-ok" : ""}"><i>${warning.ok ? "✓" : "!"}</i><span>${escapeHtml(warning.text)}</span></div>`).join("") : `<div class="warning-item is-ok"><i>✓</i><span>当前没有发现拼片风险。</span></div>`;
  }

  function buildWarnings(sequence, missing) {
    const warnings = [];
    if (missing.length) warnings.push({ text: `还有 ${missing.length} 个镜头没有绑定可用片段：${missing.map((shot) => `镜 ${shot.number}`).join("、")}`, ok: false });
    const nonCommercial = sequence.filter(({ asset }) => asset.commercial === "不可商用" || asset.commercial === "待确认");
    if (nonCommercial.length) warnings.push({ text: `${nonCommercial.length} 个片段的商用状态未确认或不可商用，请按官方规则复核。`, ok: false });
    const watermark = sequence.filter(({ asset }) => asset.watermark === "有水印" || asset.watermark === "未知");
    if (watermark.length) warnings.push({ text: `${watermark.length} 个片段含水印或水印未知，成片发布前需要处理。`, ok: false });
    const unqc = assets.filter((asset) => asset.shotId && asset.status === "已生成待质检");
    if (unqc.length) warnings.push({ text: `资产库还有 ${unqc.length} 个片段尚未完成逐镜质检。`, ok: false });
    for (let index = 1; index < sequence.length; index += 1) {
      const previous = sequence[index - 1];
      const current = sequence[index];
      const isCharacterPair = ["人物对白", "人物动作"].includes(previous.shot.type) && ["人物对白", "人物动作"].includes(current.shot.type);
      if (isCharacterPair && previous.asset.platformId && current.asset.platformId && previous.asset.platformId !== current.asset.platformId) {
        warnings.push({ text: `镜 ${previous.shot.number} → 镜 ${current.shot.number} 都是人物镜，但来源平台不同，人物一致性高风险。`, ok: false });
      }
    }
    if (!warnings.length) warnings.push({ text: "镜头顺序、平台连续性与资产状态暂未发现明显风险。", ok: true });
    return warnings;
  }

  function refreshPlatformOptions() {
    const current = dom.shotPlatformInput.value;
    dom.shotPlatformInput.innerHTML = state.platforms.map((platform) => `<option value="${platform.id}">${escapeHtml(platform.name)}</option>`).join("");
    if (state.platforms.some((platform) => platform.id === current)) dom.shotPlatformInput.value = current;
  }

  function refreshAssetPlatformFilter() {
    const current = dom.assetPlatformFilter.value;
    dom.assetPlatformFilter.innerHTML = `<option value="all">全部平台</option>${state.platforms.map((platform) => `<option value="${platform.id}">${escapeHtml(platform.name)}</option>`).join("")}`;
    if (state.platforms.some((platform) => platform.id === current)) dom.assetPlatformFilter.value = current;
  }

  function openPlatformDialog(id = "") {
    const platform = id ? getPlatform(id) : null;
    dom.platformDialogTitle.textContent = platform ? "编辑平台" : "添加平台";
    dom.platformIdInput.value = platform?.id || "";
    dom.platformNameInput.value = platform?.name || "";
    dom.platformCreditsInput.value = platform?.freeCredits ?? 0;
    dom.platformCostInput.value = platform?.costPerShot ?? 10;
    dom.platformSecondsInput.value = platform?.secondsPerShot ?? 8;
    dom.platformExpiryInput.value = toLocalInputValue(platform?.expiresAt || tomorrowAt(23, 59));
    dom.platformWatermarkInput.value = platform?.watermark || "无水印";
    dom.platformCommercialInput.value = platform?.commercial || "待确认";
    dom.platformNoteInput.value = platform?.note || "示例，以平台页面为准";
    dom.platformDialog.showModal();
  }

  function savePlatformFromForm(event) {
    event.preventDefault();
    const id = dom.platformIdInput.value || `platform-${Date.now()}`;
    const next = {
      id,
      name: dom.platformNameInput.value.trim() || "未命名平台",
      freeCredits: Number(dom.platformCreditsInput.value) || 0,
      costPerShot: Number(dom.platformCostInput.value) || 1,
      secondsPerShot: Number(dom.platformSecondsInput.value) || 1,
      expiresAt: new Date(dom.platformExpiryInput.value).toISOString(),
      watermark: dom.platformWatermarkInput.value,
      commercial: dom.platformCommercialInput.value,
      note: dom.platformNoteInput.value.trim()
    };
    const index = state.platforms.findIndex((platform) => platform.id === id);
    if (index >= 0) state.platforms[index] = next;
    else state.platforms.push(next);
    persistState("平台台账已保存");
    dom.platformDialog.close();
    renderAll();
    toast("平台台账已更新", "success");
  }

  function deletePlatform(id) {
    const platform = getPlatform(id);
    if (!platform || !window.confirm(`确定删除平台“${platform.name}”？关联镜头不会删除。`)) return;
    state.platforms = state.platforms.filter((item) => item.id !== id);
    persistState("平台已删除");
    renderAll();
  }

  function updateProjectFromForm() {
    state.project = {
      ...state.project,
      name: dom.projectNameInput.value.trim() || SAMPLE_PROJECT_NAME,
      targetDuration: Number(dom.targetDurationInput.value) || 1,
      stylePrefix: dom.stylePrefixInput.value.trim(),
      negative: dom.negativeInput.value.trim()
    };
    persistState();
    renderDashboard();
  }

  /**
   * 新增一个独立角色卡，角色数量不设上限；新增后可立即补文字设定和参考图。
   */
  function addRole() {
    state.project.roles.push(normalizeRole({
      id: `role-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name: `角色 ${state.project.roles.length + 1}`
    }, state.project.roles.length));
    persistState("新角色已添加");
    renderProjectSettings();
    toast("已新增角色卡", "success");
  }

  /**
   * 保存单个角色字段，避免编辑一个角色时覆盖其他角色的设定。
   */
  function updateRoleField(roleId, field, value) {
    const role = state.project.roles.find((item) => item.id === roleId);
    if (!role || !["name", "description", "negative"].includes(field)) return;
    role[field] = value.trim();
    if (field === "name" && !role.name) role.name = "未命名角色";
    persistState("角色卡已保存");
    renderProjectSettings();
  }

  /**
   * 删除角色卡及其本地参考图；不会删除已经绑定到镜头的视频资产。
   */
  function removeRole(roleId) {
    const role = state.project.roles.find((item) => item.id === roleId);
    if (!role || !window.confirm(`确定删除角色“${role.name}”？`)) return;
    state.project.roles = state.project.roles.filter((item) => item.id !== roleId);
    persistState("角色卡已删除");
    renderProjectSettings();
    toast("角色卡已删除", "success");
  }

  /**
   * 将角色参考图压缩为本地可持久化的 Data URL，避免原始大图直接撑爆 localStorage。
   * 图片只作为提示词参考资产保存在当前浏览器，不会上传到外部服务。
   */
  function updateRoleReference(roleKey, file) {
    const role = state.project.roles.find((item) => item.id === roleKey);
    if (!role || !file || !file.type.startsWith("image/")) {
      toast("请选择图片文件作为角色参考图。", "warning");
      return;
    }
    compressImageFile(file, 720).then((dataUrl) => {
      role.referenceImage = dataUrl;
      persistState("角色参考图已保存");
      renderProjectSettings();
      toast(`${role.name}参考图已保存`, "success");
    }).catch(() => toast("角色参考图读取失败，请换一张图片重试。", "warning"));
  }

  /**
   * 清除指定角色的本地参考图，不影响角色文字设定与已有镜头。
   */
  function clearRoleReference(roleKey) {
    const role = state.project.roles.find((item) => item.id === roleKey);
    if (!role) return;
    role.referenceImage = "";
    persistState("角色参考图已清除");
    renderProjectSettings();
    toast(`${role.name}参考图已清除`, "success");
  }

  /**
   * 将图片压缩成 Data URL，统一用于角色参考图和资产首尾帧替换。
   * 压缩后的图片仍只保存在浏览器本地，避免原图撑爆 localStorage 或 IndexedDB 记录。
   */
  function compressImageFile(file, maxSide = 1280) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("invalid-image"));
        image.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function openShotDialog(id = "") {
    const shot = id ? getShot(id) : null;
    const shotId = shot?.id || `shot-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    refreshPlatformOptions();
    dom.shotDialogTitle.textContent = shot ? `编辑镜头 ${shot.number}` : "添加镜头";
    dom.shotIdInput.value = shotId;
    dom.shotNumberInput.value = shot?.number || state.shots.length + 1;
    dom.shotTypeInput.value = shot?.type || "人物对白";
    dom.shotSecondsInput.value = shot?.seconds || 8;
    dom.shotPlatformInput.value = shot?.platformId || state.platforms[0]?.id || "";
    dom.shotSceneInput.value = shot?.scene || "";
    dom.shotActionInput.value = shot?.action || "";
    dom.shotDialogueInput.value = shot?.dialogue || "";
    shotFrameDrafts[shotId] = {
      head: frameReferences.find((item) => item.shotId === shotId && item.position === "head")?.dataUrl || "",
      tail: frameReferences.find((item) => item.shotId === shotId && item.position === "tail")?.dataUrl || ""
    };
    renderShotFramePreviews(shotId);
    dom.shotDialog.showModal();
  }

  /**
   * 将编辑弹窗中暂存的首尾帧参考图写入 IndexedDB，只有保存镜头时才提交草稿。
   */
  async function persistShotFrameDraft(shotId) {
    const draft = shotFrameDrafts[shotId] || { head: "", tail: "" };
    for (const position of ["head", "tail"]) {
      const id = `${shotId}-${position}`;
      if (draft[position]) {
        const frameReference = { id, shotId, position, dataUrl: draft[position], updatedAt: new Date().toISOString() };
        await putFrameReference(frameReference);
        const index = frameReferences.findIndex((item) => item.id === id);
        if (index >= 0) frameReferences[index] = frameReference;
        else frameReferences.push(frameReference);
      } else {
        const database = await openDatabase();
        await new Promise((resolve, reject) => {
          const request = database.transaction(FRAME_STORE_NAME, "readwrite").objectStore(FRAME_STORE_NAME).delete(id);
          request.onsuccess = resolve;
          request.onerror = () => reject(request.error);
        });
        database.close();
        frameReferences = frameReferences.filter((item) => item.id !== id);
      }
    }
    delete shotFrameDrafts[shotId];
  }

  /**
   * 在镜头编辑弹窗中主动上传头帧或尾帧参考图，供生成平台保持画面起止状态。
   */
  function updateShotFrameDraft(position, file) {
    const shotId = dom.shotIdInput.value;
    if (!shotId || !["head", "tail"].includes(position) || !file || !file.type.startsWith("image/")) {
      toast("请选择图片文件作为头帧或尾帧参考图。", "warning");
      return;
    }
    compressImageFile(file).then((dataUrl) => {
      shotFrameDrafts[shotId] = shotFrameDrafts[shotId] || { head: "", tail: "" };
      shotFrameDrafts[shotId][position] = dataUrl;
      renderShotFramePreviews(shotId);
      toast(`${position === "head" ? "头帧" : "尾帧"}参考图已暂存，保存镜头后写入本地`, "success");
    }).catch(() => toast("首尾帧图片读取失败，请换一张图片重试。", "warning"));
  }

  /**
   * 渲染镜头当前的首尾帧参考图，未上传时保留明确的占位提示。
   */
  function renderShotFramePreviews(shotId) {
    const draft = shotFrameDrafts[shotId] || { head: "", tail: "" };
    dom.shotHeadFramePreview.innerHTML = draft.head
      ? `<img src="${escapeHtml(draft.head)}" alt="头帧参考图" />`
      : "<span>未上传头帧</span>";
    dom.shotTailFramePreview.innerHTML = draft.tail
      ? `<img src="${escapeHtml(draft.tail)}" alt="尾帧参考图" />`
      : "<span>未上传尾帧</span>";
  }

  /**
   * 取消镜头编辑并丢弃尚未保存的首尾帧草稿。
   */
  function cancelShotDialog() {
    delete shotFrameDrafts[dom.shotIdInput.value];
    dom.shotDialog.close();
  }

  async function saveShotFromForm(event) {
    event.preventDefault();
    const id = dom.shotIdInput.value || `shot-${Date.now()}`;
    const next = {
      id,
      number: Number(dom.shotNumberInput.value) || state.shots.length + 1,
      type: dom.shotTypeInput.value,
      seconds: Number(dom.shotSecondsInput.value) || 1,
      platformId: dom.shotPlatformInput.value,
      scene: dom.shotSceneInput.value.trim(),
      action: dom.shotActionInput.value.trim(),
      dialogue: dom.shotDialogueInput.value.trim(),
      status: getShot(id)?.status || "待生成",
      qc: getShot(id)?.qc || {}
    };
    const index = state.shots.findIndex((shot) => shot.id === id);
    if (index >= 0) state.shots[index] = next;
    else state.shots.push(next);
    state.shots.sort((a, b) => a.number - b.number);
    state.shots.forEach((shot, shotIndex) => { shot.number = shotIndex + 1; });
    await persistShotFrameDraft(id);
    persistState("分镜已保存");
    dom.shotDialog.close();
    renderAll();
    toast("分镜已保存", "success");
  }

  function handleShotAction(action, id) {
    const index = state.shots.findIndex((shot) => shot.id === id);
    if (index < 0) return;
    if (action === "edit-shot") return openShotDialog(id);
    if (action === "qc-shot") return openQcForShot(state.shots[index]);
    if (action === "prompt-shot") return copyText(buildPrompt(state.shots[index])).then(() => toast(`镜 ${state.shots[index].number} 提示词已复制`, "success"));
    if (action === "delete-shot") {
      if (!window.confirm(`确定删除镜 ${state.shots[index].number}？`)) return;
      deleteFrameReferencesForShot(id);
      state.shots.splice(index, 1);
    }
    if (action === "move-up" && index > 0) [state.shots[index - 1], state.shots[index]] = [state.shots[index], state.shots[index - 1]];
    if (action === "move-down" && index < state.shots.length - 1) [state.shots[index + 1], state.shots[index]] = [state.shots[index], state.shots[index + 1]];
    state.shots.forEach((shot, shotIndex) => { shot.number = shotIndex + 1; });
    persistState("分镜顺序已更新");
    renderAll();
  }

  function buildPrompt(shot) {
    const platform = getPlatform(shot.platformId);
    const dialogue = shot.dialogue ? `台词使用原生音频自然说出，保持${shot.dialogue}，不要字幕。` : "无台词，以环境声与动作声完成叙事，不添加字幕。";
    const roleLines = state.project.roles.length
      ? state.project.roles.map((role, index) => `角色 ${index + 1} 角色卡：${role.name}。外观 / 身份 / 固定道具：${role.description} 角色负面约束：${role.negative}`)
      : ["当前镜头没有角色卡，请不要擅自添加人物。"];
    const frameHint = `首尾帧参考图：${hasFrameReference(shot.id, "head") ? "已上传头帧" : "未上传头帧"}；${hasFrameReference(shot.id, "tail") ? "已上传尾帧" : "未上传尾帧"}。若平台支持图生视频，请手动挂载对应本地图片。`;
    return [
      state.project.stylePrefix,
      ...roleLines,
      `镜头 ${shot.number}｜${shot.type}｜目标 ${shot.seconds} 秒。`,
      `场景：${shot.scene}。动作：${shot.action}。`,
      dialogue,
      frameHint,
      `统一负面约束：${state.project.negative}`,
      `调度备注：本镜分配给 ${platform?.name || "待分配"}，生成后下载原始视频文件并回到 quotacut 入库质检。`
    ].join("\n");
  }

  function copyAllPrompts() {
    const text = state.shots.map((shot) => `### 镜 ${String(shot.number).padStart(2, "0")} · ${shot.type}\n${buildPrompt(shot)}`).join("\n\n");
    copyText(text).then(() => toast("全部提示词已复制", "success"));
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((file) => file.type.startsWith("video/"));
    if (!files.length) return toast("请选择视频文件（MP4 / WebM / MOV）", "warning");
    for (const file of files) await ingestVideo(file);
    await readAssets();
    renderAll();
    toast(`已入库 ${files.length} 个视频资产`, "success");
  }

  function ingestVideo(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.preload = "metadata";
      video.src = url;
      video.onloadedmetadata = () => {
        video.currentTime = Math.min(0.2, Math.max(0, video.duration / 10));
      };
      video.onseeked = async () => {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 720;
        canvas.height = video.videoHeight || 1280;
        const context = canvas.getContext("2d");
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const asset = {
          id: `asset-${Date.now()}-${Math.random().toString(16).slice(2)}`,
          name: file.name,
          blob: file,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          thumbnail: canvas.toDataURL("image/jpeg", .76),
          midThumbnail: "",
          tailThumbnail: "",
          shotId: "",
          platformId: "",
          credits: 0,
          watermark: "未知",
          commercial: "待确认",
          status: "已生成待质检",
          createdAt: new Date().toISOString()
        };
        video.onseeked = async () => {
          const midCanvas = document.createElement("canvas");
          midCanvas.width = video.videoWidth || 720;
          midCanvas.height = video.videoHeight || 1280;
          midCanvas.getContext("2d").drawImage(video, 0, 0, midCanvas.width, midCanvas.height);
          asset.midThumbnail = midCanvas.toDataURL("image/jpeg", .76);
          video.onseeked = async () => {
          const tailCanvas = document.createElement("canvas");
          tailCanvas.width = video.videoWidth || 720;
          tailCanvas.height = video.videoHeight || 1280;
          const tailContext = tailCanvas.getContext("2d");
          tailContext.drawImage(video, 0, 0, tailCanvas.width, tailCanvas.height);
          asset.tailThumbnail = tailCanvas.toDataURL("image/jpeg", .76);
          try {
            await putAsset(asset);
          } catch (error) {
            toast("视频入库失败，可能是浏览器存储空间不足。", "warning");
          }
          URL.revokeObjectURL(url);
          resolve();
          };
          video.currentTime = Math.max(0, video.duration - 0.08);
        };
        video.currentTime = Math.max(0, video.duration / 2);
      };
      video.onerror = () => {
        URL.revokeObjectURL(url);
        toast(`无法读取视频：${file.name}`, "warning");
        resolve();
      };
    });
  }

  async function removeAsset(id) {
    if (!window.confirm("确定删除这条视频资产？删除后无法恢复。")) return;
    await deleteAsset(id);
    await readAssets();
    renderAll();
    toast("视频资产已删除", "success");
  }

  async function bindAsset(assetId, shotId) {
    const asset = assets.find((item) => item.id === assetId);
    if (!asset) return;
    asset.shotId = shotId;
    if (shotId) {
      const shot = getShot(shotId);
      if (shot) {
        shot.status = asset.status === "可用" ? "可用" : "已生成待质检";
        if (!asset.platformId) asset.platformId = shot.platformId;
      }
    }
    await putAsset(asset);
    persistState("资产绑定已保存");
    renderAll();
  }

  async function updateAssetField(id, field, value) {
    const asset = assets.find((item) => item.id === id);
    if (!asset) return;
    asset[field] = value;
    await putAsset(asset);
    renderAll();
  }

  /**
   * 替换资产的头帧或尾帧参考图，并与视频 Blob 一起写回同一条 IndexedDB 资产记录。
   */
  async function updateAssetFrame(id, frameField, file) {
    if (!["thumbnail", "midThumbnail", "tailThumbnail"].includes(frameField) || !file || !file.type.startsWith("image/")) {
      toast("请选择图片文件作为首帧或尾帧。", "warning");
      return;
    }
    const asset = assets.find((item) => item.id === id);
    if (!asset) return;
    try {
      asset[frameField] = await compressImageFile(file);
      await putAsset(asset);
      await readAssets();
      renderAll();
      toast(`${frameField === "thumbnail" ? "头帧" : frameField === "midThumbnail" ? "中帧" : "尾帧"}图片已保存到本地`, "success");
    } catch (error) {
      toast("首尾帧图片读取失败，请换一张图片重试。", "warning");
    }
  }

  async function updateAssetStatus(id, status) {
    const asset = assets.find((item) => item.id === id);
    if (!asset) return;
    const shot = getShot(asset.shotId);
    if (status === "可用" && shot && !isQcComplete(shot)) {
      toast(`镜 ${shot.number} 尚未完成固定质检，不能标记为可用。`, "warning");
      renderAssets();
      return;
    }
    asset.status = status;
    if (shot) shot.status = status;
    await putAsset(asset);
    persistState("质检状态已更新");
    renderAll();
  }

  function isQcComplete(shot) {
    return ["identity", "split", "prop", "food", "accent"].every((key) => Boolean(shot.qc?.[key]));
  }

  function openQcForShot(shot) {
    const checks = [
      ["identity", "首 / 中 / 尾帧人物一致"],
      ["split", "无分屏、无重复人物"],
      ["prop", "道具衔接连续可见"],
      ["food", "食物与招牌没有画错"],
      ["accent", "对白口音正确"]
    ];
    const box = document.createElement("div");
    box.className = "qc-popover";
    box.innerHTML = `<div class="qc-popover-title">镜 ${shot.number} 质检</div>${checks.map(([key, label]) => `<label><input type="checkbox" data-qc-key="${key}" ${shot.qc?.[key] ? "checked" : ""} />${label}</label>`).join("")}<button class="button button-accent" type="button">保存质检</button>`;
    const card = dom.shotList.querySelector(`[data-action="edit-shot"][data-id="${shot.id}"]`)?.closest(".shot-card");
    if (!card) return;
    card.style.position = "relative";
    card.appendChild(box);
    box.querySelector("button").addEventListener("click", () => {
      box.querySelectorAll("[data-qc-key]").forEach((input) => { shot.qc[input.dataset.qcKey] = input.checked; });
      const complete = isQcComplete(shot);
      shot.status = complete ? "可用" : "已生成待质检";
      const asset = assets.find((item) => item.shotId === shot.id);
      if (asset) {
        asset.status = shot.status;
        putAsset(asset);
      }
      persistState("质检表已保存");
      box.remove();
      renderAll();
      toast(complete ? `镜 ${shot.number} 已通过质检` : `镜 ${shot.number} 质检进度已保存`, complete ? "success" : "warning");
    });
  }

  function buildQcPopoverStyle() {
    if (document.getElementById("qcPopoverStyle")) return;
    const style = document.createElement("style");
    style.id = "qcPopoverStyle";
    style.textContent = ".qc-popover{position:absolute;z-index:4;right:12px;top:68px;width:260px;padding:13px;border:1px solid #5b473d;border-radius:9px;background:#211c19;box-shadow:0 16px 34px rgba(0,0,0,.35)}.qc-popover-title{margin-bottom:9px;color:#f06a3a;font-size:12px;font-weight:800}.qc-popover label{display:flex;gap:7px;align-items:flex-start;padding:6px 0;color:#d0c3b8;font-size:11px}.qc-popover input{width:auto;min-height:auto;margin-top:2px;accent-color:#f06a3a}.qc-popover button{width:100%;margin-top:8px}";
    document.head.appendChild(style);
  }

  function playSequence() {
    const sequence = state.shots.map((shot) => assets.find((asset) => asset.shotId === shot.id && asset.status === "可用" && asset.blob)).filter(Boolean);
    if (!sequence.length) return toast("还没有可预览的本地片段（案例资产为元数据记录，需重新导入视频文件）。", "warning");
    if (sequencePlaying) {
      sequencePlaying = false;
      dom.previewVideo.pause();
      dom.playSequenceButton.textContent = "▶ 连续预览";
      return;
    }
    sequenceUrls.forEach((url) => URL.revokeObjectURL(url));
    sequenceUrls = sequence.map((asset) => URL.createObjectURL(asset.blob));
    sequenceIndex = 0;
    sequencePlaying = true;
    dom.previewEmpty.hidden = true;
    dom.playSequenceButton.textContent = "Ⅱ 停止预览";
    dom.previewVideo.src = sequenceUrls[sequenceIndex];
    dom.previewVideo.play().catch(() => {});
    dom.previewVideo.onended = () => {
      sequenceIndex += 1;
      if (sequenceIndex >= sequenceUrls.length) {
        sequencePlaying = false;
        dom.playSequenceButton.textContent = "▶ 连续预览";
        return;
      }
      dom.previewVideo.src = sequenceUrls[sequenceIndex];
      dom.previewVideo.play().catch(() => {});
    };
  }

  function buildMarkdown() {
    const roleLines = state.project.roles.flatMap((role, index) => [
      `- 角色 ${index + 1}：${role.name}｜${role.description}`,
      `- 角色 ${index + 1} 负面：${role.negative}`,
      `- 角色 ${index + 1} 参考图：${role.referenceImage ? "已保存在浏览器 localStorage" : "未上传"}`
    ]);
    const lines = [`# ${state.project.name}`, "", `> 目标总时长：${formatDuration(state.project.targetDuration)}`, "", "## 制作原则", "- 先分镜，再分配额度；生成由用户在各视频平台手动完成。", "- 人物对白 / 动作镜优先锁定主力平台，其他平台补风景、美食、空镜与转场。", "- 相邻人物特写跨平台时，必须人工复核一致性。", "", "## 项目设定", `- 画风前缀：${state.project.stylePrefix}`, ...roleLines, `- 统一负面：${state.project.negative}`, "", "## 分镜与提示词"];
    state.shots.forEach((shot) => {
      const platform = getPlatform(shot.platformId);
      const asset = assets.find((item) => item.shotId === shot.id);
      lines.push("", `### 镜 ${String(shot.number).padStart(2, "0")} · ${shot.type}`, `- 场景：${shot.scene}`, `- 动作：${shot.action}`, `- 台词：${shot.dialogue || "无台词"}`, `- 目标秒数：${shot.seconds}`, `- 分配平台：${platform?.name || "待分配"}`, `- 状态：${shot.status}`, `- 资产：${asset?.name || "未入库"}`, "", "```text", buildPrompt(shot), "```", "", "| 质检项 | 结果 |", "| --- | --- |", `| 首中尾帧人物一致 | ${shot.qc?.identity ? "通过" : "待检"} |`, `| 无分屏无重复人物 | ${shot.qc?.split ? "通过" : "待检"} |`, `| 道具衔接 | ${shot.qc?.prop ? "通过" : "待检"} |`, `| 食物招牌无画错 | ${shot.qc?.food ? "通过" : "待检"} |`, `| 对白口音正确 | ${shot.qc?.accent ? "通过" : "待检"} |`);
    });
    lines.push("", "## 额度账本", "", "| 平台 | 免费积分 | 每镜消耗 | 每镜秒数 | 可拍镜数 | 可拍秒数 | 过期 | 水印 | 商用 |", "| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |");
    state.platforms.forEach((platform) => lines.push(`| ${platform.name} | ${platform.freeCredits} | ${platform.costPerShot} | ${platform.secondsPerShot} | ${platformShots(platform)} | ${platformSeconds(platform)} | ${formatDate(platform.expiresAt)} | ${platform.watermark} | ${platform.commercial} |`));
    lines.push("", "## 合规声明", "额度、输出水印、商用权限与平台规则以各平台官方页面为准；本工具不自动登录、不自动领取、不自动生成，也不上传视频。");
    return lines.join("\n");
  }

  function buildBashScript() {
    const usable = state.shots.map((shot) => assets.find((asset) => asset.shotId === shot.id && asset.status === "可用")).filter(Boolean);
    const files = usable.map((asset) => asset.name);
    const inputs = files.map((file, index) => `ffmpeg -y -i "${file}" -vf "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30" -ar 48000 -c:v libx264 -preset medium -crf 20 -c:a aac -ac 2 -ar 48000 "normalized-${String(index + 1).padStart(2, "0")}.mp4"`).join("\n");
    const list = files.map((_, index) => `file 'normalized-${String(index + 1).padStart(2, "0")}.mp4'`).join("\n");
    return `#!/usr/bin/env bash\nset -euo pipefail\n# 把原始视频文件放在本脚本同一目录运行；文件名来自 quotacut 资产库。\n${inputs || "# 暂无可用片段，请先完成绑定与质检。"}\nprintf "%s\\n" "${list || "file 'normalized-01.mp4'"}" > concat.txt\nffmpeg -y -f concat -safe 0 -i concat.txt -c copy quotacut-final.mp4\nprintf "完成：quotacut-final.mp4\\n"`;
  }

  function buildPowerShellScript() {
    const usable = state.shots.map((shot) => assets.find((asset) => asset.shotId === shot.id && asset.status === "可用")).filter(Boolean);
    const lines = ["# 把原始视频文件放在本脚本同一目录运行；文件名来自 quotacut 资产库。", "$ErrorActionPreference = 'Stop'"];
    usable.forEach((asset, index) => {
      const normalized = `normalized-${String(index + 1).padStart(2, "0")}.mp4`;
      lines.push(`ffmpeg -y -i "${asset.name}" -vf "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30" -ar 48000 -c:v libx264 -preset medium -crf 20 -c:a aac -ac 2 -ar 48000 "${normalized}"`);
    });
    lines.push(`@("${usable.map((_, index) => `file 'normalized-${String(index + 1).padStart(2, "0")}.mp4'`).join("', '")}") | Set-Content -Encoding utf8 concat.txt`, "ffmpeg -y -f concat -safe 0 -i concat.txt -c copy quotacut-final.mp4", "Write-Host '完成：quotacut-final.mp4'");
    return lines.join("\n");
  }

  function exportJson() {
    downloadFile("quotacut-project.json", JSON.stringify({ ...state, exportedAt: new Date().toISOString(), assets: assets.map(({ blob, thumbnail, midThumbnail, tailThumbnail, ...asset }) => asset) }, null, 2), "application/json");
  }

  function importJson(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        if (!imported.project || !Array.isArray(imported.shots) || !Array.isArray(imported.platforms)) throw new Error("invalid");
        state = { ...createDefaultState(), ...imported, project: normalizeProject(imported.project) };
        mergeMetadataAssets(imported.assets);
        persistState("项目 JSON 已导入");
        renderAll();
        toast("项目 JSON 已导入；视频文件需重新选择并入库。", "success");
      } catch (error) {
        toast("JSON 格式不正确，未导入。", "warning");
      }
      event.target.value = "";
    };
    reader.readAsText(file);
  }

  async function loadSampleProject() {
    if (!window.confirm("载入《一城一味》真实案例会覆盖当前的项目设定、平台台账与分镜，但不会删除本机视频资产。继续吗？")) return;
    state = createDefaultState();
    mergeMetadataAssets(state.assets);
    persistState("真实案例已载入");
    renderAll();
    showView("storyboard");
    toast(`已载入：${state.shots.length} 个镜头、${(state.assets || []).length} 条资产记录`, "success");
  }

  async function clearAllData() {
    if (!window.confirm("清空后会删除本地项目、平台台账、分镜和视频资产。确定继续？")) return;
    if (!window.confirm("这是最后一次确认：真的清空 quotacut 本地工作区？")) return;
    localStorage.removeItem(STORAGE_KEY);
    await clearAssets();
    await clearFrameReferences();
    assets = [];
    state = createDefaultState();
    renderAll();
    toast("本地数据已清空，已恢复空白示例骨架。", "success");
  }

  function downloadFile(filename, content, type) {
    const blob = new Blob([content], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    toast(`${filename} 已下载`, "success");
  }

  function copyText(text) {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
    return Promise.resolve();
  }

  function toast(message, type = "") {
    const element = document.createElement("div");
    element.className = `toast ${type ? `is-${type}` : ""}`;
    element.textContent = message;
    dom.toastStack.appendChild(element);
    window.setTimeout(() => element.remove(), 3200);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[character]));
  }

  function toLocalInputValue(iso) {
    const date = new Date(iso);
    const offset = date.getTimezoneOffset();
    return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16);
  }

  buildQcPopoverStyle();
  init();
})();
