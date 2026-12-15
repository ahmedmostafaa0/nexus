import { ConfigService } from '@nestjs/config';
import { MailerService } from './mailer.service';

const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn((_opts?: unknown) => ({ sendMail: mockSendMail }));

jest.mock('nodemailer', () => ({
  createTransport: (opts: unknown) => mockCreateTransport(opts),
}));

function fakeConfig(values: Record<string, string>): ConfigService {
  return { get: (k: string) => values[k] } as unknown as ConfigService;
}

describe('MailerService', () => {
  beforeEach(() => {
    mockSendMail.mockReset();
    mockCreateTransport.mockClear();
    mockSendMail.mockResolvedValue({ messageId: 'test-id' });
  });

  it('drops mail with an error (no transport touched) in production when SMTP is unset', async () => {
    const svc = new MailerService(fakeConfig({ NODE_ENV: 'production' }));
    await svc.sendPasswordReset('user@example.com', 'https://app.example.com/reset-password?token=x');
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it('uses the dev transport outside production when SMTP is unset', async () => {
    const svc = new MailerService(fakeConfig({ NODE_ENV: 'development' }));
    await svc.sendVerification('user@example.com', 'User', 'https://app.example.com/verify?token=y');
    expect(mockCreateTransport).toHaveBeenCalledWith({ jsonTransport: true });
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });

  it('configures Gmail-style implicit TLS on port 465', async () => {
    const svc = new MailerService(
      fakeConfig({
        NODE_ENV: 'production',
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_PORT: '465',
        SMTP_USER: 'you@gmail.com',
        SMTP_PASS: 'app-password-fake',
        SMTP_FROM: 'Nexus <you@gmail.com>',
      }),
    );
    await svc.sendPasswordReset('user@example.com', 'https://app.example.com/reset-password?token=z');
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: { user: 'you@gmail.com', pass: 'app-password-fake' },
    });
    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'Nexus <you@gmail.com>', to: 'user@example.com' }),
    );
  });

  it('swallows delivery errors instead of throwing into request handlers', async () => {
    mockSendMail.mockRejectedValue(new Error('535-5.7.8 Username and Password not accepted'));
    const svc = new MailerService(
      fakeConfig({ SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '587', SMTP_USER: 'you@gmail.com', SMTP_PASS: 'x' }),
    );
    await expect(svc.send('user@example.com', 'Hi', '<p>hi</p>')).resolves.toBeUndefined();
  });

  describe('SMTP2GO HTTPS transport', () => {
    const realFetch = global.fetch;
    afterEach(() => { global.fetch = realFetch; });

    it('uses the SMTP2GO API when SMTP2GO_API_KEY is set and never touches SMTP', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ data: { succeeded: 1, failed: 0, email_id: 's2g-1' } }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(
        fakeConfig({ NODE_ENV: 'production', SMTP2GO_API_KEY: 'api-test', SMTP_FROM: 'Nexus <you@gmail.com>' }),
      );
      await svc.sendVerification('user@example.com', 'User', 'https://app.example.com/verify?token=y');
      expect(mockCreateTransport).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.smtp2go.com/v3/email/send');
      expect((init.headers as Record<string, string>)['X-Smtp2go-Api-Key']).toBe('api-test');
      const body = JSON.parse(init.body as string);
      // Sender is resolved to the bare address (display-name form can be rejected).
      expect(body.sender).toBe('you@gmail.com');
      expect(body.to).toEqual(['user@example.com']);
      expect(body.subject).toBe('Verify your Nexus account');
      expect(body.html_body).toContain('token=y');
    });

    it('prefers SMTP2GO_FROM over SMTP_FROM for the sender address', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ data: { succeeded: 1, failed: 0, email_id: 's2g-2' } }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(
        fakeConfig({
          NODE_ENV: 'production',
          SMTP2GO_API_KEY: 'api-test',
          SMTP2GO_FROM: 'hello@nexus.app',
          SMTP_FROM: 'Nexus <you@gmail.com>',
        }),
      );
      await svc.sendPasswordReset('user@example.com', 'https://app.example.com/reset?token=z');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
      expect(body.sender).toBe('hello@nexus.app');
      expect(body.subject).toBe('Reset your Nexus password');
    });

    it('swallows SMTP2GO HTTP errors instead of throwing into request handlers', async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }) as unknown as typeof fetch;
      const svc = new MailerService(fakeConfig({ NODE_ENV: 'production', SMTP2GO_API_KEY: 'bad-key' }));
      await expect(svc.send('user@example.com', 'Hi', '<p>hi</p>')).resolves.toBeUndefined();
    });

    it('swallows a per-message rejection reported in a 200 response', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ data: { succeeded: 0, failed: 1, email_id: '' } }),
      }) as unknown as typeof fetch;
      const svc = new MailerService(fakeConfig({ NODE_ENV: 'production', SMTP2GO_API_KEY: 'api-test' }));
      await expect(svc.send('user@example.com', 'Hi', '<p>hi</p>')).resolves.toBeUndefined();
    });
  });
});
