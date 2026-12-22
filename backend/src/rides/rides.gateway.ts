import { UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { extractSocketToken, WsJwtGuard } from '../auth/guards/ws-jwt.guard';
import { getJwtSecret, JwtUserPayload } from '../auth/jwt.config';
import { RidesService } from './rides.service';

interface LocationMessageDto {
  rideId: string;
  lat: number;
  lng: number;
}

interface ChatMessageDto {
  rideId: string;
  content: string;
}

/**
 * Hardened WebSocket gateway enforcing JWT authentication and ride membership checks.
 */
@WebSocketGateway({
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    credentials: true,
  },
  namespace: 'rides',
})
@UseGuards(WsJwtGuard)
export class RidesGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private activeRoomOccupants: Map<string, Set<string>> = new Map();

  constructor(
    private readonly jwtService: JwtService,
    private readonly ridesService: RidesService,
  ) {}

  async handleConnection(socket: Socket) {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        throw new WsException('Missing connection credentials');
      }

      const payload = await this.jwtService.verifyAsync<JwtUserPayload>(token, {
        secret: getJwtSecret(),
      });
      socket.data = { ...socket.data, user: payload };
      console.log(`WebSocket client connected: Socket ID ${socket.id}, User: ${payload.email}`);
    } catch {
      socket.disconnect(true);
    }
  }

  handleDisconnect(socket: Socket) {
    const email = socket.data?.user?.email;
    if (email) {
      for (const occupants of this.activeRoomOccupants.values()) {
        occupants.delete(email);
      }
    }
    console.log(`WebSocket client disconnected: Socket ID ${socket.id}`);
  }

  @SubscribeMessage('joinRideRoom')
  handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { rideId: string },
  ) {
    const user = this.requireSocketUser(client);
    this.assertRideMembership(data.rideId, user);

    client.join(data.rideId);
    if (!this.activeRoomOccupants.has(data.rideId)) {
      this.activeRoomOccupants.set(data.rideId, new Set());
    }
    this.activeRoomOccupants.get(data.rideId).add(user.email);

    this.server.to(data.rideId).emit('sysMessage', {
      content: `${user.email} joined the carpool channel.`,
      occupants: Array.from(this.activeRoomOccupants.get(data.rideId)),
    });
  }

  @SubscribeMessage('sendChatMessage')
  handleChatMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: ChatMessageDto,
  ) {
    const user = this.requireSocketUser(client);
    this.assertRideMembership(payload.rideId, user);

    this.server.to(payload.rideId).emit('chatMessage', {
      sender: user.email,
      content: payload.content,
      timestamp: new Date().toISOString(),
    });
  }

  @SubscribeMessage('updateLiveLocation')
  handleLocationUpdate(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: LocationMessageDto,
  ) {
    const user = this.requireSocketUser(client);
    if (!this.ridesService.isRideHost(payload.rideId, user.sub, user.email)) {
      throw new WsException('Forbidden: Only the ride host can broadcast live location');
    }

    client.to(payload.rideId).emit('liveLocationSync', {
      latitude: payload.lat,
      longitude: payload.lng,
      timestamp: new Date().toISOString(),
    });
  }

  @SubscribeMessage('geofenceReached')
  handleGeofenceReached(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { rideId: string; officeName: string },
  ) {
    const user = this.requireSocketUser(client);
    if (!this.ridesService.isRideHost(data.rideId, user.sub, user.email)) {
      throw new WsException('Forbidden: Only the ride host can trigger geofence arrival');
    }

    this.server.to(data.rideId).emit('sysMessage', {
      content: `Ride destination reached: Entered ${data.officeName} geofenced perimeter. Driver completion checklist is now active!`,
    });
  }

  @SubscribeMessage('triggerEmergencySos')
  async handleSosAlert(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { rideId: string; lat?: number; lng?: number },
  ) {
    const user = this.requireSocketUser(client);
    this.assertRideMembership(data.rideId, user);

    const incident = await this.ridesService.recordSosAlert(
      data.rideId,
      { userId: user.sub, email: user.email },
      { lat: data.lat, lng: data.lng },
    );

    this.server.to(data.rideId).emit('sosAlert', {
      incidentId: incident.id,
      sender: user.email,
      lat: incident.lat,
      lng: incident.lng,
      timestamp: incident.timestamp,
      message: `CRITICAL ALERT: Emergency protocol initiated by ${user.email}. Corporate security notified.`,
    });

    return incident;
  }

  private requireSocketUser(client: Socket): JwtUserPayload {
    const user = client.data?.user as JwtUserPayload | undefined;
    if (!user || !user.sub || !user.email) {
      throw new WsException('Unauthorized: Unauthenticated WebSocket connection');
    }
    return user;
  }

  private assertRideMembership(rideId: string, user: JwtUserPayload): void {
    if (!this.ridesService.isRideParticipant(rideId, user.sub, user.email)) {
      throw new WsException('Forbidden: User is not a verified participant of this ride');
    }
  }
}
