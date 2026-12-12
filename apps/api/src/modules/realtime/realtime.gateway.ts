import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect,
  SubscribeMessage, WebSocketGateway, WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../../common/prisma.service';

interface AuthedSocket extends Socket { data: { userId?: string; workspaces: Set<string> } }

@WebSocketGateway({ cors: { origin: (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(',').map((s) => s.trim()), credentials: true } })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;
  private presence = new Map<string, Set<string>>(); // workspaceId -> userIds

  constructor(private readonly jwt: JwtService, private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  async handleConnection(client: AuthedSocket) {
    try {
      const token = client.handshake.auth?.token as string | undefined;
      if (!token) { client.disconnect(true); return; }
      const payload = await this.jwt.verifyAsync(token, { secret: this.config.get<string>('JWT_SECRET') });
      client.data.userId = payload.sub;
      client.data.workspaces = new Set();
      // Join the private user room so NotificationsService can push to this client.
      await client.join(`user:${payload.sub}`);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthedSocket) {
    if (!client.data.userId) return;
    client.data.workspaces?.forEach((ws) => {
      const set = this.presence.get(ws);
      set?.delete(client.data.userId!);
      this.emitPresence(ws);
    });
  }

  @SubscribeMessage('workspace:join')
  async joinWorkspace(@ConnectedSocket() client: AuthedSocket, @MessageBody() body: { workspaceId: string }) {
    if (!client.data.userId || !body?.workspaceId) return { ok: false };
    // Membership verified server-side — never join arbitrary rooms (ADR-005).
    const membership = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId: body.workspaceId, userId: client.data.userId } },
    });
    if (!membership) return { ok: false, error: 'forbidden' };
    await client.join(`workspace:${body.workspaceId}`);
    client.data.workspaces.add(body.workspaceId);
    if (!this.presence.has(body.workspaceId)) this.presence.set(body.workspaceId, new Set());
    this.presence.get(body.workspaceId)!.add(client.data.userId);
    this.emitPresence(body.workspaceId);
    return { ok: true };
  }

  @SubscribeMessage('workspace:leave')
  async leaveWorkspace(@ConnectedSocket() client: AuthedSocket, @MessageBody() body: { workspaceId: string }) {
    if (!body?.workspaceId) return { ok: false };
    await client.leave(`workspace:${body.workspaceId}`);
    client.data.workspaces.delete(body.workspaceId);
    this.presence.get(body.workspaceId)?.delete(client.data.userId!);
    this.emitPresence(body.workspaceId);
    return { ok: true };
  }

  private emitPresence(workspaceId: string) {
    const users = [...(this.presence.get(workspaceId) ?? [])];
    this.server?.to(`workspace:${workspaceId}`).emit('presence', { workspaceId, userIds: users });
  }

  emitToWorkspace(workspaceId: string, event: string, payload: unknown) {
    this.server?.to(`workspace:${workspaceId}`).emit(event, payload);
  }

  emitToUser(userId: string, event: string, payload: unknown) {
    // User rooms: joined on connection via membership broadcast below.
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  async joinUserRoom(socketId: string, userId: string) {
    const socket = this.server?.sockets.sockets.get(socketId);
    await socket?.join(`user:${userId}`);
  }
}
