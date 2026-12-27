// Textos do YT-BG. Cada linha: [pt, en, ko, zh, ja].

const ORDER = ['pt', 'en', 'ko', 'zh', 'ja'];
export const LANGUAGES = [
  { id: 'pt', label: 'Português' },
  { id: 'en', label: 'English' },
  { id: 'ko', label: '한국어' },
  { id: 'zh', label: '中文' },
  { id: 'ja', label: '日本語' }
];

export const TEXTS = {
  // Configuracoes
  setTitle: ['Clipe do YouTube no fundo', 'YouTube video background', 'YouTube 배경 영상', 'YouTube 视频背景', 'YouTube 背景動画'],
  setAbout: [
    'A chave de IA é opcional: só entra quando o áudio e as legendas não bastam para sincronizar.',
    'The AI key is optional. It is only used when audio and subtitles are not enough to sync.',
    'AI 키는 선택 사항이며, 오디오와 자막만으로 싱크를 맞출 수 없을 때만 사용합니다.',
    'AI 密钥为可选项，仅在音频和字幕都无法完成同步时使用。',
    'AI キーは任意です。音声と字幕だけでは同期できない場合にのみ使います。'
  ],
  setLang: ['Idioma', 'Language', '언어', '语言', '言語'],
  setAuto: ['Automático', 'Automatic', '자동', '自动', '自動'],
  setQuality: ['Qualidade do vídeo', 'Video quality', '영상 화질', '视频画质', '動画の画質'],
  quality: ['Qualidade', 'Quality', '화질', '画质', '画質'],
  qAuto: ['Melhor para a tela', 'Best for screen', '화면에 맞춤', '适合屏幕', '画面に合わせる'],
  qMax: ['Máxima (até 4K)', 'Highest (up to 4K)', '최고 (최대 4K)', '最高（最高 4K）', '最高（最大 4K）'],
  setUrl: ['Endereço da API', 'API base URL', 'API 기본 URL', 'API 地址', 'API のベース URL'],
  setModel: ['Modelo', 'Model', '모델', '模型', 'モデル'],
  setKey: ['Chave da API', 'API key', 'API 키', 'API 密钥', 'API キー'],
  setAiApprove: ['Autorizar IA neste endereço', 'Authorize AI for this URL', '이 주소에서 AI 사용 허용', '授权在此地址使用 AI', 'このアドレスでの AI 利用を許可'],
  setAiApproveDesc: [
    'Vincula a chave salva ao endereço acima. Ao trocar de endereço, a IA pausa até você autorizar de novo. Fora de localhost, só HTTPS é permitido.',
    'Binds the saved key to the URL above. Changing the URL pauses AI fallback until you re-approve it. Non-loopback URLs require HTTPS.',
    '저장된 키를 위 주소에 연결합니다. 주소를 바꾸면 다시 허용할 때까지 AI 싱크가 일시 중지됩니다. 로컬 외 주소는 HTTPS만 허용됩니다.',
    '将已保存的密钥绑定到上方地址。更改地址后会自动暂停 AI 回退，直到重新授权。非回环地址仅允许 HTTPS。',
    '保存済みのキーを上のアドレスに紐づけます。アドレスを変更すると再許可するまで AI 補助同期を一時停止します。ローカル以外は HTTPS のみ許可されます。'
  ],
  aiPausedToast: [
    'Endereço da IA alterado: fallback por IA pausado até você autorizar o novo destino.',
    'AI URL changed: AI fallback paused until you authorize the new endpoint.',
    'AI 주소가 변경되었습니다. 새 대상을 허용할 때까지 AI 싱크가 일시 중지됩니다.',
    'AI 地址已更改：已暂停 AI 回退，请重新授权新地址后再启用。',
    'AI アドレスが変更されました。新しい宛先を許可するまで AI 補助同期を一時停止します。'
  ],
  aiHttpsToast: [
    'Endereço da IA inválido: use HTTPS (HTTP só é permitido em localhost/127.0.0.1).',
    'Invalid AI URL: use HTTPS (HTTP is only allowed for localhost/127.0.0.1).',
    '잘못된 AI 주소입니다. HTTPS를 사용하세요(HTTP는 localhost/127.0.0.1만 허용).',
    'AI 地址无效：非回环地址仅允许 HTTPS（HTTP 仅限 localhost/127.0.0.1）。',
    '無効な AI アドレスです。HTTPS を使用してください（HTTP は localhost/127.0.0.1 のみ許可）。'
  ],

  // Tipos de video
  mv: ['MV', 'MV', 'MV', 'MV', 'MV'],
  mvHint: ['Clipe oficial', 'Official music video', '공식 뮤직비디오', '官方 MV', '公式ミュージックビデオ'],
  perf: ['Performance', 'Performance', '퍼포먼스', '表演版', 'パフォーマンス'],
  perfHint: ['Vídeo de performance', 'Performance video', '퍼포먼스 영상', '表演版视频', 'パフォーマンス映像'],
  studio: ['Coreografia', 'Dance', '안무', '舞蹈', 'ダンス'],
  studioHint: ['Studio Choom e dance practice', 'Studio Choom and dance practice', '스튜디오 춤, 안무 연습 영상', 'Studio Choom 与练习室版', 'STUDIO CHOOM・ダンスプラクティス'],
  live: ['Ao vivo', 'Live', '라이브', '现场', 'ライブ'],
  liveHint: ['Palco e programas de TV', 'Stages and TV shows', '무대와 음악 방송', '舞台与电视节目', 'ステージ・音楽番組'],
  vis: ['Visualizer', 'Visualizer', '비주얼라이저', '可视化', 'ビジュアライザー'],
  visHint: ['Visualizer oficial', 'Official visualizer', '공식 비주얼라이저', '官方可视化视频', '公式ビジュアライザー'],
  off: ['Desligar', 'Off', '끄기', '关闭', 'オフ'],
  offHint: ['Sem vídeo de fundo', 'No background video', '배경 영상 없음', '不显示背景视频', '背景動画なし'],

  // Estado
  isOff: ['Clipe desligado', 'Video off', '영상 꺼짐', '视频已关闭', '動画オフ'],
  idle: ['Nada tocando', 'Nothing playing', '재생 중인 곡 없음', '没有正在播放的歌曲', '再生中の曲はありません'],
  idleSub: ['Toque uma música para carregar o clipe.', 'Play a song to load its video.', '노래를 재생하면 영상을 불러옵니다.', '播放歌曲后将加载视频。', '曲を再生すると動画を読み込みます。'],
  searching: ['Procurando o vídeo', 'Finding the video', '영상 찾는 중', '正在查找视频', '動画を検索中'],
  searchingPill: ['Procurando', 'Searching', '검색 중', '查找中', '検索中'],
  noVideo: ['Sem vídeo', 'No video', '영상 없음', '没有视频', '動画なし'],
  syncOff: ['Sincronia desligada', 'Sync is off', '싱크 꺼짐', '同步已关闭', '同期オフ'],
  syncOffSub: ['O vídeo toca solto.', 'The video plays on its own.', '영상이 음악과 별개로 재생됩니다.', '视频将独立播放。', '動画は曲と関係なく再生されます。'],
  syncOffPill: ['Solto', 'Free', '자유 재생', '独立播放', '同期なし'],
  syncing: ['Comparando o áudio', 'Comparing audio', '오디오 비교 중', '正在比对音频', '音声を比較中'],
  syncingSub: ['Leva uns 10 segundos na primeira vez.', 'Takes about 10 seconds the first time.', '처음에는 10초 정도 걸립니다.', '首次约需 10 秒。', '初回は 10 秒ほどかかります。'],
  syncingPill: ['Sincronizando', 'Syncing', '싱크 맞추는 중', '同步中', '同期中'],
  edited: ['Clipe editado', 'Edited video', '편집된 영상', '剪辑版', '編集版'],
  byAudio: ['Sincronizado pelo áudio', 'Synced by audio', '오디오로 싱크 완료', '已通过音频同步', '音声で同期済み'],
  bySubs: ['Sincronizado pelas legendas', 'Synced by subtitles', '자막으로 싱크 완료', '已通过字幕同步', '字幕で同期済み'],
  bySaved: ['Seu ajuste salvo', 'Your saved adjustment', '저장된 내 설정', '你保存的调整', '保存した調整'],
  byYou: ['Travado por você', 'Locked by you', '직접 고정함', '由你锁定', '手動で固定'],
  approx: ['Sincronia aproximada', 'Approximate sync', '대략적인 싱크', '大致同步', 'おおよその同期'],
  estimated: ['Sincronia estimada', 'Estimated sync', '추정 싱크', '估算同步', '推定による同期'],
  failed: ['Não deu para sincronizar', 'Could not sync', '싱크를 맞추지 못했습니다', '无法同步', '同期できませんでした'],
  videoAt: ['Vídeo em {offset}', 'Video at {offset}', '영상 {offset}', '视频偏移 {offset}', '動画のずれ {offset}'],
  parts: ['Clipe editado: {n} trechos alinhados', 'Edited video: {n} parts aligned', '편집된 영상: {n}개 구간 정렬', '剪辑版：已对齐 {n} 个片段', '編集版：{n} 区間を調整済み'],
  sponsorSub: ['Introdução marcada no SponsorBlock', 'Intro marked on SponsorBlock', 'SponsorBlock에 표시된 인트로 기준', '依据 SponsorBlock 标记的片头', 'SponsorBlock のイントロ情報を使用'],
  aiSub: ['Estimada pela IA', 'Estimated by AI', 'AI가 추정함', '由 AI 估算', 'AI による推定'],
  estimatedSub: ['Pela diferença de duração', 'From the difference in length', '길이 차이로 추정함', '根据时长差估算', '長さの差から推定'],
  failedSub: ['Use o ajuste fino ou troque o vídeo.', 'Use fine-tuning or change the video.', '미세 조정을 하거나 영상을 바꿔 보세요.', '请使用微调或更换视频。', '微調整するか、動画を変更してください。'],

  // Erros
  errYtDlp: [
    'O yt-dlp não está instalado. No terminal: winget install yt-dlp',
    'yt-dlp is not installed. In a terminal: winget install yt-dlp',
    'yt-dlp가 설치되어 있지 않습니다. 터미널: winget install yt-dlp',
    '未安装 yt-dlp。请在终端运行：winget install yt-dlp',
    'yt-dlp がインストールされていません。ターミナル: winget install yt-dlp'
  ],
  errLogin: ['O YouTube pediu login para este vídeo. Escolha outro abaixo.', 'YouTube asked for a sign-in for this video. Pick another one below.', '이 영상은 YouTube 로그인이 필요합니다. 아래에서 다른 영상을 고르세요.', 'YouTube 要求登录才能观看此视频，请在下方选择其他视频。', 'この動画は YouTube へのログインが必要です。下から別の動画を選んでください。'],
  errSlow: ['O YouTube demorou demais para responder.', 'YouTube took too long to respond.', 'YouTube 응답이 너무 늦습니다.', 'YouTube 响应超时。', 'YouTube の応答に時間がかかりすぎました。'],
  errNone: ['Nenhum vídeo serviu para esta faixa. Cole um link abaixo.', 'No video matched this track. Paste a link below.', '이 곡에 맞는 영상이 없습니다. 아래에 링크를 붙여 넣으세요.', '没有找到匹配的视频，请在下方粘贴链接。', 'この曲に合う動画がありません。下にリンクを貼り付けてください。'],
  errUpdated: ['O mod foi atualizado. Reinicie o Folia para concluir.', 'The mod was updated. Restart Folia to finish.', '모드가 업데이트되었습니다. Folia를 다시 시작하세요.', '模组已更新，请重启 Folia 以完成。', 'MOD が更新されました。Folia を再起動してください。'],
  errLocal: ['O serviço local do mod não respondeu. Reinicie o Folia.', 'The mod’s local service did not respond. Restart Folia.', '모드의 로컬 서비스가 응답하지 않습니다. Folia를 다시 시작하세요.', '模组的本地服务没有响应，请重启 Folia。', 'MOD のローカルサービスが応答しません。Folia を再起動してください。'],

  // Painel
  panel: ['Clipe de fundo', 'Background video', '배경 영상', '背景视频', '背景動画'],
  kind: ['Tipo de vídeo', 'Video type', '영상 종류', '视频类型', '動画の種類'],
  sync: ['Sincronizar com a música', 'Sync with the music', '음악에 싱크 맞추기', '与音乐同步', '曲と同期'],
  redo: ['Refazer', 'Redo', '다시', '重试', 'やり直す'],
  redoHint: ['Analisar de novo', 'Analyze again', '다시 분석', '重新分析', 'もう一度解析'],
  fine: ['Ajuste fino', 'Fine-tune', '미세 조정', '微调', '微調整'],
  later: ['Atrasar o vídeo', 'Delay the video', '영상 늦추기', '延后视频', '動画を遅らせる'],
  laterHint: ['Mostra um ponto anterior do vídeo (Shift: 1 s)', 'Shows an earlier point of the video (Shift: 1 s)', '영상의 이전 지점을 표시 (Shift: 1초)', '显示视频较早的位置（Shift：1 秒）', '動画の少し前を表示（Shift: 1 秒）'],
  sooner: ['Adiantar o vídeo', 'Advance the video', '영상 앞당기기', '提前视频', '動画を早める'],
  soonerHint: ['Mostra um ponto mais à frente do vídeo (Shift: 1 s)', 'Shows a later point of the video (Shift: 1 s)', '영상의 다음 지점을 표시 (Shift: 1초)', '显示视频较后的位置（Shift：1 秒）', '動画の少し先を表示（Shift: 1 秒）'],
  zero: ['Zerar o ajuste', 'Reset the adjustment', '조정 초기화', '重置微调', '調整をリセット'],
  lock: ['Travar neste ponto', 'Lock at this point', '이 지점에 고정', '锁定在此处', 'この位置で固定'],
  lockHint: ['Usa o ponto atual do vídeo e da música como referência', 'Uses the current point of the video and the song as reference', '현재 영상과 음악의 위치를 기준으로 사용', '以当前视频和歌曲的位置为准', '現在の動画と曲の位置を基準にします'],
  change: ['Trocar de vídeo', 'Change video', '영상 변경', '更换视频', '動画を変更'],
  auto: ['Voltar ao automático', 'Back to automatic', '자동으로 되돌리기', '恢复自动', '自動に戻す'],
  paste: ['Colar link do YouTube', 'Paste a YouTube link', 'YouTube 링크 붙여넣기', '粘贴 YouTube 链接', 'YouTube のリンクを貼り付け'],
  link: ['Link do YouTube', 'YouTube link', 'YouTube 링크', 'YouTube 链接', 'YouTube のリンク'],
  use: ['Usar', 'Use', '적용', '使用', '使う'],
  strength: ['Intensidade', 'Intensity', '밝기', '强度', '濃さ'],
  strengthHint: ['Intensidade do vídeo', 'Video intensity', '영상 밝기', '视频强度', '動画の濃さ'],
  hide: ['Ocultar', 'Hide', '숨기기', '隐藏', '隠す'],
  hideHint: ['Alt+B mostra de novo', 'Alt+B shows it again', 'Alt+B로 다시 표시', '按 Alt+B 重新显示', 'Alt+B で再表示'],
  show: ['Mostrar controles do clipe', 'Show video controls', '영상 컨트롤 표시', '显示视频控件', '動画の操作パネルを表示'],
  hiddenToast: ['Controles ocultos. Alt+B mostra de novo.', 'Controls hidden. Alt+B shows them again.', '컨트롤을 숨겼습니다. Alt+B로 다시 표시합니다.', '控件已隐藏，按 Alt+B 重新显示。', '操作パネルを隠しました。Alt+B で再表示します。']
};

const known = (tag) => {
  const id = String(tag || '').toLowerCase().split(/[-_]/)[0];
  return ORDER.includes(id) ? id : '';
};

// Automatico: segue o Folia quando ele nao esta em ingles (o padrao dele para
// idiomas que nao tem); senao, o idioma do Windows.
export function resolveLanguage(setting, hostTag, systemTag) {
  if (known(setting)) return known(setting);
  const host = known(hostTag);
  return (host !== 'en' && host) || known(systemTag) || 'en';
}

export function translator(lang) {
  const at = Math.max(0, ORDER.indexOf(lang));
  return (key, vars) => {
    let text = TEXTS[key][at];
    for (const [k, v] of Object.entries(vars || {})) text = text.replace('{' + k + '}', v);
    return text;
  };
}
