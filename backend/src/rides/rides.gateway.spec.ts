import { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';
import { getJwtSecret } from '../auth/jwt.config';
import { EsgService } from '../esg/esg.service';
import { UsersService } from '../users/users.service';
import { RidesGateway } from './rides.gateway';
import { RidesService } from './rides.service';

describe('RidesGateway Security & SOS Flow', () => {
  let jwtService: JwtService;
  let ridesService: RidesService;
  let gateway: RidesGateway;

  beforeEach(() => {
    jwtService = new JwtService({ secret: getJwtSecret() });
    const usersService = new UsersService();
    const esgService = new EsgService();
    ridesService = new RidesService(esgService, usersService);
    gateway = new RidesGateway(jwtService, ridesService);
    gateway.server = {
      to: jest.fn().mockReturnValue({ emit: jest.fn() }),
    } as any;
  });

  it('disconnects unauthenticated sockets during handleConnection', async () => {
    const socket = {
      id: 'sock-1',
      handshake: { auth: {}, headers: {} },
      data: {},
      disconnect: jest.fn(),
    } as any;

    await gateway.handleConnection(socket);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('blocks non-participants from joining a ride room', () => {
    const ride = ridesService.createRide(
      { userId: 'host-1', email: 'host@company.com', name: 'Host' },
      {
        pickup: 'Indiranagar',
        destination: 'Tech Park',
        departureTime: '09:00',
        seatsTotal: 3,
        fuelType: 'Electric',
      },
    );

    const outsiderSocket = {
      data: { user: { sub: 'intruder-99', email: 'intruder@company.com', name: 'Intruder', role: 'Employee' } },
      join: jest.fn(),
    } as any;

    expect(() =>
      gateway.handleJoinRoom(outsiderSocket, { rideId: ride.id }),
    ).toThrow(WsException);
    expect(outsiderSocket.join).not.toHaveBeenCalled();
  });

  it('allows host to join ride room and logs SECURITY_CRITICAL SOS incident', async () => {
    const ride = ridesService.createRide(
      { userId: 'host-1', email: 'host@company.com', name: 'Host' },
      {
        pickup: 'Indiranagar',
        destination: 'Tech Park',
        departureTime: '09:00',
        seatsTotal: 3,
        fuelType: 'Electric',
      },
    );

    const hostSocket = {
      data: { user: { sub: 'host-1', email: 'host@company.com', name: 'Host', role: 'Employee' } },
      join: jest.fn(),
    } as any;

    gateway.handleJoinRoom(hostSocket, { rideId: ride.id });
    expect(hostSocket.join).toHaveBeenCalledWith(ride.id);

    const incident = await gateway.handleSosAlert(hostSocket, {
      rideId: ride.id,
      lat: 12.9716,
      lng: 77.5946,
    });

    expect(incident.severity).toBe('SECURITY_CRITICAL');
    expect(ridesService.getSosIncidentsForRide(ride.id)).toHaveLength(1);
  });
});
