import { escapeHtml } from '../../../../shared/utils/html.js';

const PRIMARY_GREEN = '#146B36';
const GRAY_TEXT = '#435163';

function labelFor(wishType) {
  return wishType === 'WORK_ANNIVERSARY' ? 'Work Anniversary' : 'Birthday';
}

export function buildWishEmailSubject(senderName, _birthdayEmployeeName, wishType = 'BIRTHDAY') {
  return `A ${labelFor(wishType)} Wish from ${senderName} 🎉`;
}

export function buildWishEmailHtml(
  senderName,
  birthdayEmployeeName,
  message,
  wishType = 'BIRTHDAY',
) {
  const kind = labelFor(wishType);
  const kindLower = kind.toLowerCase();
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${kind} Wish from ${escapeHtml(senderName)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F1F3F5;color:#263442;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;">
  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#F1F3F5" style="width:100%;background-color:#F1F3F5;border-collapse:collapse;">
    <tr>
      <td align="center" style="padding:16px 10px;">
        <table role="presentation" align="center" width="680" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:680px;margin:0 auto;border-collapse:collapse;background-color:#FFFFFF;border:1px solid #D5DAE0;">
          <tr>
            <td style="padding:24px 20px;">
              <p>Dear ${escapeHtml(birthdayEmployeeName)},</p>
              <p>${escapeHtml(senderName)} sent you a ${escapeHtml(kindLower)} wish:</p>
              <blockquote style="border-left:4px solid ${PRIMARY_GREEN};padding-left:12px;margin:16px 0;color:${GRAY_TEXT};">
                ${escapeHtml(message)}
              </blockquote>
              <p>Best regards,<br/>Administration &amp; Human Resources Department<br/>Zamil Digitalization</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildWishEmailText(
  senderName,
  birthdayEmployeeName,
  message,
  wishType = 'BIRTHDAY',
) {
  return `Dear ${birthdayEmployeeName},\n\n${senderName} sent you a ${labelFor(wishType).toLowerCase()} wish:\n\n${message}\n\nBest regards,\nAdministration & Human Resources Department\nZamil Digitalization`;
}
