// Folia 用 in 代表印度尼西亚语。id 是浏览器和部分宿主使用的别名。
function label(zh, tw, en, id, vi) {
    return { 'zh-CN': zh, 'zh-TW': tw, en, in: id, id, vi };
}

export const title = label('潮落 · 多米诺', '潮落 · 多米諾', 'Aftertide · Dominoes', 'Aftertide · Domino', 'Aftertide · Domino');

export const settings = [
    {
        key: 'keywordColoring', type: 'boolean', defaultValue: true,
        label: label('关键词着色', '關鍵字著色', 'Keyword colors', 'Warna kata kunci', 'Màu từ khóa'),
        description: label(
            '将主题词色和自定义词色同步到歌词与骨牌。',
            '將主題和自訂的關鍵字顏色同步到歌詞與骨牌。',
            'Apply theme and custom colors to the lyrics and matching dominoes.',
            'Terapkan warna tema dan warna khusus pada lirik dan keping domino yang sesuai.',
            'Áp dụng màu chủ đề và màu tùy chỉnh cho lời bài hát và các quân domino tương ứng.'
        ),
    },
    {
        key: 'keywords', type: 'text', defaultValue: '', placeholder: '海=#52DCEB, sunset=#FFBA62',
        label: label('自定义词色', '自訂關鍵字顏色', 'Custom keyword colors', 'Warna khusus kata kunci', 'Màu từ khóa tùy chỉnh'),
        description: label(
            '用逗号分隔“词=#色值”。自定义优先，留空则跟随 Folia 主题。',
            '用逗號分隔「詞=#色碼」。自訂顏色優先，留空則沿用 Folia 主題。',
            'Separate word=#RRGGBB pairs with commas. These override theme colors. Leave blank to use the Folia theme.',
            'Pisahkan pasangan kata=#RRGGBB dengan koma. Warna ini diutamakan. Kosongkan untuk mengikuti tema Folia.',
            'Phân cách các cặp từ=#RRGGBB bằng dấu phẩy. Màu tùy chỉnh được ưu tiên. Để trống để dùng màu chủ đề Folia.'
        ),
    },
    {
        key: 'pullback', type: 'number', min: 3, max: 14, step: 1, defaultValue: 7,
        label: label('尾奏拉远时长（秒）', '尾奏拉遠時間（秒）', 'Pullback duration (seconds)', 'Durasi kamera menjauh (detik)', 'Thời gian kéo máy ra xa (giây)'),
        description: label(
            '尾奏较短时，镜头会自动加快。',
            '尾奏較短時，鏡頭會自動加快。',
            'The camera moves faster if the outro is short.',
            'Kamera bergerak lebih cepat jika bagian akhir lagu singkat.',
            'Máy quay di chuyển nhanh hơn nếu đoạn kết ngắn.'
        ),
    },
    {
        key: 'caption', type: 'boolean', defaultValue: true,
        label: label('封面下显示歌名和歌手', '封面下顯示歌名和歌手', 'Show title and artist below the cover',
            'Tampilkan judul dan artis di bawah sampul', 'Hiện tên bài hát và nghệ sĩ bên dưới ảnh bìa'),
    },
    {
        key: 'useFont', type: 'boolean', defaultValue: false,
        label: label('跟随 Folia 字体', '使用 Folia 字型', 'Use the Folia font', 'Gunakan fon Folia', 'Dùng phông chữ của Folia'),
    },
];
