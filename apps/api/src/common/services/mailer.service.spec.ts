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

  describe('Mailjet HTTPS transport', () => {
    const realFetch = global.fetch;
    afterEach(() => { global.fetch = realFetch; });

    const mailjetConfig = (extra: Record<string, string> = {}) =>
      fakeConfig({
        NODE_ENV: 'production',
        MAILJET_API_KEY: 'api-key-test',
        MAILJET_SECRET_KEY: 'secret-key-test',
        SMTP_FROM: 'Nexus <you@gmail.com>',
        ...extra,
      });

    it('uses the Mailjet API when both keys are set and never touches SMTP', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ Messages: [{ Status: 'success', MessageID: 12345, MessageUUID: 'uuid-1' }] }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(mailjetConfig());
      await svc.sendVerification('user@example.com', 'User', 'https://app.example.com/verify?token=y');
      expect(mockCreateTransport).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.mailjet.com/v3.1/send');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Basic ${Buffer.from('api-key-test:secret-key-test').toString('base64')}`,
      );
      const body = JSON.parse(init.body as string);
      expect(body.Messages).toHaveLength(1);
      // Sender resolves to Mailjet's { Email, Name } identity object.
      expect(body.Messages[0].From).toEqual({ Email: 'you@gmail.com', Name: 'Nexus' });
      expect(body.Messages[0].To).toEqual([{ Email: 'user@example.com' }]);
      expect(body.Messages[0].Subject).toBe('Verify your Nexus account');
      expect(body.Messages[0].HTMLPart).toContain('token=y');
    });

    it('prefers MAILJET_FROM over SMTP_FROM for the sender identity', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ Messages: [{ Status: 'success', MessageID: 12346 }] }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(mailjetConfig({ MAILJET_FROM: 'Nexus App <hello@nexus.app>' }));
      await svc.sendPasswordReset('user@example.com', 'https://app.example.com/reset?token=z');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
      expect(body.Messages[0].From).toEqual({ Email: 'hello@nexus.app', Name: 'Nexus App' });
      expect(body.Messages[0].Subject).toBe('Reset your Nexus password');
    });

    it('treats a blank MAILJET_FROM as unset and falls back to SMTP_FROM', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ Messages: [{ Status: 'success', MessageID: 12347 }] }),
      });
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(mailjetConfig({ MAILJET_FROM: '' }));
      await svc.send('user@example.com', 'Hi', '<p>hi</p>');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
      expect(body.Messages[0].From).toEqual({ Email: 'you@gmail.com', Name: 'Nexus' });
    });

    it('falls back to SMTP when only one Mailjet key is set (no API call)', async () => {
      const fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;
      const svc = new MailerService(
        fakeConfig({
          NODE_ENV: 'production',
          MAILJET_API_KEY: 'api-key-only',
          SMTP_HOST: 'smtp.gmail.com',
          SMTP_PORT: '465',
          SMTP_USER: 'you@gmail.com',
          SMTP_PASS: 'app-password-fake',
          SMTP_FROM: 'Nexus <you@gmail.com>',
        }),
      );
      await svc.send('user@example.com', 'Hi', '<p>hi</p>');
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockCreateTransport).toHaveBeenCalledTimes(1);
      expect(mockSendMail).toHaveBeenCalledTimes(1);
    });

    it('swallows Mailjet HTTP errors instead of throwing into request handlers', async () => {
      global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }) as unknown as typeof fetch;
      const svc = new MailerService(mailjetConfig());
      await expect(svc.send('user@example.com', 'Hi', '<p>hi</p>')).resolves.toBeUndefined();
    });

    it('swallows a per-message rejection reported in a 200 response', async () => {
      global.fetch = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ Messages: [{ Status: 'error', MessageID: 0 }] }),
      }) as unknown as typeof fetch;
      const svc = new MailerService(mailjetConfig());
      await expect(svc.send('user@example.com', 'Hi', '<p>hi</p>')).resolves.toBeUndefined();
    });
  });
});
