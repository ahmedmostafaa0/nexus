import { ConfigService } from '@nestjs/config';
import { mkdtemp } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { StorageService } from './storage.service';

const mockUploads: Array<{ public_id?: string; resource_type?: string; size?: number }> = [];
const mockDestroyed: string[] = [];

jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    url: (publicId: string) => `https://res.cloudinary.com/test/raw/upload/${publicId}`,
    uploader: {
      upload_stream: (
        opts: { public_id: string; resource_type: string },
        cb: (err: Error | null, res?: unknown) => void,
      ) => ({
        end: (buf: Buffer) => {
          mockUploads.push({ ...opts, size: buf.length });
          cb(null, { public_id: opts.public_id });
        },
      }),
      destroy: async (publicId: string) => {
        mockDestroyed.push(publicId);
        return { result: 'ok' };
      },
    },
    api: {
      resource: async () => ({ public_id: 'ok' }),
    },
  },
}));

function fakeConfig(values: Record<string, string>): ConfigService {
  return { get: (k: string) => values[k] } as unknown as ConfigService;
}

describe('StorageService (local driver)', () => {
  it('round-trips save/read/exists/delete', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'nexus-storage-'));
    const svc = new StorageService(fakeConfig({ STORAGE_DRIVER: 'local', UPLOAD_DIR: dir }));
    const key = svc.generateKey('ws-1', 'hello world.txt');
    expect(key).toMatch(/^ws-1\/.+-hello_world\.txt$/);
    await svc.save(key, Buffer.from('payload'));
    expect(await svc.exists(key)).toBe(true);
    expect((await svc.read(key)).toString()).toBe('payload');
    await svc.delete(key);
    expect(await svc.exists(key)).toBe(false);
  });
});

describe('StorageService (cloudinary driver)', () => {
  const cloudinaryConfig = {
    STORAGE_DRIVER: 'cloudinary',
    CLOUDINARY_CLOUD_NAME: 'demo-cloud',
    CLOUDINARY_API_KEY: '123456789012345',
    CLOUDINARY_API_SECRET: 'test-secret',
  };
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockUploads.length = 0;
    mockDestroyed.length = 0;
    global.fetch = (async () => ({
      ok: true,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    })) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fails fast when any Cloudinary credential is missing', () => {
    expect(() => new StorageService(fakeConfig({ STORAGE_DRIVER: 'cloudinary' }))).toThrow(/CLOUDINARY_CLOUD_NAME/);
    expect(
      () =>
        new StorageService(
          fakeConfig({ STORAGE_DRIVER: 'cloudinary', CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'k' }),
        ),
    ).toThrow(/CLOUDINARY_API_SECRET/);
  });

  it('uploads as a raw resource under the generated key, reads and deletes by public_id', async () => {
    const svc = new StorageService(fakeConfig(cloudinaryConfig));
    await svc.save('ws-1/abc-report.pdf', Buffer.from('pdf-bytes'));
    expect(mockUploads).toEqual([{ resource_type: 'raw', public_id: 'ws-1/abc-report.pdf', size: 9 }]);
    const buf = await svc.read('ws-1/abc-report.pdf');
    expect([...buf]).toEqual([1, 2, 3]);
    expect(await svc.exists('ws-1/abc-report.pdf')).toBe(true);
    await svc.delete('ws-1/abc-report.pdf');
    expect(mockDestroyed).toEqual(['ws-1/abc-report.pdf']);
  });

  it('throws when Cloudinary delivery fails', async () => {
    global.fetch = (async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
    const svc = new StorageService(fakeConfig(cloudinaryConfig));
    await expect(svc.read('ws-1/missing.pdf')).rejects.toThrow(/Cloudinary delivery failed \(404\)/);
  });
});
