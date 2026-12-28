const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 10_000;

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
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
  const safeName = escapeHtml(recipientName);
  const safeCode = escapeHtml(params.code);
  const subject = 'Kode Reset Kata Sandi AbsenKu UMB';
  const text = [
    `Halo ${recipientName},`,
    '',
    `Kode reset kata sandi AbsenKu UMB Anda: ${params.code}`,
    `Kode berlaku ${expiresInMinutes} menit dan hanya dapat digunakan sekali.`,
    '',
    'Jangan bagikan kode ini kepada siapa pun, termasuk Administrator.',
    'Jika Anda tidak meminta reset kata sandi, abaikan email ini.',
  ].join('\n');

  const html = `<!doctype html>
<html lang="id">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;">
      <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:0.06em;">AbsenKu UMB</p>
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;">Kode Reset Kata Sandi</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">Halo ${safeName}, masukkan kode berikut untuk mengatur ulang kata sandi akun Anda:</p>
      <div style="margin:0 0 16px;padding:16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#065f46;">${safeCode}</div>
      <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#475569;">Kode berlaku <strong>${expiresInMinutes} menit</strong> dan hanya dapat digunakan sekali.</p>
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#475569;">Jangan bagikan kode ini kepada siapa pun, termasuk Administrator.</p>
      <p style="margin:0;padding-top:16px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">Jika Anda tidak meminta reset kata sandi, abaikan email ini dan akun Anda tetap aman.</p>
    </div>
  </body>
</html>`;

  return sendEmail({
    to: params.to,
    subject,
    html,
    text,
  });
}
