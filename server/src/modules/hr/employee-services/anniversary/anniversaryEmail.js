import { escapeHtml } from '../../../../shared/utils/html.js';

const LOGO_URL =
  'https://cdn-ilbbkmj.nitrocdn.com/cRYFiDiEDxSTYcPdyCcSPfHxCQdqrdfA/assets/images/optimized/rev-55dae52/zamilplastic.com/wp-content/uploads/2024/05/Zamil-plastic-Logo.png';

// Primary colors: Green and White. Secondary accent: Subtle Gold.
const PRIMARY_GREEN = '#146B36';
const LIGHT_GREEN = '#EAF4ED';
const GOLD = '#D4AF37';
const GOLD_TEXT = '#8A6A1F';

const GRAY_TEXT = '#435163';
const WHITE = '#FFFFFF';

// Dynamic ordinal suffix for the completed service years (1st, 2nd, 3rd, 4th, ...).
export function getOrdinalSuffix(years) {
  const n = Number(years);

  if (!Number.isFinite(n) || n < 1) {
    return 'th';
  }

  if (n % 100 >= 11 && n % 100 <= 13) {
    return 'th';
  }

  switch (n % 10) {
    case 1:
      return 'st';
    case 2:
      return 'nd';
    case 3:
      return 'rd';
    default:
      return 'th';
  }
}

// Backwards/alternate names for the same helper.
export const ordinalSuffix = getOrdinalSuffix;
export const formatOrdinal = (years) => `${years}${getOrdinalSuffix(years)}`;

export function buildAnniversaryEmailSubject(employeeName, _years) {
  return `Happy Work Anniversary, ${employeeName}! 🎉`;
}

export function buildAnniversaryEmailHtml(employeeName, years, logoUrl = LOGO_URL) {
  const yearLabel = years === 1 ? 'Year' : 'Years';
  const yearsText = `${years} ${yearLabel}`;
  const suffix = getOrdinalSuffix(years);
  const ordinal = `${years}${suffix}`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Happy Work Anniversary, ${escapeHtml(employeeName)}!</title>
  <style>
    body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
    table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}
    img{-ms-interpolation-mode:bicubic}
    body{margin:0!important;padding:0!important;width:100%!important}
    @media only screen and (max-width:600px){
      .email-pad{padding-left:16px!important;padding-right:16px!important}
      .stack{display:block!important;width:100%!important;padding:0 0 12px!important;box-sizing:border-box}
      .email-main{width:100%!important;max-width:100%!important}
      .banner-left,.banner-right{display:block!important;width:100%!important;padding:16px 10px!important;box-sizing:border-box}
      .milestone-number{font-size:52px!important;line-height:52px!important}
      .footer-cell{display:block!important;width:100%!important;border:0!important;padding:6px 8px!important}
    }
  </style>
  <!--[if mso]><style>body,table,td,a{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body bgcolor="#F1F3F5" style="margin:0;padding:0;background-color:#F1F3F5;color:#263442;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;">
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#F1F3F5" style="width:100%;background-color:#F1F3F5;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:16px 10px;">
        <table role="presentation" align="center" class="email-main" width="680" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:680px;margin:0 auto;border-collapse:collapse;background-color:#FFFFFF;border:1px solid #D5DAE0;">
          <tr>
            <td>
              <!-- Header -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="height:4px;font-size:1px;line-height:4px;background-color:${PRIMARY_GREEN};" bgcolor="${PRIMARY_GREEN}">&nbsp;</td>
                </tr>
                <tr>
                  <td style="padding:16px 20px;background-color:#FFFFFF;border-bottom:1px solid #D5DAE0;" class="email-pad">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td style="width:128px;padding-right:14px;vertical-align:middle;" width="128" valign="middle">
                          <img src="${escapeHtml(logoUrl)}" width="110" alt="Zamil Digitalization logo" style="display:block;width:110px;max-width:110px;height:auto;border:0;color:${PRIMARY_GREEN};font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;">
                        </td>
                        <td style="border-left:1px solid #D5DAE0;padding-left:14px;vertical-align:middle;" valign="middle">
                          <h2 style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:28px;font-weight:700;color:${PRIMARY_GREEN};">Zamil Digitalization</h2>
                          <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#4E5A53;">Together We Grow</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Anniversary Banner -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background-color:${LIGHT_GREEN};background:linear-gradient(135deg, ${LIGHT_GREEN} 0%, ${WHITE} 100%);">
                <tr>
                  <td style="padding:24px 20px;" class="email-pad">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                      <tr>
                                                <!-- Left half: milestone number -->
                          <!-- Static celebration decorations (email-safe, no animation) -->
                          <div aria-hidden="true" style="font-size:11px;line-height:12px;color:${GOLD};opacity:0.7;margin-bottom:6px;">&#10022; &nbsp; &#9733; &nbsp; &#10022;</div>
                          <div class="milestone-number" style="font-size:60px;font-weight:900;color:${PRIMARY_GREEN};line-height:60px;font-family:Arial,Helvetica,sans-serif;" aria-label="${escapeHtml(ordinal)} Work Anniversary">${years}<sup style="font-size:24px;color:${GOLD_TEXT};vertical-align:super;line-height:1;">${escapeHtml(suffix)}</sup></div>
                          <!-- Clean ordinal markup for email parsers / tests -->
                          <!--${years}<sup>${escapeHtml(suffix)}</sup>-->
                          <div style="font-size:14px;font-weight:700;color:${PRIMARY_GREEN};margin-top:6px;font-family:Arial,Helvetica,sans-serif;">Work Anniversary</div>
                          <div style="font-size:12px;color:${GOLD_TEXT};font-weight:700;margin-top:8px;font-family:Arial,Helvetica,sans-serif;">&#8212; CONGRATULATIONS! &#8212;</div>
                          <div aria-hidden="true" style="font-size:10px;line-height:12px;color:${PRIMARY_GREEN};opacity:0.5;margin-top:8px;">&#10022; &nbsp; &#10022; &nbsp; &#10022;</div>
                        </td>
<!-- Right half: greeting -->
                        <td class="banner-right" style="width:50%;vertical-align:middle;padding:10px;" width="50%" valign="middle">
                          <div style="font-size:12px;color:${GRAY_TEXT};font-weight:700;letter-spacing:1px;font-family:Arial,Helvetica,sans-serif;">HAPPY</div>
                          <div style="font-size:24px;font-weight:900;color:${PRIMARY_GREEN};font-family:Arial,Helvetica,sans-serif;line-height:28px;">WORK ANNIVERSARY,</div>
                          <div style="display:inline-block;max-width:100%;background-color:${PRIMARY_GREEN};color:${WHITE};font-weight:700;font-size:16px;padding:6px 16px;border-radius:20px;margin-top:8px;font-family:Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(employeeName)}!</div>
                          <div style="font-size:13px;color:${GRAY_TEXT};font-style:italic;margin-top:12px;font-family:Arial,Helvetica,sans-serif;">Your dedication and hard work make our team stronger!</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Email Body Text -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:24px 20px;" class="email-pad">
                    <p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#263442;">
                      Today, we celebrate <strong style="color:${PRIMARY_GREEN};">${escapeHtml(yearsText)}</strong> of your dedication, commitment, and valuable contributions.
                    </p>
                    <p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#263442;">
                      Thank you for being an important part of our journey. Your efforts and achievements are truly appreciated.
                    </p>
                    <p style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#263442;">
                      Here's to many more years of success together!
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Sign-off -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:0 20px 24px;" class="email-pad">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                      <tr>
                        <td style="width:4px;background-color:${PRIMARY_GREEN};border-radius:2px;" width="4">&nbsp;</td>
                        <td style="padding-left:12px;">
                          <p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:#263442;">Best regards,</p>
                          <p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;font-weight:700;color:#263442;">Administration &amp; Human Resources Department</p>
                          <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:${PRIMARY_GREEN};font-weight:700;">Zamil Digitalization</p>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Footer -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;background-color:${LIGHT_GREEN};">
                <tr>
                  <td style="padding:14px 20px;" class="email-pad">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${PRIMARY_GREEN};font-weight:700;padding:4px 8px;">
                          &#128101; Stronger Together
                        </td>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${PRIMARY_GREEN};font-weight:700;padding:4px 8px;border-left:1px solid #A8BDB0;border-right:1px solid #A8BDB0;">
                          &#127942; Growing Together
                        </td>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${PRIMARY_GREEN};font-weight:700;padding:4px 8px;">
                          &#11088; Achieving More
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildAnniversaryEmailText(employeeName, years) {
  const yearLabel = years === 1 ? 'Year' : 'Years';
  return `HAPPY WORK ANNIVERSARY, ${employeeName}!

Today, we celebrate ${years} ${yearLabel} of your dedication, commitment, and valuable contributions.

Thank you for being an important part of our journey. Your efforts and achievements are truly appreciated.

Here's to many more years of success together!

Best regards,

Administration & Human Resources Department
Zamil Digitalization`;
}
