import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

/**
 * Email delivery. Preferred transport is the SMTP2GO HTTPS API when
 * SMTP2GO_API_KEY is set (some hosting egress blocks outbound SMTP ports
 * entirely, verified on Railway Free). Otherwise SMTP via Nodemailer
 * (e.g. Gmail: SMTP_HOST=smtp.gmail.com, port 465 for implicit TLS or 587
 * for STARTTLS, SMTP_PASS = a Gmail App Password).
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
    const smtp2goKey = this.config.get<string>('SMTP2GO_API_KEY');
    if (smtp2goKey) {
      await this.sendViaSmtp2go(smtp2goKey, to, subject, html);
      return;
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
   * SMTP2GO accepts either a bare address ("Nexus <you@gmail.com>" display
   * form may be rejected), so resolve config to the bare sender address:
   * SMTP2GO_FROM ?? SMTP_FROM ?? SMTP_USER. The address must be authorized
   * in the SMTP2GO dashboard (single-sender authorization is enough on the
   * free plan; no owned domain/DNS required).
   */
  private senderAddress(): string {
    const raw =
      this.config.get<string>('SMTP2GO_FROM') ??
      this.config.get<string>('SMTP_FROM') ??
      this.config.get<string>('SMTP_USER') ??
      'no-reply@nexus.app';
    const match = raw.match(/<([^>]+)>/);
    return (match ? match[1] : raw).trim();
  }

  private async sendViaSmtp2go(apiKey: string, to: string, subject: string, html: string): Promise<void> {
    try {
      const res = await fetch('https://api.smtp2go.com/v3/email/send', {
        method: 'POST',
        headers: { 'X-Smtp2go-Api-Key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: this.senderAddress(),
          to: [to],
          subject,
          html_body: html,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`SMTP2GO API returned HTTP ${res.status}`);
      const data = (await res.json().catch(() => null)) as
        | { data?: { succeeded?: number; failed?: number; email_id?: string } }
        | null;
      if (data?.data?.failed) {
        throw new Error(`SMTP2GO rejected the message (failed=${data.data.failed})`);
      }
      this.logger.log(`mail sent (smtp2go) to=${to} subject="${subject}" id=${data?.data?.email_id ?? 'unknown'}`);
    } catch (err) {
      this.logger.error(`mail failed (smtp2go) to=${to}: ${(err as Error).message}`);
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
