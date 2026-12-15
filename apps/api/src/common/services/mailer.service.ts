import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

/**
 * Email delivery. Preferred transport is the Mailjet HTTPS API when
 * MAILJET_API_KEY + MAILJET_SECRET_KEY are set (some hosting egress blocks
 * outbound SMTP ports entirely, verified on Railway Free). Otherwise SMTP
 * via Nodemailer (e.g. Gmail: SMTP_HOST=smtp.gmail.com, port 465 for
 * implicit TLS or 587 for STARTTLS, SMTP_PASS = a Gmail App Password).
 * Without either it falls back to a dev transport that discards mail and
 * logs only recipient/subject — never bodies or links, which carry single-use
 * tokens. In production, missing config is an explicit error (mail is
 * dropped and logged as such) rather than a silent no-op.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly config: ConfigService) {}

  private getTransport(): Transporter {
    if (this.transporter) return this.transporter;
    const host = this.config.get<string>('SMTP_HOST');
    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port: Number(this.config.get<string>('SMTP_PORT') ?? 587),
        secure: Number(this.config.get<string>('SMTP_PORT') ?? 587) === 465,
        // Fail fast: unreachable SMTP must not stall request handlers for minutes.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
        auth: this.config.get<string>('SMTP_USER')
          ? { user: this.config.get<string>('SMTP_USER'), pass: this.config.get<string>('SMTP_PASS') }
          : undefined,
      });
    } else {
      this.transporter = nodemailer.createTransport({ jsonTransport: true });
    }
    return this.transporter;
  }

  async send(to: string, subject: string, html: string): Promise<void> {
    const mailjetKey = this.config.get<string>('MAILJET_API_KEY');
    const mailjetSecret = this.config.get<string>('MAILJET_SECRET_KEY');
    if (mailjetKey && mailjetSecret) {
      await this.sendViaMailjet(mailjetKey, mailjetSecret, to, subject, html);
      return;
    }
    if (mailjetKey || mailjetSecret) {
      // Partial Mailjet config: fall through to SMTP/dev rather than failing
      // silently, but make the misconfiguration visible in logs.
      this.logger.warn('Only one of MAILJET_API_KEY / MAILJET_SECRET_KEY is set; Mailjet transport disabled, falling back to SMTP');
    }
    const hasSmtp = !!this.config.get<string>('SMTP_HOST');
    if (!hasSmtp && this.config.get<string>('NODE_ENV') === 'production') {
      this.logger.error(`No email transport configured in production; email to=${to} subject="${subject}" dropped`);
      return;
    }
    const from = this.config.get<string>('SMTP_FROM') ?? 'Nexus <no-reply@nexus.app>';
    try {
      const info = await this.getTransport().sendMail({ from, to, subject, html });
      if (!hasSmtp) this.logger.log(`[dev-mail] to=${to} subject="${subject}" (no email transport configured; message not delivered)`);
      else this.logger.log(`mail sent to=${to} subject="${subject}" id=${info.messageId}`);
    } catch (err) {
      this.logger.error(`mail failed to=${to}: ${(err as Error).message}`);
    }
  }

  /**
   * Resolve the sender identity: MAILJET_FROM ?? SMTP_FROM ?? SMTP_USER,
   * accepting "Name <address>" or a bare address. The address must be a
   * validated sender in the Mailjet account (single-address validation via
   * an activation link is enough on the free plan; no owned domain/DNS
   * required for that route — domain authentication is optional).
   */
  private senderIdentity(): { name?: string; email: string } {
    // Empty strings (present-but-blank env vars) must not shadow fallbacks.
    const raw =
      [this.config.get<string>('MAILJET_FROM'), this.config.get<string>('SMTP_FROM'), this.config.get<string>('SMTP_USER')]
        .map((value) => value?.trim())
        .find((value): value is string => !!value) ?? 'Nexus <no-reply@nexus.app>';
    const match = raw.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
    if (match) return { name: match[1] || undefined, email: match[2].trim() };
    return { email: raw.trim() };
  }

  private async sendViaMailjet(apiKey: string, secretKey: string, to: string, subject: string, html: string): Promise<void> {
    try {
      const { name, email } = this.senderIdentity();
      const res = await fetch('https://api.mailjet.com/v3.1/send', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${apiKey}:${secretKey}`).toString('base64')}`,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          Messages: [
            {
              From: name ? { Email: email, Name: name } : { Email: email },
              To: [{ Email: to }],
              Subject: subject,
              HTMLPart: html,
            },
          ],
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`Mailjet API returned HTTP ${res.status}`);
      const data = (await res.json().catch(() => null)) as
        | { Messages?: { Status?: string; MessageID?: number; MessageUUID?: string }[] }
        | null;
      const message = data?.Messages?.[0];
      if (message?.Status !== 'success') {
        throw new Error(`Mailjet rejected the message (status=${message?.Status ?? 'unknown'})`);
      }
      this.logger.log(`mail sent (mailjet) to=${to} subject="${subject}" id=${message.MessageID ?? message.MessageUUID ?? 'unknown'}`);
    } catch (err) {
      this.logger.error(`mail failed (mailjet) to=${to}: ${(err as Error).message}`);
    }
  }

  async sendVerification(email: string, name: string, link: string) {
    await this.send(email, 'Verify your Nexus account',
      `<p>Hi ${name},</p><p>Welcome to Nexus. Verify your email:</p><p><a href="${link}">Verify email</a></p><p>This link expires soon. If you didn't create an account, ignore this email.</p>`);
  }

  async sendPasswordReset(email: string, link: string) {
    await this.send(email, 'Reset your Nexus password',
      `<p>Reset your password:</p><p><a href="${link}">Reset password</a></p><p>If you didn't request this, ignore this email.</p>`);
  }

  async sendInvitation(email: string, workspaceName: string, link: string, inviterName: string) {
    await this.send(email, `You're invited to ${workspaceName} on Nexus`,
      `<p>${inviterName} invited you to join <b>${workspaceName}</b> on Nexus.</p><p><a href="${link}">Accept invitation</a></p>`);
  }

  async sendNotification(email: string, title: string, body?: string, link?: string) {
    await this.send(email, title,
      `<p><b>${title}</b></p>${body ? `<p>${body}</p>` : ''}${link ? `<p><a href="${link}">Open Nexus</a></p>` : ''}`);
  }
}
