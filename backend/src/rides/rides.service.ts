import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EsgService, VehicleDetails } from '../esg/esg.service';
import { UsersService } from '../users/users.service';

export interface RideRecord {
  id: string;
  hostId: string;
  hostEmail: string;
  hostName: string;
  pickup: string;
  destination: string;
  departureTime: string;
  seatsTotal: number;
  seatsAvailable: number;
  vehicle: VehicleDetails;
  isRecurring: boolean;
  isPeakHour: boolean;
  status: 'Scheduled' | 'Started' | 'Completed' | 'Cancelled';
  passengers: Array<{ userId: string; email: string; boardingPin: string }>;
  co2SavedKg?: number;
  esgCredits?: number;
}

export interface RideBookingRequest {
  id: string;
  rideId: string;
  requesterId: string;
  requesterEmail: string;
  pickup: string;
  dropPoint: string;
  status: 'Pending' | 'Accepted' | 'Rejected';
  createdAt: string;
}

export interface SosIncidentRecord {
  id: string;
  rideId: string;
  triggeredByUserId: string;
  triggeredByEmail: string;
  lat?: number;
  lng?: number;
  timestamp: string;
  severity: 'SECURITY_CRITICAL';
  dispatchedToSecurity: boolean;
}

/**
 * Manages carpool ride lifecycle, booking approvals, membership verification, SOS incidents, and ESG settlement.
 */
@Injectable()
export class RidesService {
  private readonly rides = new Map<string, RideRecord>();
  private readonly requests = new Map<string, RideBookingRequest>();
  private readonly sosIncidents: SosIncidentRecord[] = [];

  constructor(
    private readonly esgService: EsgService,
    private readonly usersService: UsersService,
  ) {}

  createRide(
    host: { userId: string; email: string; name: string },
    input: {
      pickup: string;
      destination: string;
      departureTime: string;
      seatsTotal: number;
      fuelType: VehicleDetails['fuelType'];
      isRecurring?: boolean;
      isPeakHour?: boolean;
    },
  ): RideRecord {
    const ride: RideRecord = {
      id: `ride-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      hostId: host.userId,
      hostEmail: host.email.toLowerCase(),
      hostName: host.name,
      pickup: input.pickup,
      destination: input.destination,
      departureTime: input.departureTime,
      seatsTotal: input.seatsTotal,
      seatsAvailable: input.seatsTotal,
      vehicle: { fuelType: input.fuelType, capacity: input.seatsTotal },
      isRecurring: Boolean(input.isRecurring),
      isPeakHour: Boolean(input.isPeakHour),
      status: 'Scheduled',
      passengers: [],
    };
    this.rides.set(ride.id, ride);
    return ride;
  }

  listRides(): RideRecord[] {
    return Array.from(this.rides.values());
  }

  getRideById(rideId: string): RideRecord {
    const ride = this.rides.get(rideId);
    if (!ride) {
      throw new NotFoundException(`Ride ${rideId} not found`);
    }
    return ride;
  }

  isRideHost(rideId: string, userId: string, email: string): boolean {
    const ride = this.rides.get(rideId);
    if (!ride) return false;
    return ride.hostId === userId || ride.hostEmail === email.toLowerCase();
  }

  isRideParticipant(rideId: string, userId: string, email: string): boolean {
    const ride = this.rides.get(rideId);
    if (!ride) return false;
    if (this.isRideHost(rideId, userId, email)) return true;
    const targetEmail = email.toLowerCase();
    return ride.passengers.some(
      (p) => p.userId === userId || p.email.toLowerCase() === targetEmail,
    );
  }

  requestSeat(
    rideId: string,
    requester: { userId: string; email: string },
    input: { pickup: string; dropPoint: string },
  ): RideBookingRequest {
    const ride = this.getRideById(rideId);
    if (this.isRideHost(rideId, requester.userId, requester.email)) {
      throw new BadRequestException('Ride host cannot book a seat on their own ride');
    }
    if (ride.seatsAvailable < 1) {
      throw new BadRequestException('No seats available on this ride');
    }

    const request: RideBookingRequest = {
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      rideId,
      requesterId: requester.userId,
      requesterEmail: requester.email.toLowerCase(),
      pickup: input.pickup,
      dropPoint: input.dropPoint,
      status: 'Pending',
      createdAt: new Date().toISOString(),
    };
    this.requests.set(request.id, request);
    return request;
  }

  decideBookingRequest(
    rideId: string,
    requestId: string,
    actor: { userId: string; email: string },
    decision: 'Accepted' | 'Rejected',
  ): RideBookingRequest {
    const ride = this.getRideById(rideId);
    if (!this.isRideHost(rideId, actor.userId, actor.email)) {
      throw new ForbiddenException('Only the ride host can approve or reject bookings');
    }

    const req = this.requests.get(requestId);
    if (!req || req.rideId !== rideId) {
      throw new NotFoundException(`Booking request ${requestId} not found for ride ${rideId}`);
    }
    if (req.status !== 'Pending') {
      throw new BadRequestException(`Booking request is already ${req.status}`);
    }

    req.status = decision;
    if (decision === 'Accepted') {
      if (ride.seatsAvailable < 1) {
        throw new BadRequestException('No remaining seats available');
      }
      ride.seatsAvailable -= 1;
      const pin = String(1000 + Math.floor(Math.random() * 9000));
      ride.passengers.push({
        userId: req.requesterId,
        email: req.requesterEmail,
        boardingPin: pin,
      });
    }

    return req;
  }

  async completeRide(
    rideId: string,
    actor: { userId: string; email: string },
    distanceKm: number,
  ): Promise<RideRecord> {
    const ride = this.getRideById(rideId);
    if (!this.isRideHost(rideId, actor.userId, actor.email)) {
      throw new ForbiddenException('Only the ride host can complete the ride');
    }

    const impact = this.esgService.calculateRideEsgImpact(
      distanceKm,
      ride.passengers.length,
      ride.vehicle,
      ride.isRecurring,
      ride.isPeakHour,
    );

    ride.status = 'Completed';
    ride.co2SavedKg = impact.co2SavedKg;
    ride.esgCredits = impact.creditsEarned;

    await this.usersService.awardEsgImpact(ride.hostId, impact.co2SavedKg, impact.creditsEarned);
    for (const passenger of ride.passengers) {
      await this.usersService.awardEsgImpact(
        passenger.userId,
        impact.co2SavedKg,
        Math.round(impact.creditsEarned * 0.5),
      );
    }

    return ride;
  }

  async recordSosAlert(
    rideId: string,
    actor: { userId: string; email: string },
    coords?: { lat?: number; lng?: number },
  ): Promise<SosIncidentRecord> {
    this.getRideById(rideId);
    if (!this.isRideParticipant(rideId, actor.userId, actor.email)) {
      throw new ForbiddenException('Only verified ride participants can raise an SOS alert');
    }

    const incident: SosIncidentRecord = {
      id: `sos-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      rideId,
      triggeredByUserId: actor.userId,
      triggeredByEmail: actor.email.toLowerCase(),
      lat: coords?.lat,
      lng: coords?.lng,
      timestamp: new Date().toISOString(),
      severity: 'SECURITY_CRITICAL',
      dispatchedToSecurity: Boolean(process.env.SOS_WEBHOOK_URL),
    };

    this.sosIncidents.push(incident);

    // Optional corporate security webhook notification
    if (process.env.SOS_WEBHOOK_URL) {
      fetch(process.env.SOS_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(incident),
      }).catch((err) => {
        console.error('Failed to dispatch SOS webhook:', err);
      });
    }

    return incident;
  }

  getSosIncidentsForRide(rideId: string): SosIncidentRecord[] {
    return this.sosIncidents.filter((s) => s.rideId === rideId);
  }
}
