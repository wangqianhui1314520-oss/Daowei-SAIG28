const points = [
  [
    'A01',
    '签到台',
    '入口区',
    '签到处',
    '蓝色',
    33,
    76,
    'issue',
    '标题与设计不符，应为「签到处」，现场为「签退处」。背景板应为蓝色，现场为红色。',
  ],
  ['A02', '入口门头', '入口区', '欢迎入场', '绿色', 12, 82, 'done'],
  ['A03', '导视牌', '入口区', '前往主会场', '蓝色', 53, 79, 'missing'],
  ['B01', '主舞台', '舞台区', '创意主场', '蓝色', 50, 18, 'done'],
  ['B02', '左侧立牌', '舞台区', '活动日程', '紫色', 16, 19, 'done'],
  [
    'B03',
    '右侧立牌',
    '舞台区',
    '嘉宾介绍',
    '蓝色',
    84,
    19,
    'review',
    '画面右侧不完整，请确认立牌是否齐全。',
  ],
  ['C01', '创意展位', '展览区', '创意工坊', '橙色', 15, 48, 'done'],
  [
    'C02',
    '产品展位',
    '展览区',
    '新品展示',
    '绿色',
    38,
    48,
    'issue',
    '标题与背景色不符，请按效果图更换展板。',
  ],
  ['C03', '互动体验区', '展览区', '互动体验', '紫色', 62, 48, 'done'],
  ['D01', '洽谈区', '服务区', '商务洽谈', '绿色', 85, 48, 'done'],
  ['D02', '茶歇台', '服务区', '茶歇区', '橙色', 74, 76, 'missing'],
  ['D03', '出口指引', '服务区', '出口', '绿色', 91, 85, 'done'],
];
export function demo(id) {
  return {
    id,
    name: 'SAIG 2026 · 创意市集',
    demo: true,
    rev: 0,
    floor: '',
    points: points.map(([id, name, zone, title, color, x, y, status, reason], i) => {
      const owner = ['搭建一组', '舞美组', '展陈组', '现场组'][id.charCodeAt(0) - 65];
      const history =
        status === 'missing'
          ? []
          : [
              {
                id: 'seed-' + id,
                worker: owner,
                at: new Date(Date.now() - (i + 2) * 173000).toISOString(),
                photo:
                  'sample:' +
                  (status === 'issue' ? 'wrong' : status === 'review' ? 'missing' : 'match'),
                status,
                reason: reason || '验收通过，各项要求一致。',
                observed: '',
                engine: '演示记录',
              },
            ];
      return {
        id,
        name,
        zone,
        title,
        color,
        x,
        y,
        owner,
        left: ['A01', 'B01', 'C02'].includes(id),
        right: ['A01', 'B01', 'B03', 'C02'].includes(id),
        notes: '',
        ref: '',
        history,
        rev: 0,
      };
    }),
  };
}
