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
});
