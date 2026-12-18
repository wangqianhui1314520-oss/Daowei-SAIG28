/** Original, self-contained drawings for the 12 SAIG mock locations. No network resources. */
type ScenePoint = {
  id: string;
  name: string;
  title: string;
  color: string;
  left: boolean;
  right: boolean;
};
type Variant = 'design' | 'match' | 'wrong' | 'missing';
const palettes: Record<string, [string, string, string]> = {
  蓝: ['#1269eb', '#142c9e', '#12c6ff'],
  绿: ['#0a9c74', '#03614d', '#5ff6b7'],
  红: ['#ed373f', '#9e1238', '#ff966c'],
  紫: ['#9148e7', '#43269e', '#ef86ff'],
  橙: ['#ff841c', '#d34c0c', '#ffd957'],
  黄: ['#f5b50c', '#dd8010', '#fff287'],
  黑: ['#424958', '#0d1321', '#87c7ee'],
  青: ['#029ba9', '#006b83', '#89ffe7'],
};

const repeat = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join('');
const xml = (value: string) =>
  [...value]
    .slice(0, 24)
    .join('')
    .replace(/[\p{Cc}\ud800-\udfff]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
const group = (x: number, y: number, content: string, scale = 1) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
const svgUse = (id: string, x: number, y: number, scale = 1) =>
  group(x, y, `<use href="#${id}"/>`, scale);
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" rx="${r}"/>`;
const oval = (x: number, y: number, w: number, h: number, fill: string) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${fill}"/>`;
const shadow = (x: number, y: number, w: number, h: number) => oval(x, y, w, h, 'url(#shadow)');
const text = (x: number, y: number, size: number, label: string, fill = 'white', tracking = 0) =>
  `<text text-anchor="middle" x="${x}" y="${y}" font-size="${size}" letter-spacing="${tracking}" fill="${fill}" font-weight="bold">${xml(label)}</text>`;
const grad = (id: string, start: string, end: string, diagonal = false) =>
  `<linearGradient id="${id}" x2="${diagonal ? 1 : 0}" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient>`;
const brand = (x: number, y: number, scale: number, ink = '#fff') =>
  group(
    x,
    y,
    `<path fill="${ink}" d="M-127 1l19-19h14l-19 19zm9 14l34-34h14l-34 34zm23 0l19-19h14l-19 19z"/>` +
      text(35, 13, 36, 'SAIG 2026', ink, 1.1),
    scale,
  );

const light = `<radialGradient id="glow"><stop stop-color="#fffde9" stop-opacity=".9"/><stop offset="1" stop-color="#fffde9" stop-opacity="0"/></radialGradient>
<radialGradient id="shadow"><stop stop-color="#121b2b" stop-opacity=".58"/><stop offset="1" stop-color="#121b2b" stop-opacity="0"/></radialGradient>
<g id="spot"><path d="M-13-35v24h26v-24m-13-25v25" stroke="#1b2733" fill="none" stroke-width="6"/>
<rect x="-19" y="-15" width="38" height="31" rx="7" fill="#273345"/>
<ellipse cy="11" rx="15" ry="8" fill="#fffbe7"/><ellipse cy="11" rx="65" ry="40" fill="url(#glow)"/></g>`;

// Shared construction elements. The free-standing yellow flags are intentionally
// different from the background panel, so a partial view can be sent for review.
function objects(ink: string, accent: string) {
  return `<g id="flag">${shadow(0, 12, 126, 21)}
    <path fill="#39434d" d="M-61-6H61L73 6v10H-73V6z"/>${rect(-73, 6, 146, 10, '#202731')}
    ${rect(-55, -360, 110, 363, 'url(#yellow)')}
    <path d="M-55-245L55-316v59L-55-186z M-55-164L55-235v12L-55-152z" fill="#ffb219"/>
    <path stroke="#ffe8a0" stroke-width="4" d="M-53-359V2"/>
    ${rect(-57, -364, 114, 7, '#333d4b', 2)}
    <g transform="rotate(-90) translate(178 0)">${text(0, 19, 61, 'SAIG', '#202d3e', 6)}</g>
    ${text(0, -25, 18, '2026', '#303849', 3)}</g>
    <g id="plant">${shadow(5, 0, 92, 13)}
    ${repeat(7, (i) => `<path transform="rotate(${i * 22 - 66} 0 -49)" d="M0-45Q-32 -84 0 ${-130 + (i % 2) * 31}Q25-81 0-45" fill="${['#376b5d', '#75a466', '#1c5047'][i % 3]}"/>`)}
    <path d="M-29-57H29L22 0H-22Z" fill="url(#porcelain)"/>${oval(0, -57, 29, 4, '#e8e7e1')}</g>
    <g id="chair">${shadow(4, 0, 103, 17)}
    <path stroke="#414a51" stroke-width="6" d="M-31-62l-16 60m78-60L47-2m-60-65l-7 55m33-55l7 55"/>
    <path d="M-61-98Q-70-149 0-149Q70-149 61-98L52-56H-52Z" fill="url(#porcelain)"/>
    ${rect(-54, -80, 108, 24, '#b0b9bb', 12)}${rect(-55, -86, 110, 24, '#fbfaf5', 12)}</g>
    <g id="podium">${shadow(3, 4, 129, 21)}${rect(-79, -147, 158, 148, 'url(#porcelain)')}
    ${rect(-76, -12, 152, 12, '#59626b')}${rect(-83, -148, 166, 12, ink)}${brand(0, -79, 0.43, ink)}</g>
    <g id="screen">${rect(-65, -89, 130, 83, '#222835', 5)}${rect(-58, -83, 116, 68, ink, 1)}
    <path d="M-58-19L58-72v57H-58z" fill="${accent}" opacity=".62"/>${rect(-18, -6, 36, 8, '#424b51')}${brand(0, -49, 0.33)}</g>`;
}

function hall(stage: boolean, photo: boolean) {
  return `${rect(-70, -70, 1420, 900, 'url(#wall)')}
    <g stroke="#233342" stroke-opacity=".15" stroke-width="2">
      ${repeat(10, (i) => `<path d="M${i * 153 - 50} 0v557"/>`)}<path d="M-50 267H1350M-50 493H1350"/></g>
    ${rect(-60, 520, 1400, 38, stage ? '#11182b' : '#9da7aa')}
    ${rect(-60, 552, 1400, 300, 'url(#floor)')}
    <path stroke="#2f3a47" opacity=".15" stroke-width="2" d="${repeat(11, (i) => `M${i * 160 - 160} 552L${i * 379 - 1255} 825`)}M-50 601H1340M-50 688H1340"/>
    <path fill="url(#ceiling)" d="M-60-60H1340V79L1046 124H235L-60 79z"/>
    <g stroke="#72808f" fill="none" opacity=".42" stroke-width="5">${repeat(13, (i) => `<path d="M${i * 124 - 98} -22L${i * 69 + 226} 122"/>`)}
    <path d="M0 32H1280M47 92H1233" stroke-width="12"/></g>
    ${repeat(6, (i) => svgUse('spot', 90 + 220 * i, 68))}
    ${photo ? oval(129, 145, 475, 309, 'url(#glow)') : ''}
    ${shadow(640, 580, 676, 68)}`;
}

function backdrop(
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  ink: string,
  accent: string,
) {
  const size = Math.min(h * 0.31, (w * 0.78) / (Math.max(2, [...title].length) + 0.2), 145);
  const top = h * 0.2;
  return group(
    x,
    y,
    `<path d="M0 0L14 -10H${w - 10}L${w} 0" fill="${accent}"/>
    <path d="M${w} 0l12 8v${h - 15}l-12 7" fill="${ink}"/>
    <rect width="${w}" height="${h}" fill="url(#banner)"/>
    <clipPath id="clip"><rect width="${w}" height="${h}"/></clipPath>
    <g clip-path="url(#clip)" fill="none">
    <path stroke="${accent}" opacity=".45" stroke-width="${h * 0.25}" d="M-80 ${h * 0.51}Q${w * 0.33} ${h * 1.24} ${w + 40} ${h * 0.68}"/>
    <path stroke="${accent}" stroke-width="${h * 0.17}" d="M${w * 0.29} ${h * 1.37}Q${w * 0.82} ${h * 0.97} ${w + 50} ${h * 0.32}"/>
    <path opacity=".52" stroke="white" stroke-width="1.8" d="${repeat(10, (i) => `M-50 ${h * 0.29 + i * 10}Q${w * 0.2} ${h * (1 + i * 0.032)} ${w + 8} ${h * (0.94 - i * 0.033)}`)}"/>
    <path d="M-40 0h${w * 1.2}" stroke="white" stroke-width="4" opacity=".45"/></g>
    ${brand(w / 2, top, Math.min(w / 925, h / 365))}
    ${text(w / 2, h * 0.47 + size * 0.36, size, title, 'white', size * 0.035)}`,
  );
}

function counter(y: number, width: number, ink: string) {
  const x = 640 - width / 2;
  return group(
    x,
    y,
    `${shadow(width / 2, 7, width * 0.8, 25)}
    ${rect(6, -120, width - 12, 123, 'url(#porcelain)', 3)}
    ${rect(7, -11, width - 14, 14, '#39424d')}
    <path d="M0-128l21-10H${width - 21}l21 10v10H0Z" fill="#fff"/>
    ${rect(0, -128, width, 12, '#344053', 2)}${brand(width / 2, -62, 0.99, ink)}
    <path d="M28-107v86M${width - 28}-107v86" stroke="#101e35" opacity=".16"/>`,
  );
}

function furnishings(id: string, ink: string, accent: string) {
  const plants = svgUse('plant', 303, 608, 1.13) + svgUse('plant', 975, 608, 1.13);
  switch (id) {
    case 'A02':
      return `<path d="M347 551L290 737H990L933 551Z" fill="${ink}" opacity=".84"/>
      ${[243, 904].map((x) => rect(x, 383, 133, 222, 'url(#banner)') + rect(x + 14, 418, 6, 181, accent) + brand(x + 66, 460, 0.4)).join('')}
      <path d="M375 550h530M441 551l-66 89m462-89l68 89" stroke="white" opacity=".56" stroke-width="3"/>
      ${svgUse('plant', 302, 644, 0.8)}${svgUse('plant', 978, 644, 0.8)}`;
    case 'A03':
    case 'D03':
      return `${shadow(640, 629, 350, 29)}
      ${[417, 823].map((x) => rect(x, 527, 40, 84, '#263141') + rect(x - 27, 609, 94, 14, '#374353', 3)).join('')}
      ${rect(341, 466, 598, 74, '#f7f8f6')}
      <path d="M562 503h154l-20-20m20 20l-20 20" transform="${id === 'D03' ? 'rotate(180 640 503)' : 'translate(0 0)'}" fill="none" stroke="${ink}" stroke-width="11"/>
      ${svgUse('plant', 253, 636, 1.6)}${svgUse('plant', 1027, 636, 1.6)}`;
    case 'B01':
      return `<path fill="#465163" d="M224 545h832l77 67H147Z"/>
      ${rect(147, 611, 986, 51, '#182338')}${rect(147, 611, 986, 5, accent)}
      ${repeat(3, (i) => rect(446 - i * 16, 622 + 19 * i, 388 + 32 * i, 19, '#2d394b') + rect(446 - i * 16, 622 + 19 * i, 388 + 32 * i, 4, '#dbe2f1'))}
      ${svgUse('podium', 362, 579, 0.77)}
      <path d="M0 105L418 578H257Z M1280 105L862 578H1023Z" fill="#fff" opacity=".1"/>`;
    case 'B02':
    case 'B03':
      return `${shadow(640, 635, 380, 30)}${rect(378, 586, 524, 41, '#2e3949')}${rect(378, 586, 524, 7, accent)}
      ${svgUse('plant', 286, 642, 1.6)}${svgUse('plant', 996, 642, 1.6)}`;
    case 'C01':
      return `${counter(647, 484, ink)}${svgUse('screen', 492, 510, 0.87)}${svgUse('plant', 819, 510, 0.53)}
      ${svgUse('plant', 291, 607, 1.15)}${svgUse('chair', 944, 646, 1.09)}`;
    case 'C02':
      return [374, 640, 906]
        .map(
          (x, i) =>
            svgUse('podium', x, 651, i === 1 ? 1.13 : 0.9) +
            group(
              x,
              i === 1 ? 448 : 482,
              `<path d="M-37 33V-18L0-34l37 16v51Z" fill="${accent}"/>
      <path d="M0 33V-3l37-15v51Z" fill="${ink}"/><path d="M-37-18L0-3v36h-37Z" fill="#eff4fa"/>`,
            ),
        )
        .join('');
    case 'C03':
      return `${plants}${[499, 781].map((x) => svgUse('podium', x, 646, 0.85) + svgUse('screen', x, 520, 1.23)).join('')}`;
    case 'D01':
      return `${plants}${svgUse('chair', 477, 658, 1.21)}${svgUse('chair', 803, 658, 1.21)}
      ${shadow(642, 676, 123, 17)}${rect(632, 562, 16, 109, '#484d56')}${oval(640, 673, 62, 8, '#414a54')}
      ${oval(640, 577, 107, 15, '#a4adb0')}${oval(640, 570, 107, 15, 'white')}${svgUse('plant', 640, 571, 0.49)}`;
    case 'D02':
      return `${plants}${counter(666, 564, ink)}
      ${repeat(2, (i) => rect(401 + i * 65, 462, 50, 69, '#5e6b77', 6) + rect(398 + i * 65, 460, 56, 8, '#222b32', 2))}
      ${repeat(7, (i) => group(592 + i * 41, 530, `<path d="M-14-37H14L10 0h-20Z" fill="#fff"/>${rect(-16, -39, 32, 6, '#263947')}${rect(-12, -26, 24, 12, ink)}`))}`;
    default:
      return `${plants}${counter(667, 525, ink)}
      ${rect(443, 528, 77, 3, '#333d4d')}${rect(440, 489, 83, 43, '#dbe1e7', 4)}${oval(481, 509, 4, 4, '#fff')}
      ${rect(805, 468, 51, 62, 'white', 2)}${rect(811, 475, 39, 33, ink)}${brand(831, 521, 0.13, ink)}`;
  }
}

export function sceneSvg(point: ScenePoint, variant: Variant = 'design'): string {
  const { id } = point;
  const wrong = variant === 'wrong';
  const photo = variant !== 'design';
  const requested = Object.keys(palettes).find((k) => point.color.includes(k)) ?? '蓝';
  const [base, ink, accent] = palettes[wrong ? (requested === '红' ? '蓝' : '红') : requested];
  const title = wrong ? (id === 'A01' ? '签退处' : '问询处') : point.title || point.name;
  const frame =
    id === 'A02'
      ? [225, 134, 830, 281]
      : id === 'A03' || id === 'D03'
        ? [341, 145, 598, 333]
        : id === 'B02' || id === 'B03'
          ? [393, 136, 494, 453]
          : id === 'B01'
            ? [207, 124, 866, 431]
            : [231, 147, 818, 429];
  const stage = id.startsWith('B');
  const left = point.left && (variant !== 'missing' || point.right);
  const right = point.right && variant !== 'missing';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800" viewBox="0 0 1280 800" font-family="Arial, Microsoft YaHei, PingFang SC, sans-serif">
    <defs>${grad('wall', stage ? '#1b2637' : '#c1cbd2', stage ? '#323e56' : '#f4f2ec')}
      ${grad('floor', stage ? '#667488' : '#a1aab0', stage ? '#1d2638' : '#e4e4df')}
      ${grad('ceiling', '#101724', '#475363')}${grad('porcelain', '#fff', '#c0c8ca', true)}
      ${grad('banner', base, ink, true)}${grad('yellow', '#ffe672', '#ffb21e', true)}
      ${light}${objects(ink, accent)}</defs>
    <g transform="${photo ? 'translate(12 -13) matrix(.986 .017 -.021 1 0 0)' : 'translate(0 0)'}">
      ${hall(stage, photo)}
      ${backdrop(frame[0], frame[1], frame[2], frame[3], title, ink, accent)}
      ${furnishings(id, ink, accent)}
      ${left ? svgUse('flag', 125, 645) : ''}${right ? svgUse('flag', 1155, 645) : ''}
    </g>
    ${photo ? '<rect width="1280" height="800" fill="#e09d48" opacity=".065"/>' : ''}
  </svg>`;
}

export function sceneUrl(point: ScenePoint, variant: Variant = 'design'): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sceneSvg(point, variant));
}
