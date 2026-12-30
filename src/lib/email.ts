const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;
const ABSENKU_LOGO_URL = 'https://www.absenkupkl.my.id/logo.png';
const DEFAULT_SUPPORT_EMAIL = 'support@absenkupkl.my.id';
const WIB_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatWibTimestamp(date = new Date()): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const day = String(wib.getUTCDate()).padStart(2, '0');
  const month = WIB_MONTHS[wib.getUTCMonth()] ?? '';
  const year = wib.getUTCFullYear();
  const hour = String(wib.getUTCHours()).padStart(2, '0');
  const minute = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year} pukul ${hour}.${minute} WIB`;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(
    process.env['RESEND_API_KEY']?.trim() && process.env['RESEND_FROM_EMAIL']?.trim()
  );
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env['RESEND_API_KEY']?.trim();
  const from = process.env['RESEND_FROM_EMAIL']?.trim();
  const replyTo =
    input.replyTo?.trim() ||
    process.env['RESEND_REPLY_TO_EMAIL']?.trim() ||
    DEFAULT_SUPPORT_EMAIL;

  if (!apiKey || !from) {
    return { ok: false, skipped: true, error: 'Konfigurasi email (Resend) belum lengkap.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        error: `Resend menolak permintaan (${response.status}): ${detail.slice(0, 300)}`,
      };
    }

    return { ok: true };
  } catch (error) {
    const message =
      error instanceof Error && error.name === 'AbortError'
        ? 'Permintaan ke Resend melebihi batas waktu.'
        : error instanceof Error
        ? error.message
        : 'Gagal menghubungi layanan email.';
    return { ok: false, error: message };
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendPasswordResetOtpEmail(params: {
  to: string;
  name: string;
  code: string;
  expiresInMinutes?: number;
}): Promise<SendEmailResult> {
  const expiresInMinutes = params.expiresInMinutes ?? 15;
  const recipientName = params.name.trim() || 'Pengguna';
  const supportEmail =
    process.env['RESEND_REPLY_TO_EMAIL']?.trim() || DEFAULT_SUPPORT_EMAIL;
  const safeName = escapeHtml(recipientName);
  const safeCode = escapeHtml(params.code);
  const safeSupportEmail = escapeHtml(supportEmail);
  const wibTimestamp = formatWibTimestamp();
  const safeTimestamp = escapeHtml(wibTimestamp);
  const subject = 'Kode Reset Kata Sandi AbsenKu UMB';
  const text = [
    `Halo ${recipientName},`,
    '',
    `Kode reset kata sandi AbsenKu UMB Anda: ${params.code}`,
    `Kode berlaku ${expiresInMinutes} menit dan hanya dapat digunakan sekali.`,
    `Dikirim pada ${wibTimestamp}.`,
    '',
    'Jangan bagikan kode ini kepada siapa pun, termasuk Administrator.',
    'Jika Anda tidak meminta reset kata sandi, abaikan email ini.',
    '',
    'Universitas Mayasari Bakti',
    'Sistem Presensi PKL Siswa · AbsenKu UMB',
    `Butuh bantuan? Hubungi ${supportEmail}.`,
  ].join('\n');

  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:#f8fafc;background:#f8fafc;">Kode verifikasi AbsenKu Anda ${safeCode}. Berlaku ${expiresInMinutes} menit dan jangan dibagikan kepada siapa pun.</div>
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-collapse:collapse;">
        <tr>
          <td style="padding:0 12px 0 0;vertical-align:middle;">
            <img src="${ABSENKU_LOGO_URL}" width="44" height="44" alt="Logo AbsenKu" style="display:block;width:44px;height:44px;border:0;outline:none;text-decoration:none;border-radius:12px;" />
          </td>
          <td style="vertical-align:middle;">
            <p style="margin:0 0 2px;font-size:15px;font-weight:700;color:#0f172a;">AbsenKu</p>
            <p style="margin:0;font-size:12px;line-height:1.4;color:#64748b;">Universitas Mayasari Bakti</p>
          </td>
        </tr>
      </table>
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;">Kode Reset Kata Sandi</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">Halo ${safeName}, masukkan kode berikut untuk mengatur ulang kata sandi akun Anda:</p>
      <div style="margin:0 0 16px;padding:18px 12px;border-radius:14px;background:#ecfdf5;border:1px solid #a7f3d0;text-align:center;">
        <div style="font-family:'Courier New',Courier,monospace;font-size:32px;line-height:1.2;font-weight:700;letter-spacing:10px;padding-left:10px;color:#047857;user-select:all;-webkit-user-select:all;-ms-user-select:all;cursor:text;">${safeCode}</div>
        <p style="margin:10px 0 0;font-size:11px;line-height:1.5;color:#047857;">Ketuk atau klik kode untuk menyalin seluruh 6 digit</p>
      </div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#475569;">Kode berlaku <strong>${expiresInMinutes} menit</strong> dan hanya dapat digunakan sekali.</p>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#475569;">Jangan bagikan kode ini kepada siapa pun, termasuk Administrator.</p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#64748b;">Jika Anda tidak meminta reset kata sandi, abaikan email ini dan akun Anda tetap aman.</p>
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e2e8f0;text-align:center;">
        <p style="margin:0 0 4px;font-size:11px;line-height:1.6;color:#94a3b8;">Dikirim pada ${safeTimestamp}</p>
        <p style="margin:0 0 2px;font-size:12px;font-weight:700;line-height:1.5;color:#334155;">Universitas Mayasari Bakti</p>
        <p style="margin:0 0 4px;font-size:11px;line-height:1.6;color:#64748b;">Sistem Presensi PKL Siswa · AbsenKu UMB</p>
        <p style="margin:0;font-size:11px;line-height:1.6;color:#94a3b8;">Butuh bantuan? Hubungi <a href="mailto:${safeSupportEmail}" style="color:#047857;text-decoration:none;">${safeSupportEmail}</a>.</p>
      </div>
    </div>
  </body>
</html>`;

  return sendEmail({
    to: params.to,
    subject,
    html,
    text,
    replyTo: supportEmail,
  });
}
