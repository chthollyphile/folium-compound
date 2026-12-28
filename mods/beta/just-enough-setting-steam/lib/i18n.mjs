// mods/Just-Enough-Setting-Steam/lib/i18n.mjs
// 模组自带的文案表（Steam 界面与片段编辑器）。
//
// 宿主只负责翻译注册表条目的 label / description；界面里由模组自己画的 DOM 得自己翻译。
// 语言取 document.documentElement.lang / navigator.language，拿不到按 en 处理；
// 查不到的词条按 精确语言 → en → 任意一条 回退，与宿主对 FoliumLabel 的规则一致。

const DICT = Object.freeze({
  'zh-CN': {
    'group.steam': 'Steam',
    'group.presets': '快速预设',
    'target.steamText': 'Steam「正在玩」',
    'target.steamTextHint': '好友列表里那句「正在玩」，只有一行，写短一点。',
    'fragment.song': '歌曲名',
    'fragment.artist': '歌手',
    'fragment.album': '专辑',
    'fragment.lyric': '歌词',
    'fragment.translation': '翻译',
    'fragment.word': '逐词歌词',
    'fragment.progress': '播放时长',
    'fragment.site': '网站名称',
    'fragment.connector': '连接符',
    'fragment.customPlaceholder': '自定义文本',
    'fragment.progressPlaceholder': '{elapsed} {bar} {total}',
    'fragment.progressTitle': '进度模板：{elapsed} 已播放 · {total} 总时长 · {remaining} 剩余 · {percent} 百分比 · {bar} 进度条（可写 {bar:20} 定长度、{bar:20:▓░} 换字符）',
    'fragment.spaceHint': '想用空格做分隔时就填一个空格——它和「 - 」一样会被保留。',
    'fragment.add': '添加片段',
    'fragment.addPlaceholder': '选择片段类型',
    'fragment.remove': '移除片段',
    'fragment.moveLeft': '前移',
    'fragment.moveRight': '后移',
    'fragment.drag': '拖拽排序',
    'option.steamEnabled': '把播放状态发到 Steam',
    'option.steamEnabledHint': '登录你自己的账号，把下面那一行发成好友列表里的「正在玩」。默认关闭。',
    'steam.intro': 'Steam 上没有 Folia 这个游戏，所以走的是「登录你的账号，把状态报成非 Steam 游戏」这条路。密码只在登录那一刻用一次，不落盘、不进配置导出；刷新令牌存在模组自己的数据目录里，下次启用会自动登录。',
    'steam.account': '账号名',
    'steam.accountHint': '只用来预填登录框，会随「视觉配置」一起导出，所以别在这里写密码。',
    'steam.accountPlaceholder': '你的 Steam 账号名',
    'steam.password': '密码',
    'steam.passwordHint': '登录成功后就不需要它了（之后靠刷新令牌）。',
    'steam.passwordPlaceholder': '只在这次登录里用一次',
    'steam.guard': 'Steam Guard 验证码',
    'steam.guardHint': '邮箱验证码或手机令牌的 5 位码；可以现在就填，也可以等提示「需要验证码」时再填。',
    'steam.guardPlaceholder': '5 位字母数字',
    'steam.login': '登录 Steam',
    'steam.identityHint': '刷新令牌已保存在本机，下次启用会自动登录。',
    'steam.switchAccount': '切换账号',
    'steam.switchAccountConfirm': '再点一次换账号',
    'steam.submitGuard': '提交验证码',
    'steam.logout': '退出登录',
    'steam.forget': '忘记凭据',
    'steam.forgetConfirm': '再点一次清除本机凭据',
    'steam.state.unknown': '状态未知',
    'steam.state.unavailable': '不可用',
    'steam.state.idle': '未连接',
    'steam.state.connecting': '登录中…',
    'steam.state.guard': '需要验证码',
    'steam.state.guardConfirm': '等待手机确认',
    'steam.state.online': '在线',
    'steam.state.error': '登录出错',
    'steam.detail.loading': '正在读取连接状态…',
    'steam.detail.noMain': '当前宿主没有暴露主进程入口，这一项用不了。',
    'steam.detail.disabled': '打开上面的开关后才会连接。',
    'steam.detail.idle': '填账号名与密码，或打开开关让它用上次的令牌自动登录。',
    'steam.detail.connecting': '正在连接 Steam 网络…',
    'steam.detail.guardEmail': 'Steam 往你邮箱发了验证码，填到下面提交。',
    'steam.detail.guardMobile': '请填手机上 Steam 令牌显示的验证码。',
    'steam.detail.guardWrong': '上一个验证码不对，再试一次。',
    'steam.detail.guardConfirm': '在手机 Steam App 里点「登录」确认即可，不用填验证码；也可以填下面的码。',
    'steam.detail.guardRemote': '手机已确认，正在完成登录…',
    'steam.guardConfirmHint': '打开手机上的 Steam App，点「确认登录」——这一步不用填验证码。',
    'steam.guardConfirmRemote': '已收到手机上的确认，稍等几秒…',
    'steam.detail.online': '已登录为 {name}',
    'steam.detail.playing': '已推送：{text}',
    'steam.detail.playingEmpty': '还没有推送任何内容。',
    'steam.detail.pending': '等到线上再推：{text}',
    'steam.detail.maxLength': '上限 {count} 字符',
    'steam.err.accountRequired': '请先填账号名',
    'steam.err.passwordRequired': '请填密码',
    'steam.err.guardRequired': '请填验证码',
    'steam.err.guardTimeout': '等验证码等到超时了，重新登录一次吧',
    'steam.err.guardNotPending': '现在没有在等验证码',
    'steam.err.guardWrong': '验证码不对，再试一次',
    'steam.err.dependency': 'Steam 连接器没有打包进来（模组目录里缺 steam/vendor.cjs）。',
    'steam.err.generic': '登录失败：{message}',
    'steam.err.notOk': '这一步没有成功，看下面的状态行',
    'steam.eresult.invalidPassword': '账号名或密码不对',
    'steam.eresult.rateLimit': '请求太频繁了，过一会儿再试',
    'steam.eresult.needEmail': '这个账号需要邮箱验证码',
    'steam.eresult.needTwoFactor': '这个账号需要手机令牌',
    'steam.eresult.badAuthCode': '邮箱验证码不对',
    'steam.eresult.badTwoFactor': '手机令牌验证码不对',
    'steam.eresult.accountNotFound': '找不到这个账号',
    'steam.eresult.serviceUnavailable': 'Steam 服务暂时不可用，稍后再试',
    'message.steamLoggedIn': '已登录 Steam',
    'message.steamLoginFailed': 'Steam 登录没有成功',
    'message.steamGuardSubmitted': '验证码已提交',
    'message.steamLoggedOut': '已退出登录（令牌保留，下次自动登录）',
    'message.steamSwitchAccount': '已退出，填另一个账号就能登录',
    'message.steamForgotten': '本机的 Steam 凭据已清除',
    'message.steamForgetFailed': '未能清除本机保存的 Steam 登录凭据，请重试',
    'hint.preview': '预览',
    'hint.empty': '空栏：这一栏不发任何内容。',
    'hint.edgeSpace': '含两端空白',
    'hint.progressTemplate': '进度模板：{elapsed} 已播放 · {total} 总时长 · {remaining} 剩余 · {percent} 百分比 · {bar} 进度条（{bar:20} 定长度、{bar:20:▓░} 换字符）。留空即用默认。',
    'hint.spaceGlyph': '␣ 代表一个空格字符',
    'message.presetApplied': '已套用预设',
    'message.steamEnabledOn': '已开启：把编排发到 Steam「正在玩」',
    'message.steamEnabledOff': '已关闭：已断开 Steam（下次打开会重新恢复会话）',
  },
  en: {
    'group.steam': 'Steam',
    'group.presets': 'Quick presets',
    'target.steamText': 'Steam “playing”',
    'target.steamTextHint': 'The single “playing” line your friends see — keep it short.',
    'fragment.song': 'Song',
    'fragment.artist': 'Artist',
    'fragment.album': 'Album',
    'fragment.lyric': 'Lyric',
    'fragment.translation': 'Translation',
    'fragment.word': 'Word-by-word lyric',
    'fragment.progress': 'Playback time',
    'fragment.site': 'Site name',
    'fragment.connector': 'Separator',
    'fragment.customPlaceholder': 'Custom text',
    'fragment.progressPlaceholder': '{elapsed} {bar} {total}',
    'fragment.progressTitle': 'Progress template: {elapsed} elapsed · {total} total · {remaining} remaining · {percent} percent · {bar} the bar (use {bar:20} for a length, {bar:20:▓░} for other characters)',
    'fragment.spaceHint': 'A single space works as a separator too — it is kept just like “ - ”.',
    'fragment.add': 'Add fragment',
    'fragment.addPlaceholder': 'Pick a fragment type',
    'fragment.remove': 'Remove fragment',
    'fragment.moveLeft': 'Move earlier',
    'fragment.moveRight': 'Move later',
    'fragment.drag': 'Drag to reorder',
    'option.steamEnabled': 'Report playback to Steam',
    'option.steamEnabledHint': 'Logs into your own account and reports the row below as the “playing” line in your friends list. Off by default.',
    'steam.intro': 'Folia is not a game on Steam, so this goes the other way round: it logs into your account and reports the state as a non-Steam game. The password is used once, at sign-in, and is never written to disk or exported; the refresh token is stored in the mod’s own data folder so the next launch signs in by itself.',
    'steam.account': 'Account name',
    'steam.accountHint': 'Only used to pre-fill the sign-in box. It is exported with your visual config, so never put a password here.',
    'steam.accountPlaceholder': 'Your Steam account name',
    'steam.password': 'Password',
    'steam.passwordHint': 'Not needed after the first successful sign-in — the refresh token takes over.',
    'steam.passwordPlaceholder': 'Used once, for this sign-in',
    'steam.guard': 'Steam Guard code',
    'steam.guardHint': 'The 5-character code from email or the mobile authenticator. You can fill it now, or wait until the panel asks for it.',
    'steam.guardPlaceholder': '5 letters or digits',
    'steam.login': 'Sign in to Steam',
    'steam.identityHint': 'The refresh token is stored on this machine; it signs in again next time.',
    'steam.switchAccount': 'Use another account',
    'steam.switchAccountConfirm': 'Click again to switch',
    'steam.submitGuard': 'Submit code',
    'steam.logout': 'Sign out',
    'steam.forget': 'Forget credentials',
    'steam.forgetConfirm': 'Click again to wipe them from this machine',
    'steam.state.unknown': 'Unknown',
    'steam.state.unavailable': 'Unavailable',
    'steam.state.idle': 'Not connected',
    'steam.state.connecting': 'Signing in…',
    'steam.state.guard': 'Code required',
    'steam.state.guardConfirm': 'Waiting for your phone',
    'steam.state.online': 'Online',
    'steam.state.error': 'Sign-in failed',
    'steam.detail.loading': 'Reading the connection state…',
    'steam.detail.noMain': 'This host does not expose a main-process entry, so this cannot work.',
    'steam.detail.disabled': 'Turn the switch above on to connect.',
    'steam.detail.idle': 'Fill in the account name and password, or switch it on to reuse the saved token.',
    'steam.detail.connecting': 'Connecting to the Steam network…',
    'steam.detail.guardEmail': 'Steam emailed you a code — type it below and submit.',
    'steam.detail.guardMobile': 'Enter the code shown by the Steam mobile authenticator.',
    'steam.detail.guardWrong': 'That code was rejected — try the next one.',
    'steam.detail.guardConfirm': 'Approve the sign-in in the Steam mobile app — no code needed. You can also enter a code below.',
    'steam.detail.guardRemote': 'Approved on your phone — finishing sign-in…',
    'steam.guardConfirmHint': 'Open the Steam app on your phone and tap “Confirm sign-in” — no code required.',
    'steam.guardConfirmRemote': 'Your phone confirmed it — just a moment…',
    'steam.detail.online': 'Signed in as {name}',
    'steam.detail.playing': 'Reported: {text}',
    'steam.detail.playingEmpty': 'Nothing reported yet.',
    'steam.detail.pending': 'Will be reported once online: {text}',
    'steam.detail.maxLength': 'up to {count} characters',
    'steam.err.accountRequired': 'An account name is required',
    'steam.err.passwordRequired': 'A password is required',
    'steam.err.guardRequired': 'A code is required',
    'steam.err.guardTimeout': 'Waited too long for the code — sign in again',
    'steam.err.guardNotPending': 'No code is being awaited right now',
    'steam.err.guardWrong': 'That code was rejected — try again',
    'steam.err.dependency': 'The Steam connector was not bundled (steam/vendor.cjs is missing from the mod folder).',
    'steam.err.generic': 'Sign-in failed: {message}',
    'steam.err.notOk': 'That step did not go through — see the status line below',
    'steam.eresult.invalidPassword': 'Wrong account name or password',
    'steam.eresult.rateLimit': 'Too many attempts — try again in a while',
    'steam.eresult.needEmail': 'This account needs an emailed code',
    'steam.eresult.needTwoFactor': 'This account needs a mobile authenticator code',
    'steam.eresult.badAuthCode': 'Wrong emailed code',
    'steam.eresult.badTwoFactor': 'Wrong authenticator code',
    'steam.eresult.accountNotFound': 'No such account',
    'steam.eresult.serviceUnavailable': 'Steam is temporarily unavailable — try again later',
    'message.steamLoggedIn': 'Signed in to Steam',
    'message.steamLoginFailed': 'Steam sign-in did not go through',
    'message.steamGuardSubmitted': 'Code submitted',
    'message.steamLoggedOut': 'Signed out (token kept for next time)',
    'message.steamSwitchAccount': 'Signed out — enter another account to sign in',
    'message.steamForgotten': 'Steam credentials wiped from this machine',
    'message.steamForgetFailed': 'Could not clear the saved Steam credentials — try again',
    'hint.preview': 'Preview',
    'hint.empty': 'Empty row: sends nothing.',
    'hint.edgeSpace': 'keeps edge whitespace',
    'hint.progressTemplate': 'Progress template: {elapsed} elapsed · {total} total · {remaining} remaining · {percent} percent · {bar} the bar ({bar:20} for a length, {bar:20:▓░} for other characters). Empty means the default.',
    'hint.spaceGlyph': '␣ stands for one space character',
    'message.presetApplied': 'Preset applied',
    'message.steamEnabledOn': 'On: reporting the layout to Steam as “playing”',
    'message.steamEnabledOff': 'Off: disconnected from Steam (turn it on again to restore the session)',
  },
});

const resolveLocale = (locale) => {
  const raw = String(locale || document.documentElement.lang || navigator.language || '').toLowerCase();
  if (raw.startsWith('zh')) return 'zh-CN';
  if (raw.startsWith('en')) return 'en';
  return raw ? raw : 'en';
};

// 精确语言查不到时按宿主的回退顺序走（先 en，再任意一条），保证永远拿得到字符串而不是 key。
const pick = (locale, key) => {
  const table = DICT[locale];
  if (table && table[key] !== undefined) return table[key];
  if (DICT.en[key] !== undefined) return DICT.en[key];
  return Object.values(DICT).map((entry) => entry[key]).find((value) => value !== undefined) ?? key;
};

/**
 * 造一个翻译函数：`t('panel.title')`，第二参数可以给 `{ name: '…' }` 做 `{name}` 插值。
 * 面板每次挂载时按当时的 locale 造一次，语言切换由宿主重新挂载承担。
 */
export const createTranslator = (locale) => {
  const resolved = resolveLocale(locale);
  const translator = (key, values) => {
    const template = pick(resolved, key);
    if (!values) return template;
    return Object.keys(values).reduce(
      (text, name) => text.replaceAll(`{${name}}`, String(values[name])),
      template,
    );
  };
  // 整段文本（如「一起听」的用户协议正文）不是词条，要按语言挑版本：把解析后的语言挂在 t 上，
  // 调用方读 `t.locale` 就能做 zh / en 的选择，不必再传一遍 locale。
  translator.locale = resolved;
  return translator;
};

/**
 * 取 FoliumLabel（`{ 'zh-CN': …, en: … }`）里的文本，规则与宿主一致：
 * 精确语言 → en → 任意一条。预设名、片段类型名这类定义在 lib/config.mjs 里的标签走这里。
 */
export const pickLabel = (label, locale) => {
  if (typeof label === 'string') return label;
  if (!label || typeof label !== 'object') return '';
  const resolved = resolveLocale(locale);
  if (typeof label[resolved] === 'string') return label[resolved];
  if (typeof label.en === 'string') return label.en;
  const found = Object.values(label).find((value) => typeof value === 'string');
  return found ?? '';
};

