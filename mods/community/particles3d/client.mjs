// public/mods/builtin/particles3d/client.mjs
// 封面粒子背景（自 Folia 社区版 particles 像素级移植，上游 Mineradio）：
// 封面铺成粒子网格，按歌挑形态（丝绸/滚筒/星球/唱片），涟漪随低频扩散，
// 轨道相机拖动转视角、双击回正，陀螺仪倾斜视差（默认关）。
// three 与 OrbitControls 随包 vendor（模组客户端无法解析裸包名）。

/** @typedef {import('../../../mods/folium').FoliumClientApi} Folium */

import { mountParticles } from './stage.mjs';

const settings = [
    {
        key: 'form',
        type: 'select',
        label: { 'zh-CN': '形态', 'zh-TW': '形態', en: 'Form', in: 'Bentuk', vi: 'Hình thái' },
        description: {
            'zh-CN': '粒子的排布方式；「自动」按歌挑一种，同一首歌总是同一种',
            'zh-TW': '粒子的排布方式；「自動」按歌挑一種，同一首歌總是同一種',
            en: 'How the particles arrange; Auto picks one per song and keeps it for that song',
            in: 'Cara partikel tersusun; Otomatis memilih satu per lagu dan menyimpannya untuk lagu itu',
            vi: 'Cách các hạt sắp xếp; Tự động chọn một kiểu mỗi bài và giữ nguyên cho bài đó',
         },
        options: [
            { value: 'auto', label: { 'zh-CN': '自动', 'zh-TW': '自動', en: 'Auto', in: 'Otomatis', vi: 'Tự động' } },
            { value: 'silk', label: { 'zh-CN': '丝绸', 'zh-TW': '絲綢', en: 'Silk', in: 'Sutra', vi: 'Lụa' } },
            { value: 'tunnel', label: { 'zh-CN': '滚筒', 'zh-TW': '滾筒', en: 'Tunnel', in: 'Tabung', vi: 'Trống quay' } },
            { value: 'planet', label: { 'zh-CN': '星球', 'zh-TW': '星球', en: 'Planet', in: 'Planet', vi: 'Hành tinh' } },
            { value: 'vinyl', label: { 'zh-CN': '唱片', 'zh-TW': '唱片', en: 'Vinyl', in: 'Piringan hitam', vi: 'Đĩa than' } },
        ],
        defaultValue: 'auto',
    },
    {
        key: 'grid',
        type: 'number',
        label: { 'zh-CN': '网格密度', 'zh-TW': '網格密度', en: 'Grid density', in: 'Kepadatan kisi', vi: 'Mật độ lưới' },
        description: {
            'zh-CN': '每边的格数。越大越细腻，也越吃性能；96 是调好的默认值',
            'zh-TW': '每邊的格數。越大越細膩，也越吃效能；96 是調好的預設值',
            en: 'Cells per side. Finer and heavier as it grows; 96 is the tuned default',
            in: 'Jumlah sel tiap sisi. Makin besar makin halus tapi makin berat; 96 adalah bawaan yang sudah disetel',
            vi: 'Số ô mỗi cạnh. Càng lớn càng mịn nhưng càng nặng; 96 là mặc định đã tinh chỉnh',
         },
        min: 32,
        max: 192,
        step: 1,
        defaultValue: 96,
    },
    {
        key: 'intensity',
        type: 'number',
        label: { 'zh-CN': '整体强度', 'zh-TW': '整體強度', en: 'Intensity', in: 'Intensitas', vi: 'Cường độ' },
        description: {
            'zh-CN': '乘在频段与尺寸上的整体强度；1 为标定值',
            'zh-TW': '乘在頻段與尺寸上的整體強度；1 為標定值',
            en: 'Overall strength over the bands and sizes; 1 is the calibrated value',
            in: 'Kekuatan keseluruhan pada pita dan ukuran; 1 adalah nilai kalibrasi',
            vi: 'Độ mạnh tổng trên các dải và kích thước; 1 là giá trị chuẩn',
         },
        min: 0,
        max: 2,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'glow',
        type: 'number',
        label: { 'zh-CN': '发光强度', 'zh-TW': '發光強度', en: 'Glow', in: 'Cahaya', vi: 'Độ sáng' },
        description: {
            'zh-CN': '粒子亮度倍数；默认 0.7，比原来的标定值暗一点，太亮会抢歌词',
            'zh-TW': '粒子亮度倍數；預設 0.7，比原來的標定值暗一點，太亮會搶歌詞',
            en: 'Particle brightness multiplier; 0.7 is dimmer than the old calibrated value so it does not fight the lyrics',
            in: 'Pengali kecerahan partikel; 0,7 lebih redup dari nilai kalibrasi lama agar tidak menyaingi lirik',
            vi: 'Hệ số độ sáng hạt; 0,7 mờ hơn giá trị chuẩn cũ để không lấn lời bài hát',
         },
        min: 0.2,
        max: 1.5,
        step: 0.05,
        defaultValue: 0.7,
    },
    {
        key: 'pointScale',
        type: 'number',
        label: { 'zh-CN': '粒子大小', 'zh-TW': '粒子大小', en: 'Point size', in: 'Ukuran titik', vi: 'Cỡ điểm' },
        description: { 'zh-CN': '单个粒子的大小倍数', 'zh-TW': '單個粒子的大小倍數', en: 'Size multiplier of each particle', in: 'Pengali ukuran tiap partikel', vi: 'Hệ số kích thước mỗi hạt' },
        min: 0.4,
        max: 2.5,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'tintStrength',
        type: 'number',
        label: { 'zh-CN': '染色强度', 'zh-TW': '染色強度', en: 'Tint strength', in: 'Kekuatan pewarnaan', vi: 'Độ nhuộm màu' },
        description: {
            'zh-CN': '主题色染色的强度，0 是完全用封面本身的颜色',
            'zh-TW': '主題色染色的強度，0 是完全用封面本身的顏色',
            en: 'How strongly the theme colour tints; 0 keeps the cover\'s own colours',
            in: 'Seberapa kuat warna tema mewarnai; 0 memakai warna sampul aslinya',
            vi: 'Mức nhuộm của màu chủ đề; 0 là dùng màu ảnh bìa gốc',
         },
        min: 0,
        max: 1,
        step: 0.05,
        defaultValue: 1,
    },
    {
        key: 'autoRipple',
        type: 'boolean',
        label: { 'zh-CN': '自动涟漪', 'zh-TW': '自動漣漪', en: 'Auto ripples', in: 'Riak otomatis', vi: 'Gợn sóng tự động' },
        description: {
            'zh-CN': '随低频自动打涟漪（关掉后只有鼓点爆裂会推一下）',
            'zh-TW': '隨低頻自動打漣漪（關掉後只有鼓點爆裂會推一下）',
            en: 'Ripples fire with the bass (off: only beat bursts push the field)',
            in: 'Riak mengikuti bass (mati: hanya ledakan ketukan yang mendorong)',
            vi: 'Gợn sóng theo bass (tắt: chỉ tiếng trống mạnh mới đẩy)',
         },
        defaultValue: true,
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
        id: 'particles',
        label: { 'zh-CN': '粒子', 'zh-TW': '粒子', en: 'Particles', in: 'Partikel', vi: 'Hạt' },
        // 与 Folia 社区版的排序一致（sora 50 · particles 55 · sonic 58）。
        order: 55,
        mount: (container, ctx) => mountParticles(container, ctx),
        settings,
    });
}
