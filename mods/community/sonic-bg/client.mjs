// public/mods/builtin/sonic-bg/client.mjs
// 音域回响背景（自 Folia 社区版 sonic 像素级移植，上游 Mineradio sonic-topography）：
// 数万根发光柱子组成的地形，8 个频段驱动不同起伏形态，低频上升沿打涟漪，
// 漂浮方块随低频脉冲呼吸；轨道相机拖动转视角、双击回正，自动旋转水平角（默认关），陀螺仪视差（默认关）。
// three 与 OrbitControls 随包 vendor（模组客户端无法解析裸包名）。

/** @typedef {import('../../../../mods/folium').FoliumClientApi} Folium */

import { mountSonic } from './stage.mjs';
import {
    AUTO_ROTATE_DEFAULT_SPEED,
    AUTO_ROTATE_MAX_SPEED,
    AUTO_ROTATE_MIN_SPEED,
} from './lib/autoRotate.mjs';

/** 0..100 的整数旋钮（Mineradio 的 sonicGround* 取值域，默认值照抄）。 */
const knob = (key, label, description, defaultValue, min = 0, max = 100) => ({
    key,
    type: 'number',
    label,
    description,
    min,
    max,
    step: 1,
    defaultValue,
});

const settings = [
    knob('density',
        { 'zh-CN': '地形密度', 'zh-TW': '地形密度', en: 'Density', in: 'Kepadatan medan', vi: 'Mật độ địa hình' },
        { 'zh-CN': '决定每边多少根柱子（平方增长，所以上限卡在 100）', 'zh-TW': '決定每邊多少根柱子（平方增長，所以上限卡在 100）', en: 'Columns per side (grows quadratically, so it caps at 100)', in: 'Jumlah kolom tiap sisi (tumbuh kuadratik, dibatasi 100)', vi: 'Số cột mỗi cạnh (tăng theo bình phương, giới hạn 100)' },
        46, 20),
    knob('amplitude',
        { 'zh-CN': '起伏幅度', 'zh-TW': '起伏幅度', en: 'Amplitude', in: 'Amplitudo', vi: 'Biên độ' },
        { 'zh-CN': '50 是标定值，往上按平方放大', 'zh-TW': '50 是標定值，往上按平方放大', en: '50 is the calibrated value; above it the gain squares', in: '50 adalah nilai kalibrasi; di atasnya penguatan naik kuadratik', vi: '50 là giá trị chuẩn; vượt qua mức đó độ khuếch đại tăng theo bình phương' },
        50),
    knob('range',
        { 'zh-CN': '地面范围', 'zh-TW': '地面範圍', en: 'Range', in: 'Jangkauan tanah', vi: 'Phạm vi mặt đất' },
        { 'zh-CN': '越大铺得越开', 'zh-TW': '越大鋪得越開', en: 'How far the terrain spreads', in: 'Makin besar makin lebar medannya', vi: 'Càng lớn càng trải rộng' },
        82),
    knob('lower',
        { 'zh-CN': '垂直位置', 'zh-TW': '垂直位置', en: 'Lower', in: 'Posisi vertikal', vi: 'Vị trí dọc' },
        { 'zh-CN': '越大压得越低', 'zh-TW': '越大壓得越低', en: 'Higher pushes the terrain further down', in: 'Makin besar makin menekan medan ke bawah', vi: 'Càng lớn càng đẩy địa hình xuống thấp' },
        68),
    knob('depth',
        { 'zh-CN': '景深', 'zh-TW': '景深', en: 'Depth', in: 'Kedalaman', vi: 'Độ sâu' },
        { 'zh-CN': '地形往后推多远', 'zh-TW': '地形往後推多遠', en: 'How far the terrain recedes', in: 'Seberapa jauh medan menjauh', vi: 'Địa hình lùi xa bao nhiêu' },
        62),
    knob('glow',
        { 'zh-CN': '发光强度', 'zh-TW': '發光強度', en: 'Glow', in: 'Cahaya', vi: 'Độ sáng' },
        { 'zh-CN': '柱子顶面与漂浮方块的发光强度', 'zh-TW': '柱子頂面與漂浮方塊的發光強度', en: 'Brightness of the column caps and floating cubes', in: 'Kecerahan puncak kolom dan kubus melayang', vi: 'Độ sáng mặt trên cột và khối bay' },
        68),
    knob('smoothness',
        { 'zh-CN': '平滑度', 'zh-TW': '平滑度', en: 'Smoothness', in: 'Kehalusan', vi: 'Độ mượt' },
        { 'zh-CN': '静息起伏更偏噪声（低）还是更偏波纹（高）', 'zh-TW': '靜息起伏更偏噪聲（低）還是更偏波紋（高）', en: 'Idle motion leans noisier (low) or wavier (high)', in: 'Gerak diam lebih ke noise (rendah) atau gelombang (tinggi)', vi: 'Chuyển động nghỉ nghiêng về nhiễu (thấp) hay gợn sóng (cao)' },
        50),
    knob('sharpness',
        { 'zh-CN': '锐利度', 'zh-TW': '銳利度', en: 'Sharpness', in: 'Ketajaman', vi: 'Độ sắc nét' },
        { 'zh-CN': '柱子侧面阴影的陡峭程度', 'zh-TW': '柱子側面陰影的陡峭程度', en: 'Steepness of the column side shading', in: 'Kecuraman bayangan sisi kolom', vi: 'Độ dốc bóng bên hông cột' },
        50),
    {
        key: 'cameraPitch',
        type: 'number',
        label: { 'zh-CN': '默认俯角', en: 'Default pitch' },
        description: {
            'zh-CN': '0° 是平视，35° 是从上方斜俯视；拖动后双击会回到这个角度。',
            en: '0° is eye level, 35° looks down from above; double-click returns to this angle.',
        },
        min: -35,
        max: 52,
        step: 1,
        defaultValue: 35,
        group: { 'zh-CN': '镜头', en: 'Camera' },
    },
    {
        key: 'cameraAzimuth',
        type: 'number',
        label: { 'zh-CN': '默认水平角', en: 'Default yaw' },
        description: {
            'zh-CN': '0° 正对地形；负值向左转，正值向右转，双击归位也会回到这里。',
            en: '0° faces the terrain; negative turns left, positive turns right, and double-click returns here.',
        },
        min: -60,
        max: 60,
        step: 1,
        defaultValue: 0,
        group: { 'zh-CN': '镜头', en: 'Camera' },
    },
    {
        key: 'autoRotate',
        type: 'boolean',
        label: {
            'zh-CN': '自动旋转水平角',
            'zh-TW': '自動旋轉水平角',
            en: 'Auto-rotate yaw',
            in: 'Putar sudut horizontal otomatis',
            vi: 'Tự động xoay góc ngang',
        },
        description: {
            'zh-CN': '打开后镜头绕场景持续旋转，水平角可连续转满一圈；播放暂停或静态预览时停住，恢复播放后继续。默认关闭。',
            'zh-TW': '開啟後鏡頭繞場景持續旋轉，水平角可連續轉滿一圈；播放暫停或靜態預覽時停住，恢復播放後繼續。預設關閉。',
            en: 'Keep orbiting the scene continuously, through full turns. Stops while playback is paused or in still previews, and resumes with playback. Off by default.',
            in: 'Kamera terus mengorbit pemandangan hingga putaran penuh. Berhenti saat pemutaran dijeda atau pratinjau diam, lalu lanjut saat diputar kembali. Bawaan mati.',
            vi: 'Camera liên tục quay quanh cảnh, có thể xoay trọn vòng. Dừng khi tạm dừng phát hoặc ở bản xem trước tĩnh, và tiếp tục khi phát lại. Mặc định tắt.',
        },
        defaultValue: false,
        group: { 'zh-CN': '自动旋转', 'zh-TW': '自動旋轉', en: 'Auto-rotate', in: 'Rotasi otomatis', vi: 'Tự động xoay' },
    },
    {
        key: 'rotateDirection',
        type: 'select',
        label: { 'zh-CN': '旋转方向', 'zh-TW': '旋轉方向', en: 'Rotation direction', in: 'Arah rotasi', vi: 'Chiều xoay' },
        description: {
            'zh-CN': '顺时针时水平角持续增大（画面中的场景顺时针转），逆时针时持续减小。默认顺时针。',
            'zh-TW': '順時針時水平角持續增大（畫面中的場景順時針轉），逆時針時持續減小。預設順時針。',
            en: 'Clockwise keeps increasing yaw (the scene turns clockwise on screen); counter-clockwise keeps decreasing it. Clockwise by default.',
            in: 'Searah jarum jam terus menambah yaw (pemandangan berputar searah jarum jam di layar); berlawanan arah terus menguranginya. Bawaan searah jarum jam.',
            vi: 'Theo chiều kim đồng hồ làm góc ngang tăng liên tục (cảnh quay theo chiều kim đồng hồ trên màn hình); ngược chiều kim đồng hồ làm giảm liên tục. Mặc định theo chiều kim đồng hồ.',
        },
        options: [
            {
                value: 'cw',
                label: { 'zh-CN': '顺时针', 'zh-TW': '順時針', en: 'Clockwise', in: 'Searah jarum jam', vi: 'Theo chiều kim đồng hồ' },
            },
            {
                value: 'ccw',
                label: { 'zh-CN': '逆时针', 'zh-TW': '逆時針', en: 'Counter-clockwise', in: 'Berlawanan arah jarum jam', vi: 'Ngược chiều kim đồng hồ' },
            },
        ],
        defaultValue: 'cw',
        group: { 'zh-CN': '自动旋转', 'zh-TW': '自動旋轉', en: 'Auto-rotate', in: 'Rotasi otomatis', vi: 'Tự động xoay' },
    },
    {
        key: 'rotateSpeed',
        type: 'number',
        label: { 'zh-CN': '旋转速度', 'zh-TW': '旋轉速度', en: 'Rotation speed', in: 'Kecepatan rotasi', vi: 'Tốc độ xoay' },
        description: {
            'zh-CN': '水平角每秒转过的度数；默认 12°/秒，约 30 秒转一圈。',
            'zh-TW': '水平角每秒轉過的度數；預設 12°/秒，約 30 秒轉一圈。',
            en: 'Degrees of yaw per second. The default 12°/s is one turn in about 30 seconds.',
            in: 'Derajat yaw per detik. Bawaan 12°/dtk berarti satu putaran sekitar 30 detik.',
            vi: 'Số độ góc ngang mỗi giây. Mặc định 12°/giây, khoảng 30 giây một vòng.',
        },
        min: AUTO_ROTATE_MIN_SPEED,
        max: AUTO_ROTATE_MAX_SPEED,
        step: 1,
        defaultValue: AUTO_ROTATE_DEFAULT_SPEED,
        group: { 'zh-CN': '自动旋转', 'zh-TW': '自動旋轉', en: 'Auto-rotate', in: 'Rotasi otomatis', vi: 'Tự động xoay' },
    },
    {
        key: 'gyro',
        type: 'boolean',
        label: { 'zh-CN': '陀螺仪视差', 'zh-TW': '陀螺儀視差', en: 'Gyroscope parallax', in: 'Paralaks giroskop', vi: 'Thị sai con quay' },
        description: {
            'zh-CN': '倾斜手机时镜头轻轻跟随。默认关：需要传感器，且常开更费电；设备不支持时静默不生效',
            'zh-TW': '傾斜手機時鏡頭輕輕跟隨。預設關：需要感測器，且常開更費電；裝置不支援時靜默不生效',
            en: 'The camera gently follows when you tilt the phone. Off by default: it needs the motion sensor and costs battery; silently inert where unavailable',
            in: 'Kamera mengikuti lembut saat ponsel dimiringkan. Bawaan mati: butuh sensor gerak dan lebih boros; diam-diam tidak berlaku bila perangkat tidak mendukung',
            vi: 'Camera theo nhẹ khi nghiêng máy. Mặc định tắt: cần cảm biến chuyển động và tốn pin hơn; tự động không áp dụng nếu thiết bị không hỗ trợ',
         },
        defaultValue: false,
    },
];

/** @param {Folium} folium */
export default function activate(folium) {
    folium.registries.backgrounds.register({
        id: 'sonic',
        label: { 'zh-CN': '音域回响', 'zh-TW': '音域迴響', en: 'Sonic Resonance', in: 'Resonansi Sonik', vi: 'Vang âm' },
        // 与 Folia 社区版的排序一致（sora 50 · particles 55 · sonic 58）。
        order: 58,
        mount: (container, ctx) => mountSonic(container, ctx),
        settings,
    });
}
