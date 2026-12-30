// mods/mod-sync/client.mjs
// 模组同步的渲染端：未启用 JES 时的首页整页「模组同步」、设置区块（显示在模组窗口该模组的设置行/详情里）、
// 命令面板命令，以及装了并启用 Just-Enough-Setting 1.10+ 时注册给 JES 的一栏「模组同步」（此时不显示独立首页）。
//
// 做的事：
//   - 导出：读 userData/mods 下用户安装的模组（main 的 sync.installed）+ 宿主 listMods 的启用状态，
//     生成 `folia-mod-list` JSON（只含 id / version / enabled）并下载或复制到剪贴板；
//   - 导入：读 JSON、校验格式，按 id 去官方模组目录（main 的 sync.catalog）解析当前版本，
//     逐项下载（sync.download，main 校验 SHA-256）→ 把本地 zip 交给宿主安装器
//     （window.electron.mods.installModFromZip）→ 列表里 enabled=true 的项再逐个调
//     window.electron.mods.setModEnabled（宿主会弹原生确认窗，取消即保持禁用）。
//
// 安装/启用/已装列表没有公开的 folium.* 契约，这里沿用已签名模组 mod-market 的同一条路径：
// window.electron.mods 的模组面板预加载桥。不写 userData/mods、不碰 mod-system.json、不绕过确认。

export const MOD_VERSION = '1.2.1';
export const MOD_LIST_FORMAT = 'folia-mod-list';
export const MOD_LIST_VERSION = 1;
export const MOD_LIST_MAX_BYTES = 256 * 1024;
export const MOD_LIST_MAX_ITEMS = 500;
export const MOD_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const MOD_SNAPSHOT_FORMAT = 'folia-mod-snapshot';
export const MOD_SNAPSHOT_VERSION = 1;
export const SYNC_MODES = Object.freeze(['webdav-mods', 'json', 'webdav-json']);
export const DEFAULT_SYNC_MODE = 'json';
export const WEBDAV_SECRET_KEY = 'webdavPassword';
export const WEBDAV_BINDING_SECRET_KEY = 'webdavPasswordBinding';
export const WEBDAV_BINDING_FORMAT = 'mod-sync-webdav-binding';
export const WEBDAV_BINDING_VERSION = 1;
export const WEBDAV_DIR_DEFAULT = 'mod-sync';
const WEBDAV_DIR_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
export const ICON_DATA_URL_MAX_CHARS = 8192;
export const ICON_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const JES_ADDON_SYMBOL = Symbol.for('jes.addons.v1');
/** 本模组自己的 id：同步列表里如果包含它自己且要更新，放到整批最后。 */
const SELF_MOD_ID = 'mod-sync';

// ---------------------------------------------------------------- 文案

const TEXT = Object.freeze({
  'zh-CN': {
    'title': '模组同步',
    'subtitle': '三种同步方式：WebDAV 同步所有模组、JSON 文件 + 官方模组市场、从 WebDAV 读取 JSON + 官方模组市场。',
    'export.title': '导出模组列表',
    'export.summary': '将导出 {count} 个用户安装的模组（不含内置与仓库开发版模组）。',
    'export.empty': '没有可导出的用户安装模组。',
    'export.button': '导出 JSON 文件',
    'export.copy': '复制 JSON',
    'export.copied': '已复制到剪贴板',
    'export.copyFailed': '复制失败，请改用「导出 JSON 文件」',
    'export.done': '已导出 {count} 个模组',
    'export.failed': '导出失败：{error}',
    'export.fileName': 'folia-mod-list-{stamp}.json',
    'import.title': '导入模组列表',
    'import.hint': '选择之前导出的 folia-mod-list JSON 文件。导入只会按模组 id 从官方模组市场解析并下载，不会使用文件里的任何地址或哈希；不会卸载本机已有的模组，开启「同步后按来源启用/停用模组」时，列表里未启用的模组在本机也保持未启用。',
    'import.choose': '选择 JSON 文件…',
    'import.meta': '来自 {exportedAt} · 共 {count} 个模组',
    'import.metaUnknown': '未知导出时间',
    'import.reading': '正在读取官方模组目录…',
    'import.running': '正在同步…',
    'import.catalogError': '读取官方模组目录失败：{error}',
    'import.installedError': '读取已安装模组列表失败：{error}',
    'import.hostStateError': '读取模组启用状态失败：{error}',
    'import.retry': '重试',
    'import.catalogStale': '当前使用的是缓存里的官方目录，可能不是最新。',
    'import.colMod': '模组',
    'import.colList': '列表版本',
    'import.colTarget': '官方版本',
    'import.colAction': '操作',
    'import.colStatus': '状态',
    'import.action.install': '安装',
    'import.action.update': '更新',
    'import.action.uptodate': '已是最新',
    'import.action.notFound': '官方目录无此模组（跳过）',
    'import.action.newer': '本机版本较新（跳过）',
    'import.versionNote': '列表里是 v{list}，官方当前是 v{target}',
    'import.confirmHint': '安装/更新后按列表里的启用状态处理：启用的模组逐个请求启用（宿主会为每个模组弹一次原生确认窗，可以取消）；未启用的模组在本机也保持未启用。',
    'import.confirmHintOff': '已关闭「同步后按来源启用/停用模组」：只下载安装，不主动启用或停用模组（新装或更新后的模组仍由宿主按自身规则落到未启用）。',
    'import.start': '开始同步（{count} 项）',
    'import.nothing': '没有需要同步的模组',
    'import.finished': '同步完成：安装 {installed} · 更新 {updated} · 启用 {enabled} · 已是最新 {uptodate} · 跳过 {skipped} · 失败 {failed}',
    'import.finishedToast': '模组同步完成：安装 {installed}，更新 {updated}，失败 {failed}',
    'import.noBridge': '没有检测到宿主的模组面板接口（旧版 Folia？），无法安装或启用模组。',
    'mode.title': '同步方式',
    'mode.hint': '选择同步方式；选择会记住，下次打开仍用这一种。',
    'mode.webdavMods': '一 · 使用 WebDAV 同步所有模组',
    'mode.json': '二 · 从 JSON 文件导入并从官方市场下载',
    'mode.webdavJson': '三 · 从 WebDAV 下载 JSON 并从官方市场下载',
    'nav.sync': '模组同步',
    'nav.settings': '设置',
    'sync.tab.sync': '同步模组',
    'sync.tab.upload': '上传模组',
    'sync.empty': '没同步模组',
    'sync.refresh': '刷新',
    'sidebar.version': 'Version {version}',
    'sidebar.by': 'By {author}',
    'toggle.on': '已开启',
    'toggle.off': '已关闭',
    'webdav.configTitle': 'WebDAV 配置',
    'webdav.configHint': '地址只支持 HTTPS（本机回环地址允许 HTTP）。密码保存在系统加密的密钥存储里，并与当前确认的地址和账号绑定，不会写入配置、JSON 或日志。',
    'webdav.url': 'WebDAV 地址',
    'webdav.user': '用户名（可留空）',
    'webdav.password': '密码或应用密码',
    'webdav.dir': '远程目录',
    'webdav.dirHint': '相对上面地址的目录，默认 mod-sync；按电脑名称建子文件夹，每个电脑文件夹里保存 mod-sync-manifest.json 和 mods/<id>-<version>.zip，根目录保存 folia-mod-list.json。',
    'webdav.passwordSaved': '已保存（留空保持不变）',
    'webdav.passwordUnset': '未设置',
    'webdav.passwordSet': '已设置',
    'webdav.passwordNeedsBinding': '已保存，但尚未绑定到当前地址和账号；请重新输入密码，或点击下方确认使用',
    'webdav.passwordBindingMismatch': '已保存的密码属于其他地址或账号；请重新输入密码，或点击下方确认改绑到当前地址和账号',
    'webdav.passwordUnreadable': '已保存的密码暂时无法读取（系统密钥存储不可用或正在锁定）；请稍后重试',
    'webdav.confirmPassword': '确认对当前地址和账号使用已保存密码',
    'webdav.passwordBound': '已确认：保存的密码绑定到当前地址和账号',
    'webdav.confirmFailed': '确认 WebDAV 密码绑定失败：{error}',
    'webdav.save': '保存 WebDAV 配置',
    'webdav.saved': 'WebDAV 配置已保存',
    'webdav.saveFailed': '保存 WebDAV 配置失败：{error}',
    'webdav.clearPassword': '清除已保存密码',
    'webdav.passwordCleared': '已清除保存的 WebDAV 密码',
    'webdav.secretsUnavailable': '当前 Folia 不支持加密密钥存储，无法保存 WebDAV 密码',
    'wdMods.title': '使用 WebDAV 同步所有模组',
    'wdMods.hint': '上传：在 WebDAV 新建以本机电脑名称命名的文件夹，把勾选的模组目录打包成 zip 并连同清单上传；下载：先选择一台电脑，再读取它的清单，把缺失或旧版模组下载后交给宿主安装器（启用逐个弹原生确认）。不会删除本机已有模组。',
    'wdMods.uploadSummary': '已选择 {selected} / {total} 个用户安装的模组（包含 mod-sync 自身）。',
    'wdMods.uploadEmpty': '没有可上传的用户安装模组。',
    'wdMods.uploadButton': '上传选中的模组（{count} 个）',
    'wdMods.uploadSelectAll': '全选',
    'wdMods.uploadFolder': '上传位置：WebDAV / {computer}/',
    'wdMods.computerPending': '本机电脑文件夹',
    'wdMods.uploading': '正在上传 {index}/{total}：{id}…',
    'wdMods.uploadDone': '已上传 {count} 个模组及清单到 WebDAV（{computer}/）',
    'wdMods.uploadFailed': '上传到 WebDAV 失败：{error}',
    'wdMods.uploadFailedId': '上传到 WebDAV 失败（{id}）：{error}',
    'wdMods.uploadFailedIdSkipped': '上传到 WebDAV 失败（{id}）：{error}；已跳过 {skipped} 个：{ids}',
    'wdMods.uploadDoneSkipped': '已上传 {count} 个模组及清单到 WebDAV（{computer}/）；跳过 {skipped} 个：{ids}',
    'wdMods.uploadAllSkipped': '没有上传任何模组（清单未更新）；跳过 {skipped} 个：{ids}',
    'wdMods.fetchButton': '读取电脑列表',
    'wdMods.listingComputers': '正在读取 WebDAV 电脑列表…',
    'wdMods.computersFound': 'WebDAV 上找到 {count} 台电脑',
    'wdMods.computersTitle': '选择要同步的电脑：',
    'wdMods.localMark': '（本机）',
    'wdMods.noComputers': '这台 WebDAV 上还没有电脑上传过模组。',
    'wdMods.chooseComputer': '请选择要同步的电脑。',
    'wdMods.fetchingManifest': '正在读取 {computer} 的模组清单…',
    'wdMods.fetchFailed': '读取 WebDAV 模组清单失败：{error}',
    'wdMods.fetched': '电脑 {computer}：{count} 个模组（导出于 {exportedAt}）',
    'wdMods.remoteMetaUnknown': '未知导出时间',
    'wdMods.startButton': '从 WebDAV 同步（{count} 项）',
    'wdMods.nothing': '没有需要同步的模组',
    'wdMods.finished': 'WebDAV 同步完成：安装 {installed} · 更新 {updated} · 启用 {enabled} · 已是最新 {uptodate} · 跳过 {skipped} · 失败 {failed}',
    'wdMods.finishedToast': 'WebDAV 同步完成：安装 {installed}，更新 {updated}，失败 {failed}',
    'wdMods.running': '正在从 WebDAV 同步…',
    'wdMods.colMod': '模组',
    'wdMods.colRemote': '远端版本',
    'wdMods.colLocal': '本机版本',
    'wdMods.colAction': '操作',
    'wdMods.colStatus': '状态',
    'wdJson.title': '从 WebDAV 下载 JSON',
    'wdJson.hint': '从 WebDAV 远程目录读取 folia-mod-list.json（按列表里的 id 从官方市场下载）；也可以把当前列表上传到 WebDAV。',
    'wdJson.uploadButton': '上传当前列表 JSON 到 WebDAV',
    'wdJson.uploadTitle': '上传列表 JSON 到 WebDAV',
    'wdJson.uploading': '正在上传列表到 WebDAV…',
    'wdJson.uploadDone': '已上传 {count} 个模组的列表到 WebDAV',
    'wdJson.uploadFailed': '上传列表失败：{error}',
    'wdJson.fetchButton': '从 WebDAV 下载 JSON',
    'wdJson.fetching': '正在从 WebDAV 读取列表…',
    'wdJson.fetchFailed': '读取 WebDAV 列表失败：{error}',
    'status.pending': '等待',
    'status.downloading': '下载中…',
    'status.installing': '安装中…',
    'status.enabling': '等待确认启用…',
    'status.disabling': '正在停用…',
    'status.doneEnabled': '已安装并启用',
    'status.doneDisabled': '已安装（保持禁用）',
    'status.doneUpdatedEnabled': '已更新并启用',
    'status.doneUpdatedDisabled': '已更新（保持禁用）',
    'status.doneDeclined': '已安装，未启用（取消确认）',
    'status.uptodateEnabled': '已是最新（已启用）',
    'status.uptodate': '已是最新',
    'status.uptodateDisabled': '已是最新（未启用）',
    'status.uptodateDisabledNow': '已是最新，已停用（与来源一致）',
    'status.uptodateDeclined': '已是最新，未启用（取消确认）',
    'status.notFound': '跳过（官方目录无此模组）',
    'status.notFoundEnabled': '跳过（官方目录无此模组）；已启用（与来源一致）',
    'status.notFoundDisabledNow': '跳过（官方目录无此模组）；已停用（与来源一致）',
    'status.notFoundDeclined': '跳过（官方目录无此模组），未启用（取消确认）',
    'status.newer': '跳过（本机版本较新）',
    'status.newerEnabled': '跳过（本机版本较新）；已启用（与来源一致）',
    'status.newerDisabledNow': '跳过（本机版本较新）；已停用（与来源一致）',
    'status.newerDeclined': '跳过（本机版本较新），未启用（取消确认）',
    'status.failed': '失败：{error}',
    'status.enableFailed': '已安装，启用失败：{error}',
    'status.disableFailed': '停用失败：{error}',
    'settings.autoEnable': '同步后按来源启用/停用模组',
    'settings.autoEnableHint': '开启时，来源启用的模组安装/更新后请求宿主启用（每个都会弹原生确认窗，可取消），来源未启用的模组在本机也保持未启用。关闭则只下载安装，不主动启用或停用模组（新装/更新后的模组仍由宿主按自身规则落到未启用）。',
    'common.enabled': '已启用',
    'common.disabled': '未启用',
    'common.unknown': '未知',
    'command.open': '打开模组同步',
    'command.openDesc': '打开模组同步页：选择 WebDAV 同步所有模组、JSON 文件按官方市场下载，或从 WebDAV 读取 JSON 后按官方市场下载。',
    'command.export': '导出模组列表 JSON',
    'command.exportDesc': '把当前用户安装的模组列表导出成 JSON 文件。',
    'error.modlist-invalid': '不是有效的模组列表文件',
    'error.modlist-too-large': '文件太大（超过 256 KB）',
    'error.modlist-not-json': '文件内容不是 JSON',
    'error.modlist-bad-format': '不是模组同步导出的 JSON（format 不对）',
    'error.modlist-newer-version': '这个列表来自更新版本的模组同步，请先升级本模组',
    'error.modlist-too-many': '列表里的模组太多了（最多 500 个）',
    'error.modlist-bad-entry': '列表里有格式不对的模组条目',
    'error.no-bridge': '宿主没有提供模组面板接口',
    'error.catalog-http': '官方目录请求失败（HTTP {value}）',
    'error.catalog-redirect-blocked': '读取官方目录时发生跳转，已拒绝（不跟随到官方站以外）',
    'error.catalog-timeout': '读取官方目录超时',
    'error.catalog-offline': '读取官方目录失败（网络不可用）',
    'error.catalog-not-json': '官方目录不是 JSON',
    'error.catalog-unexpected-format': '官方目录格式不对',
    'error.catalog-too-large': '官方目录太大',
    'error.download-bad-id': '模组 id 不合法',
    'error.download-bad-url': '官方目录里的下载地址不合法（不是本站 /downloads/）',
    'error.download-no-checksum': '官方目录缺少 SHA-256 校验值',
    'error.download-http': '下载失败（HTTP {value}）',
    'error.download-redirect-blocked': '下载地址发生跳转，已拒绝（只接受官方站 /downloads/ 直接返回的包）',
    'error.download-too-large': '安装包超过 64 MB 上限',
    'error.download-empty': '下载到的安装包是空的',
    'error.download-checksum-mismatch': '安装包 SHA-256 校验不一致，已丢弃',
    'error.download-timeout': '下载超时',
    'error.download-failed': '下载失败：{value}',
    'error.download-bad-path': '清理缓存时路径不合法',
    'error.download-outside-cache': '拒绝清理缓存目录以外的文件',
    'error.mod-system-disabled': '模组系统没有开启',
    'error.install-not-zip': '不是 zip 安装包',
    'error.install-too-large': '安装包太大',
    'error.install-too-many-files': '安装包里的文件太多',
    'error.install-unsafe-path': '安装包里有不安全的路径',
    'error.install-empty-zip': '安装包是空的',
    'error.install-corrupt-zip': '安装包已损坏',
    'error.install-no-manifest': '安装包里没有 mod.json',
    'error.install-invalid-manifest': '安装包里的 mod.json 不合法',
    'error.install-main-missing': '安装包里缺少声明的 main 入口',
    'error.install-client-missing': '安装包里缺少声明的 client 入口',
    'error.install-community-off': '社区模组开关已关闭，不能安装这个模组',
    'error.mod-content-unverifiable': '模组目录无法计算内容摘要',
    'error.untrusted-sender': '请求来源不被宿主信任',
    'error.enable-declined': '已取消启用确认',
    'error.storage-paths-unavailable': '读不到模组缓存目录',
    'error.installed-unavailable': '读不到已安装模组列表',
    'error.host-mods-unavailable': '读不到本机模组的启用状态（模组面板接口不可用）',
    'error.webdav-url-invalid': 'WebDAV 地址不合法（需以 https:// 开头，不能带用户名/密码/查询参数）',
    'error.webdav-url-insecure': 'WebDAV 地址必须使用 HTTPS（仅本机回环地址允许 HTTP）',
    'error.webdav-dir-invalid': 'WebDAV 远程目录不合法（只允许字母、数字、点、下划线、连字符）',
    'error.webdav-computer-invalid': 'WebDAV 电脑文件夹名称不合法',
    'error.webdav-invalid-listing': 'WebDAV 返回的电脑列表无法解析',
    'error.webdav-auth-failed': 'WebDAV 认证失败（检查用户名或密码）',
    'error.webdav-http': 'WebDAV 请求失败（HTTP {value}）',
    'error.webdav-not-found': 'WebDAV 上找不到文件（可能还没上传过）',
    'error.webdav-redirect-blocked': 'WebDAV 请求发生跳转，已拒绝（不跟随跳转）',
    'error.webdav-timeout': 'WebDAV 请求超时',
    'error.webdav-failed': 'WebDAV 请求失败：{value}',
    'error.webdav-too-large': 'WebDAV 文件超过大小上限',
    'error.webdav-list-invalid': '上传的列表为空或超过 256 KB',
    'error.webdav-invalid-manifest': 'WebDAV 上的模组快照清单不合法',
    'error.webdav-bad-mod': 'WebDAV 模组条目不合法',
    'error.webdav-mod-not-installed': '本机找不到这个模组的目录',
    'error.webdav-checksum-mismatch': 'WebDAV 下载的模组包 SHA-256 校验不一致，已丢弃',
    'error.webdav-empty': 'WebDAV 下载到的模组包是空的',
    'error.webdav-zip-too-large': '这个模组目录太大，无法打包上传',
    'error.webdav-zip-too-many-files': '这个模组目录文件数太多，无法打包上传',
    'error.webdav-zip-read-failed': '读取模组目录失败（{value}）',
    'error.webdav-cache-failed': '写入模组缓存失败：{value}',
    'error.webdav-secrets-unavailable': '系统加密密钥存储不可用，无法读取 WebDAV 密码',
    'error.webdav-password-unreadable': '已保存的 WebDAV 密码暂时无法读取，请稍后重试或重新输入密码',
    'error.webdav-password-unbound': 'WebDAV 密码尚未绑定到当前地址和账号，请重新输入密码或确认使用已保存密码',
    'error.webdav-password-missing': '没有已保存的 WebDAV 密码，请先输入密码并保存',
    'error.webdav-binding-write-failed': '无法保存 WebDAV 密码绑定信息，请重试',
    'error.sync-cancelled': '同步已取消（页面已关闭）',
    'error.unknown': '未知错误：{value}',
  },
  en: {
    'title': 'Mod Sync',
    'subtitle': 'Three sync modes: all mods over WebDAV, a JSON file plus the official market, or JSON from WebDAV plus the official market.',
    'export.title': 'Export mod list',
    'export.summary': 'Will export {count} user-installed mods (built-in and repo dev mods excluded).',
    'export.empty': 'No user-installed mods to export.',
    'export.button': 'Export JSON file',
    'export.copy': 'Copy JSON',
    'export.copied': 'Copied to clipboard',
    'export.copyFailed': 'Copy failed; use “Export JSON file” instead',
    'export.done': 'Exported {count} mods',
    'export.failed': 'Export failed: {error}',
    'export.fileName': 'folia-mod-list-{stamp}.json',
    'import.title': 'Import mod list',
    'import.hint': 'Pick a previously exported folia-mod-list JSON file. Imports only resolve and download by mod id from the official market; no address or hash from the file is used. Existing mods are never uninstalled; with “Apply source enabled/disabled state after sync” on, mods disabled in the list stay disabled on this device too.',
    'import.choose': 'Choose JSON file…',
    'import.meta': 'Exported at {exportedAt} · {count} mods',
    'import.metaUnknown': 'unknown export time',
    'import.reading': 'Reading the official mod catalog…',
    'import.running': 'Syncing…',
    'import.catalogError': 'Could not read the official mod catalog: {error}',
    'import.installedError': 'Could not read the installed mod list: {error}',
    'import.hostStateError': 'Could not read mod enabled states: {error}',
    'import.retry': 'Retry',
    'import.catalogStale': 'Using a cached copy of the official catalog; it may be out of date.',
    'import.colMod': 'Mod',
    'import.colList': 'List version',
    'import.colTarget': 'Official version',
    'import.colAction': 'Action',
    'import.colStatus': 'Status',
    'import.action.install': 'Install',
    'import.action.update': 'Update',
    'import.action.uptodate': 'Up to date',
    'import.action.notFound': 'Not in official catalog (skip)',
    'import.action.newer': 'Local version is newer (skip)',
    'import.versionNote': 'list has v{list}, official has v{target}',
    'import.confirmHint': 'After install/update, enabled states from the list are applied: enabled mods are enabled one by one (the host shows a native confirmation dialog for each; you can cancel), and disabled mods stay disabled on this device too.',
    'import.confirmHintOff': '“Apply source enabled/disabled state after sync” is off: only download and install; mods are not automatically enabled or disabled (newly installed or updated mods still land disabled under the host’s own rules).',
    'import.start': 'Start sync ({count})',
    'import.nothing': 'Nothing to sync',
    'import.finished': 'Done: {installed} installed · {updated} updated · {enabled} enabled · {uptodate} up to date · {skipped} skipped · {failed} failed',
    'import.finishedToast': 'Mod sync finished: {installed} installed, {updated} updated, {failed} failed',
    'import.noBridge': 'The host mod-panel bridge is unavailable (older Folia?), so mods cannot be installed or enabled.',
    'mode.title': 'Sync mode',
    'mode.hint': 'Choose how to sync; the selection is remembered for next time.',
    'mode.webdavMods': '1 · Sync all mods with WebDAV',
    'mode.json': '2 · Import a JSON file and download from the official market',
    'mode.webdavJson': '3 · Download JSON from WebDAV and download from the official market',
    'nav.sync': 'Mod Sync',
    'nav.settings': 'Settings',
    'sync.tab.sync': 'Sync mods',
    'sync.tab.upload': 'Upload mods',
    'sync.empty': 'No synced mods',
    'sync.refresh': 'Refresh',
    'sidebar.version': 'Version {version}',
    'sidebar.by': 'By {author}',
    'toggle.on': 'On',
    'toggle.off': 'Off',
    'webdav.configTitle': 'WebDAV settings',
    'webdav.configHint': 'Only HTTPS addresses are allowed (HTTP is allowed for loopback hosts). The password is kept in the system-encrypted secret store and bound to the confirmed address and account; never in settings, JSON or logs.',
    'webdav.url': 'WebDAV URL',
    'webdav.user': 'Username (optional)',
    'webdav.password': 'Password or app password',
    'webdav.dir': 'Remote directory',
    'webdav.dirHint': 'A folder relative to the URL above, default mod-sync; creates one folder per computer, each storing mod-sync-manifest.json and mods/<id>-<version>.zip, while folia-mod-list.json stays in the root.',
    'webdav.passwordSaved': 'Saved (leave blank to keep)',
    'webdav.passwordUnset': 'Not set',
    'webdav.passwordSet': 'Set',
    'webdav.passwordNeedsBinding': 'Saved, but not bound to the current address and account; re-enter the password or confirm below',
    'webdav.passwordBindingMismatch': 'The saved password belongs to another address or account; re-enter it or confirm rebinding it below',
    'webdav.passwordUnreadable': 'The saved password cannot be read right now (the secret store is unavailable or locked); try again later',
    'webdav.confirmPassword': 'Confirm the saved password for the current address and account',
    'webdav.passwordBound': 'Confirmed: the saved password is bound to the current address and account',
    'webdav.confirmFailed': 'Could not confirm the WebDAV password binding: {error}',
    'webdav.save': 'Save WebDAV settings',
    'webdav.saved': 'WebDAV settings saved',
    'webdav.saveFailed': 'Could not save WebDAV settings: {error}',
    'webdav.clearPassword': 'Clear saved password',
    'webdav.passwordCleared': 'Saved WebDAV password cleared',
    'webdav.secretsUnavailable': 'This Folia does not support the encrypted secret store, so the WebDAV password cannot be saved',
    'wdMods.title': 'Sync all mods with WebDAV',
    'wdMods.hint': 'Upload creates a folder named after this computer on WebDAV and packs the selected mod folders with a manifest into it; download lets you pick a computer, reads its manifest, and installs missing or older mods through the host installer (each enable shows the native confirmation). Existing local mods are never removed.',
    'wdMods.uploadSummary': 'Selected {selected} of {total} user-installed mods (including mod-sync itself).',
    'wdMods.uploadEmpty': 'No user-installed mods to upload.',
    'wdMods.uploadButton': 'Upload selected mods ({count})',
    'wdMods.uploadSelectAll': 'Select all',
    'wdMods.uploadFolder': 'Upload target: WebDAV / {computer}/',
    'wdMods.computerPending': 'this computer folder',
    'wdMods.uploading': 'Uploading {index}/{total}: {id}…',
    'wdMods.uploadDone': 'Uploaded {count} mods and the manifest to WebDAV ({computer}/)',
    'wdMods.uploadFailed': 'WebDAV upload failed: {error}',
    'wdMods.uploadFailedId': 'WebDAV upload failed ({id}): {error}',
    'wdMods.uploadFailedIdSkipped': 'WebDAV upload failed ({id}): {error}; skipped {skipped}: {ids}',
    'wdMods.uploadDoneSkipped': 'Uploaded {count} mods and the manifest to WebDAV ({computer}/); skipped {skipped}: {ids}',
    'wdMods.uploadAllSkipped': 'No mods were uploaded (manifest unchanged); skipped {skipped}: {ids}',
    'wdMods.fetchButton': 'List computers',
    'wdMods.listingComputers': 'Reading the computer list from WebDAV…',
    'wdMods.computersFound': 'Found {count} computers on WebDAV',
    'wdMods.computersTitle': 'Choose a computer to sync from:',
    'wdMods.localMark': ' (this computer)',
    'wdMods.noComputers': 'No computer has uploaded mods to this WebDAV yet.',
    'wdMods.chooseComputer': 'Choose a computer to sync from.',
    'wdMods.fetchingManifest': 'Reading the mod list from {computer}…',
    'wdMods.fetchFailed': 'Reading the WebDAV manifest failed: {error}',
    'wdMods.fetched': 'Computer {computer}: {count} mods (exported at {exportedAt})',
    'wdMods.remoteMetaUnknown': 'unknown export time',
    'wdMods.startButton': 'Sync from WebDAV ({count})',
    'wdMods.nothing': 'Nothing to sync',
    'wdMods.finished': 'WebDAV sync done: {installed} installed · {updated} updated · {enabled} enabled · {uptodate} up to date · {skipped} skipped · {failed} failed',
    'wdMods.finishedToast': 'WebDAV sync done: {installed} installed, {updated} updated, {failed} failed',
    'wdMods.running': 'Syncing from WebDAV…',
    'wdMods.colMod': 'Mod',
    'wdMods.colRemote': 'Remote version',
    'wdMods.colLocal': 'Local version',
    'wdMods.colAction': 'Action',
    'wdMods.colStatus': 'Status',
    'wdJson.title': 'Download JSON from WebDAV',
    'wdJson.hint': 'Read folia-mod-list.json from the WebDAV remote directory (downloads by mod id from the official market); you can also upload the current list to WebDAV.',
    'wdJson.uploadButton': 'Upload current list JSON to WebDAV',
    'wdJson.uploadTitle': 'Upload list JSON to WebDAV',
    'wdJson.uploading': 'Uploading the list to WebDAV…',
    'wdJson.uploadDone': 'Uploaded a list of {count} mods to WebDAV',
    'wdJson.uploadFailed': 'Uploading the list failed: {error}',
    'wdJson.fetchButton': 'Download JSON from WebDAV',
    'wdJson.fetching': 'Reading the list from WebDAV…',
    'wdJson.fetchFailed': 'Reading the WebDAV list failed: {error}',
    'status.pending': 'Pending',
    'status.downloading': 'Downloading…',
    'status.installing': 'Installing…',
    'status.enabling': 'Waiting for enable confirmation…',
    'status.disabling': 'Disabling…',
    'status.doneEnabled': 'Installed and enabled',
    'status.doneDisabled': 'Installed (left disabled)',
    'status.doneUpdatedEnabled': 'Updated and enabled',
    'status.doneUpdatedDisabled': 'Updated (left disabled)',
    'status.doneDeclined': 'Installed, not enabled (confirmation cancelled)',
    'status.uptodateEnabled': 'Up to date (enabled)',
    'status.uptodate': 'Up to date',
    'status.uptodateDisabled': 'Up to date (disabled)',
    'status.uptodateDisabledNow': 'Up to date, disabled to match the source',
    'status.uptodateDeclined': 'Up to date, not enabled (confirmation cancelled)',
    'status.notFound': 'Skipped (not in official catalog)',
    'status.notFoundEnabled': 'Skipped (not in official catalog); enabled to match the source',
    'status.notFoundDisabledNow': 'Skipped (not in official catalog); disabled to match the source',
    'status.notFoundDeclined': 'Skipped (not in official catalog), not enabled (confirmation cancelled)',
    'status.newer': 'Skipped (local version is newer)',
    'status.newerEnabled': 'Skipped (local version is newer); enabled to match the source',
    'status.newerDisabledNow': 'Skipped (local version is newer); disabled to match the source',
    'status.newerDeclined': 'Skipped (local version is newer), not enabled (confirmation cancelled)',
    'status.failed': 'Failed: {error}',
    'status.enableFailed': 'Installed, enabling failed: {error}',
    'status.disableFailed': 'Disabling failed: {error}',
    'settings.autoEnable': 'Apply source enabled/disabled state after sync',
    'settings.autoEnableHint': 'When on, mods enabled in the source are enabled via the host after install/update (each shows a native confirmation dialog you can cancel), and disabled mods stay disabled on this device too. Off: only download and install; mods are not automatically enabled or disabled (newly installed or updated mods still land disabled under the host’s own rules).',
    'common.enabled': 'Enabled',
    'common.disabled': 'Disabled',
    'common.unknown': 'Unknown',
    'command.open': 'Open Mod Sync',
    'command.openDesc': 'Open the Mod Sync page to sync all mods over WebDAV, import a JSON file and download from the official market, or read JSON from WebDAV and download from the official market.',
    'command.export': 'Export mod list JSON',
    'command.exportDesc': 'Export the user-installed mod list as a JSON file.',
    'error.modlist-invalid': 'Not a valid mod list file',
    'error.modlist-too-large': 'File too large (over 256 KB)',
    'error.modlist-not-json': 'File is not JSON',
    'error.modlist-bad-format': 'Not a Mod Sync export (format mismatch)',
    'error.modlist-newer-version': 'This list comes from a newer Mod Sync; update this mod first',
    'error.modlist-too-many': 'Too many mods in the list (500 max)',
    'error.modlist-bad-entry': 'The list contains a malformed mod entry',
    'error.no-bridge': 'The host mod-panel bridge is unavailable',
    'error.catalog-http': 'Official catalog request failed (HTTP {value})',
    'error.catalog-redirect-blocked': 'Official catalog request redirected; refused (never follows off the official site)',
    'error.catalog-timeout': 'Official catalog timed out',
    'error.catalog-offline': 'Official catalog unreachable (network)',
    'error.catalog-not-json': 'Official catalog is not JSON',
    'error.catalog-unexpected-format': 'Official catalog has an unexpected format',
    'error.catalog-too-large': 'Official catalog is too large',
    'error.download-bad-id': 'Invalid mod id',
    'error.download-bad-url': 'Invalid download URL in the catalog (must be same-origin /downloads/)',
    'error.download-no-checksum': 'Catalog entry has no SHA-256 checksum',
    'error.download-http': 'Download failed (HTTP {value})',
    'error.download-redirect-blocked': 'Download URL redirected; refused (only direct /downloads/ responses from the official site are accepted)',
    'error.download-too-large': 'Package exceeds the 64 MB limit',
    'error.download-empty': 'Downloaded package is empty',
    'error.download-checksum-mismatch': 'SHA-256 mismatch; package discarded',
    'error.download-timeout': 'Download timed out',
    'error.download-failed': 'Download failed: {value}',
    'error.download-bad-path': 'Invalid path while cleaning cache',
    'error.download-outside-cache': 'Refused to clean a file outside the cache directory',
    'error.mod-system-disabled': 'The mod system is off',
    'error.install-not-zip': 'Not a zip package',
    'error.install-too-large': 'Package is too large',
    'error.install-too-many-files': 'Package has too many files',
    'error.install-unsafe-path': 'Package contains an unsafe path',
    'error.install-empty-zip': 'Package is empty',
    'error.install-corrupt-zip': 'Package is corrupted',
    'error.install-no-manifest': 'Package has no mod.json',
    'error.install-invalid-manifest': 'mod.json in the package is invalid',
    'error.install-main-missing': 'Package is missing the declared main entry',
    'error.install-client-missing': 'Package is missing the declared client entry',
    'error.install-community-off': 'Community mods are off; this mod cannot be installed',
    'error.mod-content-unverifiable': 'Cannot compute the mod content digest',
    'error.untrusted-sender': 'Request sender is not trusted by the host',
    'error.enable-declined': 'Enable confirmation cancelled',
    'error.storage-paths-unavailable': 'Mod cache directory is unavailable',
    'error.installed-unavailable': 'Installed mod list is unavailable',
    'error.host-mods-unavailable': 'Cannot read local mod enabled states (the mod panel API is unavailable)',
    'error.webdav-url-invalid': 'Invalid WebDAV URL (must start with https:// and have no credentials or query)',
    'error.webdav-url-insecure': 'WebDAV URL must use HTTPS (HTTP is allowed only for loopback hosts)',
    'error.webdav-dir-invalid': 'Invalid WebDAV remote directory (letters, digits, dot, underscore and hyphen only)',
    'error.webdav-computer-invalid': 'Invalid WebDAV computer folder name',
    'error.webdav-invalid-listing': 'Could not parse the computer list returned by WebDAV',
    'error.webdav-auth-failed': 'WebDAV authentication failed (check username or password)',
    'error.webdav-http': 'WebDAV request failed (HTTP {value})',
    'error.webdav-not-found': 'File not found on WebDAV (maybe it has not been uploaded yet)',
    'error.webdav-redirect-blocked': 'WebDAV request redirected; refused (redirects are never followed)',
    'error.webdav-timeout': 'WebDAV request timed out',
    'error.webdav-failed': 'WebDAV request failed: {value}',
    'error.webdav-too-large': 'WebDAV file exceeds the size limit',
    'error.webdav-list-invalid': 'The list to upload is empty or larger than 256 KB',
    'error.webdav-invalid-manifest': 'The WebDAV mod snapshot manifest is invalid',
    'error.webdav-bad-mod': 'Invalid WebDAV mod entry',
    'error.webdav-mod-not-installed': 'This mod folder was not found locally',
    'error.webdav-checksum-mismatch': 'SHA-256 of the WebDAV package does not match; package discarded',
    'error.webdav-empty': 'Downloaded package from WebDAV is empty',
    'error.webdav-zip-too-large': 'This mod folder is too large to pack and upload',
    'error.webdav-zip-too-many-files': 'This mod folder has too many files to pack and upload',
    'error.webdav-zip-read-failed': 'Could not read the mod folder ({value})',
    'error.webdav-cache-failed': 'Could not write the mod cache: {value}',
    'error.webdav-secrets-unavailable': 'The OS-encrypted secret store is unavailable, so the WebDAV password cannot be read',
    'error.webdav-password-unreadable': 'The saved WebDAV password cannot be read right now; try again later or re-enter the password',
    'error.webdav-password-unbound': 'The saved WebDAV password is not bound to the current address and account; re-enter it or confirm using the saved password',
    'error.webdav-password-missing': 'No saved WebDAV password; enter and save one first',
    'error.webdav-binding-write-failed': 'Could not save the WebDAV password binding; try again',
    'error.sync-cancelled': 'Sync cancelled (page closed)',
    'error.unknown': 'Unknown error: {value}',
  },
});

const resolveLocale = (locale) => {
  const raw = String(locale || '').toLowerCase();
  return raw.startsWith('zh') ? 'zh-CN' : 'en';
};

const currentLocale = () => {
  const docLang = typeof document !== 'undefined' ? document.documentElement?.lang : '';
  const navLang = typeof navigator !== 'undefined' ? navigator.language : '';
  return resolveLocale(docLang || navLang || 'en');
};

export const createTranslator = (locale) => {
  const lang = resolveLocale(locale || currentLocale());
  const t = (key, values) => {
    let template = (TEXT[lang] && TEXT[lang][key]) ?? TEXT.en[key] ?? key;
    if (values) {
      Object.keys(values).forEach((name) => {
        template = template.replaceAll(`{${name}}`, String(values[name]));
      });
    }
    return template;
  };
  t.locale = lang;
  return t;
};

/** 错误码（可能带 `:detail`）→ 人话；不认识的码原样显示。 */
export const describeError = (code, t) => {
  const raw = code === null || code === undefined ? '' : String(code);
  if (!raw) return t('error.unknown', { value: '' });
  const index = raw.indexOf(':');
  const base = index >= 0 ? raw.slice(0, index) : raw;
  const value = index >= 0 ? raw.slice(index + 1) : '';
  const key = `error.${base}`;
  const text = t(key, { value });
  return text === key ? raw : text;
};

// ---------------------------------------------------------------- 纯函数（JSON 格式 / 导入计划）

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/**
 * 把模组预览图缩成 48px 小图标（JPEG/PNG data URL）；没有浏览器画布或失败时，只在原图很小时保留。
 * 清单里只存小缩略图，避免把整张预览图塞进 WebDAV 清单。
 */
export const createIconThumbnail = async (dataUrl, size = 48) => {
  if (typeof dataUrl !== 'string' || !ICON_DATA_URL_PATTERN.test(dataUrl)) return '';
  const fallback = dataUrl.length <= ICON_DATA_URL_MAX_CHARS ? dataUrl : '';
  if (typeof globalThis.Image !== 'function') return fallback;
  try {
    const image = await new Promise((resolve, reject) => {
      const node = new globalThis.Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error('icon-load-failed'));
      node.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!context || typeof context.drawImage !== 'function') return fallback;
    const width = Number(image.naturalWidth || image.width) || size;
    const height = Number(image.naturalHeight || image.height) || size;
    const side = Math.max(1, Math.min(width, height));
    const sx = Math.max(0, (width - side) / 2);
    const sy = Math.max(0, (height - side) / 2);
    context.fillStyle = '#111827';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, sx, sy, side, side, 0, 0, size, size);
    const candidates = [];
    try {
      candidates.push(String(canvas.toDataURL('image/jpeg', 0.72) || ''));
    } catch {
      // 继续试 PNG
    }
    try {
      candidates.push(String(canvas.toDataURL('image/png') || ''));
    } catch {
      // 没有可用输出
    }
    for (const candidate of candidates) {
      if (ICON_DATA_URL_PATTERN.test(candidate) && candidate.length <= ICON_DATA_URL_MAX_CHARS) return candidate;
    }
    return fallback;
  } catch {
    return fallback;
  }
};

/** 文本的 UTF-8 字节数（限制按字节算，避免中文等字符超限）；无 TextEncoder 时退回字符数。 */
const byteLengthOf = (text) => (typeof TextEncoder === 'function' ? new TextEncoder().encode(text).length : text.length);

export const normalizeSyncMode = (mode) => (SYNC_MODES.includes(mode) ? mode : DEFAULT_SYNC_MODE);

const isLoopbackHost = (hostname) => {
  const host = String(hostname ?? '').toLowerCase();
  return host === 'localhost' || host === '::1' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);
};

/** 客户端预检 WebDAV 配置（与主进程同口径）；返回 { ok:true, config:{url,user,dir} } 或 { ok:false, error }。 */
export const normalizeWebdavConfig = (raw) => {
  const input = isObject(raw) ? raw : {};
  const text = typeof input.url === 'string' ? input.url.trim() : '';
  if (!text) return { ok: false, error: 'webdav-url-invalid' };
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { ok: false, error: 'webdav-url-invalid' };
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { ok: false, error: 'webdav-url-invalid' };
  }
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname))) {
    return { ok: false, error: 'webdav-url-insecure' };
  }
  const dirText = typeof input.dir === 'string' ? input.dir.trim() : '';
  const dirRaw = dirText.length > 0 ? dirText : WEBDAV_DIR_DEFAULT;
  const parts = dirRaw.split('/').filter((part) => part.length > 0);
  if (parts.length === 0 || parts.some((part) => part === '.' || part === '..' || !WEBDAV_DIR_SEGMENT_PATTERN.test(part))) {
    return { ok: false, error: 'webdav-dir-invalid' };
  }
  const user = typeof input.user === 'string' ? input.user.trim() : '';
  return { ok: true, config: { url: text, user, dir: parts.join('/') } };
};

/** 与主进程 baseUrl 同口径的规范化绑定目标：只含服务地址与账号，不含远程目录。 */
export const webdavBindingTargetOf = (raw) => {
  const normalized = normalizeWebdavConfig(raw);
  if (!normalized.ok) return null;
  let parsed;
  try {
    parsed = new URL(normalized.config.url);
  } catch {
    return null;
  }
  if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
  return { serverUrl: parsed.toString(), user: normalized.config.user };
};

export const parseWebdavBinding = (value) => {
  if (typeof value !== 'string' || value.length === 0) return null;
  let data;
  try {
    data = JSON.parse(value);
  } catch {
    return null;
  }
  if (!isObject(data)
      || data.format !== WEBDAV_BINDING_FORMAT
      || Number(data.version) !== WEBDAV_BINDING_VERSION
      || typeof data.serverUrl !== 'string'
      || typeof data.user !== 'string'
      || typeof data.passwordHash !== 'string'
      || !SHA256_HEX_PATTERN.test(data.passwordHash)) {
    return null;
  }
  const target = webdavBindingTargetOf({ url: data.serverUrl, user: data.user });
  if (!target) return null;
  return { ...target, passwordHash: data.passwordHash };
};

const pad2 = (n) => String(n).padStart(2, '0');
const stampOf = (date) => `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;

/** 构造导出文档（只含白名单字段：id / version / enabled）。 */
export const buildModListDocument = (items, { exportedAt = new Date().toISOString() } = {}) => {
  const byId = new Map();
  (Array.isArray(items) ? items : []).forEach((item) => {
    if (!isObject(item)) return;
    const id = String(item.id ?? '').trim();
    if (!MOD_ID_PATTERN.test(id)) return;
    byId.set(id, {
      id,
      version: String(item.version ?? '').slice(0, 32),
      enabled: item.enabled === true,
    });
  });
  const mods = [...byId.values()].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
  return { format: MOD_LIST_FORMAT, version: MOD_LIST_VERSION, exportedAt, mods };
};

export const serializeModList = (items, options) => JSON.stringify(buildModListDocument(items, options), null, 2);

/** 解析并校验导入的 JSON。返回 `{ ok:true, document }` 或 `{ ok:false, error }`。 */
export const parseModList = (text) => {
  if (typeof text !== 'string') return { ok: false, error: 'modlist-invalid' };
  if (byteLengthOf(text) > MOD_LIST_MAX_BYTES) return { ok: false, error: 'modlist-too-large' };
  let raw;
  try {
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    return { ok: false, error: 'modlist-not-json' };
  }
  if (!isObject(raw) || raw.format !== MOD_LIST_FORMAT) return { ok: false, error: 'modlist-bad-format' };
  const version = Number(raw.version);
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: 'modlist-bad-format' };
  if (version > MOD_LIST_VERSION) return { ok: false, error: 'modlist-newer-version' };
  if (!Array.isArray(raw.mods)) return { ok: false, error: 'modlist-bad-format' };
  if (raw.mods.length > MOD_LIST_MAX_ITEMS) return { ok: false, error: 'modlist-too-many' };

  const seen = new Set();
  const mods = [];
  for (const item of raw.mods) {
    if (!isObject(item)) return { ok: false, error: 'modlist-bad-entry' };
    const id = String(item.id ?? '');
    if (!MOD_ID_PATTERN.test(id)) return { ok: false, error: 'modlist-bad-entry' };
    if (item.version !== undefined && item.version !== null && typeof item.version !== 'string') {
      return { ok: false, error: 'modlist-bad-entry' };
    }
    if (typeof item.enabled !== 'boolean') return { ok: false, error: 'modlist-bad-entry' };
    if (seen.has(id)) continue;
    seen.add(id);
    mods.push({
      id,
      version: String(item.version ?? '').slice(0, 32),
      enabled: item.enabled,
    });
  }
  return {
    ok: true,
    document: {
      format: MOD_LIST_FORMAT,
      version,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      mods,
    },
  };
};

/** 比较两个 X.Y.Z 版本；非语义化版本按 0 处理。 */
const compareVersions = (left, right) => {
  const parse = (value) => String(value ?? '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const x = a[index] || 0;
    const y = b[index] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};

/**
 * 把导入列表和本机现状（userData/mods 已装 + 宿主 listMods 状态）对照，算每一项要做什么。
 * 目标版本永远是官方 catalog 的当前版本（catalog 只保留最新版）。
 */
export const planImport = ({ entries, catalog = [], installed = [], hostMods = [] }) => {
  const catalogById = new Map();
  (catalog || []).forEach((entry) => {
    if (isObject(entry) && typeof entry.id === 'string') catalogById.set(entry.id, entry);
  });
  const installedById = new Map();
  (installed || []).forEach((item) => {
    if (isObject(item) && typeof item.id === 'string') installedById.set(item.id, item);
  });
  const hostById = new Map();
  (hostMods || []).forEach((item) => {
    if (isObject(item) && typeof item.id === 'string') hostById.set(item.id, item);
  });

  return (entries || []).map((item) => {
    const installedEntry = installedById.get(item.id);
    const hostEntry = hostById.get(item.id);
    const planItem = {
      id: item.id,
      name: item.id,
      listVersion: String(item.version ?? ''),
      enabled: item.enabled === true,
      targetVersion: null,
      installedVersion: installedEntry ? String(installedEntry.version ?? '') : null,
      currentlyEnabled: Boolean(hostEntry && hostEntry.enabled === true),
      icon: installedEntry && typeof installedEntry.icon === 'string' ? installedEntry.icon : '',
      localIcon: installedEntry && typeof installedEntry.icon === 'string' ? installedEntry.icon : '',
      action: 'not-found',
    };
    const entry = catalogById.get(item.id);
    if (!entry) return planItem;
    planItem.name = entry.name || item.id;
    planItem.targetVersion = String(entry.version ?? '');
    if (entry.preview && typeof entry.preview.url === 'string' && entry.preview.url) planItem.icon = entry.preview.url;
    if (!planItem.installedVersion) {
      planItem.action = 'install';
    } else if (planItem.installedVersion === planItem.targetVersion) {
      planItem.action = 'uptodate';
    } else if (compareVersions(planItem.installedVersion, planItem.targetVersion) > 0) {
      planItem.action = 'newer';
    } else {
      planItem.action = 'update';
    }
    return planItem;
  });
};

/**
 * 把 WebDAV 快照清单（mod-sync-manifest.json 里的 mods）和本机现状对照，算每一项要做什么。
 * 远端版本是目标版本；清单里没有的本机模组不动。
 */
export const planWebdavSnapshot = ({ manifestMods = [], installed = [], hostMods = [] }) => {
  const installedById = new Map();
  (installed || []).forEach((item) => {
    if (isObject(item) && typeof item.id === 'string') installedById.set(item.id, item);
  });
  const hostById = new Map();
  (hostMods || []).forEach((item) => {
    if (isObject(item) && typeof item.id === 'string') hostById.set(item.id, item);
  });
  const plan = [];
  (manifestMods || []).forEach((entry) => {
    if (!isObject(entry)) return;
    const id = String(entry.id ?? '');
    if (!MOD_ID_PATTERN.test(id)) return;
    const version = String(entry.version ?? '');
    const installedEntry = installedById.get(id);
    const hostEntry = hostById.get(id);
    const installedVersion = installedEntry ? String(installedEntry.version ?? '') : null;
    const planItem = {
      id,
      name: installedEntry && installedEntry.name ? String(installedEntry.name) : id,
      listVersion: version,
      enabled: entry.enabled === true,
      targetVersion: version,
      installedVersion,
      currentlyEnabled: Boolean(hostEntry && hostEntry.enabled === true),
      icon: typeof entry.icon === 'string' && entry.icon ? entry.icon : (installedEntry && typeof installedEntry.icon === 'string' ? installedEntry.icon : ''),
      localIcon: installedEntry && typeof installedEntry.icon === 'string' ? installedEntry.icon : '',
      action: 'install',
    };
    if (!installedVersion) {
      planItem.action = 'install';
    } else if (installedVersion === version) {
      planItem.action = 'uptodate';
    } else if (compareVersions(installedVersion, version) > 0) {
      planItem.action = 'newer';
    } else {
      planItem.action = 'update';
    }
    plan.push(planItem);
  });
  return plan;
};

/**
 * 串行执行导入计划。每项通过 onUpdate(item, { statusKey, params, tone }) 报告状态；
 * 返回 { results, summary }（summary 用于收尾汇总与 toast）。
 * downloadItem 可选：传了就用它取包（WebDAV 快照），否则按官方 catalog 调 sync.download。
 */
export const executeImportPlan = async ({ plan, catalogMods = [], rpc, bridge, autoEnable = true, t, onUpdate = () => {}, downloadItem = null, shouldStop = null }) => {
  const catalogById = new Map();
  (catalogMods || []).forEach((entry) => {
    if (isObject(entry) && typeof entry.id === 'string') catalogById.set(entry.id, entry);
  });
  const summary = { installed: 0, updated: 0, enabled: 0, uptodate: 0, skipped: 0, failed: 0 };
  const results = [];
  const stopped = () => typeof shouldStop === 'function' && shouldStop();
  const report = (item, patch) => {
    try {
      onUpdate(item, patch);
    } catch {
      // 界面重画失败不影响同步本身
    }
  };
  const bridgeInstall = bridge && typeof bridge.installModFromZip === 'function' ? bridge.installModFromZip.bind(bridge) : null;
  const bridgeEnable = bridge && typeof bridge.setModEnabled === 'function' ? bridge.setModEnabled.bind(bridge) : null;

  const tryEnable = async (item) => {
    if (!bridgeEnable) {
      report(item, { statusKey: 'status.enableFailed', params: { error: describeError('no-bridge', t) }, tone: 'err' });
      return 'failed';
    }
    report(item, { statusKey: 'status.enabling', tone: 'info' });
    let answer;
    try {
      answer = await bridgeEnable(item.id, true);
    } catch (error) {
      answer = { ok: false, error: String(error?.message || error) };
    }
    if (answer && answer.ok === true) return 'enabled';
    if (answer && answer.error === 'enable-declined') return 'declined';
    report(item, { statusKey: 'status.enableFailed', params: { error: describeError(answer && answer.error, t) }, tone: 'err' });
    return 'failed';
  };

  const tryDisable = async (item) => {
    if (!bridgeEnable) {
      report(item, { statusKey: 'status.disableFailed', params: { error: describeError('no-bridge', t) }, tone: 'err' });
      return 'failed';
    }
    report(item, { statusKey: 'status.disabling', tone: 'info' });
    let answer;
    try {
      answer = await bridgeEnable(item.id, false);
    } catch (error) {
      answer = { ok: false, error: String(error?.message || error) };
    }
    if (answer && answer.ok === true) return 'disabled';
    report(item, { statusKey: 'status.disableFailed', params: { error: describeError(answer && answer.error, t) }, tone: 'err' });
    return 'failed';
  };

  const syncSkippedState = async (item, prefix) => {
    const baseKey = `status.${prefix}`;
    if (!autoEnable || !item.installedVersion || item.enabled === item.currentlyEnabled) {
      report(item, { statusKey: baseKey, tone: 'muted' });
      results.push({ id: item.id, action: item.action, outcome: 'skipped' });
      return;
    }
    if (item.enabled) {
      const outcome = await tryEnable(item);
      if (outcome === 'enabled') {
        summary.enabled += 1;
        report(item, { statusKey: `status.${prefix}Enabled`, tone: 'ok' });
        results.push({ id: item.id, action: item.action, outcome: 'enabled' });
      } else if (outcome === 'declined') {
        report(item, { statusKey: `status.${prefix}Declined`, tone: 'warn' });
        results.push({ id: item.id, action: item.action, outcome: 'declined' });
      } else {
        summary.failed += 1;
        results.push({ id: item.id, action: item.action, outcome: 'failed' });
      }
      return;
    }
    const outcome = await tryDisable(item);
    if (outcome === 'disabled') {
      report(item, { statusKey: `status.${prefix}DisabledNow`, tone: 'ok' });
      results.push({ id: item.id, action: item.action, outcome: 'disabled' });
    } else {
      summary.failed += 1;
      results.push({ id: item.id, action: item.action, outcome: 'failed' });
    }
  };

  // 更新 mod-sync 自己会让宿主重载本客户端；把它挪到最后，免得同一批里后面的项走已停用的旧客户端。
  const orderedPlan = [...(plan || [])];
  const touchesBridge = (item) => item.action === 'install' || item.action === 'update'
    || (Boolean(item.installedVersion) && autoEnable && (item.action === 'uptodate' || item.action === 'newer' || item.action === 'not-found')
      && ((item.enabled && !item.currentlyEnabled) || (!item.enabled && item.currentlyEnabled)));
  const selfIndex = orderedPlan.findIndex((item) => item.id === SELF_MOD_ID && touchesBridge(item));
  if (selfIndex >= 0 && selfIndex < orderedPlan.length - 1) {
    const [selfItem] = orderedPlan.splice(selfIndex, 1);
    orderedPlan.push(selfItem);
  }

  for (const item of orderedPlan) {
    if (stopped()) break;
    if (item.action === 'not-found') {
      if (stopped()) break;
      summary.skipped += 1;
      await syncSkippedState(item, 'notFound');
      continue;
    }
    if (item.action === 'newer') {
      if (stopped()) break;
      summary.skipped += 1;
      await syncSkippedState(item, 'newer');
      continue;
    }
    if (item.action === 'uptodate') {
      if (stopped()) break;
      summary.uptodate += 1;
      if (!item.enabled) {
        if (autoEnable && item.currentlyEnabled) {
          const outcome = await tryDisable(item);
          if (outcome === 'disabled') {
            report(item, { statusKey: 'status.uptodateDisabledNow', tone: 'ok' });
            results.push({ id: item.id, action: item.action, outcome: 'disabled' });
          } else {
            summary.failed += 1;
            results.push({ id: item.id, action: item.action, outcome: 'failed' });
          }
        } else {
          report(item, { statusKey: item.currentlyEnabled ? 'status.uptodateEnabled' : 'status.uptodateDisabled', tone: 'muted' });
          results.push({ id: item.id, action: item.action, outcome: 'uptodate' });
        }
        continue;
      }
      if (autoEnable && !item.currentlyEnabled) {
        const outcome = await tryEnable(item);
        if (outcome === 'enabled') {
          summary.enabled += 1;
          report(item, { statusKey: 'status.uptodateEnabled', tone: 'ok' });
          results.push({ id: item.id, action: item.action, outcome: 'enabled' });
        } else if (outcome === 'declined') {
          report(item, { statusKey: 'status.uptodateDeclined', tone: 'warn' });
          results.push({ id: item.id, action: item.action, outcome: 'declined' });
        } else {
          summary.failed += 1;
          results.push({ id: item.id, action: item.action, outcome: 'failed' });
        }
      } else {
        report(item, { statusKey: item.currentlyEnabled ? 'status.uptodateEnabled' : 'status.uptodate', tone: 'muted' });
        results.push({ id: item.id, action: item.action, outcome: 'uptodate' });
      }
      continue;
    }

    // install / update
    const entry = downloadItem ? null : catalogById.get(item.id);
    if (!downloadItem && !entry) {
      summary.failed += 1;
      report(item, { statusKey: 'status.failed', params: { error: t('status.notFound') }, tone: 'err' });
      results.push({ id: item.id, action: item.action, outcome: 'failed' });
      continue;
    }
    report(item, { statusKey: 'status.downloading', tone: 'info' });
    let downloaded;
    try {
      downloaded = downloadItem
        ? await downloadItem(item)
        : await rpc('sync.download', {
          id: item.id,
          url: entry.download.url,
          sha256: entry.download.sha256,
          version: entry.version,
        });
    } catch (error) {
      downloaded = { ok: false, error: String(error?.message || error) };
    }
    if (!downloaded || downloaded.ok !== true || typeof downloaded.path !== 'string') {
      summary.failed += 1;
      report(item, { statusKey: 'status.failed', params: { error: describeError(downloaded && downloaded.error, t) }, tone: 'err' });
      results.push({ id: item.id, action: item.action, outcome: 'failed' });
      continue;
    }
    if (stopped()) break;

    if (!bridgeInstall) {
      summary.failed += 1;
      report(item, { statusKey: 'status.failed', params: { error: describeError('no-bridge', t) }, tone: 'err' });
      results.push({ id: item.id, action: item.action, outcome: 'failed' });
      continue;
    }
    report(item, { statusKey: 'status.installing', tone: 'info' });
    let installAnswer;
    try {
      installAnswer = await bridgeInstall(downloaded.path);
    } catch (error) {
      installAnswer = { ok: false, error: String(error?.message || error) };
    }
    if (!installAnswer || installAnswer.ok !== true) {
      summary.failed += 1;
      report(item, { statusKey: 'status.failed', params: { error: describeError(installAnswer && installAnswer.error, t) }, tone: 'err' });
      results.push({ id: item.id, action: item.action, outcome: 'failed' });
      continue;
    }
    try {
      await rpc('sync.dropPackage', { path: downloaded.path });
    } catch {
      // 清理缓存失败不影响结果
    }
    if (item.action === 'install') summary.installed += 1;
    else summary.updated += 1;
    if (stopped()) break;

    if (item.enabled && autoEnable) {
      const outcome = await tryEnable(item);
      if (outcome === 'enabled') {
        summary.enabled += 1;
        report(item, { statusKey: item.action === 'install' ? 'status.doneEnabled' : 'status.doneUpdatedEnabled', tone: 'ok' });
        results.push({ id: item.id, action: item.action, outcome: 'enabled' });
      } else if (outcome === 'declined') {
        report(item, { statusKey: 'status.doneDeclined', tone: 'warn' });
        results.push({ id: item.id, action: item.action, outcome: 'declined' });
      } else {
        summary.failed += 1;
        results.push({ id: item.id, action: item.action, outcome: 'failed' });
      }
    } else {
      if (!item.enabled && autoEnable && item.currentlyEnabled) {
        const outcome = await tryDisable(item);
        if (outcome === 'failed') {
          summary.failed += 1;
          results.push({ id: item.id, action: item.action, outcome: 'failed' });
          continue;
        }
      }
      report(item, { statusKey: item.action === 'install' ? 'status.doneDisabled' : 'status.doneUpdatedDisabled', tone: 'ok' });
      results.push({ id: item.id, action: item.action, outcome: 'disabled' });
    }
  }
  return { results, summary };
};

/** 用 WebDAV 快照里的 zip 执行同一套安装/启用流程（下载步骤换成 webdav.downloadMod）。 */
export const executeWebdavPlan = async ({ plan, manifestMods = [], config, computer = '', rpc, bridge, autoEnable = true, t, onUpdate = () => {}, shouldStop = null }) => {
  const byId = new Map();
  (manifestMods || []).forEach((entry) => {
    if (isObject(entry) && typeof entry.id === 'string') byId.set(entry.id, entry);
  });
  return executeImportPlan({
    plan,
    catalogMods: manifestMods,
    rpc,
    bridge,
    autoEnable,
    t,
    onUpdate,
    shouldStop,
    downloadItem: async (item) => {
      const entry = byId.get(item.id);
      if (!entry || typeof entry.sha256 !== 'string') return { ok: false, error: 'webdav-invalid-manifest' };
      return rpc('webdav.downloadMod', { config, computer, id: item.id, version: String(entry.version ?? ''), sha256: entry.sha256 });
    },
  });
};

/** 方式一上传：逐个调 webdav.uploadMod 打 zip 上传，成功上传的写清单；本机打包失败/目录缺失的模组跳过并报告，网络等失败不写清单。 */
const UPLOAD_SKIPPABLE_ERRORS = new Set([
  'webdav-zip-too-large',
  'webdav-zip-too-many-files',
  'webdav-zip-read-failed',
  'webdav-mod-not-installed',
  'webdav-bad-mod',
]);

export const uploadWebdavSnapshot = async ({ entries, config, rpc, onProgress = () => {}, shouldStop = null }) => {
  const list = Array.isArray(entries) ? entries : [];
  const stopped = () => typeof shouldStop === 'function' && shouldStop();
  if (list.length === 0) return { ok: false, error: 'webdav-list-invalid', uploaded: [], skipped: [] };
  const uploaded = [];
  const skipped = [];
  let computer = '';
  for (let index = 0; index < list.length; index += 1) {
    if (stopped()) return { ok: false, error: 'sync-cancelled', uploaded, skipped };
    const entry = list[index];
    try {
      onProgress({ id: entry.id, index: index + 1, total: list.length });
    } catch {
      // 进度显示失败不影响上传
    }
    let answer;
    try {
      answer = await rpc('webdav.uploadMod', { config, id: entry.id, version: entry.version });
    } catch (error) {
      answer = { ok: false, error: String(error?.message || error) };
    }
    if (stopped()) return { ok: false, error: 'sync-cancelled', uploaded, skipped };
    if (!answer || answer.ok !== true) {
      const code = answer && answer.error ? String(answer.error) : 'webdav-failed';
      if (UPLOAD_SKIPPABLE_ERRORS.has(code.split(':')[0])) {
        skipped.push({ id: entry.id, error: code });
        continue;
      }
      return { ok: false, error: code, uploaded, skipped, failedId: entry.id };
    }
    if (!computer && typeof answer.computer === 'string' && answer.computer) computer = answer.computer;
    const uploadedEntry = {
      id: entry.id,
      version: entry.version,
      enabled: entry.enabled === true,
      file: String(answer.file ?? ''),
      sha256: String(answer.sha256 ?? ''),
      size: Number(answer.size) || 0,
    };
    if (typeof entry.icon === 'string' && entry.icon) uploadedEntry.icon = entry.icon;
    uploaded.push(uploadedEntry);
  }
  if (uploaded.length === 0) {
    return { ok: false, error: skipped.length > 0 ? skipped[0].error : 'webdav-list-invalid', uploaded, skipped };
  }
  if (stopped()) return { ok: false, error: 'sync-cancelled', uploaded, skipped };
  let manifestAnswer;
  try {
    manifestAnswer = await rpc('webdav.uploadManifest', { config, mods: uploaded });
  } catch (error) {
    manifestAnswer = { ok: false, error: String(error?.message || error) };
  }
  if (!manifestAnswer || manifestAnswer.ok !== true) {
    return { ok: false, error: manifestAnswer && manifestAnswer.error ? String(manifestAnswer.error) : 'webdav-failed', uploaded, skipped };
  }
  if (typeof manifestAnswer.computer === 'string' && manifestAnswer.computer) computer = manifestAnswer.computer;
  return { ok: true, uploaded, skipped, computer };
};

// ---------------------------------------------------------------- 与宿主 / JES 的桥

const readBridge = () => {
  try {
    if (typeof window === 'undefined') return null;
    return (window.electron && window.electron.mods) || null;
  } catch {
    return null;
  }
};

/** 读取宿主模组列表并要求接口可用；启用状态相关流程不能把接口失败当成全部未启用。 */
const readHostModsStrict = async () => {
  const bridge = readBridge();
  if (!bridge || typeof bridge.listMods !== 'function') return { ok: false, error: 'host-mods-unavailable' };
  try {
    const answer = await bridge.listMods();
    if (Array.isArray(answer)) return { ok: true, mods: answer };
    if (answer && Array.isArray(answer.mods)) return { ok: true, mods: answer.mods };
    return { ok: false, error: 'host-mods-unavailable' };
  } catch {
    return { ok: false, error: 'host-mods-unavailable' };
  }
};

const JES_MOD_ID = 'just-enough-setting';

/** 是否装了并启用了 Just-Enough-Setting：启用后它的设置界面会承载「模组同步」一栏，就不注册独立首页页签。 */
const isJesActive = async () => {
  const bridge = readBridge();
  if (!bridge || typeof bridge.listMods !== 'function') return false;
  try {
    const answer = await bridge.listMods();
    const mods = Array.isArray(answer) ? answer : (answer && Array.isArray(answer.mods) ? answer.mods : []);
    return mods.some((item) => item && item.id === JES_MOD_ID && item.enabled === true);
  } catch {
    return false;
  }
};

/** JES 1.10+ 的附加组件注册表（与 JES lib/addons.mjs 同形状；谁先加载都可以）。 */
const getJesAddonRegistry = () => {
  const existing = globalThis[JES_ADDON_SYMBOL];
  if (existing && existing.version === 1 && existing.addons instanceof Map && typeof existing.register === 'function') {
    return existing;
  }
  const addons = new Map();
  const listeners = new Set();
  const emit = () => {
    [...listeners].forEach((listener) => {
      try {
        listener();
      } catch {
        // 订阅方出错不拖垮别人
      }
    });
  };
  const registry = {
    version: 1,
    addons,
    register(def) {
      if (!def || typeof def !== 'object') throw new Error('addon definition must be an object');
      const id = typeof def.id === 'string' ? def.id.trim() : '';
      if (!id) throw new Error('addon id must be a non-empty string');
      if (typeof def.mount !== 'function') throw new Error(`addon ${id}: mount must be a function`);
      const label = def.label && typeof def.label === 'object' ? { ...def.label } : { en: String(def.label ?? id) };
      const order = Number.isFinite(def.order) ? def.order : 500;
      const entry = { id, label, order, mount: def.mount };
      addons.set(id, entry);
      emit();
      let disposed = false;
      const handle = {
        dispose() {
          if (disposed) return;
          disposed = true;
          if (addons.get(id) === entry) {
            addons.delete(id);
            emit();
          }
        },
      };
      return handle;
    },
    subscribe(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    list() {
      return [...addons.values()].sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
    },
  };
  globalThis[JES_ADDON_SYMBOL] = registry;
  return registry;
};

// ---------------------------------------------------------------- DOM 小工具

const el = (tag, style, ...children) => {
  const node = document.createElement(tag);
  if (style) Object.assign(node.style, style);
  children.forEach((child) => {
    if (child === null || child === undefined || child === false) return;
    node.append(child);
  });
  return node;
};

const clearNode = (node) => {
  if (typeof node.replaceChildren === 'function') node.replaceChildren();
  else node.childNodes = [];
};

const setText = (node, value) => {
  const text = value === null || value === undefined ? '' : String(value);
  if (node.textContent !== text) node.textContent = text;
};

const button = (labelText, primary = false) => {
  const node = el('button', null, labelText);
  node.type = 'button';
  node.className = primary ? 'fms-btn fms-primary' : 'fms-btn';
  return node;
};

const downloadText = (root, text, filename) => {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  root.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // 已释放
    }
  }, 4000);
};

const copyTextToClipboard = async (text) => {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 换退路
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    const host = document.body || document.documentElement;
    host.append(area);
    area.focus();
    if (typeof area.select === 'function') area.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    area.remove();
    return ok === true;
  } catch {
    return false;
  }
};

const CSS_TEXT = `
.fms-root { display:flex; flex-direction:column; gap:14px; width:100%; max-width:860px; margin:0 auto; box-sizing:border-box; font-family:var(--folium-font, inherit); font-size:13px; line-height:1.55; color:inherit; }
.fms-root.fms-compact { max-width:none; gap:10px; font-size:12px; }
.fms-head { display:flex; flex-direction:column; gap:3px; }
.fms-title { font-size:20px; font-weight:600; letter-spacing:-0.01em; }
.fms-compact .fms-title { font-size:15px; }
.fms-sub { font-size:12px; opacity:0.68; }
.fms-card { display:flex; flex-direction:column; gap:8px; padding:12px 14px; border-radius:12px; border:1px solid rgba(127,127,127,0.28); background:rgba(127,127,127,0.06); }
.fms-compact .fms-card { padding:10px 11px; border-radius:10px; }
.fms-card-title { font-size:14px; font-weight:600; }
.fms-muted { font-size:12px; opacity:0.68; }
.fms-row { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.fms-btn { font:inherit; font-size:12px; padding:5px 11px; border-radius:8px; border:1px solid rgba(127,127,127,0.32); background:rgba(127,127,127,0.12); color:inherit; cursor:pointer; white-space:nowrap; }
.fms-btn:hover { background:rgba(127,127,127,0.2); }
.fms-btn.fms-primary { border-color:var(--folium-accent, #8b5cf6); background:color-mix(in srgb, var(--folium-accent, #8b5cf6) 22%, transparent); }
.fms-btn:disabled { opacity:0.45; cursor:default; }
.fms-scroll { overflow-x:auto; border:1px solid rgba(127,127,127,0.2); border-radius:8px; }
.fms-table { width:100%; border-collapse:collapse; font-size:12px; }
.fms-table th, .fms-table td { text-align:left; padding:5px 7px; border-bottom:1px solid rgba(127,127,127,0.16); vertical-align:top; }
.fms-table tr:last-child td { border-bottom:none; }
.fms-table th { font-weight:600; opacity:0.7; font-size:11px; white-space:nowrap; }
.fms-code { font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:11px; opacity:0.62; word-break:break-all; }
.fms-ok { color:#22c55e; } .fms-warn { color:#f59e0b; } .fms-err { color:#ef4444; } .fms-info { color:#60a5fa; } .fms-muted-cell { opacity:0.68; }
.fms-mode-row { display:flex; flex-wrap:wrap; gap:8px; }
.fms-mode-btn { flex:1 1 210px; text-align:left; white-space:normal; padding:8px 10px; border-radius:10px; line-height:1.4; }
.fms-mode-btn.fms-active { border-color:var(--folium-accent, #8b5cf6); background:color-mix(in srgb, var(--folium-accent, #8b5cf6) 20%, transparent); }
.fms-field { display:flex; flex-direction:column; gap:3px; flex:1 1 220px; min-width:0; }
.fms-field-label { font-size:11px; opacity:0.7; }
.fms-field-hint { font-size:11px; opacity:0.58; }
.fms-shell { display:flex; width:100%; min-height:540px; border:1px solid rgba(127,127,127,0.3); border-radius:12px; overflow:hidden; background:var(--folium-bg, rgba(127,127,127,0.02)); box-sizing:border-box; }
.fms-sidebar { width:220px; flex:0 0 220px; box-sizing:border-box; border-right:1px solid rgba(127,127,127,0.3); padding:18px 14px 14px; display:flex; flex-direction:column; gap:18px; }
.fms-sidebar-nav { display:flex; flex-direction:column; gap:12px; }
.fms-side-tab { min-height:38px; padding:7px 12px; border-radius:10px; border:1px solid rgba(127,127,127,0.35); background:transparent; color:inherit; font:inherit; cursor:pointer; }
.fms-side-tab.fms-active { background:rgba(127,127,127,0.22); border-color:rgba(127,127,127,0.5); font-weight:600; }
.fms-side-tab:disabled { opacity:0.55; cursor:default; }
.fms-sidebar-footer { margin-top:auto; text-align:center; font-size:11px; line-height:1.5; opacity:0.72; }
.fms-main { flex:1 1 auto; min-width:0; position:relative; display:flex; flex-direction:column; gap:16px; padding:24px 28px 92px; box-sizing:border-box; }
.fms-main-title { font-size:28px; font-weight:700; line-height:1.2; margin:0; letter-spacing:-0.01em; }
.fms-sub-tabs { display:flex; gap:10px; flex-wrap:wrap; }
.fms-sub-tab { min-width:112px; min-height:38px; padding:6px 16px; border-radius:10px; border:1px solid rgba(127,127,127,0.35); background:transparent; color:inherit; font:inherit; cursor:pointer; }
.fms-sub-tab.fms-active { background:rgba(127,127,127,0.22); border-color:rgba(127,127,127,0.5); font-weight:600; }
.fms-sub-tab:disabled { opacity:0.55; cursor:default; }
.fms-view { display:flex; flex-direction:column; gap:14px; flex:1; min-height:0; }
.fms-sync-panel { display:flex; flex-direction:column; gap:14px; flex:1; min-height:0; }
.fms-sync-panel > .fms-view { flex:0 0 auto; }
.fms-empty { flex:1; min-height:260px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; opacity:0.85; text-align:center; }
.fms-empty-face { font-size:34px; line-height:1; font-weight:600; letter-spacing:1px; }
.fms-empty-text { font-size:22px; font-weight:600; }
.fms-refresh-btn { position:absolute; right:26px; bottom:22px; width:54px; height:54px; border-radius:50%; border:1px solid rgba(127,127,127,0.35); background:rgba(127,127,127,0.12); color:inherit; font-size:26px; line-height:1; cursor:pointer; display:flex; align-items:center; justify-content:center; padding:0; }
.fms-refresh-btn:hover { background:rgba(127,127,127,0.22); }
.fms-refresh-btn:disabled { opacity:0.45; cursor:default; }
.fms-root.fms-compact .fms-shell { flex-direction:column; min-height:0; }
.fms-root.fms-compact .fms-sidebar { width:100%; flex:0 0 auto; border-right:0; border-bottom:1px solid rgba(127,127,127,0.3); padding:10px 12px; flex-direction:row; align-items:center; gap:10px; }
.fms-root.fms-compact .fms-sidebar-nav { flex-direction:row; gap:8px; flex:1; }
.fms-root.fms-compact .fms-side-tab { flex:1; min-height:32px; padding:4px 8px; }
.fms-root.fms-compact .fms-sidebar-footer { margin-top:0; text-align:right; white-space:nowrap; }
.fms-root.fms-compact .fms-main { padding:14px 14px 84px; }
.fms-root.fms-compact .fms-main-title { font-size:20px; }
.fms-input { font:inherit; font-size:12px; width:100%; box-sizing:border-box; padding:5px 8px; border-radius:8px; border:1px solid rgba(127,127,127,0.32); background:rgba(127,127,127,0.08); color:inherit; outline:none; }
.fms-input::placeholder { color:inherit; opacity:0.45; }
.fms-input:disabled { opacity:0.55; }
`;

// ---------------------------------------------------------------- 页面挂载

/**
 * 把「模组同步」页面挂到给定容器（首页整页 / 设置区块 / JES 附加组件栏共用），返回清理函数。
 * @param {Element} container
 * @param {{ variant?: 'page'|'tab'|'section', settings?: object, rpc?: Function, toast?: Function }} [options]
 */
export const mountSyncPage = (container, { variant = 'page', settings = null, rpc: rpcOption = null, toast: toastOption = null, secrets: secretsOption = null, icon: iconOption = null } = {}) => {
  const compact = variant === 'tab';
  const t = createTranslator(currentLocale());
  const rpc = typeof rpcOption === 'function' ? rpcOption : (name, payload) => Promise.resolve({ ok: false, error: `no-rpc:${name}` });
  const toast = typeof toastOption === 'function' ? toastOption : () => {};
  const secrets = secretsOption && typeof secretsOption.has === 'function' ? secretsOption : null;
  const root = el('div', {
    display: 'flex',
    flexDirection: 'column',
    gap: compact ? '10px' : '14px',
    width: '100%',
    maxWidth: compact ? 'none' : '1080px',
    margin: '0 auto',
    boxSizing: 'border-box',
    fontFamily: 'var(--folium-font, inherit)',
    fontSize: compact ? '12px' : '13px',
    lineHeight: '1.55',
  });
  root.className = compact ? 'fms-root fms-compact' : 'fms-root';
  const styleNode = document.createElement('style');
  styleNode.textContent = CSS_TEXT;
  root.append(styleNode);

  let busy = false;
  let completed = false;
  let loadingPlan = false;
  let loadToken = 0;
  let pendingDocument = null;
  let catalogState = null;
  let planItems = [];
  const statusCells = new Map();

  let currentMode = normalizeSyncMode(settings && typeof settings.get === 'function' ? settings.get().syncMode : DEFAULT_SYNC_MODE);
  let activeView = 'sync'; // 'sync' | 'settings'
  let activeSyncTab = 'sync'; // 'sync' | 'upload'
  let webdavPlanLoading = false;
  let webdavPlanToken = 0;
  let webdavManifest = null;
  let webdavPlanItems = [];
  let webdavCompleted = false;
  let webdavComputers = [];
  let webdavSelectedComputer = null;
  let webdavComputerButtons = [];
  let webdavUploadEntries = [];
  let webdavUploadSelected = new Set();
  let webdavUploadKnownIds = new Set();
  let webdavUploadCheckboxes = [];
  let webdavUploadToken = 0;
  let webdavUploadLoadError = '';
  let localComputerName = '';
  let disposed = false;
  const webdavStatusCells = new Map();
  let pendingMode = null;
  let retryButton = null;
  let webdavPasswordSet = false;
  let webdavBindingState = 'unknown';
  let webdavPasswordRefreshSeq = 0;
  let unsubscribeSettings = null;
  let unsubscribeSecrets = null;

  const isLocked = () => busy || loadingPlan || webdavPlanLoading;

  const settingsValues = () => {
    if (!settings || typeof settings.get !== 'function') return {};
    try {
      const values = settings.get();
      return values && typeof values === 'object' ? values : {};
    } catch {
      return {};
    }
  };

  const readAutoEnable = () => {
    const values = settingsValues();
    return values.autoEnable !== false;
  };

  const inputValue = (value, placeholder = '', type = 'text') => {
    const input = document.createElement('input');
    input.type = type;
    input.className = 'fms-input';
    input.value = value === null || value === undefined ? '' : String(value);
    if (placeholder) input.placeholder = placeholder;
    return input;
  };

  const field = (labelText, input, hintText = '') => el('div', { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1 1 220px', minWidth: '0' },
    el('div', { fontSize: '11px', opacity: '0.7' }, labelText),
    input,
    hintText ? el('div', { fontSize: '11px', opacity: '0.58' }, hintText) : null);

  /** 模组列表左侧的小图标：有预览图就显示；加载失败先试本地回退图，再退回首字母占位。 */
  const iconBox = (iconUrl, name, fallbackUrl = '') => {
    const box = el('div', { width: '34px', height: '34px', flex: '0 0 34px', borderRadius: '8px', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(127,127,127,0.16)', fontSize: '14px', fontWeight: '600', opacity: '0.9' });
    const label = String(name || '').trim().charAt(0).toUpperCase() || '?';
    if (typeof iconUrl === 'string' && iconUrl) {
      const img = el('img');
      img.setAttribute('alt', '');
      img.setAttribute('loading', 'lazy');
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'cover';
      img.style.display = 'block';
      let currentSrc = iconUrl;
      const showLetter = () => {
        try {
          img.remove();
        } catch {
          // 节点已不存在
        }
        setText(box, label);
      };
      img.addEventListener('error', () => {
        if (typeof fallbackUrl === 'string' && fallbackUrl && fallbackUrl !== currentSrc) {
          currentSrc = fallbackUrl;
          img.setAttribute('src', currentSrc);
          return;
        }
        showLetter();
      });
      img.setAttribute('src', currentSrc);
      box.append(img);
    } else {
      box.append(el('span', null, label));
    }
    return box;
  };

  const itemNeedsSync = (item) => Boolean(item) && (item.action === 'install' || item.action === 'update'
    || ((item.action === 'uptodate' || item.action === 'newer' || item.action === 'not-found')
      && Boolean(item.installedVersion) && readAutoEnable()
      && ((item.enabled === true && !item.currentlyEnabled) || (item.enabled === false && item.currentlyEnabled))));

  // ---- 外框：左侧导航 + 右侧内容
  const cardStyle = {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: compact ? '10px 11px' : '12px 14px',
    borderRadius: compact ? '10px' : '12px',
    border: '1px solid rgba(127,127,127,0.28)',
    background: 'rgba(127,127,127,0.06)',
  };
  const rowStyle = { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'flex-end' };

  const shell = el('div');
  shell.className = 'fms-shell';
  const sidebar = el('aside');
  sidebar.className = 'fms-sidebar';
  sidebar.setAttribute('data-section', 'sidebar');
  const sidebarNav = el('div');
  sidebarNav.className = 'fms-sidebar-nav';
  const navSyncButton = button(t('nav.sync'));
  navSyncButton.className = 'fms-side-tab fms-active';
  navSyncButton.setAttribute('data-nav', 'sync');
  const navSettingsButton = button(t('nav.settings'));
  navSettingsButton.className = 'fms-side-tab';
  navSettingsButton.setAttribute('data-nav', 'settings');
  sidebarNav.append(navSyncButton, navSettingsButton);
  const sidebarFooter = el('div');
  sidebarFooter.className = 'fms-sidebar-footer';
  sidebarFooter.append(
    el('div', null, t('sidebar.version', { version: MOD_VERSION })),
    el('div', null, t('sidebar.by', { author: 'Minecraftmc22' })),
  );
  sidebar.append(sidebarNav, sidebarFooter);

  const main = el('div');
  main.className = 'fms-main';
  const mainTitle = el('div', null, t('title'));
  mainTitle.className = 'fms-main-title';

  const syncWorkspace = el('div');
  syncWorkspace.className = 'fms-view';
  syncWorkspace.setAttribute('data-view', 'sync');
  const subTabs = el('div');
  subTabs.className = 'fms-sub-tabs';
  const syncTabButton = button(t('sync.tab.sync'));
  syncTabButton.className = 'fms-sub-tab fms-active';
  syncTabButton.setAttribute('data-sync-tab', 'sync');
  const uploadTabButton = button(t('sync.tab.upload'));
  uploadTabButton.className = 'fms-sub-tab';
  uploadTabButton.setAttribute('data-sync-tab', 'upload');
  subTabs.append(syncTabButton, uploadTabButton);
  syncWorkspace.append(subTabs);
  const syncPanel = el('div');
  syncPanel.className = 'fms-sync-panel';
  syncPanel.setAttribute('data-sync-panel', 'sync');
  const uploadPanel = el('div');
  uploadPanel.className = 'fms-view';
  uploadPanel.setAttribute('data-sync-panel', 'upload');
  syncWorkspace.append(syncPanel, uploadPanel);

  const settingsWorkspace = el('div');
  settingsWorkspace.className = 'fms-view';
  settingsWorkspace.setAttribute('data-view', 'settings');

  // ---- 同步方式选择 + 通用设置（设置页）
  const modeCard = el('div', cardStyle);
  modeCard.className = 'fms-card';
  modeCard.setAttribute('data-section', 'mode');
  const modeButtons = {};
  const makeModeButton = (mode, labelKey) => {
    const node = button(t(labelKey));
    node.className = 'fms-btn fms-mode-btn';
    node.setAttribute('data-mode', mode);
    node.addEventListener('click', () => setMode(mode));
    modeButtons[mode] = node;
    return node;
  };
  const autoEnableButton = button('');
  autoEnableButton.setAttribute('data-action', 'auto-enable');
  autoEnableButton.addEventListener('click', () => {
    if (isLocked() || !settings || typeof settings.set !== 'function') return;
    settings.set({ autoEnable: !readAutoEnable() });
    refreshAutoEnableButton();
    syncButtons();
  });
  modeCard.append(
    el('div', { fontSize: '14px', fontWeight: '600' }, t('mode.title')),
    el('div', { fontSize: '12px', opacity: '0.68' }, t('mode.hint')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px' },
      makeModeButton('webdav-mods', 'mode.webdavMods'),
      makeModeButton('json', 'mode.json'),
      makeModeButton('webdav-json', 'mode.webdavJson')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, autoEnableButton),
  );

  // ---- WebDAV 配置（设置页；方式一 / 三显示）
  const webdavCard = el('div', cardStyle);
  webdavCard.className = 'fms-card';
  webdavCard.setAttribute('data-section', 'webdav-config');
  const webdavUrlInput = inputValue('', 'https://dav.example.com/dav/');
  webdavUrlInput.setAttribute('data-field', 'webdav-url');
  const webdavUserInput = inputValue('');
  webdavUserInput.setAttribute('data-field', 'webdav-user');
  const webdavPasswordInput = inputValue('', '', 'password');
  webdavPasswordInput.setAttribute('data-field', 'webdav-password');
  const webdavDirInput = inputValue(WEBDAV_DIR_DEFAULT);
  webdavDirInput.setAttribute('data-field', 'webdav-dir');
  const webdavPasswordState = el('div', { fontSize: '11px', opacity: '0.58' }, '');
  webdavPasswordInput.addEventListener('input', () => syncButtons());
  const webdavFeedback = el('div', { fontSize: '12px' }, '');
  const saveWebdavButton = button(t('webdav.save'), true);
  saveWebdavButton.setAttribute('data-action', 'webdav-save');
  const clearWebdavPasswordButton = button(t('webdav.clearPassword'));
  clearWebdavPasswordButton.setAttribute('data-action', 'webdav-clear-password');
  const confirmWebdavPasswordButton = button(t('webdav.confirmPassword'));
  confirmWebdavPasswordButton.setAttribute('data-action', 'webdav-confirm-password');
  confirmWebdavPasswordButton.style.display = 'none';
  webdavCard.append(
    el('div', { fontSize: '14px', fontWeight: '600' }, t('webdav.configTitle')),
    el('div', { fontSize: '12px', opacity: '0.68' }, t('webdav.configHint')),
    el('div', rowStyle,
      field(t('webdav.url'), webdavUrlInput),
      field(t('webdav.user'), webdavUserInput)),
    el('div', rowStyle,
      el('div', { display: 'flex', flexDirection: 'column', gap: '3px', flex: '1 1 220px', minWidth: '0' },
        el('div', { fontSize: '11px', opacity: '0.7' }, t('webdav.password')),
        webdavPasswordInput,
        webdavPasswordState),
      field(t('webdav.dir'), webdavDirInput)),
    el('div', { fontSize: '11px', opacity: '0.58' }, t('webdav.dirHint')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, saveWebdavButton, clearWebdavPasswordButton, confirmWebdavPasswordButton),
    webdavFeedback,
  );
  settingsWorkspace.append(modeCard, webdavCard);

  // ---- 导出卡（上传模组页，非方式一）
  const exportCard = el('div', cardStyle);
  exportCard.className = 'fms-card';
  exportCard.setAttribute('data-section', 'export');
  const exportSummary = el('div', { fontSize: '12px', opacity: '0.68' }, '…');
  const exportButton = button(t('export.button'), true);
  const copyButton = button(t('export.copy'));
  exportCard.append(
    el('div', { fontSize: '14px', fontWeight: '600' }, t('export.title')),
    exportSummary,
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, exportButton, copyButton),
  );

  // ---- 同步模组（方式二 / 三：JSON 文件 / WebDAV JSON + 官方市场计划区）
  const importCard = el('div');
  importCard.className = 'fms-view';
  importCard.setAttribute('data-section', 'import');
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = '.json,application/json';
  fileInput.style.display = 'none';
  fileInput.setAttribute('data-field', 'file-input');
  const chooseButton = button(t('import.choose'));
  chooseButton.setAttribute('data-action', 'choose-file');
  const importIntro = el('div', { display: 'flex', flexDirection: 'column', gap: '4px' },
    el('div', { fontSize: '14px', fontWeight: '600' }, t('import.title')),
    el('div', { fontSize: '12px', opacity: '0.68' }, t('import.hint')));
  importIntro.setAttribute('data-section', 'import-intro');
  const fileMeta = el('div', { fontSize: '12px', opacity: '0.7' }, '');
  const fileError = el('div', { fontSize: '12px' }, '');
  const catalogBox = el('div', { display: 'flex', flexDirection: 'column', gap: '6px' });
  const planHost = el('div', { display: 'flex', flexDirection: 'column', gap: '8px' });
  planHost.setAttribute('data-section', 'import-plan');
  const bridgeNote = el('div', { fontSize: '12px', display: 'none' }, t('import.noBridge'));
  bridgeNote.className = 'fms-warn';
  const tableHost = el('div', { overflowX: 'auto' });
  tableHost.className = 'fms-scroll';
  const startButton = button(t('import.start', { count: 0 }), true);
  startButton.disabled = true;
  startButton.setAttribute('data-action', 'start-import');
  const summaryEl = el('div', { fontSize: '12px', opacity: '0.82', whiteSpace: 'pre-wrap' }, '');
  const confirmHint = el('div', { fontSize: '12px', opacity: '0.62' }, t('import.confirmHint'));
  const uploadJsonButton = button(t('wdJson.uploadButton'));
  uploadJsonButton.setAttribute('data-action', 'json-upload');
  const fetchJsonButton = button(t('wdJson.fetchButton'));
  fetchJsonButton.setAttribute('data-action', 'json-fetch');
  const wdJsonMessage = el('div', { fontSize: '12px' }, '');
  const wdJsonUploadMessage = el('div', { fontSize: '12px' }, '');
  const wdJsonSyncBlock = el('div', cardStyle);
  wdJsonSyncBlock.className = 'fms-card';
  wdJsonSyncBlock.setAttribute('data-section', 'webdav-json');
  wdJsonSyncBlock.append(
    el('div', { fontSize: '12px', opacity: '0.68' }, t('wdJson.hint')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, fetchJsonButton),
    wdJsonMessage,
  );
  planHost.append(tableHost, el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, startButton), summaryEl, confirmHint);
  importCard.append(
    wdJsonSyncBlock,
    importIntro,
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, chooseButton, fileMeta, fileInput),
    fileError,
    catalogBox,
    bridgeNote,
    planHost,
  );

  // ---- 上传模组页（方式三：上传当前 JSON；方式一：上传全部模组；方式二：导出 JSON）
  const wdJsonUploadBlock = el('div', cardStyle);
  wdJsonUploadBlock.className = 'fms-card';
  wdJsonUploadBlock.setAttribute('data-section', 'webdav-json-upload');
  wdJsonUploadBlock.append(
    el('div', { fontSize: '14px', fontWeight: '600' }, t('wdJson.uploadTitle')),
    el('div', { fontSize: '12px', opacity: '0.68' }, t('wdJson.hint')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, uploadJsonButton),
    wdJsonUploadMessage,
  );

  // ---- 方式一：WebDAV 同步所有模组（同步页 + 上传页）
  const wdModsCard = el('div');
  wdModsCard.className = 'fms-view';
  wdModsCard.setAttribute('data-section', 'webdav-mods');
  const wdUploadLocation = el('div', { fontSize: '12px', opacity: '0.68' }, '');
  const wdUploadSummary = el('div', { fontSize: '12px', opacity: '0.68' }, '…');
  const wdUploadSelectAllInput = document.createElement('input');
  wdUploadSelectAllInput.type = 'checkbox';
  wdUploadSelectAllInput.checked = true;
  wdUploadSelectAllInput.setAttribute('data-field', 'wd-upload-select-all');
  const wdUploadSelectAll = el('label', { display: 'flex', gap: '6px', alignItems: 'center', cursor: 'pointer', fontSize: '12px' },
    wdUploadSelectAllInput, el('span', null, t('wdMods.uploadSelectAll')));
  const wdUploadList = el('div', { display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '300px', overflowY: 'auto', paddingRight: '4px' });
  wdUploadList.setAttribute('data-section', 'webdav-upload-list');
  const wdUploadButton = button(t('wdMods.uploadButton', { count: 0 }), true);
  wdUploadButton.setAttribute('data-action', 'wd-upload');
  const wdUploadMessage = el('div', { fontSize: '12px' }, '');
  const wdUploadCard = el('div', cardStyle);
  wdUploadCard.className = 'fms-card';
  wdUploadCard.setAttribute('data-section', 'webdav-mods-upload');
  wdUploadCard.append(
    el('div', { fontSize: '14px', fontWeight: '600' }, t('wdMods.title')),
    el('div', { fontSize: '12px', opacity: '0.68' }, t('wdMods.hint')),
    wdUploadLocation,
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', justifyContent: 'space-between' }, wdUploadSelectAll, wdUploadSummary),
    wdUploadList,
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, wdUploadButton),
    wdUploadMessage,
  );
  const wdFetchButton = button(t('wdMods.fetchButton'));
  wdFetchButton.setAttribute('data-action', 'wd-fetch');
  const wdFetchMeta = el('div', { fontSize: '12px', opacity: '0.7' }, '');
  const wdFetchMessage = el('div', { fontSize: '12px' }, '');
  const wdComputerBox = el('div', { display: 'none', flexDirection: 'column', gap: '6px' });
  wdComputerBox.setAttribute('data-section', 'webdav-computers');
  const wdComputerTitle = el('div', { fontSize: '12px', opacity: '0.68' }, t('wdMods.computersTitle'));
  const wdComputerRow = el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' });
  wdComputerBox.append(wdComputerTitle, wdComputerRow);
  const wdBridgeNote = el('div', { fontSize: '12px', display: 'none' }, t('import.noBridge'));
  wdBridgeNote.className = 'fms-warn';
  const wdTableHost = el('div', { overflowX: 'auto' });
  wdTableHost.className = 'fms-scroll';
  const wdStartButton = button(t('wdMods.startButton', { count: 0 }), true);
  wdStartButton.disabled = true;
  wdStartButton.setAttribute('data-action', 'wd-start');
  const wdSummaryEl = el('div', { fontSize: '12px', opacity: '0.82', whiteSpace: 'pre-wrap' }, '');
  const wdFetchCard = el('div', cardStyle);
  wdFetchCard.className = 'fms-card';
  wdFetchCard.append(
    el('div', { fontSize: '12px', opacity: '0.68' }, t('wdMods.hint')),
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, wdFetchButton, wdFetchMeta),
    wdComputerBox,
    wdFetchMessage,
  );
  const wdConfirmHint = el('div', { fontSize: '12px', opacity: '0.62' }, t('import.confirmHint'));
  const wdPlanHost = el('div', { display: 'flex', flexDirection: 'column', gap: '8px' });
  wdPlanHost.setAttribute('data-section', 'webdav-plan');
  wdPlanHost.append(
    wdTableHost,
    el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, wdStartButton),
    wdSummaryEl,
    wdConfirmHint,
  );
  wdModsCard.append(wdFetchCard, wdBridgeNote, wdPlanHost);

  // ---- 空状态 + 右下角刷新
  const syncEmpty = el('div');
  syncEmpty.className = 'fms-empty';
  syncEmpty.setAttribute('data-section', 'sync-empty');
  syncEmpty.append(
    el('div', { fontSize: '34px', lineHeight: '1', fontWeight: '600', letterSpacing: '1px' }, ':('),
    el('div', { fontSize: '22px', fontWeight: '600' }, t('sync.empty')),
  );
  const refreshButton = button('↻');
  refreshButton.className = 'fms-refresh-btn';
  refreshButton.setAttribute('data-action', 'refresh-sync');
  refreshButton.setAttribute('aria-label', t('sync.refresh'));
  refreshButton.title = t('sync.refresh');
  if (typeof iconOption === 'function') {
    let iconPromise = null;
    try {
      iconPromise = iconOption('refresh-cw', { size: 24 });
    } catch {
      iconPromise = null;
    }
    if (iconPromise && typeof iconPromise.then === 'function') {
      iconPromise.then((svg) => {
        if (!svg || !refreshButton.isConnected) return;
        try {
          refreshButton.replaceChildren(svg);
        } catch {
          // 保持按钮里的刷新字形兜底
        }
      }).catch(() => { /* 图标是锦上添花，拿不到就保留字形 */ });
    }
  }

  syncPanel.append(importCard, wdModsCard, syncEmpty);
  uploadPanel.append(wdUploadCard, exportCard, wdJsonUploadBlock);
  main.append(mainTitle, syncWorkspace, settingsWorkspace, refreshButton);
  shell.append(sidebar, main);
  root.append(shell);

  const refreshUploadLocation = () => {
    setText(wdUploadLocation, t('wdMods.uploadFolder', { computer: localComputerName || t('wdMods.computerPending') }));
  };

  const selectedUploadCount = () => webdavUploadEntries.filter((entry) => webdavUploadSelected.has(entry.id)).length;

  const updateUploadSelectionUI = () => {
    const total = webdavUploadEntries.length;
    const selected = selectedUploadCount();
    wdUploadSelectAllInput.checked = total > 0 && selected === total;
    wdUploadSelectAllInput.disabled = isLocked() || total === 0 || Boolean(webdavUploadLoadError);
    setText(wdUploadSummary, webdavUploadLoadError || (total > 0 ? t('wdMods.uploadSummary', { selected, total }) : t('wdMods.uploadEmpty')));
    wdUploadButton.disabled = isLocked() || selected === 0 || Boolean(webdavUploadLoadError);
    wdUploadButton.textContent = t('wdMods.uploadButton', { count: selected });
    webdavUploadCheckboxes.forEach(({ input, id }) => {
      input.checked = webdavUploadSelected.has(id);
      input.disabled = isLocked() || Boolean(webdavUploadLoadError);
    });
  };

  const renderUploadList = () => {
    clearNode(wdUploadList);
    webdavUploadCheckboxes = [];
    if (!webdavUploadEntries.length) return;
    webdavUploadEntries.forEach((entry) => {
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = webdavUploadSelected.has(entry.id);
      checkbox.setAttribute('data-mod-id', entry.id);
      checkbox.disabled = isLocked();
      checkbox.addEventListener('change', () => {
        if (isLocked()) {
          checkbox.checked = webdavUploadSelected.has(entry.id);
          return;
        }
        if (checkbox.checked) webdavUploadSelected.add(entry.id);
        else webdavUploadSelected.delete(entry.id);
        updateUploadSelectionUI();
      });
      webdavUploadCheckboxes.push({ input: checkbox, id: entry.id });
      const enabledKey = entry.enabled === null ? 'common.unknown' : (entry.enabled ? 'common.enabled' : 'common.disabled');
      const badge = el('span', { fontSize: '11px', flex: '0 0 auto' }, t(enabledKey));
      badge.className = entry.enabled === true ? 'fms-ok' : 'fms-muted-cell';
      const row = el('label', { display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 8px', border: '1px solid rgba(127,127,127,0.22)', borderRadius: '8px', background: 'rgba(127,127,127,0.04)', cursor: 'pointer' },
        checkbox,
        iconBox(entry.icon, entry.name || entry.id),
        el('div', { display: 'flex', flexDirection: 'column', gap: '2px', flex: '1 1 auto', minWidth: '0' },
          el('div', { fontWeight: '600', fontSize: '13px' }, entry.name || entry.id),
          el('div', { fontSize: '11px', opacity: '0.62', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-all' }, `${entry.id} · v${entry.version || '—'}`)),
        badge);
      wdUploadList.append(row);
    });
  };

  const renderWebdavComputers = () => {
    clearNode(wdComputerRow);
    webdavComputerButtons = [];
    if (!webdavComputers.length) {
      wdComputerBox.style.display = 'none';
      return;
    }
    wdComputerBox.style.display = '';
    webdavComputers.forEach((computer) => {
      const label = computer === localComputerName ? `${computer}${t('wdMods.localMark')}` : computer;
      const btn = button(label);
      btn.className = computer === webdavSelectedComputer ? 'fms-btn fms-primary' : 'fms-btn';
      btn.setAttribute('data-computer', computer);
      btn.disabled = isLocked();
      btn.addEventListener('click', () => {
        if (isLocked()) return;
        void runWebdavFetch(computer);
      });
      webdavComputerButtons.push(btn);
      wdComputerRow.append(btn);
    });
  };

  const setLocalComputerName = (name) => {
    if (typeof name !== 'string' || !name || name === localComputerName) return;
    localComputerName = name;
    refreshUploadLocation();
    renderWebdavComputers();
  };

  const syncButtons = () => {
    const locked = isLocked();
    const actionable = planItems.filter(itemNeedsSync).length;
    const wdActionable = webdavPlanItems.filter(itemNeedsSync).length;
    navSyncButton.disabled = locked;
    navSettingsButton.disabled = locked;
    syncTabButton.disabled = locked;
    uploadTabButton.disabled = locked;
    refreshButton.disabled = locked;
    exportButton.disabled = locked;
    copyButton.disabled = locked;
    for (const mode of SYNC_MODES) modeButtons[mode].disabled = locked;
    autoEnableButton.disabled = locked;
    for (const input of [webdavUrlInput, webdavUserInput, webdavPasswordInput, webdavDirInput]) input.disabled = locked;
    saveWebdavButton.disabled = locked;
    clearWebdavPasswordButton.disabled = locked;
    confirmWebdavPasswordButton.disabled = locked || webdavPasswordInput.value.length > 0
      || !(webdavBindingState === 'unbound' || webdavBindingState === 'mismatch');
    chooseButton.disabled = locked;
    startButton.disabled = busy || completed || loadingPlan || !catalogState || !pendingDocument || actionable === 0;
    startButton.textContent = actionable > 0 ? t('import.start', { count: actionable }) : t('import.nothing');
    uploadJsonButton.disabled = locked;
    fetchJsonButton.disabled = locked;
    updateUploadSelectionUI();
    webdavComputerButtons.forEach((btn) => { btn.disabled = locked; });
    wdFetchButton.disabled = locked;
    wdStartButton.disabled = locked || webdavCompleted || !webdavManifest || !webdavSelectedComputer || wdActionable === 0;
    wdStartButton.textContent = wdActionable > 0 ? t('wdMods.startButton', { count: wdActionable }) : t('wdMods.nothing');
    if (retryButton) retryButton.disabled = locked;
    if (pendingMode !== null && !locked) queueMicrotask(applyPendingMode);
    updateSyncEmptyState();
  };

  /** 同步列表为空时显示空状态；有列表时把对应计划区露出来。 */
  const updateSyncEmptyState = () => {
    const mode = normalizeSyncMode(currentMode);
    const isSyncTab = activeView === 'sync' && activeSyncTab === 'sync';
    const hasPlan = mode === 'webdav-mods' ? webdavPlanItems.length > 0 : planItems.length > 0;
    const loading = mode === 'webdav-mods' ? webdavPlanLoading : loadingPlan;
    syncEmpty.style.display = isSyncTab && !hasPlan && !loading ? '' : 'none';
    if (mode === 'json') importIntro.style.display = hasPlan ? 'none' : '';
    if (mode === 'webdav-mods') {
      wdPlanHost.style.display = hasPlan ? 'flex' : 'none';
      planHost.style.display = 'none';
    } else {
      planHost.style.display = hasPlan ? 'flex' : 'none';
      wdPlanHost.style.display = 'none';
    }
  };

  const paintStatusCell = (cell, patch) => {
    if (!cell) return;
    setText(cell, t(patch.statusKey, patch.params || {}));
    const tone = patch.tone || 'muted';
    cell.className = tone === 'ok' ? 'fms-ok' : tone === 'warn' ? 'fms-warn' : tone === 'err' ? 'fms-err' : tone === 'info' ? 'fms-info' : 'fms-muted-cell';
  };

  const setFeedback = (node, text, tone = '') => {
    setText(node, text);
    node.className = tone === 'err' ? 'fms-err' : tone === 'ok' ? 'fms-ok' : tone === 'warn' ? 'fms-warn' : tone === 'info' ? 'fms-info' : '';
  };

  const refreshConfirmHints = () => {
    const hint = t(readAutoEnable() ? 'import.confirmHint' : 'import.confirmHintOff');
    setText(confirmHint, hint);
    setText(wdConfirmHint, hint);
  };

  const refreshAutoEnableButton = () => {
    const separator = t.locale === 'zh-CN' ? '：' : ': ';
    setText(autoEnableButton, `${t('settings.autoEnable')}${separator}${readAutoEnable() ? t('toggle.on') : t('toggle.off')}`);
    refreshConfirmHints();
  };

  const refreshWebdavForm = () => {
    if (!settings) return;
    const values = settingsValues();
    if (typeof document === 'undefined' || document.activeElement !== webdavUrlInput) {
      webdavUrlInput.value = String(values.webdavUrl ?? '');
    }
    if (typeof document === 'undefined' || document.activeElement !== webdavUserInput) {
      webdavUserInput.value = String(values.webdavUser ?? '');
    }
    if (typeof document === 'undefined' || document.activeElement !== webdavDirInput) {
      webdavDirInput.value = String(values.webdavDir ?? WEBDAV_DIR_DEFAULT);
    }
  };

  const refreshWebdavPasswordState = async () => {
    const seq = ++webdavPasswordRefreshSeq;
    // 先向宿主确认密钥是否真的不存在：has 只有明确 false 才是「确认未设置」；
    // 抛错 / 不可用 / 返回非布尔都表示状态未知，绝不能按未设置放行匿名请求。
    let presence = 'unknown';
    if (secrets && typeof secrets.has === 'function') {
      try {
        const has = await secrets.has(WEBDAV_SECRET_KEY);
        if (has === true) presence = 'present';
        else if (has === false) presence = 'absent';
      } catch {
        presence = 'unknown';
      }
    }
    if (seq !== webdavPasswordRefreshSeq) return;

    let state = 'unreadable';
    if (presence === 'absent') {
      webdavPasswordSet = false;
      state = 'none';
    } else if (presence === 'present') {
      webdavPasswordSet = true;
      const values = settingsValues();
      const normalized = normalizeWebdavConfig({
        url: values.webdavUrl,
        user: values.webdavUser,
        dir: values.webdavDir,
      });
      if (!normalized.ok) {
        state = 'mismatch';
      } else {
        let res;
        try {
          res = await rpc('webdav.passwordStatus', { config: normalized.config });
        } catch (error) {
          res = { ok: false, error: String(error?.message || error) };
        }
        if (seq !== webdavPasswordRefreshSeq) return;
        if (res && res.ok === true) {
          if (res.state === 'bound' || res.state === 'unbound' || res.state === 'mismatch' || res.state === 'unreadable') {
            state = res.state;
          } else if (res.state === 'none') {
            // 本地 has 明确说有密码，主进程却说 none：可能是解密暂时失败或两边状态不一致。
            // 不能清除「已保存」标记或放行匿名请求，按暂时无法读取处理。
            state = 'unreadable';
          } else {
            state = 'unreadable';
          }
        } else {
          // 状态核对失败时不能当作未设置放行；提示重试并继续阻止 WebDAV 请求。
          state = 'unreadable';
        }
      }
    } else {
      // has 失败 / 返回未知：保留已有界面状态，但禁止把这次结果当成未设置。
      state = 'unreadable';
    }
    webdavBindingState = state;
    const stateKey = state === 'bound'
      ? 'webdav.passwordSet'
      : state === 'unbound'
        ? 'webdav.passwordNeedsBinding'
        : state === 'mismatch'
          ? 'webdav.passwordBindingMismatch'
          : state === 'unreadable'
            ? 'webdav.passwordUnreadable'
            : 'webdav.passwordUnset';
    setText(webdavPasswordState, t(stateKey));
    webdavPasswordInput.placeholder = webdavPasswordSet ? t('webdav.passwordSaved') : '';
    confirmWebdavPasswordButton.style.display = (state === 'unbound' || state === 'mismatch') ? '' : 'none';
    syncButtons();
  };

  /** 只有确认未设置（none）或密码绑定核对通过（bound）才允许请求；未知/读不到一律暂停。 */
  const webdavPasswordReady = () => webdavBindingState === 'none' || webdavBindingState === 'bound';
  const webdavPasswordBlockedError = () => (
    webdavBindingState === 'unreadable' || webdavBindingState === 'unknown'
      ? 'webdav-password-unreadable'
      : 'webdav-password-unbound'
  );

  const commitWebdavForm = async () => {
    const normalized = normalizeWebdavConfig({
      url: webdavUrlInput.value,
      user: webdavUserInput.value,
      dir: webdavDirInput.value,
    });
    if (!normalized.ok) return normalized;
    const typedPassword = webdavPasswordInput.value;
    if (typedPassword.length > 0) {
      if (!secrets || typeof secrets.set !== 'function') {
        return { ok: false, error: 'webdav-secrets-unavailable' };
      }
      try {
        await secrets.set(WEBDAV_SECRET_KEY, typedPassword);
      } catch (error) {
        return { ok: false, error: String(error && error.message ? error.message : error) };
      }
      // 密码写入后让主进程把它与规范化地址/账号/哈希绑定；失败就清掉刚写入的密码，
      // 避免留下无法核对来源的凭据。
      let boundRes;
      try {
        boundRes = await rpc('webdav.bindPassword', { config: normalized.config });
      } catch (error) {
        boundRes = { ok: false, error: String(error && error.message ? error.message : error) };
      }
      if (!boundRes || boundRes.ok !== true) {
        try { await secrets.set(WEBDAV_SECRET_KEY, null); } catch { /* 清理失败时主进程也会因绑定不匹配拒绝发送 */ }
        await refreshWebdavPasswordState();
        return { ok: false, error: (boundRes && boundRes.error) || 'webdav-binding-write-failed' };
      }
      webdavPasswordInput.value = '';
    }
    if (settings && typeof settings.set === 'function') {
      settings.set({ webdavUrl: normalized.config.url, webdavUser: normalized.config.user, webdavDir: normalized.config.dir });
    }
    await refreshWebdavPasswordState();
    return { ok: true, config: normalized.config };
  };

  saveWebdavButton.addEventListener('click', async () => {
    if (isLocked()) return;
    busy = true;
    syncButtons();
    try {
      const res = await commitWebdavForm();
      if (!res.ok) {
        setFeedback(webdavFeedback, t('webdav.saveFailed', { error: describeError(res.error, t) }), 'err');
        return;
      }
      setFeedback(webdavFeedback, t('webdav.saved'), 'ok');
      toast(t('webdav.saved'), 'success');
    } finally {
      busy = false;
      syncButtons();
    }
  });

  clearWebdavPasswordButton.addEventListener('click', async () => {
    if (isLocked()) return;
    if (!secrets || typeof secrets.set !== 'function') {
      setFeedback(webdavFeedback, t('webdav.secretsUnavailable'), 'err');
      return;
    }
    busy = true;
    syncButtons();
    try {
      await secrets.set(WEBDAV_SECRET_KEY, null);
      if (typeof secrets.set === 'function') {
        try { await secrets.set(WEBDAV_BINDING_SECRET_KEY, null); } catch { /* 密码已清，残留绑定记录无法再被使用 */ }
      }
      await refreshWebdavPasswordState();
      setFeedback(webdavFeedback, t('webdav.passwordCleared'), 'ok');
      toast(t('webdav.passwordCleared'), 'success');
    } catch (error) {
      setFeedback(webdavFeedback, t('webdav.saveFailed', { error: describeError(String(error?.message || error), t) }), 'err');
    } finally {
      busy = false;
      syncButtons();
    }
  });

  confirmWebdavPasswordButton.addEventListener('click', async () => {
    if (isLocked() || webdavPasswordInput.value.length > 0) return;
    busy = true;
    syncButtons();
    try {
      const normalized = normalizeWebdavConfig({
        url: webdavUrlInput.value,
        user: webdavUserInput.value,
        dir: webdavDirInput.value,
      });
      if (!normalized.ok) {
        setFeedback(webdavFeedback, t('webdav.confirmFailed', { error: describeError(normalized.error, t) }), 'err');
        return;
      }
      let res;
      try {
        res = await rpc('webdav.bindPassword', { config: normalized.config });
      } catch (error) {
        res = { ok: false, error: String(error?.message || error) };
      }
      if (!res || res.ok !== true) {
        setFeedback(webdavFeedback, t('webdav.confirmFailed', { error: describeError(res && res.error, t) }), 'err');
        return;
      }
      if (settings && typeof settings.set === 'function') {
        settings.set({ webdavUrl: normalized.config.url, webdavUser: normalized.config.user, webdavDir: normalized.config.dir });
      }
      await refreshWebdavPasswordState();
      setFeedback(webdavFeedback, t('webdav.passwordBound'), 'ok');
      toast(t('webdav.passwordBound'), 'success');
    } finally {
      busy = false;
      syncButtons();
    }
  });

  // ---- 导出
  const gatherEntries = async ({ withIcons = false } = {}) => {
    const installedRes = withIcons ? await rpc('sync.installed', { icons: true }) : await rpc('sync.installed');
    if (!installedRes || installedRes.ok !== true) throw new Error((installedRes && installedRes.error) || 'installed-unavailable');
    const hostState = await readHostModsStrict();
    if (!hostState.ok) throw new Error(hostState.error || 'host-mods-unavailable');
    const hostMods = hostState.mods;
    const hostById = new Map(hostMods.map((item) => [item && item.id, item]));
    const installed = Array.isArray(installedRes.mods) ? installedRes.mods : [];
    return {
      installed,
      entries: installed.map((item) => {
        const entry = { id: item.id, version: item.version, enabled: Boolean(hostById.get(item.id) && hostById.get(item.id).enabled) };
        if (withIcons && typeof item.icon === 'string' && item.icon) entry.icon = item.icon;
        return entry;
      }),
      computer: typeof installedRes.computer === 'string' ? installedRes.computer : '',
    };
  };

  const refreshExportSummary = async () => {
    try {
      const res = await rpc('sync.installed');
      const count = res && res.ok && Array.isArray(res.mods) ? res.mods.length : 0;
      setText(exportSummary, count > 0 ? t('export.summary', { count }) : t('export.empty'));
    } catch (error) {
      setText(exportSummary, t('export.failed', { error: describeError(String(error?.message || error), t) }));
    }
  };

  exportButton.addEventListener('click', async () => {
    if (isLocked()) return;
    busy = true;
    syncButtons();
    try {
      const { entries } = await gatherEntries();
      const text = serializeModList(entries);
      downloadText(root, text, t('export.fileName', { stamp: stampOf(new Date()) }));
      toast(t('export.done', { count: entries.length }), 'success');
    } catch (error) {
      toast(t('export.failed', { error: describeError(String(error?.message || error), t) }), 'error');
    } finally {
      busy = false;
      syncButtons();
    }
  });

  copyButton.addEventListener('click', async () => {
    if (isLocked()) return;
    try {
      const { entries } = await gatherEntries();
      const ok = await copyTextToClipboard(serializeModList(entries));
      toast(ok ? t('export.copied') : t('export.copyFailed'), ok ? 'success' : 'error');
    } catch (error) {
      toast(t('export.failed', { error: describeError(String(error?.message || error), t) }), 'error');
    }
  });

  // ---- 导入：文件 → 计划 → 执行
  const actionLabel = (item) => {
    switch (item.action) {
      case 'install': return t('import.action.install');
      case 'update': return t('import.action.update');
      case 'uptodate': return t('import.action.uptodate');
      case 'newer': return t('import.action.newer');
      default: return t('import.action.notFound');
    }
  };

  const updateStatus = (item, patch) => {
    const cell = statusCells.get(item.id);
    if (!cell) return;
    const text = t(patch.statusKey, patch.params || {});
    setText(cell, text);
    const tone = patch.tone || 'muted';
    cell.className = tone === 'ok' ? 'fms-ok' : tone === 'warn' ? 'fms-warn' : tone === 'err' ? 'fms-err' : tone === 'info' ? 'fms-info' : 'fms-muted-cell';
  };

  const renderPlan = () => {
    clearNode(tableHost);
    statusCells.clear();
    if (!planItems.length) {
      syncButtons();
      return;
    }
    const table = el('table');
    table.className = 'fms-table';
    const headRow = el('tr');
    [t('import.colMod'), t('import.colList'), t('import.colTarget'), t('import.colAction'), t('import.colStatus')].forEach((label) => {
      headRow.append(el('th', null, label));
    });
    const thead = el('thead', null, headRow);
    const tbody = el('tbody');
    const actionable = planItems.filter(itemNeedsSync).length;
    planItems.forEach((item) => {
      const enabledTag = el('div', { fontSize: '11px' }, t(item.enabled ? 'common.enabled' : 'common.disabled'));
      enabledTag.className = item.enabled ? 'fms-ok' : 'fms-muted-cell';
      const nameCell = el('td', null,
        el('div', { display: 'flex', alignItems: 'center', gap: '8px' },
          iconBox(item.icon, item.name || item.id, item.localIcon),
          el('div', { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '0' },
            el('div', { fontWeight: '600' }, item.name || item.id),
            el('div', { fontSize: '11px', opacity: '0.62', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-all' }, item.id),
            enabledTag)));
      const actionCell = el('td', null, actionLabel(item));
      if (item.action === 'install' || item.action === 'update') {
        if (item.listVersion && item.targetVersion && item.listVersion !== item.targetVersion) {
          actionCell.append(el('div', { fontSize: '11px', opacity: '0.62' }, t('import.versionNote', { list: item.listVersion, target: item.targetVersion })));
        }
      }
      const statusCell = el('td', null, '');
      statusCells.set(item.id, statusCell);
      tbody.append(el('tr', null,
        nameCell,
        el('td', null, item.listVersion || '—'),
        el('td', null, item.targetVersion || '—'),
        actionCell,
        statusCell));
      if (item.action === 'not-found') updateStatus(item, { statusKey: 'status.notFound', tone: 'muted' });
      else if (item.action === 'newer') updateStatus(item, { statusKey: 'status.newer', tone: 'muted' });
      else updateStatus(item, { statusKey: 'status.pending', tone: 'muted' });
    });
    table.append(thead, tbody);
    tableHost.append(table);
    bridgeNote.style.display = readBridge() ? 'none' : '';
    summaryEl.textContent = actionable ? '' : (planItems.length ? t('import.nothing') : '');
    syncButtons();
  };

  const showFileState = (metaText, errorText = '') => {
    setText(fileMeta, metaText);
    setText(fileError, errorText);
    fileError.className = errorText ? 'fms-err' : '';
  };

  const resetPlanState = () => {
    loadToken += 1;
    loadingPlan = false;
    pendingDocument = null;
    clearNode(tableHost);
    clearNode(catalogBox);
    retryButton = null;
    bridgeNote.style.display = 'none';
    statusCells.clear();
    planItems = [];
    catalogState = null;
    completed = false;
    setText(summaryEl, '');
    syncButtons();
  };

  const loadPlan = async (documentForPlan = pendingDocument) => {
    if (!documentForPlan) return;
    const token = ++loadToken;
    loadingPlan = true;
    clearNode(catalogBox);
    clearNode(tableHost);
    retryButton = null;
    statusCells.clear();
    planItems = [];
    completed = false;
    catalogState = null;
    setText(summaryEl, '');
    syncButtons();
    const reading = el('div', { fontSize: '12px', opacity: '0.68' }, t('import.reading'));
    catalogBox.append(reading);
    const showLoadError = (text) => {
      clearNode(catalogBox);
      const errEl = el('div', { fontSize: '12px' }, text);
      errEl.className = 'fms-err';
      const retry = button(t('import.retry'));
      retryButton = retry;
      retry.addEventListener('click', () => {
        if (!isLocked()) void loadPlan(documentForPlan);
      });
      catalogBox.append(el('div', { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }, errEl, retry));
      loadingPlan = false;
      syncButtons();
    };
    let catalogRes;
    try {
      catalogRes = await rpc('sync.catalog', { force: false });
    } catch (error) {
      catalogRes = { ok: false, error: String(error?.message || error) };
    }
    if (token !== loadToken) return;
    if (!catalogRes || catalogRes.ok !== true) {
      showLoadError(t('import.catalogError', { error: describeError(catalogRes && catalogRes.error, t) }));
      return;
    }
    let installedRes;
    try {
      installedRes = await rpc('sync.installed', { icons: true });
    } catch (error) {
      installedRes = { ok: false, error: String(error?.message || error) };
    }
    if (token !== loadToken) return;
    if (!installedRes || installedRes.ok !== true) {
      showLoadError(t('import.installedError', { error: describeError(installedRes && installedRes.error, t) }));
      return;
    }
    const hostState = await readHostModsStrict();
    if (token !== loadToken) return;
    if (!hostState.ok) {
      showLoadError(t('import.hostStateError', { error: describeError(hostState.error, t) }));
      return;
    }
    const hostMods = hostState.mods;
    catalogState = catalogRes;
    loadingPlan = false;
    clearNode(catalogBox);
    if (catalogRes.stale) {
      catalogBox.append(el('div', { fontSize: '12px', opacity: '0.78' }, t('import.catalogStale')));
    }
    planItems = planImport({
      entries: documentForPlan.mods,
      catalog: catalogRes.mods || [],
      installed: installedRes.mods || [],
      hostMods,
    });
    renderPlan();
    showFileState(t('import.meta', {
      exportedAt: documentForPlan.exportedAt ? String(documentForPlan.exportedAt) : t('import.metaUnknown'),
      count: documentForPlan.mods.length,
    }));
  };

  // ---- 方式三：WebDAV 上的列表 JSON（上传 / 下载后走官方市场流程）
  uploadJsonButton.addEventListener('click', async () => {
    if (isLocked()) return;
    busy = true;
    syncButtons();
    setFeedback(wdJsonUploadMessage, '', '');
    try {
      const configResult = await commitWebdavForm();
      if (!configResult.ok) {
        setFeedback(wdJsonUploadMessage, t('wdJson.uploadFailed', { error: describeError(configResult.error, t) }), 'err');
        return;
      }
      if (!webdavPasswordReady()) {
        const message = t('wdJson.uploadFailed', { error: describeError(webdavPasswordBlockedError(), t) });
        setFeedback(wdJsonUploadMessage, message, 'err');
        toast(message, 'error');
        return;
      }
      const { entries } = await gatherEntries();
      const text = serializeModList(entries);
      let res;
      try {
        res = await rpc('webdav.uploadList', { config: configResult.config, text });
      } catch (error) {
        res = { ok: false, error: String(error?.message || error) };
      }
      if (!res || res.ok !== true) {
        const message = t('wdJson.uploadFailed', { error: describeError(res && res.error, t) });
        setFeedback(wdJsonUploadMessage, message, 'err');
        toast(message, 'error');
        return;
      }
      const done = t('wdJson.uploadDone', { count: entries.length });
      setFeedback(wdJsonUploadMessage, done, 'ok');
      toast(done, 'success');
    } catch (error) {
      const message = t('wdJson.uploadFailed', { error: describeError(String(error?.message || error), t) });
      setFeedback(wdJsonUploadMessage, message, 'err');
      toast(message, 'error');
    } finally {
      busy = false;
      syncButtons();
    }
  });

  fetchJsonButton.addEventListener('click', async () => {
    if (isLocked()) return;
    busy = true;
    loadingPlan = true;
    setFeedback(wdJsonMessage, t('wdJson.fetching'), 'info');
    syncButtons();
    let documentForPlan = null;
    try {
      const configResult = await commitWebdavForm();
      if (!configResult.ok) {
        setFeedback(wdJsonMessage, t('wdJson.fetchFailed', { error: describeError(configResult.error, t) }), 'err');
        return;
      }
      if (!webdavPasswordReady()) {
        const message = t('wdJson.fetchFailed', { error: describeError(webdavPasswordBlockedError(), t) });
        resetPlanState();
        setFeedback(wdJsonMessage, message, 'err');
        showFileState('', message);
        return;
      }
      let res;
      try {
        res = await rpc('webdav.fetchList', { config: configResult.config });
      } catch (error) {
        res = { ok: false, error: String(error?.message || error) };
      }
      if (!res || res.ok !== true) {
        resetPlanState();
        setFeedback(wdJsonMessage, t('wdJson.fetchFailed', { error: describeError(res && res.error, t) }), 'err');
        showFileState('', t('wdJson.fetchFailed', { error: describeError(res && res.error, t) }));
        return;
      }
      const parsed = parseModList(res.text);
      if (!parsed.ok) {
        resetPlanState();
        setFeedback(wdJsonMessage, describeError(parsed.error, t), 'err');
        showFileState('', describeError(parsed.error, t));
        return;
      }
      pendingDocument = parsed.document;
      documentForPlan = parsed.document;
      setFeedback(wdJsonMessage, '', '');
      showFileState(t('import.meta', {
        exportedAt: parsed.document.exportedAt ? String(parsed.document.exportedAt) : t('import.metaUnknown'),
        count: parsed.document.mods.length,
      }), '');
    } catch (error) {
      resetPlanState();
      setFeedback(wdJsonMessage, t('wdJson.fetchFailed', { error: describeError(String(error?.message || error), t) }), 'err');
      showFileState('', t('wdJson.fetchFailed', { error: describeError(String(error?.message || error), t) }));
    } finally {
      loadingPlan = false;
      busy = false;
      syncButtons();
    }
    if (documentForPlan) {
      await loadPlan(documentForPlan);
      setFeedback(wdJsonMessage, '', '');
    }
  });

  // ---- 方式一：WebDAV 同步所有模组
  const refreshWdUploadSummary = async () => {
    if (disposed) return;
    const token = ++webdavUploadToken;
    const withIcons = normalizeSyncMode(currentMode) === 'webdav-mods';
    try {
      const res = withIcons ? await rpc('sync.installed', { icons: true }) : await rpc('sync.installed');
      if (token !== webdavUploadToken) return;
      if (!res || res.ok !== true) throw new Error((res && res.error) || 'installed-unavailable');
      if (typeof res.computer === 'string' && res.computer) setLocalComputerName(res.computer);
      const hostState = await readHostModsStrict();
      if (token !== webdavUploadToken) return;
      const hostById = new Map((hostState.ok ? hostState.mods : []).map((item) => [item && item.id, item]));
      const installed = Array.isArray(res.mods) ? res.mods : [];
      const entries = installed.map((item) => ({
        id: item.id,
        version: item.version,
        name: item.name || item.id,
        enabled: hostState.ok ? Boolean(hostById.get(item.id) && hostById.get(item.id).enabled) : null,
        icon: typeof item.icon === 'string' ? item.icon : '',
      }));
      const known = webdavUploadKnownIds;
      const selected = webdavUploadSelected;
      webdavUploadEntries = entries;
      webdavUploadSelected = new Set(entries.filter((entry) => !known.has(entry.id) || selected.has(entry.id)).map((entry) => entry.id));
      webdavUploadKnownIds = new Set(entries.map((entry) => entry.id));
      webdavUploadLoadError = hostState.ok ? '' : describeError(hostState.error, t);
      renderUploadList();
      if (!hostState.ok) setFeedback(wdUploadMessage, webdavUploadLoadError, 'warn');
    } catch (error) {
      if (token !== webdavUploadToken) return;
      webdavUploadLoadError = t('export.failed', { error: describeError(String(error?.message || error), t) });
    }
    if (!disposed) syncButtons();
  };

  const updateWebdavStatus = (item, patch) => {
    paintStatusCell(webdavStatusCells.get(item.id), patch);
  };

  const clearWebdavPlan = () => {
    clearNode(wdTableHost);
    webdavStatusCells.clear();
    webdavPlanItems = [];
    webdavManifest = null;
    webdavCompleted = false;
    wdBridgeNote.style.display = 'none';
    setText(wdSummaryEl, '');
  };

  const resetWebdavPlanState = () => {
    webdavPlanToken += 1;
    webdavPlanLoading = false;
    webdavComputers = [];
    webdavSelectedComputer = null;
    renderWebdavComputers();
    clearWebdavPlan();
    setText(wdFetchMeta, '');
    setText(wdFetchMessage, '');
    setText(wdUploadMessage, '');
    setFeedback(wdFetchMessage, '', '');
    syncButtons();
  };

  const renderWebdavPlan = () => {
    clearNode(wdTableHost);
    webdavStatusCells.clear();
    if (!webdavPlanItems.length) {
      wdBridgeNote.style.display = 'none';
      if (!webdavCompleted) setText(wdSummaryEl, webdavManifest ? t('wdMods.nothing') : '');
      syncButtons();
      return;
    }
    const table = el('table');
    table.className = 'fms-table';
    const headRow = el('tr');
    [t('wdMods.colMod'), t('wdMods.colRemote'), t('wdMods.colLocal'), t('wdMods.colAction'), t('wdMods.colStatus')].forEach((label) => {
      headRow.append(el('th', null, label));
    });
    const tbody = el('tbody');
    webdavPlanItems.forEach((item) => {
      const enabledTag = el('div', { fontSize: '11px' }, t(item.enabled ? 'common.enabled' : 'common.disabled'));
      enabledTag.className = item.enabled ? 'fms-ok' : 'fms-muted-cell';
      const nameCell = el('td', null,
        el('div', { display: 'flex', alignItems: 'center', gap: '8px' },
          iconBox(item.icon, item.name || item.id, item.localIcon),
          el('div', { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '0' },
            el('div', { fontWeight: '600' }, item.name || item.id),
            el('div', { fontSize: '11px', opacity: '0.62', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', wordBreak: 'break-all' }, item.id),
            enabledTag)));
      const statusCell = el('td', null, '');
      webdavStatusCells.set(item.id, statusCell);
      tbody.append(el('tr', null,
        nameCell,
        el('td', null, item.targetVersion || '—'),
        el('td', null, item.installedVersion || '—'),
        el('td', null, actionLabel(item)),
        statusCell));
      if (item.action === 'newer') paintStatusCell(statusCell, { statusKey: 'status.newer', tone: 'muted' });
      else paintStatusCell(statusCell, { statusKey: 'status.pending', tone: 'muted' });
    });
    table.append(el('thead', null, headRow), tbody);
    wdTableHost.append(table);
    wdBridgeNote.style.display = readBridge() ? 'none' : '';
    const actionable = webdavPlanItems.filter(itemNeedsSync).length;
    if (!webdavCompleted) setText(wdSummaryEl, actionable ? '' : (webdavPlanItems.length ? t('wdMods.nothing') : ''));
    syncButtons();
  };

  wdUploadButton.addEventListener('click', async () => {
    if (isLocked()) return;
    const selectedIds = new Set(webdavUploadSelected);
    if (selectedIds.size === 0) return;
    if (disposed) return;
    busy = true;
    syncButtons();
    setFeedback(wdUploadMessage, '', '');
    const describeSkipped = (skipped) => skipped.map((item) => `${item.id}（${describeError(item.error, t)}）`).join('、');
    try {
      const configResult = await commitWebdavForm();
      if (disposed) return;
      if (!configResult.ok) {
        setFeedback(wdUploadMessage, t('wdMods.uploadFailed', { error: describeError(configResult.error, t) }), 'err');
        return;
      }
      if (!webdavPasswordReady()) {
        const message = t('wdMods.uploadFailed', { error: describeError(webdavPasswordBlockedError(), t) });
        setFeedback(wdUploadMessage, message, 'err');
        toast(message, 'error');
        return;
      }
      const { entries, computer } = await gatherEntries({ withIcons: true });
      if (disposed) return;
      if (computer) setLocalComputerName(computer);
      const selectedEntries = entries.filter((entry) => selectedIds.has(entry.id));
      if (!selectedEntries.length) {
        setFeedback(wdUploadMessage, t('wdMods.uploadEmpty'), 'warn');
        return;
      }
      const uploadEntries = [];
      for (const entry of selectedEntries) {
        const icon = await createIconThumbnail(entry.icon);
        if (disposed) return;
        uploadEntries.push({ id: entry.id, version: entry.version, enabled: entry.enabled, ...(icon ? { icon } : {}) });
      }
      const res = await uploadWebdavSnapshot({
        entries: uploadEntries,
        config: configResult.config,
        rpc,
        shouldStop: () => disposed,
        onProgress: ({ id, index, total }) => {
          if (!disposed) setFeedback(wdUploadMessage, t('wdMods.uploading', { index, total, id }), 'info');
        },
      });
      if (disposed) return;
      if (res.computer) setLocalComputerName(res.computer);
      const folder = res.computer || localComputerName || t('wdMods.computerPending');
      if (!res.ok) {
        if (res.failedId) {
          const message = res.skipped && res.skipped.length > 0
            ? t('wdMods.uploadFailedIdSkipped', {
              id: res.failedId,
              error: describeError(res.error, t),
              skipped: res.skipped.length,
              ids: describeSkipped(res.skipped),
            })
            : t('wdMods.uploadFailedId', { id: res.failedId, error: describeError(res.error, t) });
          setFeedback(wdUploadMessage, message, 'err');
          toast(message, 'error');
          return;
        }
        if (res.skipped && res.skipped.length > 0 && (!res.uploaded || res.uploaded.length === 0)) {
          const message = t('wdMods.uploadAllSkipped', { skipped: res.skipped.length, ids: describeSkipped(res.skipped) });
          setFeedback(wdUploadMessage, message, 'warn');
          toast(message, 'info');
          return;
        }
        const message = t('wdMods.uploadFailed', { error: describeError(res.error, t) });
        setFeedback(wdUploadMessage, message, 'err');
        toast(message, 'error');
        return;
      }
      if (res.skipped && res.skipped.length > 0) {
        const message = t('wdMods.uploadDoneSkipped', {
          count: res.uploaded.length,
          skipped: res.skipped.length,
          ids: describeSkipped(res.skipped),
          computer: folder,
        });
        setFeedback(wdUploadMessage, message, 'warn');
        toast(message, 'info');
        return;
      }
      const message = t('wdMods.uploadDone', { count: res.uploaded.length, computer: folder });
      setFeedback(wdUploadMessage, message, 'ok');
      toast(message, 'success');
    } catch (error) {
      if (!disposed) {
        const message = t('wdMods.uploadFailed', { error: describeError(String(error?.message || error), t) });
        setFeedback(wdUploadMessage, message, 'err');
        toast(message, 'error');
      }
    } finally {
      busy = false;
      if (!disposed) {
        syncButtons();
        void refreshExportSummary();
        void refreshWdUploadSummary();
      }
    }
  });

  const runWebdavFetch = async (requestedComputer = null) => {
    if (isLocked()) return;
    busy = true;
    webdavPlanLoading = true;
    const token = ++webdavPlanToken;
    const startComputer = typeof requestedComputer === 'string' && requestedComputer ? requestedComputer : null;
    if (startComputer) webdavSelectedComputer = startComputer;
    clearWebdavPlan();
    setText(wdFetchMeta, '');
    renderWebdavComputers();
    setFeedback(wdFetchMessage, startComputer ? t('wdMods.fetchingManifest', { computer: startComputer }) : t('wdMods.listingComputers'), 'info');
    syncButtons();
    try {
      const configResult = await commitWebdavForm();
      if (!configResult.ok) {
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(configResult.error, t) }), 'err');
        return;
      }
      if (!webdavPasswordReady()) {
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(webdavPasswordBlockedError(), t) }), 'err');
        return;
      }
      let targetComputer = startComputer;
      if (!targetComputer) {
        let listRes;
        try {
          listRes = await rpc('webdav.listComputers', { config: configResult.config });
        } catch (error) {
          listRes = { ok: false, error: String(error?.message || error) };
        }
        if (token !== webdavPlanToken) return;
        if (!listRes || listRes.ok !== true) {
          setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(listRes && listRes.error, t) }), 'err');
          return;
        }
        if (typeof listRes.localComputer === 'string' && listRes.localComputer) setLocalComputerName(listRes.localComputer);
        webdavComputers = Array.isArray(listRes.computers)
          ? listRes.computers.filter((item) => typeof item === 'string' && item).sort((left, right) => left.localeCompare(right))
          : [];
        if (!webdavComputers.includes(webdavSelectedComputer)) webdavSelectedComputer = null;
        if (!webdavComputers.length) {
          renderWebdavComputers();
          setFeedback(wdFetchMessage, t('wdMods.noComputers'), 'info');
          return;
        }
        if (webdavComputers.length === 1) {
          targetComputer = webdavComputers[0];
        } else if (webdavSelectedComputer) {
          targetComputer = webdavSelectedComputer;
        } else {
          renderWebdavComputers();
          setText(wdFetchMeta, t('wdMods.computersFound', { count: webdavComputers.length }));
          setFeedback(wdFetchMessage, t('wdMods.chooseComputer'), 'info');
          return;
        }
      }
      webdavSelectedComputer = targetComputer;
      renderWebdavComputers();
      setFeedback(wdFetchMessage, t('wdMods.fetchingManifest', { computer: targetComputer }), 'info');
      let manifestRes;
      try {
        manifestRes = await rpc('webdav.fetchManifest', { config: configResult.config, computer: targetComputer });
      } catch (error) {
        manifestRes = { ok: false, error: String(error?.message || error) };
      }
      if (token !== webdavPlanToken) return;
      if (!manifestRes || manifestRes.ok !== true) {
        clearWebdavPlan();
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(manifestRes && manifestRes.error, t) }), 'err');
        return;
      }
      let installedRes;
      try {
        installedRes = await rpc('sync.installed', { icons: true });
      } catch (error) {
        installedRes = { ok: false, error: String(error?.message || error) };
      }
      if (token !== webdavPlanToken) return;
      if (!installedRes || installedRes.ok !== true) {
        clearWebdavPlan();
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(installedRes && installedRes.error, t) }), 'err');
        return;
      }
      if (typeof installedRes.computer === 'string' && installedRes.computer) setLocalComputerName(installedRes.computer);
      const hostState = await readHostModsStrict();
      if (token !== webdavPlanToken) return;
      if (!hostState.ok) {
        clearWebdavPlan();
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(hostState.error, t) }), 'err');
        return;
      }
      const hostMods = hostState.mods;
      webdavManifest = manifestRes;
      webdavPlanItems = planWebdavSnapshot({
        manifestMods: manifestRes.mods || [],
        installed: installedRes.mods || [],
        hostMods,
      });
      webdavCompleted = false;
      webdavPlanLoading = false;
      setFeedback(wdFetchMessage, '', '');
      setText(wdFetchMeta, t('wdMods.fetched', {
        computer: targetComputer,
        count: webdavPlanItems.length,
        exportedAt: manifestRes.exportedAt ? String(manifestRes.exportedAt) : t('wdMods.remoteMetaUnknown'),
      }));
      renderWebdavPlan();
    } catch (error) {
      if (token === webdavPlanToken) {
        clearWebdavPlan();
        setFeedback(wdFetchMessage, t('wdMods.fetchFailed', { error: describeError(String(error?.message || error), t) }), 'err');
      }
    } finally {
      webdavPlanLoading = false;
      busy = false;
      syncButtons();
    }
  };
  wdFetchButton.addEventListener('click', () => {
    void runWebdavFetch(null);
  });

  wdStartButton.addEventListener('click', async () => {
    if (disposed || isLocked() || !webdavManifest || !webdavPlanItems.length || !webdavSelectedComputer) return;
    const actionable = webdavPlanItems.filter(itemNeedsSync).length;
    if (actionable === 0) return;
    busy = true;
    webdavCompleted = false;
    syncButtons();
    setFeedback(wdSummaryEl, t('wdMods.running'), 'info');
    const runPlan = webdavPlanItems.map((item) => ({ ...item }));
    let result;
    try {
      const configResult = await commitWebdavForm();
      if (disposed) return;
      if (!configResult.ok) {
        setFeedback(wdSummaryEl, t('status.failed', { error: describeError(configResult.error, t) }), 'err');
      } else if (!webdavPasswordReady()) {
        setFeedback(wdSummaryEl, t('status.failed', { error: describeError(webdavPasswordBlockedError(), t) }), 'err');
      } else {
        result = await executeWebdavPlan({
          plan: runPlan,
          manifestMods: webdavManifest.mods || [],
          config: configResult.config,
          computer: webdavSelectedComputer,
          rpc,
          bridge: readBridge(),
          autoEnable: readAutoEnable(),
          t,
          shouldStop: () => disposed,
          onUpdate: (item, patch) => updateWebdavStatus(item, patch),
        });
      }
    } catch (error) {
      result = { results: [], summary: { installed: 0, updated: 0, enabled: 0, uptodate: 0, skipped: 0, failed: runPlan.length } };
      setFeedback(wdSummaryEl, t('status.failed', { error: describeError(String(error?.message || error), t) }), 'err');
      toast(String(error?.message || error), 'error');
    }
    if (disposed) {
      busy = false;
      return;
    }
    if (result && result.summary) {
      const summary = result.summary;
      setFeedback(wdSummaryEl, t('wdMods.finished', summary), summary.failed > 0 ? 'err' : 'ok');
      toast(t('wdMods.finishedToast', summary), summary.failed > 0 ? 'error' : 'success');
      webdavPlanItems = runPlan;
      webdavCompleted = true;
    }
    busy = false;
    syncButtons();
    void refreshExportSummary();
    void refreshWdUploadSummary();
  });

  // ---- 模式切换与设置同步
  const resetAllTransients = () => {
    resetPlanState();
    resetWebdavPlanState();
    setText(fileMeta, '');
    setText(fileError, '');
    setFeedback(wdJsonMessage, '', '');
    setFeedback(wdJsonUploadMessage, '', '');
    setFeedback(webdavFeedback, '', '');
    syncButtons();
  };

  const applyMode = () => {
    const mode = normalizeSyncMode(currentMode);
    const isSettings = activeView === 'settings';
    const isSync = activeView === 'sync';
    const isSyncTab = isSync && activeSyncTab === 'sync';
    const isUploadTab = isSync && activeSyncTab === 'upload';
    for (const key of SYNC_MODES) {
      if (!modeButtons[key]) continue;
      modeButtons[key].className = key === mode ? 'fms-btn fms-mode-btn fms-active' : 'fms-btn fms-mode-btn';
    }
    navSyncButton.className = isSync ? 'fms-side-tab fms-active' : 'fms-side-tab';
    navSettingsButton.className = isSettings ? 'fms-side-tab fms-active' : 'fms-side-tab';
    syncTabButton.className = activeSyncTab === 'sync' ? 'fms-sub-tab fms-active' : 'fms-sub-tab';
    uploadTabButton.className = activeSyncTab === 'upload' ? 'fms-sub-tab fms-active' : 'fms-sub-tab';
    mainTitle.textContent = isSettings ? t('nav.settings') : t('title');
    syncWorkspace.style.display = isSync ? '' : 'none';
    settingsWorkspace.style.display = isSettings ? '' : 'none';
    syncPanel.style.display = isSyncTab ? '' : 'none';
    uploadPanel.style.display = isUploadTab ? '' : 'none';
    refreshButton.style.display = isSyncTab ? '' : 'none';
    webdavCard.style.display = mode === 'json' ? 'none' : '';
    importCard.style.display = mode === 'webdav-mods' ? 'none' : '';
    wdModsCard.style.display = mode === 'webdav-mods' ? '' : 'none';
    chooseButton.style.display = mode === 'json' ? '' : 'none';
    importIntro.style.display = mode === 'json' ? '' : 'none';
    wdJsonSyncBlock.style.display = mode === 'webdav-json' ? '' : 'none';
    exportCard.style.display = mode === 'webdav-mods' ? 'none' : '';
    wdUploadCard.style.display = mode === 'webdav-mods' ? '' : 'none';
    wdJsonUploadBlock.style.display = mode === 'webdav-json' ? '' : 'none';
    updateSyncEmptyState();
  };

  const setActiveView = (next) => {
    if (isLocked() || next === activeView) return;
    activeView = next;
    applyMode();
    syncButtons();
  };

  const setActiveSyncTab = (next) => {
    if (isLocked() || next === activeSyncTab) return;
    activeSyncTab = next;
    applyMode();
    syncButtons();
  };

  const applyPendingMode = () => {
    if (pendingMode === null || isLocked()) return;
    const mode = pendingMode;
    pendingMode = null;
    if (mode !== currentMode) {
      currentMode = mode;
      resetAllTransients();
      applyMode();
      if (mode === 'webdav-mods') void refreshWdUploadSummary();
      syncButtons();
    }
  };

  const setMode = (nextMode) => {
    if (isLocked()) return;
    const mode = normalizeSyncMode(nextMode);
    if (mode === currentMode) return;
    currentMode = mode;
    if (settings && typeof settings.set === 'function') settings.set({ syncMode: mode });
    resetAllTransients();
    applyMode();
    if (mode === 'webdav-mods') void refreshWdUploadSummary();
    syncButtons();
  };

  wdUploadSelectAllInput.addEventListener('change', () => {
    if (isLocked()) {
      updateUploadSelectionUI();
      return;
    }
    webdavUploadSelected = new Set(wdUploadSelectAllInput.checked ? webdavUploadEntries.map((entry) => entry.id) : []);
    updateUploadSelectionUI();
  });
  navSyncButton.addEventListener('click', () => setActiveView('sync'));
  navSettingsButton.addEventListener('click', () => setActiveView('settings'));
  syncTabButton.addEventListener('click', () => setActiveSyncTab('sync'));
  uploadTabButton.addEventListener('click', () => setActiveSyncTab('upload'));
  refreshButton.addEventListener('click', () => {
    if (isLocked()) return;
    const mode = normalizeSyncMode(currentMode);
    if (mode === 'webdav-mods') {
      wdFetchButton.click();
      return;
    }
    if (mode === 'webdav-json') {
      fetchJsonButton.click();
      return;
    }
    if (pendingDocument) void loadPlan(pendingDocument);
    else chooseButton.click();
  });

  if (settings && typeof settings.onChange === 'function') {
    unsubscribeSettings = settings.onChange(() => {
      const mode = normalizeSyncMode(settingsValues().syncMode);
      if (mode !== currentMode) {
        if (isLocked()) {
          pendingMode = mode;
        } else {
          pendingMode = null;
          currentMode = mode;
          resetAllTransients();
          applyMode();
          if (mode === 'webdav-mods') void refreshWdUploadSummary();
        }
      } else {
        pendingMode = null;
      }
      refreshAutoEnableButton();
      refreshWebdavForm();
      void refreshWebdavPasswordState();
      syncButtons();
    });
  }

  fileInput.addEventListener('change', async () => {
    if (busy) return;
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    const token = ++loadToken;
    loadingPlan = true;
    syncButtons();
    try {
      if (typeof file.size === 'number' && file.size > MOD_LIST_MAX_BYTES) {
        if (token !== loadToken) return;
        resetPlanState();
        showFileState('', describeError('modlist-too-large', t));
        return;
      }
      const text = await file.text();
      if (token !== loadToken) return;
      const parsed = parseModList(text);
      if (!parsed.ok) {
        resetPlanState();
        showFileState('', describeError(parsed.error, t));
        return;
      }
      pendingDocument = parsed.document;
      showFileState(t('import.meta', {
        exportedAt: parsed.document.exportedAt ? String(parsed.document.exportedAt) : t('import.metaUnknown'),
        count: parsed.document.mods.length,
      }), '');
      await loadPlan(parsed.document);
    } catch (error) {
      if (token !== loadToken) return;
      resetPlanState();
      showFileState('', describeError(String(error?.message || error), t));
    } finally {
      try {
        fileInput.value = '';
      } catch {
        // 忽略
      }
    }
  });

  chooseButton.addEventListener('click', () => {
    if (!isLocked()) fileInput.click();
  });

  startButton.addEventListener('click', async () => {
    if (disposed || isLocked() || !catalogState || !pendingDocument) return;
    if (!planItems.some(itemNeedsSync)) return;
    busy = true;
    completed = false;
    syncButtons();
    setText(summaryEl, t('import.running'));
    const runPlan = planItems.map((item) => ({ ...item }));
    let result;
    try {
      result = await executeImportPlan({
        plan: runPlan,
        catalogMods: catalogState.mods || [],
        rpc,
        bridge: readBridge(),
        autoEnable: readAutoEnable(),
        t,
        shouldStop: () => disposed,
        onUpdate: (item, patch) => updateStatus(item, patch),
      });
    } catch (error) {
      result = { results: [], summary: { installed: 0, updated: 0, enabled: 0, uptodate: 0, skipped: 0, failed: planItems.length } };
      setText(summaryEl, t('status.failed', { error: describeError(String(error?.message || error), t) }));
      toast(String(error?.message || error), 'error');
    }
    if (disposed) {
      busy = false;
      return;
    }
    if (result) {
      const summary = result.summary;
      setText(summaryEl, t('import.finished', summary));
      toast(t('import.finishedToast', summary), summary.failed > 0 ? 'error' : 'success');
      planItems = runPlan;
      completed = true;
    }
    busy = false;
    syncButtons();
    void refreshExportSummary();
  });

  // 挂载
  container.append(root);
  refreshUploadLocation();
  applyMode();
  refreshAutoEnableButton();
  refreshWebdavForm();
  void refreshWebdavPasswordState();
  if (secrets && typeof secrets.subscribe === 'function') {
    try {
      unsubscribeSecrets = secrets.subscribe((key) => {
        if (key === WEBDAV_SECRET_KEY || key === WEBDAV_BINDING_SECRET_KEY) void refreshWebdavPasswordState();
      });
    } catch {
      unsubscribeSecrets = null;
    }
  }
  void refreshExportSummary();
  void refreshWdUploadSummary();
  syncButtons();
  updateSyncEmptyState();

  return () => {
    try {
      if (typeof unsubscribeSettings === 'function') unsubscribeSettings();
    } catch {
      // 取消订阅失败不影响卸载
    }
    try {
      if (typeof unsubscribeSecrets === 'function') unsubscribeSecrets();
    } catch {
      // 取消订阅失败不影响卸载
    }
    disposed = true;
    loadToken += 1;
    webdavPlanToken += 1;
    webdavUploadToken += 1;
    webdavPasswordRefreshSeq += 1;
    root.remove();
  };
};

// ---------------------------------------------------------------- 入口

export default async function activate(folium) {
  if (!folium || !folium.env || folium.env.context !== 'main') return undefined;
  const log = folium.log;
  const t = createTranslator(currentLocale());
  const rpc = (name, payload) => folium.rpc.call(name, payload);
  const jesActive = await isJesActive();

  let homeTabRegistered = false;
  let section = null;

  // 页面里需要 folium 的 toast / rpc：按次注入（同一次挂载一份，不留模块级共享状态）。
  const pageOptions = (variant) => ({
    variant,
    settings: section && section.settings,
    secrets: folium.secrets || null,
    icon: (name, options) => (folium.ui && typeof folium.ui.icon === 'function' ? folium.ui.icon(name, options) : null),
    rpc: (name, payload) => rpc(name, payload),
    toast: (message, type = 'info') => {
      try {
        folium.ui.toast(message, { type, durationMs: 2400 });
      } catch {
        // 提示失败不影响功能
      }
    },
  });
  const mountWithHooks = (container, variant) => mountSyncPage(container, pageOptions(variant));

  // 设置区块（模组窗口里这个模组的「设置」；旧宿主里是展开的模组行）。页面本身也复用在这。
  try {
    section = folium.registries.settingsSections.register({
      id: 'prefs',
      label: { 'zh-CN': '模组同步', en: 'Mod Sync' },
      description: {
        'zh-CN': '三种同步方式：WebDAV 同步选中的模组（按电脑名称分文件夹）、本地 JSON 文件按官方市场下载、从 WebDAV 读取 JSON 后按官方市场下载。启用逐个走宿主原生确认，未启用的模组保持未启用。',
        en: 'Three sync modes: selected mods over WebDAV (one folder per computer), a local JSON list downloaded from the official market, or a JSON list fetched from WebDAV. Each enable goes through the host confirmation; disabled mods stay disabled.',
      },
      settings: [
        {
          key: 'autoEnable',
          type: 'boolean',
          group: { 'zh-CN': '模组同步', en: 'Mod Sync' },
          label: { 'zh-CN': '同步后按来源启用/停用模组', en: 'Apply source enabled/disabled state after sync' },
          description: {
            'zh-CN': '开启时，来源启用的模组安装/更新后调用宿主启用（每个都会弹原生确认窗，可取消），来源未启用的模组在本机也保持未启用。关闭则只下载安装，不主动启用或停用（新装/更新后的模组仍由宿主按自身规则落到未启用）。',
            en: 'When on, mods enabled in the source are enabled via the host after install/update (each shows a native confirmation dialog you can cancel), and disabled mods stay disabled on this device too. Off: only download and install; mods are not automatically enabled or disabled (newly installed or updated mods still land disabled under the host\'s own rules).',
          },
          defaultValue: true,
        },
        {
          key: 'syncMode',
          type: 'select',
          group: { 'zh-CN': '模组同步', en: 'Mod Sync' },
          label: { 'zh-CN': '同步方式', en: 'Sync mode' },
          description: {
            'zh-CN': '上次选择的同步方式；「设置」页里的三个按钮也会改它。',
            en: 'Last chosen sync mode; the three buttons on the Settings page also change it.',
          },
          options: [
            {
              value: 'webdav-mods',
              label: { 'zh-CN': '一 · 使用 WebDAV 同步所有模组', en: '1 · Sync all mods with WebDAV' },
            },
            {
              value: 'json',
              label: { 'zh-CN': '二 · 从 JSON 文件导入并从官方市场下载', en: '2 · Import a JSON file and download from the official market' },
            },
            {
              value: 'webdav-json',
              label: { 'zh-CN': '三 · 从 WebDAV 下载 JSON 并从官方市场下载', en: '3 · Download JSON from WebDAV and download from the official market' },
            },
          ],
          defaultValue: 'json',
        },
        {
          key: 'webdavUrl',
          type: 'text',
          group: { 'zh-CN': 'WebDAV 配置', en: 'WebDAV settings' },
          label: { 'zh-CN': 'WebDAV 地址', en: 'WebDAV URL' },
          description: {
            'zh-CN': 'WebDAV 基础地址，仅支持 HTTPS（本机回环地址允许 HTTP），不要带用户名或查询参数。',
            en: 'Base WebDAV URL; HTTPS only (HTTP is allowed for loopback hosts), without credentials or query parameters.',
          },
          placeholder: 'https://dav.example.com/dav/',
          defaultValue: '',
        },
        {
          key: 'webdavUser',
          type: 'text',
          group: { 'zh-CN': 'WebDAV 配置', en: 'WebDAV settings' },
          label: { 'zh-CN': '用户名', en: 'Username' },
          description: { 'zh-CN': 'Basic Auth 用户名；可以留空。', en: 'Basic Auth username; optional.' },
          defaultValue: '',
        },
        {
          key: 'webdavPassword',
          type: 'secret',
          group: { 'zh-CN': 'WebDAV 配置', en: 'WebDAV settings' },
          label: { 'zh-CN': '密码或应用密码', en: 'Password or app password' },
          description: {
            'zh-CN': '保存在系统加密的密钥存储里，并与确认的规范化地址和账号绑定；不进设置值、配置导出或日志。切换地址或账号后需要重新输入或明确确认。',
            en: 'Kept in the OS-encrypted secret store and bound to the confirmed normalized address and account; never in settings values, config export or logs. Switching address or account requires re-entering or explicit confirmation.',
          },
          placeholder: '密码或应用密码',
        },
        {
          key: 'webdavPasswordBinding',
          type: 'secret',
          group: { 'zh-CN': 'WebDAV 配置', en: 'WebDAV settings' },
          label: { 'zh-CN': 'WebDAV 密码绑定', en: 'WebDAV password binding' },
          description: {
            'zh-CN': '内部绑定记录（规范化地址、账号与密码哈希），由模组随密码维护；不进设置值、配置导出或日志。',
            en: 'Internal binding record (normalized address, account and password hash), maintained with the password; never in settings values, config export or logs.',
          },
        },
        {
          key: 'webdavDir',
          type: 'text',
          group: { 'zh-CN': 'WebDAV 配置', en: 'WebDAV settings' },
          label: { 'zh-CN': '远程目录', en: 'Remote directory' },
          description: {
            'zh-CN': '相对基础地址的目录，默认 mod-sync；允许字母、数字、点、下划线、连字符和斜杠。',
            en: 'Folder relative to the base URL, default mod-sync; letters, digits, dot, underscore, hyphen and slash are allowed.',
          },
          defaultValue: 'mod-sync',
        },
      ],
      settingsPanel: (container) => mountWithHooks(container, 'section'),
    });
  } catch (error) {
    log.warn('mod-sync: settings section unavailable', error);
  }

  // 首页整页「模组同步」：装了并启用 JES 时它的设置界面已有同一栏，不再显示独立页签
  if (!jesActive) {
    try {
      folium.registries.homeTabs.register({
        id: 'mod-sync',
        label: { 'zh-CN': '模组同步', en: 'Mod Sync' },
        order: 910,
        mount: (container) => mountWithHooks(container, 'page'),
      });
      homeTabRegistered = true;
    } catch (error) {
      log.warn('mod-sync: home tab unavailable', error);
    }
  }

  // 命令面板（「打开模组同步」只指向独立首页页签，装了 JES 时一起隐藏；导出命令照常提供）
  try {
    if (!jesActive) {
      folium.registries.commands.register({
        id: 'open-mod-sync',
        label: { 'zh-CN': t('command.open'), en: 'Open Mod Sync' },
        description: { 'zh-CN': t('command.openDesc'), en: t('command.openDesc') },
        keywords: ['mod', 'sync', 'export', 'import', 'json', 'webdav', '模组', '同步', '导出', '导入', '网盘'],
        run: () => {
          if (homeTabRegistered) {
            try {
              folium.ui.openHomeTab('mod-sync');
            } catch (error) {
              log.warn('mod-sync: could not open home tab', error);
            }
          }
          return { message: t('title') };
        },
      });
    }
    folium.registries.commands.register({
      id: 'export-mod-list',
      label: { 'zh-CN': t('command.export'), en: 'Export mod list JSON' },
      description: { 'zh-CN': t('command.exportDesc'), en: t('command.exportDesc') },
      keywords: ['mod', 'sync', 'export', 'json', '模组', '同步', '导出', '列表'],
      run: async () => {
        try {
          const installedRes = await rpc('sync.installed');
          if (!installedRes || installedRes.ok !== true) throw new Error((installedRes && installedRes.error) || 'installed-unavailable');
          const hostState = await readHostModsStrict();
          if (!hostState.ok) throw new Error(hostState.error || 'host-mods-unavailable');
          const hostMods = hostState.mods;
          const hostById = new Map(hostMods.map((item) => [item && item.id, item]));
          const installed = Array.isArray(installedRes.mods) ? installedRes.mods : [];
          const entries = installed.map((item) => ({ id: item.id, version: item.version, enabled: Boolean(hostById.get(item.id) && hostById.get(item.id).enabled) }));
          downloadText(document.body || document.documentElement, serializeModList(entries), t('export.fileName', { stamp: stampOf(new Date()) }));
          return { message: t('export.done', { count: entries.length }) };
        } catch (error) {
          return { message: t('export.failed', { error: describeError(String(error?.message || error), t) }) };
        }
      },
    });
  } catch (error) {
    log.warn('mod-sync: commands could not be registered', error);
  }

  // 装了 JES 1.10+ 时也挂到 JES 设置里（同一张页面；JES 会把它当独立一栏）。
  let jesAddon = null;
  try {
    jesAddon = getJesAddonRegistry().register({
      id: 'mod-sync',
      label: { 'zh-CN': '模组同步', en: 'Mod Sync' },
      order: 20,
      mount: (container, ctx) => mountWithHooks(container, ctx && ctx.variant ? ctx.variant : 'page'),
    });
  } catch (error) {
    log.warn('mod-sync: JES addon registration failed', error);
  }

  return () => {
    try {
      if (jesAddon && typeof jesAddon.dispose === 'function') jesAddon.dispose();
    } catch {
      // 忽略
    }
  };
}
