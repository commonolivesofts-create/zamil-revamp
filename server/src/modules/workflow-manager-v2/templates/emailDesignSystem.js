/*
 * Zamil Digitalization | Email Design System (v0.2.0 / Workflow Manager v1.1.0)
 * Table-based, inline-CSS, MSO-aware corporate email foundation and reusable primitives.
 * No external scripts or workbench UI controls are emitted in email output.
 */
import { escapeHtml } from '../../../shared/utils/html.js';

export const DEFAULT_LOGO_URL =
  'https://cdn-ilbbkmj.nitrocdn.com/cRYFiDiEDxSTYcPdyCcSPfHxCQdqrdfA/assets/images/optimized/rev-55dae52/zamilplastic.com/wp-content/uploads/2024/05/Zamil-plastic-Logo.png';

export const EMAIL_FONT = 'Arial, Helvetica, sans-serif';

export const DESIGN_THEMES = Object.freeze({
  'zamil-corporate': {
    name: 'Zamil Corporate',
    light: ['#146B36', '#4E5A53', '#008000', '#EAF4ED', '#103D24', '#A8BDB0'],
    dark: ['#85D39A', '#B8C7BD', '#78CD78', '#203B2C', '#103D24', '#426B52'],
  },
  'imperial-navy': {
    name: 'Imperial Navy',
    light: ['#233C59', '#52677E', '#88652F', '#EAF0F6', '#142235', '#B7C7DA'],
    dark: ['#A9C4E2', '#B7C7DA', '#E0BD80', '#23374A', '#142235', '#4B6C89'],
  },
  'executive-graphite': {
    name: 'Executive Graphite',
    light: ['#30343B', '#59616C', '#805A3D', '#EEF0F2', '#20242A', '#C9D1DA'],
    dark: ['#C4CAD3', '#B8C1CD', '#E3BFA2', '#303B48', '#20242A', '#536273'],
  },
  'heritage-teal': {
    name: 'Heritage Teal',
    light: ['#145C59', '#4C716F', '#88652F', '#E8F3F1', '#103D3B', '#AED2CF'],
    dark: ['#9CD8D0', '#AED2CF', '#E0BD80', '#203B39', '#103D3B', '#426B64'],
  },
  'signature-indigo': {
    name: 'Signature Indigo',
    light: ['#464575', '#626284', '#8A6137', '#EFEEF9', '#2D2B4C', '#C8C5E4'],
    dark: ['#C3BFF0', '#BDBDD8', '#E4BE92', '#34324D', '#2D2B4C', '#66628D'],
  },
  'heritage-burgundy': {
    name: 'Heritage Burgundy',
    light: ['#693D49', '#765B65', '#88652F', '#F6EDF0', '#432831', '#D6BBC5'],
    dark: ['#E3B6C3', '#D6BBC5', '#E0BD80', '#42272E', '#432831', '#86505A'],
  },
});

const NEUTRAL = Object.freeze({
  light: {
    outer: '#F1F3F5',
    surface: '#FFFFFF',
    surface2: '#F6F7F9',
    surface3: '#E9EDF1',
    heading: '#172333',
    text: '#263442',
    secondaryText: '#435163',
    muted: '#606A76',
    border: '#D5DAE0',
    subtle: '#E5E9ED',
    strong: '#AEB8C4',
    functional: '#818D9A',
    divider: '#DDE2E8',
    tableHead: '#F1F3F5',
    tableAlt: '#F8F9FB',
    tableBorder: '#DFE4E9',
    footer: '#F6F7F9',
    link: '#205A91',
    visited: '#594B80',
  },
  dark: {
    outer: '#111821',
    surface: '#1B2430',
    surface2: '#222E3B',
    surface3: '#303B48',
    heading: '#F1F4F8',
    text: '#E5EAF1',
    secondaryText: '#B9C4D0',
    muted: '#A4AFBD',
    border: '#394858',
    subtle: '#303B48',
    strong: '#596B7E',
    functional: '#8291A3',
    divider: '#354352',
    tableHead: '#263241',
    tableAlt: '#222E3B',
    tableBorder: '#394858',
    footer: '#222E3B',
    link: '#9CC8F5',
    visited: '#CDC7FA',
  },
});

export const SEMANTIC = Object.freeze({
  light: {
    success: ['#236344', '#EAF5EE', '#A7CEB6'],
    warning: ['#80510F', '#FFF4DD', '#E2C58D'],
    error: ['#9B343B', '#FCEDEF', '#E5B1B8'],
    info: ['#275A83', '#EAF3FA', '#B4CFE3'],
    progress: ['#4C4C88', '#EFEEF9', '#C8C5E4'],
    neutral: ['#505D6B', '#EEF1F4', '#C9D1DA'],
  },
  dark: {
    success: ['#A4DFB8', '#203B2C', '#426B52'],
    warning: ['#F5D08B', '#3C3020', '#80643C'],
    error: ['#FFB1B7', '#42272E', '#86505A'],
    info: ['#A9D4FA', '#23374A', '#4B6C89'],
    progress: ['#CDC7FA', '#34324D', '#66628D'],
    neutral: ['#C5CFDA', '#303B48', '#536273'],
  },
});

export const STATUS_MARK = Object.freeze({
  success: '&#10003;',
  warning: '!',
  error: '&times;',
  info: 'i',
  progress: '&hellip;',
  neutral: '&ndash;',
});

export function designTokens(themeId = 'zamil-corporate', mode = 'light') {
  const safeId = DESIGN_THEMES[themeId] ? themeId : 'zamil-corporate';
  const safeMode = mode === 'dark' ? 'dark' : 'light';
  const [primary, secondary, accent, brandLight, brandDark, brandMuted] =
    DESIGN_THEMES[safeId][safeMode];
  return {
    ...NEUTRAL[safeMode],
    primary,
    secondary,
    accent,
    brandLight,
    brandDark,
    brandMuted,
    onBrand: safeMode === 'dark' ? '#142235' : '#FFFFFF',
    link: primary,
    semantic: SEMANTIC[safeMode],
    mode: safeMode,
    id: safeId,
  };
}

const safeHref = (url) => {
  const s = String(url ?? '').trim();
  if (/^(https?:\/\/|mailto:|#)/i.test(s)) return escapeHtml(s);
  return '#';
};

export const dsTable = (inside, style = '', attrs = '') =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${attrs} style="width:100%;border-collapse:collapse;${style}">${inside}</table>`;

export const dsTr = (inside, attrs = '') => `<tr ${attrs}>${inside}</tr>`;

export const dsTd = (inside, style = '', attrs = '') =>
  `<td ${attrs} style="font-family:${EMAIL_FONT};${style}">${inside}</td>`;

export const dsGap = (n = 16) =>
  dsTable(
    dsTr(dsTd('&nbsp;', `height:${n}px;font-size:1px;line-height:${n}px;`, 'aria-hidden="true"')),
  );

export const dsText = (c, s, style = '') =>
  `<p style="margin:0;color:${c.text};font-family:${EMAIL_FONT};font-size:14px;line-height:21px;overflow-wrap:anywhere;word-break:break-word;${style}">${s}</p>`;

export const dsTitle = (c, s, size = 16) =>
  `<h${size === 22 ? '1' : '2'} style="margin:0;font-family:${EMAIL_FONT};font-size:${size}px;line-height:${Math.round(size * 1.4)}px;font-weight:700;color:${c.heading};overflow-wrap:anywhere;word-break:break-word;">${s}</h${size === 22 ? '1' : '2'}>`;

export const dsMuted = (c, s) => dsText(c, s, `color:${c.muted};font-size:12px;line-height:18px;`);

export const dsLink = (c, s, url = '#') =>
  `<a href="${safeHref(url)}" style="color:${c.link};text-decoration:underline;font-weight:600;overflow-wrap:anywhere;word-break:break-word;">${s}</a>`;

export const dsDivider = (c) =>
  dsTable(
    dsTr(
      dsTd('&nbsp;', `border-top:1px solid ${c.divider};font-size:1px;line-height:1px;height:1px;`),
    ),
  );

export const dsBlock = (c, body, style = '') =>
  dsTable(
    dsTr(
      dsTd(
        body,
        `padding:12px;background-color:${c.surface2};border:1px solid ${c.border};border-radius:4px;${style}`,
      ),
    ),
  );

export const dsGroup = (c, heading, body) => dsTitle(c, escapeHtml(heading)) + dsGap(8) + body;

export function dsList(c, items = [], ordered = false) {
  const tag = ordered ? 'ol' : 'ul';
  return `<${tag} style="margin:0;padding-left:22px;color:${c.text};font-family:${EMAIL_FONT};font-size:14px;line-height:21px;">${items
    .map((item) => `<li style="margin:0 0 4px;">${escapeHtml(item)}</li>`)
    .join('')}</${tag}>`;
}

export function dsAttachment(c, { name, meta, url = '#', actionLabel = 'Download document' }) {
  return dsBlock(
    c,
    dsText(c, escapeHtml(name), 'font-weight:700;') +
      (meta ? dsGap(4) + dsMuted(c, escapeHtml(meta)) : '') +
      dsGap(8) +
      dsText(c, dsLink(c, escapeHtml(actionLabel), url)),
  );
}

export const dsColumns = (c, cells) =>
  dsTable(
    dsTr(
      cells
        .map((s, i) =>
          dsTd(
            s,
            `width:${100 / cells.length}%;vertical-align:top;padding:${
              i === 0 ? '0 8px 0 0' : i === cells.length - 1 ? '0 0 0 8px' : '0 8px'
            };`,
            `class="stack" width="${Math.floor(100 / cells.length)}%" valign="top"`,
          ),
        )
        .join(''),
    ),
  );

export function dsKv(c, rows, compact = false) {
  return dsTable(
    rows
      .map(([k, v]) =>
        dsTr(
          dsTd(
            escapeHtml(k),
            `width:40%;padding:${compact ? 6 : 8}px 10px;color:${c.muted};font-size:13px;line-height:19px;border-bottom:1px solid ${c.tableBorder};vertical-align:top;`,
            'class="kv-label" width="40%"',
          ) +
            dsTd(
              v,
              `padding:${compact ? 6 : 8}px 10px;color:${c.text};font-size:14px;line-height:20px;font-weight:600;border-bottom:1px solid ${c.tableBorder};overflow-wrap:anywhere;word-break:break-word;vertical-align:top;`,
              'class="kv-value"',
            ),
        ),
      )
      .join(''),
    `background-color:${c.surface};border:1px solid ${c.tableBorder};`,
  );
}

export function dsBadge(c, type = 'neutral', label = '') {
  const palette = c.semantic[type] ?? c.semantic.neutral;
  const [fg, bg, b] = palette;
  const mark = STATUS_MARK[type] ?? STATUS_MARK.neutral;
  return `<span style="display:inline-block;background-color:${bg};color:${fg};border:1px solid ${b};border-radius:4px;padding:3px 8px;font-family:${EMAIL_FONT};font-size:12px;line-height:18px;font-weight:700;"><span aria-hidden="true">${mark}</span>&nbsp;${escapeHtml(label)}</span>`;
}

export function dsButton(c, label, url = '#', kind = 'primary', full = false) {
  let bg = c.primary;
  let fg = c.onBrand;
  let border = c.primary;
  if (kind === 'secondary' || kind === 'outline') {
    bg = c.surface;
    fg = c.primary;
  } else if (kind === 'tertiary') {
    bg = c.brandLight;
    fg = c.primary;
    border = c.brandMuted;
  } else if (c.semantic[kind]) {
    bg = c.semantic[kind][0];
    fg = c.onBrand;
    border = bg;
  }
  if (kind === 'disabled') {
    bg = c.surface3;
    fg = c.muted;
    border = c.border;
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${full ? 'width="100%"' : ''}><tr><td align="center" bgcolor="${bg}" style="padding:10px 16px;border:1px solid ${border};border-radius:4px;color:${fg};font:700 14px/20px ${EMAIL_FONT};">${escapeHtml(label)}</td></tr></table>`;
  }
  const marginStyle = full ? 'margin:6px 0;' : 'display:inline-table;margin:4px 8px 4px 0;';
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" ${full ? 'width="100%"' : ''} style="${marginStyle}">` +
    `<tr><td class="zrv-mail-btn" bgcolor="${bg}" align="center" style="background-color:${bg};border:1px solid ${border};border-radius:4px;mso-padding-alt:10px 16px;">` +
    `<a href="${safeHref(url)}" style="display:block;padding:10px 16px;color:${fg};font-family:${EMAIL_FONT};font-weight:700;font-size:14px;line-height:20px;text-decoration:none;mso-padding-alt:0;">${escapeHtml(label)}</a>` +
    `</td></tr></table>`
  );
}

export const dsActions = (c, items) =>
  dsColumns(
    c,
    items.map(([label, url, kind]) => dsButton(c, label, url, kind, true)),
  );

export function dsAlert(c, type = 'info', heading = '', body = '') {
  const palette = c.semantic[type] ?? c.semantic.info;
  const [fg, bg, b] = palette;
  const mark = STATUS_MARK[type] ?? STATUS_MARK.info;
  return dsTable(
    dsTr(
      dsTd(
        `<strong style="color:${fg};font-size:14px;line-height:20px;"><span aria-hidden="true">${mark}</span>&nbsp;${escapeHtml(heading)}</strong>` +
          dsGap(4) +
          dsText(c, escapeHtml(body), `color:${fg};`),
        `background-color:${bg};border:1px solid ${b};border-left:4px solid ${fg};padding:10px 12px;`,
      ),
    ),
  );
}

export function dsKpi(c, label, value, detail = '', kind = '') {
  const color = kind && c.semantic[kind] ? c.semantic[kind][0] : c.heading;
  const topColor = kind && c.semantic[kind] ? c.semantic[kind][0] : c.primary;
  return dsBlock(
    c,
    dsMuted(c, escapeHtml(label)) +
      dsGap(4) +
      dsText(
        c,
        escapeHtml(value),
        `color:${color};font-size:24px;line-height:30px;font-weight:700;`,
      ) +
      (detail ? dsGap(4) + dsMuted(c, escapeHtml(detail)) : ''),
    `border-top:3px solid ${topColor};`,
  );
}

export function dsProgress(c, label, percent = 50, kind = 'progress') {
  const fg = (c.semantic[kind] ?? c.semantic.progress)[0];
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  return (
    dsMuted(c, escapeHtml(label)) +
    dsGap(6) +
    dsTable(
      dsTr(
        dsTd(
          '&nbsp;',
          `height:10px;line-height:10px;font-size:1px;background-color:${fg};`,
          `width="${clamped}%"`,
        ) +
          dsTd(
            '&nbsp;',
            `height:10px;line-height:10px;font-size:1px;background-color:${c.surface3};`,
          ),
      ),
      'table-layout:fixed;',
    ) +
    dsGap(4) +
    dsMuted(c, `${clamped}%`)
  );
}

export function dsDataTable(c, heads, rows, opts = {}) {
  const cell = (v, i, isHead, r) =>
    `<${isHead ? 'th' : 'td'} ${isHead ? 'scope="col"' : ''} align="${opts.numeric?.includes(i) ? 'right' : 'left'}" style="font-family:${EMAIL_FONT};font-size:13px;line-height:19px;padding:${opts.compact ? 6 : 8}px;vertical-align:top;color:${
      isHead ? c.heading : c.text
    };background-color:${
      isHead
        ? c.tableHead
        : opts.exception && r === 0
          ? c.semantic.error[1]
          : opts.stripe && r % 2
            ? c.tableAlt
            : c.surface
    };border-bottom:1px solid ${c.tableBorder};${
      opts.bordered ? `border:1px solid ${c.tableBorder};` : ''
    }overflow-wrap:anywhere;word-break:break-word;${isHead ? 'font-weight:700;' : ''}">${v}</${isHead ? 'th' : 'td'}>`;

  const caption = opts.label
    ? `<caption style="text-align:start;font-family:${EMAIL_FONT};font-weight:700;font-size:13px;color:${c.heading};padding:0 0 6px;">${escapeHtml(opts.label)}</caption>`
    : '';
  return (
    `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:10px 0 14px;border-collapse:collapse;table-layout:fixed;border:1px solid ${c.tableBorder};" aria-label="${escapeHtml(opts.label || 'Business data')}">` +
    caption +
    `<thead><tr>${heads.map((h, i) => cell(escapeHtml(h), i, true, 0)).join('')}</tr></thead>` +
    `<tbody>${rows
      .map((r, j) => `<tr>${r.map((v, i) => cell(v, i, false, j)).join('')}</tr>`)
      .join('')}</tbody></table>`
  );
}

export function dsTimeline(c, steps) {
  const statusLabels = {
    success: 'Completed',
    progress: 'In progress',
    warning: 'Pending',
    error: 'Failed',
    info: 'Submitted',
    neutral: 'Not started',
  };
  return dsTable(
    steps
      .map(([label, detail, type], i) => {
        const palette = c.semantic[type] ?? c.semantic.neutral;
        return dsTr(
          dsTd(
            `<span style="color:${palette[0]};font-weight:700;font-size:14px;">${i + 1}</span>`,
            `width:30px;vertical-align:top;padding:10px 8px;border-left:3px solid ${palette[0]};border-bottom:1px solid ${c.tableBorder};`,
            'width="30"',
          ) +
            dsTd(
              dsText(c, escapeHtml(label), 'font-weight:700;') + dsMuted(c, escapeHtml(detail)),
              `padding:10px;border-bottom:1px solid ${c.tableBorder};vertical-align:top;`,
            ) +
            dsTd(
              dsBadge(c, type, statusLabels[type] || 'Status'),
              'padding:10px;vertical-align:top;',
              'align="right"',
            ),
        );
      })
      .join(''),
  );
}

export function dsHeader(c, options = {}) {
  const url = options.blockImages ? '' : options.logoUrl || DEFAULT_LOGO_URL;
  const logo = url
    ? `<img src="${escapeHtml(url)}" width="110" alt="Zamil Plastics" style="display:block;width:110px;max-width:110px;height:auto;border:0;color:${c.heading};font-family:${EMAIL_FONT};font-size:14px;font-weight:700;">`
    : `<span style="font-family:${EMAIL_FONT};font-size:15px;font-weight:700;color:${c.heading};">Zamil Plastics</span>`;
  return dsTable(
    dsTr(
      dsTd(
        '&nbsp;',
        `height:4px;font-size:1px;line-height:4px;background-color:${c.primary};`,
        `bgcolor="${c.primary}"`,
      ),
    ) +
      dsTr(
        dsTd(
          dsTable(
            dsTr(
              dsTd(
                logo,
                'width:128px;padding-right:14px;vertical-align:middle;',
                'class="header-logo" width="128" valign="middle"',
              ) +
                dsTd(
                  dsTitle({ ...c, heading: c.primary }, 'Zamil Digitalization', 20) +
                    dsText(
                      c,
                      'Workflow Manager v1.1.0',
                      `font-size:14px;color:${c.secondaryText};line-height:20px;`,
                    ),
                  `border-left:1px solid ${c.border};padding-left:14px;vertical-align:middle;`,
                  'class="header-title" valign="middle"',
                ),
            ),
          ),
          `padding:16px 20px;background-color:${c.surface};border-bottom:1px solid ${c.border};`,
          'class="email-pad"',
        ),
      ),
  );
}

export const DEFAULT_FOOTER_NOTICE =
  'This is an automated email from Workflow Manager. Please do not reply directly. Links require sign-in.';

/** `notice` replaces the automated-email sentence (plain text); defaults to the workflow wording. */
export function dsFooter(c, { notice = DEFAULT_FOOTER_NOTICE } = {}) {
  const year = String(new Date().getFullYear());
  return dsTable(
    dsTr(
      dsTd(
        dsTable(
          dsTr(
            dsTd(
              dsText(c, 'Zamil Plastic Industries Co.', `color:${c.primary};font-weight:700;`) +
                dsGap(4) +
                dsMuted(
                  c,
                  'Dammam Second (2nd) Industrial City, 23rd Street<br>P.O. Box 1748, Al Khobar 31952, Saudi Arabia',
                ) +
                dsGap(4) +
                dsText(
                  c,
                  dsLink(c, 'www.zamilplastic.com', 'https://zamilplastic.com/en/'),
                  'font-size:12px;line-height:18px;',
                ) +
                dsGap(8) +
                dsDivider(c) +
                dsGap(8) +
                dsMuted(
                  c,
                  `${escapeHtml(notice)}<br>&copy; ${year} Zamil Plastics. All rights reserved.`,
                ),
              `border-left:4px solid ${c.primary};padding-left:12px;`,
            ),
          ),
        ),
        `padding:14px 20px;background-color:${c.footer};`,
        'class="email-pad"',
      ),
    ),
  );
}

export function wrapDesignSystemEmail(
  bodyHtml,
  design = {},
  {
    preheader = 'Workflow Manager notification',
    logoUrl = DEFAULT_LOGO_URL,
    blockImages = false,
    footerNotice = DEFAULT_FOOTER_NOTICE,
  } = {},
) {
  const c = designTokens(design.theme, design.mode);
  const w = ['680', '800', '100%'].includes(String(design.width)) ? String(design.width) : '680';
  const isFull = w === '100%';
  const widthAttr = isFull ? '100%' : w;
  const maxWidth = isFull ? '100%' : `${w}px`;

  const mobileCss =
    `@media only screen and (max-width:600px){` +
    `.email-pad{padding-left:16px!important;padding-right:16px!important}` +
    `.stack{display:block!important;width:100%!important;padding:0 0 12px!important;box-sizing:border-box}` +
    `.header-logo,.header-title{display:block!important;width:100%!important;padding:0!important;border:0!important}` +
    `.header-title{padding-top:12px!important}` +
    `.kv-label{width:38%!important}.kv-label,.kv-value{padding:8px!important}` +
    `.outer-pad{padding:0!important}.email-main{width:100%!important;max-width:100%!important}}`;

  const pre = `<div style="display:none!important;visibility:hidden;opacity:0;color:${c.outer};height:0;width:0;max-height:0;max-width:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;">${escapeHtml(preheader)}</div>`;

  const innerContent =
    dsHeader(c, { logoUrl, blockImages }) +
    dsTable(
      dsTr(
        dsTd(
          bodyHtml,
          `padding:18px 20px 22px;background-color:${c.surface};color:${c.text};`,
          'class="email-pad"',
        ),
      ),
    ) +
    dsFooter(c, { notice: footerNotice });

  const mainShell = `<table role="presentation" align="center" class="email-main" width="${widthAttr}" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.surface}" style="width:100%;max-width:${maxWidth};margin:0 auto;border-collapse:collapse;background-color:${c.surface};border:1px solid ${c.border};"><tr><td>${innerContent}</td></tr></table>`;

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="${c.mode}"><meta name="supported-color-schemes" content="${c.mode}">` +
    `<title>Zamil Digitalization | Workflow Manager</title>` +
    `<style>body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}img{-ms-interpolation-mode:bicubic}body{margin:0!important;padding:0!important;width:100%!important}a[x-apple-data-detectors]{color:inherit!important;text-decoration:inherit!important}.zrv-mail-btn a{text-decoration:none!important}${mobileCss}</style>` +
    `<!--[if mso]><style>body,table,td,a{font-family:Arial,sans-serif!important}</style><![endif]--></head>` +
    `<body bgcolor="${c.outer}" style="margin:0;padding:0;background-color:${c.outer};color:${c.text};font-family:${EMAIL_FONT};font-size:14px;line-height:21px;">` +
    pre +
    `<table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="${c.outer}" style="width:100%;background-color:${c.outer};border-collapse:collapse;"><tr><td align="center" class="outer-pad" style="padding:${isFull ? '0' : '16px 10px'};">` +
    `${!isFull ? `<!--[if mso]><table role="presentation" width="${w}" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->` : ''}` +
    mainShell +
    `${!isFull ? '<!--[if mso]></td></tr></table><![endif]-->' : ''}` +
    `</td></tr></table></body></html>`
  );
}
