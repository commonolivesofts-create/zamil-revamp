import { escapeHtml } from '../../../../shared/utils/html.js';

const LOGO_URL =
  'https://cdn-ilbbkmj.nitrocdn.com/cRYFiDiEDxSTYcPdyCcSPfHxCQdqrdfA/assets/images/optimized/rev-55dae52/zamilplastic.com/wp-content/uploads/2024/05/Zamil-plastic-Logo.png';

const PRIMARY_GREEN = '#146B36';
const DARK_GREEN = '#0E4F28';
const GOLD = '#C9A227';
const LIGHT_GOLD = '#FDF3D6';
const PALE_GREEN = '#EAF7EE';
const GRAY_TEXT = '#6B7280';
const DARK_TEXT = '#263442';
const DIVIDER_GRAY = '#D5DAE0';

export function buildBirthdayEmailSubject(employeeName) {
  return `Happy Birthday, ${employeeName}! 🎉`;
}

export function buildBirthdayEmailHtml(employeeName, logoUrl = LOGO_URL) {
  const safeName = escapeHtml(employeeName);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>Happy Birthday, ${safeName}!</title>
  <style>
    body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
    table,td{mso-table-lspace:0pt;mso-table-rspace:0pt}
    img{-ms-interpolation-mode:bicubic}
    body{margin:0!important;padding:0!important;width:100%!important}
    @media only screen and (max-width:600px){
      .email-pad{padding-left:14px!important;padding-right:14px!important}
      .stack{display:block!important;width:100%!important;padding:0 0 12px!important;box-sizing:border-box}
      .email-main{width:100%!important;max-width:100%!important}
      .banner-left,.banner-right{display:block!important;width:100%!important;padding:16px 10px!important;box-sizing:border-box}
      .footer-cell{display:block!important;width:100%!important;border:0!important;padding:6px 8px!important}
      .header-left,.header-right{display:block!important;width:100%!important;padding:8px 0!important}
    }
  </style>
  <!--[if mso]><style>body,table,td,a{font-family:Arial,sans-serif!important}</style><![endif]-->
</head>
<body bgcolor="#F1F3F5" style="margin:0;padding:0;background-color:#F1F3F5;color:${DARK_TEXT};font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;">
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#F1F3F5" style="width:100%;background-color:#F1F3F5;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:16px 10px;">
        <table role="presentation" align="center" class="email-main" width="680" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:680px;margin:0 auto;border-collapse:collapse;background-color:#FFFFFF;border:1px solid ${DIVIDER_GRAY};border-radius:12px;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="padding:0;background-color:#FFFFFF;border-bottom:1px solid ${DIVIDER_GRAY};" class="email-pad">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:14px 20px 14px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td class="header-left" style="vertical-align:middle;width:55%;" valign="middle">
                          <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                            <tr>
                              <td style="vertical-align:middle;padding-right:12px;" valign="middle">
                                <img src="${logoUrl}" width="92" alt="Zamil Plastic" style="display:block;width:92px;height:auto;border:0;">
                              </td>
                              <td style="vertical-align:middle;padding:0 10px;" valign="middle">
                                <div style="width:1px;height:28px;background-color:${DIVIDER_GRAY};font-size:1px;line-height:1px;">&nbsp;</div>
                              </td>
                              <td style="vertical-align:middle;" valign="middle">
                                <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:20px;font-weight:700;color:${PRIMARY_GREEN};">Zamil Digitalization</div>
                                <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:16px;color:#8A948F;">Together We Grow</div>
                              </td>
                            </tr>
                          </table>
                        </td>
                        <td class="header-right" style="vertical-align:middle;text-align:right;width:45%;" valign="middle">
                          &nbsp;
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Banner -->
          <tr>
            <td style="padding:0;background:linear-gradient(90deg, ${LIGHT_GOLD} 0%, ${PALE_GREEN} 100%);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:6px 20px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:16px;color:${GOLD};text-align:left;">&#10024; &nbsp; &#127881; &nbsp; &#10024; &nbsp; &#127882;</td>
                </tr>
                <tr>
                  <!-- Left text -->
                  <td class="banner-left" style="width:58%;vertical-align:middle;padding:12px 12px 20px 20px;text-align:left;" width="58%" valign="middle">
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:26px;font-weight:800;color:${DARK_GREEN};text-transform:uppercase;letter-spacing:0.5px;">HAPPY BIRTHDAY!</div>
                    <div style="font-family:Georgia,'Times New Roman',serif;font-size:36px;line-height:42px;font-weight:700;color:${GOLD};margin-top:4px;overflow-wrap:anywhere;">${safeName}!</div>
                    <div style="width:60%;height:2px;background:linear-gradient(90deg, ${GOLD} 0%, ${GOLD} 60%, transparent 100%);margin:4px 0 8px;font-size:1px;line-height:1px;">&nbsp;</div>
                    <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:18px;color:${GRAY_TEXT};font-style:italic;margin-top:4px;">Wishing you a wonderful day filled with joy, laughter, and success!</div>
                  </td>
                  <!-- Right illustration -->
                  <td class="banner-right" style="width:42%;vertical-align:middle;padding:12px 20px 20px 8px;text-align:center;" width="42%" valign="middle">
                    <div style="font-size:46px;line-height:52px;">&#127874;</div>
                    <div style="font-size:22px;line-height:26px;margin-top:2px;">&#127880; &nbsp; &#127873; &nbsp; &#127880;</div>
                    <div style="font-size:20px;line-height:24px;margin-top:4px;">&#127873; &nbsp; &#127874; &nbsp; &#127873;</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Text -->
          <tr>
            <td style="padding:24px 20px;" class="email-pad">
              <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:${DARK_TEXT};">
                Dear ${safeName},
              </p>
              <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:${DARK_TEXT};">
                On behalf of everyone at Zamil, we wish you a very Happy Birthday!
              </p>
              <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:${DARK_TEXT};">
                We are so grateful to have you on our team. Your energy, enthusiasm, and contributions brighten our workplace every day.
              </p>
              <p style="margin:0 0 14px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:${DARK_TEXT};">
                May this coming year bring you health, happiness, and continued success both personally and professionally.
              </p>
              <p style="margin:0 0 24px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:${DARK_TEXT};">
                Warmest wishes for a fantastic celebration!
              </p>

              <!-- Signature -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
                <tr>
                  <td style="width:4px;background-color:${PRIMARY_GREEN};border-radius:2px;" width="4">&nbsp;</td>
                  <td style="padding-left:12px;">
                    <p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:${DARK_TEXT};">Warmest regards,</p>
                    <p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;font-weight:700;color:${DARK_TEXT};">Administration &amp; Human Resources Department</p>
                    <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;color:${PRIMARY_GREEN};font-weight:700;">Zamil Digitalization</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:0;background-color:#FFFFFF;border-top:1px solid ${DIVIDER_GRAY};">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding:14px 20px;" class="email-pad">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${PRIMARY_GREEN};font-weight:700;padding:8px;">
                          &#128101; Stronger Together
                        </td>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${PRIMARY_GREEN};font-weight:700;padding:8px;border-left:1px solid ${DIVIDER_GRAY};border-right:1px solid ${DIVIDER_GRAY};">
                          &#127942; Growing Together
                        </td>
                        <td class="footer-cell" style="text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${PRIMARY_GREEN};font-weight:700;padding:8px;">
                          &#11088; Achieving More
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Bottom ribbon wave -->
          <tr>
            <td style="height:8px;font-size:1px;line-height:8px;background:linear-gradient(90deg, ${PRIMARY_GREEN} 0%, ${GOLD} 50%, ${PRIMARY_GREEN} 100%);" bgcolor="${PRIMARY_GREEN}">&nbsp;</td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildBirthdayEmailText(employeeName) {
  return `HAPPY BIRTHDAY, ${employeeName}!

Dear ${employeeName},

On behalf of everyone at Zamil, we wish you a very Happy Birthday!

We are so grateful to have you on our team. Your energy, enthusiasm, and contributions brighten our workplace every day.

May this coming year bring you health, happiness, and continued success both personally and professionally.

Warmest wishes for a fantastic celebration!

Warmest regards,

Administration & Human Resources Department
Zamil Digitalization`;
}
