"use client";

import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const supabase = (SUPABASE_URL && SUPABASE_ANON_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

let setSyncErrorExternal: ((err: string | null) => void) | null = null;

let lastEmployees: any[] = [];
let lastRides: any[] = [];
let lastRequests: any[] = [];
let lastMessages: any[] = [];
let lastCommuteRequests: any[] = [];
let lastRideProposals: any[] = [];

export interface CreditVaultEntry {
  id: string;
  timestamp: string;
  rideId: string;
  amount: number;
  reason: string;
}

export const getVaultCreditsForUser = (userId: string): number => {
  if (typeof window === "undefined" || !userId) return 0;
  try {
    const key = `ecoride_credit_vault_${userId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const entries: CreditVaultEntry[] = JSON.parse(raw);
    return Array.isArray(entries) ? entries.reduce((sum, e) => sum + (e.amount || 0), 0) : 0;
  } catch (e) {
    return 0;
  }
};

export const getDeterministicBoardingPin = (rideId: string, passengerId: string): string => {
  if (!rideId || !passengerId) return "1234";
  let hash = 0;
  const str = `${rideId}:${passengerId}`;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const pinNum = (Math.abs(hash) % 9000) + 1000;
  return pinNum.toString();
};

export const appendVaultCreditForUser = (userId: string, entry: Omit<CreditVaultEntry, "id" | "timestamp">) => {
  if (typeof window === "undefined" || !userId) return;
  try {
    const key = `ecoride_credit_vault_${userId}`;
    const raw = localStorage.getItem(key);
    let entries: CreditVaultEntry[] = raw ? JSON.parse(raw) : [];
    const newEntry: CreditVaultEntry = {
      id: `vault-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      timestamp: new Date().toISOString(),
      ...entry
    };
    entries.push(newEntry);
    localStorage.setItem(key, JSON.stringify(entries));
  } catch (e) {}
};

const supabaseSync = {
  clearAllData: async () => {
    if (!supabase) return;
    try {
      console.log("🔥 Executing deep Postgres database table purge in Supabase...");

      const wipeTable = async (tableName: string, idCol: string = "id") => {
        try {
          const { data } = await supabase.from(tableName).select(idCol);
          if (data && data.length > 0) {
            const ids = data.map((item: any) => item[idCol]).filter(Boolean);
            if (ids.length > 0) {
              await supabase.from(tableName).delete().in(idCol, ids);
            }
          }
          await supabase.from(tableName).delete().filter(idCol, "not.is", null);
        } catch (err) {
          console.warn(`Table wipe warning for ${tableName}:`, err);
        }
      };

      await Promise.all([
        wipeTable("ecoride_rides"),
        wipeTable("ecoride_requests"),
        wipeTable("ecoride_commute_requests"),
        wipeTable("ecoride_ride_proposals"),
        wipeTable("ecoride_messages"),
        wipeTable("ecoride_notifications"),
        wipeTable("ecoride_announcements"),
        wipeTable("ecoride_audit_logs"),
        wipeTable("ecoride_state", "key")
      ]);

      // Overwrite state key "rides" explicitly with []
      try {
        await supabase.from("ecoride_state").upsert({ key: "rides", value: [], updated_at: new Date().toISOString() }, { onConflict: "key" });
        await supabase.from("ecoride_state").upsert({ key: "requests", value: [], updated_at: new Date().toISOString() }, { onConflict: "key" });
        await supabase.from("ecoride_state").upsert({ key: "commute_requests", value: [], updated_at: new Date().toISOString() }, { onConflict: "key" });
        await supabase.from("ecoride_state").upsert({ key: "ride_proposals", value: [], updated_at: new Date().toISOString() }, { onConflict: "key" });
      } catch (e) {}

      lastRides = [];
      lastRequests = [];
      lastCommuteRequests = [];
      lastRideProposals = [];
      lastMessages = [];
      lastEmployees = [];
      console.log("✅ Supabase cloud tables completely purged!");
    } catch (e) {
      console.warn("Supabase purge error:", e);
    }
  },
  get: async (key: string) => {
    if (!supabase) return null;
    try {
      if (key === "employees") {
        const { data, error } = await supabase.from("ecoride_employees").select("*");
        if (error) throw error;
        lastEmployees = data || [];
        return data;
      }
      if (key === "rides") {
        let tableRides: any[] = [];
        try {
          const { data, error } = await supabase.from("ecoride_rides").select("*");
          if (!error && data && data.length > 0) tableRides = data;
        } catch (e) {}

        let stateRides: any[] = [];
        try {
          const { data: stData } = await supabase.from("ecoride_state").select("value").eq("key", "rides").maybeSingle();
          if (stData && Array.isArray(stData.value)) stateRides = stData.value;
        } catch (e) {}

        const mergedMap = new Map<string, any>();
        stateRides.forEach(r => { if (r && r.id) mergedMap.set(r.id, r); });
        tableRides.forEach(r => { if (r && r.id) mergedMap.set(r.id, r); });
        const merged = Array.from(mergedMap.values());
        if (merged.length > 0) {
          lastRides = merged;
          return merged;
        }
        return lastRides.length > 0 ? lastRides : null;
      }
      if (key === "requests") {
        let tableData: any[] = [];
        try {
          const { data, error } = await supabase.from("ecoride_requests").select("*");
          if (!error && data && data.length > 0) tableData = data;
        } catch (e) {}

        let stateData: any[] = [];
        try {
          const { data: stData } = await supabase.from("ecoride_state").select("value").eq("key", key).maybeSingle();
          if (stData && Array.isArray(stData.value)) stateData = stData.value;
        } catch (e) {}

        const mergedMap = new Map<string, any>();
        stateData.forEach(r => { if (r && r.id) mergedMap.set(r.id, r); });
        tableData.forEach(r => { if (r && r.id) mergedMap.set(r.id, r); });
        const merged = Array.from(mergedMap.values());
        if (merged.length > 0) {
          lastRequests = mergeRequestsSafely(lastRequests, merged);
          return merged;
        }
        return lastRequests.length > 0 ? lastRequests : null;
      }
      if (key === "commute_requests") {
        try {
          const { data, error } = await supabase.from("ecoride_commute_requests").select("*");
          if (!error && data && data.length > 0) {
            lastCommuteRequests = data;
            return data;
          }
        } catch (dbErr) {
          console.warn("ecoride_commute_requests table query error:", dbErr);
        }
        const { data: stData } = await supabase.from("ecoride_state").select("value").eq("key", key).maybeSingle();
        lastCommuteRequests = stData ? stData.value : [];
        return lastCommuteRequests;
      }
      if (key === "ride_proposals") {
        try {
          const { data, error } = await supabase.from("ecoride_ride_proposals").select("*");
          if (!error && data && data.length > 0) {
            lastRideProposals = data;
            return data;
          }
        } catch (dbErr) {
          console.warn("ecoride_ride_proposals table query error:", dbErr);
        }
        const { data: stData } = await supabase.from("ecoride_state").select("value").eq("key", key).maybeSingle();
        lastRideProposals = stData ? stData.value : [];
        return lastRideProposals;
      }
      if (key === "messages" || key.startsWith("messages_")) {
        const rideId = key.startsWith("messages_") ? key.replace("messages_", "") : null;
        let tableData: any[] = [];
        try {
          let query = supabase.from("ecoride_messages").select("*");
          if (rideId) query = query.eq("rideId", rideId);
          const { data, error } = await query;
          if (!error && data && data.length > 0) tableData = data;
        } catch (e) {}

        let stateData: any[] = [];
        try {
          const { data: stData } = await supabase.from("ecoride_state").select("value").eq("key", key).maybeSingle();
          if (stData && Array.isArray(stData.value)) stateData = stData.value;
        } catch (e) {}

        const mergedMap = new Map<string, any>();
        stateData.forEach(m => { if (m && m.id) mergedMap.set(m.id, m); });
        tableData.forEach(m => { if (m && m.id) mergedMap.set(m.id, m); });
        const merged = Array.from(mergedMap.values());
        if (merged.length > 0) {
          lastMessages = mergeMessagesSafely(lastMessages, merged);
          return merged;
        }
        return lastMessages.length > 0 ? lastMessages : null;
      }
      if (key === "audit_logs") {
        const { data, error } = await supabase.from("ecoride_audit_logs").select("*");
        if (error) throw error;
        return data;
      }

      // Fallback
      const { data, error } = await supabase
        .from("ecoride_state")
        .select("value")
        .eq("key", key)
        .maybeSingle();
      if (error) throw error;
      return data ? data.value : null;
    } catch (e: any) {
      console.warn(`Supabase load error for key ${key}:`, e);
      return null;
    }
  },
  set: async (key: string, value: any) => {
    if (!supabase) return;
    try {
      if (key === "employees" && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            await supabase.from("ecoride_employees").upsert(value);
          } catch (e) {}
          try {
            await supabase.from("ecoride_state").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
          } catch (stErr) {}
        }
        lastEmployees = value;
        return;
      }
      if (key === "rides" && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            const { error } = await supabase.from("ecoride_rides").upsert(value);
            if (error) console.warn("Failed to upsert ecoride_rides table:", error);
          } catch (e) {
            console.warn("Failed to upsert ecoride_rides:", e);
          }
          try {
            await supabase
              .from("ecoride_state")
              .upsert(
                { key, value, updated_at: new Date().toISOString() },
                { onConflict: "key" }
              );
          } catch (stErr) {}
        }
        lastRides = mergeRidesSafely(lastRides, value);
        return;
      }
      if (key === "requests" && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            const { error } = await supabase.from("ecoride_requests").upsert(value);
            if (error) {
              const stripped = value.map(({ deviationKm, ...rest }: any) => rest);
              await supabase.from("ecoride_requests").upsert(stripped);
            }
          } catch (upsertErr) {}
          try {
            await supabase
              .from("ecoride_state")
              .upsert(
                { key, value, updated_at: new Date().toISOString() },
                { onConflict: "key" }
              );
          } catch (stErr) {}
        }
        lastRequests = mergeRequestsSafely(lastRequests, value);
        return;
      }
      if (key === "commute_requests" && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            const { error } = await supabase.from("ecoride_commute_requests").upsert(value);
            if (error) {
              const sanitized = value.map(({ urgent, cancelledByDriver, ...rest }: any) => rest);
              await supabase.from("ecoride_commute_requests").upsert(sanitized);
            }
          } catch (dbErr) {}
          try {
            await supabase
              .from("ecoride_state")
              .upsert(
                { key, value, updated_at: new Date().toISOString() },
                { onConflict: "key" }
              );
          } catch (stErr) {}
        }
        lastCommuteRequests = mergeCommuteRequestsSafely(lastCommuteRequests, value);
        return;
      }
      if (key === "ride_proposals" && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            await supabase.from("ecoride_ride_proposals").upsert(value);
          } catch (dbErr) {}
          try {
            await supabase
              .from("ecoride_state")
              .upsert(
                { key, value, updated_at: new Date().toISOString() },
                { onConflict: "key" }
              );
          } catch (stErr) {}
        }
        lastRideProposals = mergeRideProposalsSafely(lastRideProposals, value);
        return;
      }
      if ((key === "messages" || key.startsWith("messages_")) && Array.isArray(value)) {
        if (value.length > 0) {
          try {
            await supabase.from("ecoride_messages").upsert(value);
          } catch (e) {
            console.warn("ecoride_messages table upsert warning:", e);
          }
          try {
            await supabase
              .from("ecoride_state")
              .upsert(
                { key, value, updated_at: new Date().toISOString() },
                { onConflict: "key" }
              );
          } catch (stErr) {}
        }
        lastMessages = mergeMessagesSafely(lastMessages, value);
        return;
      }
      if (key === "audit_logs" && Array.isArray(value)) {
        const { error } = await supabase.from("ecoride_audit_logs").upsert(value);
        if (error) throw error;
        return;
      }

      // Fallback
      const { error } = await supabase
        .from("ecoride_state")
        .upsert(
          { key, value, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
      if (error) throw error;
    } catch (e: any) {
      console.warn(`Supabase save error for key ${key}:`, e);
    }
  },
  delete: async (key: string) => {
    if (!supabase) return;
    try {
      if (key.startsWith("messages_")) {
        const rideId = key.replace("messages_", "");
        const { error } = await supabase.from("ecoride_messages").delete().eq("rideId", rideId);
        if (error) throw error;
        lastMessages = lastMessages.filter(m => m.rideId !== rideId);
        return;
      }
      const { error } = await supabase
        .from("ecoride_state")
        .delete()
        .eq("key", key);
      if (error) throw error;
    } catch (e: any) {
      console.warn(`Supabase delete error for key ${key}:`, e);
    }
  }
};

// Types
export interface Vehicle {
  model: string;
  type: "Electric" | "Hybrid" | "ICE (Gasoline)";
  category?: "4-Wheeler (Car)" | "2-Wheeler (Bike/Scooter)";
  capacity: number;
  plateNumber: string;
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  avatar: string;
  department: string;
  designation: string;
  office: string;
  phone?: string;
  vehicle?: Vehicle | null;
  vehicles?: Vehicle[];
  esgScore: number;
  carbonSaved: number; // in kg
  credits: number;
  rank: number;
  badgeIds: string[];
  gender?: "Male" | "Female" | "Other";
  notificationPrefs?: {
    rides: boolean;
    chat: boolean;
    leaderboard: boolean;
  };
  isHost?: boolean;
  registeredAt?: string;
}

export interface Ride {
  id: string;
  hostId: string;
  hostName: string;
  hostAvatar: string;
  hostDept: string;
  hostRating: number;
  pickup: string;
  destination: string;
  departureTime: string;
  rideDate?: string; // YYYY-MM-DD — which day the ride runs
  vehicleModel: string;
  vehiclePlate: string;
  vehicleType: "Electric" | "Hybrid" | "ICE (Gasoline)";
  vehicleCategory?: "4-Wheeler (Car)" | "2-Wheeler (Bike/Scooter)";
  seatsAvailable: number;
  seatsTotal: number;
  recurring: boolean;
  detourRadius: number; // in km
  co2Saved: number; // in kg
  esgCredits: number;
  genderPref?: string;
  deptPref?: string;
  musicPref?: string;
  smokingPref?: string;
  luggageAllowed: boolean;
  status: "Created" | "Published" | "Started" | "Completed" | "Cancelled";
  passengers: string[]; // employeeIds
  womenOnly?: boolean;
  driverLat?: number;
  driverLng?: number;
  passengerLocations?: Record<string, { lat: number; lng: number }>; // passengerId -> live coords
  boardedPassengers?: string[]; // list of passengerIds who have confirmed boarding
  city?: string;
  commuteType?: "intra_city" | "inter_city";
  actualDrivenKm?: number; // Actual live GPS odometer distance driven during active trip
  createdAt?: string;
}

export interface RideRequest {
  id: string;
  rideId: string;
  requesterId: string;
  requesterName: string;
  requesterAvatar: string;
  requesterDept: string;
  requesterRating: number;
  pickup: string;
  pickupLat?: number;
  pickupLng?: number;
  dropPoint: string;
  dropLat?: number;
  dropLng?: number;
  status: "Pending" | "Accepted" | "Rejected";
  timestamp: string;
  boardingPin?: string;
  deviationKm?: number;
  createdAt?: string;
}

export interface ChatMessage {
  id: string;
  rideId: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  content: string;
  timestamp: string;
  isLocation?: boolean;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: "info" | "success" | "warning" | "request";
  read: boolean;
  link?: string;
  recipientId?: string;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
}

export interface SecurityAuditLog {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  action: string;
  severity: "INFO" | "WARNING" | "CRITICAL";
  details: string;
}

export interface CommuteRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterAvatar?: string;
  requesterDept?: string;
  pickup: string;
  pickupLat?: number;
  pickupLng?: number;
  destination: string;
  destLat?: number;
  destLng?: number;
  rideDate: string;
  desiredTime: string;
  seatsNeeded: number;
  status: string; // 'Pending' | 'Matched' | 'Cancelled'
  city: string;
  timestamp: string;
  urgent?: boolean;
  cancelledByDriver?: boolean;
}

export interface RideProposal {
  id: string;
  requestId: string;
  hostId: string;
  hostName: string;
  hostAvatar?: string;
  hostDept?: string;
  proposedTimeOffset: number;
  proposedDepartureTime: string;
  rideId?: string; // Links to host's ride
  status: string; // 'Pending' | 'Accepted' | 'Declined'
  timestamp: string;
  vehicleModel?: string;
  vehiclePlate?: string;
  vehicleType?: "Electric" | "Hybrid" | "ICE (Gasoline)";
  vehicleCapacity?: number;
  declineReason?: string;
}

interface StateContextType {
  employees: Employee[];
  currentUser: Employee;
  switchUser: (employeeId: string) => void;
  role: "Employee" | "Admin";
  setRole: (role: "Employee" | "Admin") => void;
  rides: Ride[];
  requests: RideRequest[];
  messages: ChatMessage[];
  notifications: Notification[];
  auditLogs: SecurityAuditLog[];
  logSecurityEvent: (action: string, severity: "INFO" | "WARNING" | "CRITICAL", details: string, overrideUserId?: string, overrideEmail?: string) => void;
  badges: Badge[];
  leaderboard: Employee[];
  createRide: (ride: Omit<Ride, "id" | "hostId" | "hostName" | "hostAvatar" | "hostDept" | "hostRating" | "status" | "passengers" | "boardedPassengers"> & { womenOnly?: boolean }) => void;
  requestJoinRide: (rideId: string, pickup: string, pickupLat?: number, pickupLng?: number, dropPoint?: string, dropLat?: number, dropLng?: number, deviationKm?: number) => void;
  handleRequestResponse: (requestId: string, accept: boolean) => void;
  checkRideOverlap: (newDate: string | undefined, newTime: string, userId?: string, excludeRideId?: string) => { hasOverlap: boolean; overlappingRide?: Ride; isPendingRequest?: boolean };
  cancelJoinRequest: (requestId: string) => void;
  withdrawCommuteRequest: (commuteRequestId: string) => void;
  confirmBoarding: (rideId: string, passengerId: string, enteredPin: string) => { success: boolean; message: string };
  sendMessage: (rideId: string, content: string, isLocation?: boolean) => void;
  startRide: (rideId: string) => void;
  completeRide: (rideId: string, ratings: { safety: number; comfort: number; punctuality: number }) => void;
  cancelRide: (rideId: string, cancellingUserId?: string) => void;
  markNotificationsRead: (id?: string) => void;
  clearNotifications: () => void;
  adminDeleteRide: (rideId: string) => void;
  adminDeactivateEmployee: (employeeId: string) => void;
  isLoggedIn: boolean;
  login: (email: string) => boolean;
  logout: () => void;
  isSupabaseConfigured: boolean;
  syncError: string | null;
  updateRideLocation: (rideId: string, lat: number, lng: number) => void;
  updatePassengerLocation: (rideId: string, passengerId: string, lat: number, lng: number) => void;
  updateNotificationPrefs: (prefs: { rides: boolean; chat: boolean; leaderboard: boolean }) => void;
  updateProfile: (updatedDetails: Partial<Employee>) => void;
  activeCity: string;
  setActiveCity: (city: string) => void;
  addNotification: (notif: Notification) => void;
  sendGlobalAnnouncement: (message: string) => Promise<void>;
  commuteRequests: CommuteRequest[];
  rideProposals: RideProposal[];
  postCommuteRequest: (data: Omit<CommuteRequest, "id" | "requesterId" | "requesterName" | "requesterAvatar" | "requesterDept" | "status" | "timestamp">) => Promise<void>;
  sendRideProposal: (requestId: string, proposedTimeOffset: number, proposedDepartureTime: string, rideId?: string, vehiclePlate?: string) => Promise<void>;
  acceptRideProposal: (proposalId: string) => Promise<void>;
  declineRideProposal: (proposalId: string, reason?: string) => Promise<void>;
  purgeAllRideDataAndResetEsg: () => void;
  hasAcceptedTerms: boolean;
  recordTermsAcceptance: (userId: string, userName: string) => Promise<void>;
}

const StateContext = createContext<StateContextType | undefined>(undefined);

// Core Test Personas (The 5 real users replacing the dummy ones)
const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: "eeeee999-e999-e999-e999-eeeeeeeeeeee",
    name: "System Admin",
    email: "admin@company.com",
    avatar: "🛡️",
    department: "Security & Compliance",
    designation: "System Administrator",
    office: "Building A",
    phone: "+919000000000",
    esgScore: 0,
    carbonSaved: 0.0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "eeeee111-e111-e111-e111-eeeeeeeeeeee",
    name: "Rahul",
    email: "rahul@company.com",
    avatar: "👨‍💻",
    department: "Engineering",
    designation: "Principal Architect",
    office: "Building B",
    phone: "+919687605862",
    vehicle: {
      model: "Tesla Model S",
      type: "Electric",
      capacity: 4,
      plateNumber: "CA-770EV"
    },
    esgScore: 0,
    carbonSaved: 0.0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "eeeee222-e222-e222-e222-eeeeeeeeeeee",
    name: "Shail",
    email: "shail@company.com",
    avatar: "👨‍🎨",
    department: "Product Design",
    designation: "Lead Designer",
    office: "Building C",
    phone: "+919731848848",
    vehicle: {
      model: "Toyota Prius",
      type: "Hybrid",
      capacity: 4,
      plateNumber: "CA-102HY"
    },
    esgScore: 0,
    carbonSaved: 0.0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "eeeee333-e333-e333-e333-eeeeeeeeeeee",
    name: "Leo",
    email: "leo@company.com",
    avatar: "👨‍💼",
    department: "Operations",
    designation: "Ops Coordinator",
    office: "Building B",
    phone: "+919036005050",
    vehicle: {
      model: "Honda Accord",
      type: "Hybrid",
      capacity: 5,
      plateNumber: "CA-338OP"
    },
    esgScore: 0,
    carbonSaved: 0.0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "e-alex",
    name: "Alex",
    email: "alex@company.com",
    avatar: "👨‍💻",
    department: "Engineering",
    designation: "Principal Architect",
    office: "Building B",
    vehicle: {
      model: "Tesla Model S",
      type: "Electric",
      capacity: 4,
      plateNumber: "CA-770EV"
    },
    esgScore: 0,
    carbonSaved: 0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "e-chris",
    name: "Chris",
    email: "chris@company.com",
    avatar: "👨‍🎨",
    department: "Product Design",
    designation: "Lead Designer",
    office: "Building C",
    vehicle: {
      model: "Toyota Prius",
      type: "Hybrid",
      capacity: 4,
      plateNumber: "CA-102HY"
    },
    esgScore: 0,
    carbonSaved: 0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "e-bob",
    name: "Bob",
    email: "bob@company.com",
    avatar: "👨‍💼",
    department: "Operations",
    designation: "Ops Coordinator",
    office: "Building B",
    vehicle: {
      model: "Honda Accord",
      type: "Hybrid",
      capacity: 5,
      plateNumber: "CA-338OP"
    },
    esgScore: 0,
    carbonSaved: 0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "e-dan",
    name: "Dan",
    email: "dan@company.com",
    avatar: "👨‍💻",
    department: "Product Management",
    designation: "Senior PM",
    office: "Building A",
    vehicle: {
      model: "Rivian R1T",
      type: "Electric",
      capacity: 5,
      plateNumber: "CA-990EV"
    },
    esgScore: 0,
    carbonSaved: 0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "e-elle",
    name: "Elle",
    email: "elle@company.com",
    avatar: "👩‍💼",
    department: "Human Resources",
    designation: "HR Director",
    office: "Building A",
    vehicle: {
      model: "Tesla Model Y",
      type: "Electric",
      capacity: 4,
      plateNumber: "CA-889XG"
    },
    esgScore: 0,
    carbonSaved: 0,
    credits: 0,
    rank: 1,
    badgeIds: [],
    gender: "Female"
  },
  {
    id: "eeeee555-e555-e555-e555-eeeeeeeeeeee",
    name: "Varsha",
    email: "varsha@company.com",
    avatar: "👩‍💼",
    department: "Human Resources",
    designation: "HR Director",
    office: "Building A",
    phone: "+919687605863",
    vehicle: {
      model: "Tesla Model Y",
      type: "Electric",
      capacity: 4,
      plateNumber: "CA-889XG"
    },
    esgScore: 92,
    carbonSaved: 95.50,
    credits: 510,
    rank: 3,
    badgeIds: [],
    gender: "Female"
  },
  {
    id: "eeeee666-e666-e666-e666-eeeeeeeeeeee",
    name: "Sharath",
    email: "sharath@company.com",
    avatar: "👨‍💼",
    department: "Product Management",
    designation: "Director of Product",
    office: "Building B",
    phone: "+919888877766",
    vehicle: {
      model: "Hyundai Ioniq 5",
      type: "Electric",
      capacity: 4,
      plateNumber: "EV-882SH"
    },
    esgScore: 65,
    carbonSaved: 42.0,
    credits: 280,
    rank: 6,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "eeeee777-e777-e777-e777-eeeeeeeeeeee",
    name: "Raghu",
    email: "raghu@company.com",
    avatar: "👨‍💻",
    department: "Engineering",
    designation: "VP of Engineering",
    office: "Building A",
    phone: "+919876543210",
    vehicle: {
      model: "Tata Nexon EV",
      type: "Electric",
      capacity: 4,
      plateNumber: "EV-991RG"
    },
    esgScore: 70,
    carbonSaved: 55.0,
    credits: 350,
    rank: 7,
    badgeIds: [],
    gender: "Male"
  },
  {
    id: "eeeee888-e888-e888-e888-eeeeeeeeeeee",
    name: "Ashu",
    email: "ashu@company.com",
    avatar: "👩‍🔬",
    department: "Sustainability & ESG",
    designation: "Chief Sustainability Officer",
    office: "Building C",
    phone: "+919988776655",
    vehicle: {
      model: "MG ZS EV",
      type: "Electric",
      capacity: 4,
      plateNumber: "EV-404AS"
    },
    esgScore: 88,
    carbonSaved: 84.0,
    credits: 460,
    rank: 8,
    badgeIds: [],
    gender: "Female"
  }
];

const INITIAL_BADGES: Badge[] = [
  { id: "1", name: "Green Starter", description: "Completed first shared ride", icon: "🌱", color: "bg-emerald-500" },
  { id: "2", name: "Eco Driver", description: "Hosted 5 or more carpools", icon: "🚗", color: "bg-blue-500" },
  { id: "3", name: "Carbon Warrior", description: "Saved more than 100 kg CO₂", icon: "🛡️", color: "bg-teal-500" },
  { id: "4", name: "Climate Hero", description: "Ranked in top 10 on the Leaderboard", icon: "🏆", color: "bg-amber-500" },
  { id: "5", name: "Earth Guardian", description: "Perfect rating on 10+ consecutive trips", icon: "🌍", color: "bg-indigo-500" },
];

const INITIAL_RIDES: Ride[] = [];

const playNotificationSound = () => {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    
    const audioCtx = new AudioCtx();
    
    // Premium Corporate Commute Chime (Double Sine Chime)
    const osc1 = audioCtx.createOscillator();
    const gain1 = audioCtx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5 note
    gain1.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.2);
    osc1.connect(gain1);
    gain1.connect(audioCtx.destination);
    osc1.start(audioCtx.currentTime);
    osc1.stop(audioCtx.currentTime + 0.25);

    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880.00, audioCtx.currentTime + 0.12); // A5 note
    gain2.gain.setValueAtTime(0.1, audioCtx.currentTime + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.4);
    osc2.connect(gain2);
    gain2.connect(audioCtx.destination);
    osc2.start(audioCtx.currentTime + 0.12);
    osc2.stop(audioCtx.currentTime + 0.45);
  } catch (e) {
    console.warn("Audio Context playback blocked by browser/device settings:", e);
  }
};

const getLocalDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizePgArray = (arr: any): string[] => {
  if (Array.isArray(arr)) return arr;
  if (typeof arr === "string") {
    if (arr.startsWith("{") && arr.endsWith("}")) {
      const content = arr.slice(1, -1).trim();
      return content ? content.split(",").map(s => s.trim().replace(/^"|"$/g, '')) : [];
    }
  }
  return [];
};

const normalizeRide = (ride: any): Ride => {
  if (!ride) return ride;
  return {
    ...ride,
    passengers: normalizePgArray(ride.passengers),
    boardedPassengers: normalizePgArray(ride.boardedPassengers)
  };
};

const parseRideDateTime = (dateStr?: string, timeStr?: string): Date | null => {
  if (!timeStr) return null;
  const todayStr = getLocalDateString();
  const dateToUse = dateStr || todayStr;

  const [timePart, ampm] = timeStr.split(" ");
  let [hours, minutes] = timePart.split(":").map(Number);

  if (ampm === "PM" && hours < 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;

  const [year, month, day] = dateToUse.split("-").map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
};

const filterPurgedRides = (rideList: Ride[]): Ride[] => {
  if (!rideList || !Array.isArray(rideList)) return [];
  const LEGACY_STATIC_RIDE_IDS = ["r-1", "r-2", "r-3", "r-4", "r-5", "ride-1", "ride-2", "ride-3", "ride-101", "ride-102"];
  return rideList.filter(ride => {
    if (!ride || !ride.id) return false;
    if (LEGACY_STATIC_RIDE_IDS.includes(ride.id)) return false;
    return true;
  });
};

const mergeRidesSafely = (currentRides: Ride[], incomingRides: Ride[]): Ride[] => {
  const map = new Map<string, Ride>();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_rides");
      if (saved) {
        const parsed: Ride[] = JSON.parse(saved);
        parsed.forEach(r => {
          if (r && r.id) map.set(r.id, normalizeRide(r));
        });
      }
    } catch (e) {}
  }

  (currentRides || []).forEach(r => {
    if (r && r.id) map.set(r.id, normalizeRide(r));
  });

  (incomingRides || []).forEach(r => {
    if (r && r.id) {
      const existing = map.get(r.id);
      if (existing) {
        const isLocalTerminal = existing.status === "Completed" || existing.status === "Cancelled";
        const isIncomingActive = r.status === "Started" || r.status === "Published" || r.status === "Created";
        const finalStatus = (isLocalTerminal && isIncomingActive) ? existing.status : r.status;
        
        map.set(r.id, normalizeRide({
          ...existing,
          ...r,
          status: finalStatus,
          actualDrivenKm: Math.max(existing.actualDrivenKm || 0, r.actualDrivenKm || 0)
        }));
      } else {
        map.set(r.id, normalizeRide(r));
      }
    }
  });

  const merged = filterPurgedRides(Array.from(map.values()));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("ecoride_rides", JSON.stringify(merged));
    } catch (e) {}
  }
  return merged;
};

const filterPurgedRequests = (reqList: RideRequest[]): RideRequest[] => {
  if (!reqList || !Array.isArray(reqList)) return [];
  const LEGACY_STATIC_REQ_IDS = ["req-1", "req-2", "req-3", "req-alex"];
  return reqList.filter(req => {
    if (!req || !req.id) return false;
    if (LEGACY_STATIC_REQ_IDS.includes(req.id)) return false;
    return true;
  });
};

const filterPurgedCommuteRequests = (crList: CommuteRequest[]): CommuteRequest[] => {
  if (!crList || !Array.isArray(crList)) return [];
  const LEGACY_STATIC_CR_IDS = ["cr-1", "cr-2", "cr-3"];
  return crList.filter(cr => {
    if (!cr || !cr.id) return false;
    if (LEGACY_STATIC_CR_IDS.includes(cr.id)) return false;
    return true;
  });
};

const filterPurgedProposals = (propList: RideProposal[]): RideProposal[] => {
  if (!propList || !Array.isArray(propList)) return [];
  const LEGACY_STATIC_PROP_IDS = ["prop-1", "p-1"];
  return propList.filter(p => {
    if (!p || !p.id) return false;
    if (LEGACY_STATIC_PROP_IDS.includes(p.id)) return false;
    return true;
  });
};

const mergeRequestsSafely = (current: RideRequest[], incoming: RideRequest[]): RideRequest[] => {
  const map = new Map<string, RideRequest>();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_requests");
      if (saved) {
        const parsed: RideRequest[] = JSON.parse(saved);
        parsed.forEach(r => { if (r && r.id) map.set(r.id, r); });
      }
    } catch (e) {}
  }
  (current || []).forEach(r => { if (r && r.id) map.set(r.id, r); });
  (incoming || []).forEach(r => {
    if (r && r.id) {
      const existing = map.get(r.id);
      map.set(r.id, existing ? { ...existing, ...r } : r);
    }
  });
  const merged = filterPurgedRequests(Array.from(map.values()));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("ecoride_requests", JSON.stringify(merged));
    } catch (e) {}
  }
  return merged;
};

const mergeCommuteRequestsSafely = (current: CommuteRequest[], incoming: CommuteRequest[]): CommuteRequest[] => {
  const map = new Map<string, CommuteRequest>();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_commute_requests");
      if (saved) {
        const parsed: CommuteRequest[] = JSON.parse(saved);
        parsed.forEach(r => { if (r && r.id) map.set(r.id, r); });
      }
    } catch (e) {}
  }
  (current || []).forEach(r => { if (r && r.id) map.set(r.id, r); });
  (incoming || []).forEach(r => {
    if (r && r.id) {
      const existing = map.get(r.id);
      if (existing) {
        // Protect locally auto-reactivated Pending/Urgent requests from being reverted by stale remote records
        const isLocallyPendingUrgent = (existing.status === "Pending" && (existing.urgent || existing.cancelledByDriver));
        map.set(r.id, isLocallyPendingUrgent ? { ...r, ...existing } : { ...existing, ...r });
      } else {
        map.set(r.id, r);
      }
    }
  });
  const merged = filterPurgedCommuteRequests(Array.from(map.values()));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("ecoride_commute_requests", JSON.stringify(merged));
    } catch (e) {}
  }
  return merged;
};

const mergeRideProposalsSafely = (current: RideProposal[], incoming: RideProposal[]): RideProposal[] => {
  const map = new Map<string, RideProposal>();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_ride_proposals");
      if (saved) {
        const parsed: RideProposal[] = JSON.parse(saved);
        parsed.forEach(r => { if (r && r.id) map.set(r.id, r); });
      }
    } catch (e) {}
  }
  (current || []).forEach(r => { if (r && r.id) map.set(r.id, r); });
  (incoming || []).forEach(r => {
    if (r && r.id) {
      const existing = map.get(r.id);
      map.set(r.id, existing ? { ...existing, ...r } : r);
    }
  });
  const merged = filterPurgedProposals(Array.from(map.values()));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("ecoride_ride_proposals", JSON.stringify(merged));
    } catch (e) {}
  }
  return merged;
};

const mergeMessagesSafely = (current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] => {
  const map = new Map<string, ChatMessage>();
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_messages");
      if (saved) {
        const parsed: ChatMessage[] = JSON.parse(saved);
        parsed.forEach(m => { if (m && m.id) map.set(m.id, m); });
      }
    } catch (e) {}
  }
  (current || []).forEach(m => { if (m && m.id) map.set(m.id, m); });
  (incoming || []).forEach(m => {
    if (m && m.id) {
      const existing = map.get(m.id);
      map.set(m.id, existing ? { ...existing, ...m } : m);
    }
  });
  const merged = Array.from(map.values()).sort((a, b) => {
    return a.id.localeCompare(b.id);
  });
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("ecoride_messages", JSON.stringify(merged));
    } catch (e) {}
  }
  return merged;
};

export const StateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [currentUserId, setCurrentUserId] = useState<string>("e-alex");
  const [role, setRoleState] = useState<"Employee" | "Admin">("Employee");
  const [rides, setRides] = useState<Ride[]>(INITIAL_RIDES);
  const [requests, setRequests] = useState<RideRequest[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [clearedNotifIds, setClearedNotifIds] = useState<Set<string>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("ecoride_cleared_notif_ids");
        return saved ? new Set(JSON.parse(saved)) : new Set();
      } catch (e) {}
    }
    return new Set();
  });
  const [leaderboard, setLeaderboard] = useState<Employee[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [activeCity, setActiveCity] = useState<string>("Bangalore");
  const [commuteRequests, setCommuteRequests] = useState<CommuteRequest[]>([]);
  const [rideProposals, setRideProposals] = useState<RideProposal[]>([]);
  const [hasAcceptedTerms, setHasAcceptedTerms] = useState<boolean>(true);

  useEffect(() => {
    if (!isLoggedIn || !currentUserId) {
      setHasAcceptedTerms(true);
      return;
    }

    const checkTermsAcceptance = async () => {
      const localKey = `ecoride_terms_accepted_${currentUserId}`;
      if (typeof window !== "undefined" && localStorage.getItem(localKey) === "true") {
        setHasAcceptedTerms(true);
        return;
      }

      if (supabase) {
        try {
          const { data } = await supabase
            .from("ecoride_state")
            .select("value")
            .eq("key", `terms_acceptance_${currentUserId}`)
            .maybeSingle();

          if (data && data.value && data.value.accepted) {
            if (typeof window !== "undefined") {
              localStorage.setItem(localKey, "true");
            }
            setHasAcceptedTerms(true);
            return;
          }
        } catch (err) {
          console.warn("Error fetching terms acceptance from Supabase:", err);
        }
      }

      setHasAcceptedTerms(false);
    };

    checkTermsAcceptance();
  }, [isLoggedIn, currentUserId]);

  const recordTermsAcceptance = async (userId: string, userName: string) => {
    const localKey = `ecoride_terms_accepted_${userId}`;
    if (typeof window !== "undefined") {
      localStorage.setItem(localKey, "true");
    }
    setHasAcceptedTerms(true);

    const auditRecord = {
      userId,
      userName,
      acceptedAt: new Date().toISOString(),
      version: "2026-v1.0",
      accepted: true
    };

    if (supabase) {
      try {
        await supabase.from("ecoride_state").upsert(
          { key: `terms_acceptance_${userId}`, value: auditRecord, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
        console.log(`✅ Electronically recorded terms acceptance for user ${userId} in Supabase`);
      } catch (err) {
        console.error("Failed to save terms acceptance to Supabase:", err);
      }
    }
  };

  const currentUserIdRef = useRef(currentUserId);
  const ridesRef = useRef(rides);
  const requestsRef = useRef(requests);
  const employeesRef = useRef(employees);
  const messagesRef = useRef(messages);
  const commuteRequestsRef = useRef(commuteRequests);
  const rideProposalsRef = useRef(rideProposals);

  useEffect(() => {
    commuteRequestsRef.current = commuteRequests;
  }, [commuteRequests]);

  useEffect(() => {
    rideProposalsRef.current = rideProposals;
  }, [rideProposals]);

  useEffect(() => {
    currentUserIdRef.current = currentUserId;
  }, [currentUserId]);

  useEffect(() => {
    ridesRef.current = rides;
  }, [rides]);

  useEffect(() => {
    requestsRef.current = requests;
  }, [requests]);

  useEffect(() => {
    employeesRef.current = employees;
  }, [employees]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const logSecurityEvent = (
    action: string, 
    severity: "INFO" | "WARNING" | "CRITICAL", 
    details: string,
    overrideUserId?: string,
    overrideEmail?: string
  ) => {
    const activeUserId = overrideUserId || currentUserIdRef.current;
    const activeUser = employees.find(e => e.id === activeUserId);
    const activeUserEmail = overrideEmail || activeUser?.email || "anonymous@company.com";
    
    const newLog: SecurityAuditLog = {
      id: `log-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      timestamp: new Date().toISOString(),
      userId: activeUserId,
      userEmail: activeUserEmail,
      action,
      severity,
      details
    };
    
    setAuditLogs(prev => {
      const updated = [newLog, ...prev];
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_audit_logs", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("audit_logs", updated);
      }
      return updated;
    });
  };

  // Idle Session Timeout Observer (SOC2 Technical Control)
  useEffect(() => {
    if (typeof window === "undefined") return;
    
    let lastActivity = Date.now();
    const resetActivity = () => {
      lastActivity = Date.now();
      localStorage.setItem("ecoride_last_activity", String(lastActivity));
    };

    window.addEventListener("mousedown", resetActivity);
    window.addEventListener("keydown", resetActivity);
    window.addEventListener("scroll", resetActivity);
    window.addEventListener("touchstart", resetActivity);

    const checkInterval = setInterval(() => {
      const savedLast = Number(localStorage.getItem("ecoride_last_activity") || lastActivity);
      const loggedIn = localStorage.getItem("ecoride_is_logged_in") === "true";
      
      if (loggedIn && (Date.now() - savedLast > 30 * 60 * 1000)) { // 30 minutes
        logSecurityEvent("SESSION_TIMEOUT", "WARNING", "Session automatically terminated due to user inactivity (30m).");
        logout();
        
        addNotification({
          id: `n-timeout-${Date.now()}`,
          title: "Session Expired 🔒",
          message: "You have been logged out automatically due to 30 minutes of inactivity for SOC2 compliance security.",
          timestamp: "Just now",
          type: "warning",
          read: false
        });
      }
    }, 10000);

    return () => {
      window.removeEventListener("mousedown", resetActivity);
      window.removeEventListener("keydown", resetActivity);
      window.removeEventListener("scroll", resetActivity);
      window.removeEventListener("touchstart", resetActivity);
      clearInterval(checkInterval);
    };
  }, [isLoggedIn]);

  const login = (email: string): boolean => {
    const cleanEmail = email.trim().toLowerCase();
    const domain = cleanEmail.split("@")[1];
    
    // Check whitelisted corporate domains
    const isAllowedDomain = ["company.com", "enterprise.org"].includes(domain);
    if (!isAllowedDomain) return false;

    // Cache the last logged-in email to localStorage
    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_last_email", cleanEmail);
    }

    // Load active persona
    const foundUser = employees.find(e => e.email.toLowerCase() === cleanEmail);
    let resolvedUserId = "";

    if (foundUser) {
      setCurrentUserId(foundUser.id);
      resolvedUserId = foundUser.id;
    } else {
      // Create user fallback
      const newName = cleanEmail.split("@")[0].replace(/\./g, " ");
      const formattedName = newName.charAt(0).toUpperCase() + newName.slice(1);
      const newEmp: Employee = {
        id: `e-new-${Date.now()}`,
        name: formattedName,
        email: cleanEmail,
        avatar: "👤",
        department: "Operations",
        designation: "Associate",
        office: "Building A",
        esgScore: 0,
        carbonSaved: 0,
        credits: 0,
        rank: employees.length + 1,
        badgeIds: [],
        gender: "Other"
      };
      const updatedEmps = [...employees, newEmp];
      setEmployees(updatedEmps);
      employeesRef.current = updatedEmps;
      lastEmployees = updatedEmps;
      setCurrentUserId(newEmp.id);
      resolvedUserId = newEmp.id;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_employees", JSON.stringify(updatedEmps));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("employees", updatedEmps);
      }
    }
    
    setIsLoggedIn(true);
    if (cleanEmail === "admin@company.com") {
      setRoleState("Admin");
    } else {
      setRoleState("Employee");
    }
    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_is_logged_in", "true");
      localStorage.setItem("ecoride_logged_in_user_id", resolvedUserId);
    }
    logSecurityEvent("USER_LOGIN", "INFO", `User successfully logged in. Mode: ${foundUser ? "Existing" : "Auto-Registration"}`, resolvedUserId, cleanEmail);
    return true;
  };

  const logout = () => {
    logSecurityEvent("USER_LOGOUT", "INFO", "User manually terminated their session.");
    setIsLoggedIn(false);
    setRoleState("Employee");
    if (typeof window !== "undefined") {
      localStorage.removeItem("ecoride_is_logged_in");
      localStorage.removeItem("ecoride_logged_in_user_id");
    }
  };


  const [isLoaded, setIsLoaded] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    setSyncErrorExternal = setSyncError;
  }, []);

  // Cross-Tab & Cross-Device PWA BroadcastChannel & Storage Event Sync
  useEffect(() => {
    if (typeof window === "undefined") return;

    let bc: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        bc = new BroadcastChannel("ecoride_chat_channel");
        bc.onmessage = (event) => {
          if (event.data && event.data.type === "CHAT_MSG" && event.data.message) {
            const msg = event.data.message;
            if (msg.senderId !== currentUserIdRef.current && typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("ecoride_chat_popup", { detail: { rideId: msg.rideId, message: msg } }));
            }
            setMessages(prev => mergeMessagesSafely(prev, [msg]));
          }
        };
      } catch (e) {}
    }

    let bcRides: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        bcRides = new BroadcastChannel("ecoride_rides_channel");
        bcRides.onmessage = (event) => {
          if (event.data && event.data.type === "NEW_RIDE" && event.data.ride) {
            setRides(prev => mergeRidesSafely(prev, [event.data.ride]));
          }
        };
      } catch (e) {}
    }

    let bcReqs: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      try {
        bcReqs = new BroadcastChannel("ecoride_requests_channel");
        bcReqs.onmessage = (event) => {
          if (event.data && event.data.type === "NEW_REQUEST" && event.data.request) {
            setRequests(prev => mergeRequestsSafely(prev, [event.data.request]));
          }
        };
      } catch (e) {}
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === "ecoride_messages" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setMessages(prev => mergeMessagesSafely(prev, parsed));
          }
        } catch (err) {}
      }
      if (e.key === "ecoride_rides" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setRides(prev => mergeRidesSafely(prev, parsed));
          }
        } catch (err) {}
      }
      if (e.key === "ecoride_requests" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setRequests(prev => mergeRequestsSafely(prev, parsed));
          }
        } catch (err) {}
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      if (bc) bc.close();
      if (bcRides) bcRides.close();
      if (bcReqs) bcReqs.close();
    };
  }, []);

  // Restore login session synchronously on mount to prevent login-screen flickers
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedIsLoggedIn = localStorage.getItem("ecoride_is_logged_in") === "true";
      const savedUserId = localStorage.getItem("ecoride_logged_in_user_id");
      if (savedIsLoggedIn && savedUserId) {
        setIsLoggedIn(true);
        setCurrentUserId(savedUserId);
        if (savedUserId === "eeeee999-e999-e999-e999-eeeeeeeeeeee") {
          setRoleState("Admin");
        } else {
          setRoleState("Employee");
        }
      }

      // Trigger Welcome notification only once per day
      const todayStr = new Date().toLocaleDateString("en-US");
      const lastShown = localStorage.getItem("ecoride_welcome_notif_date");
      if (lastShown !== todayStr) {
        setNotifications([
          {
            id: "n-1",
            title: "Welcome to EcoRide 🌱",
            message: "Track your corporate carbon savings, earn ESG credits, and claim commuting rewards with colleagues.",
            timestamp: "Today, 12:00 PM",
            type: "success",
            read: false
          }
        ]);
        localStorage.setItem("ecoride_welcome_notif_date", todayStr);
      }
    }
  }, []);

  // 1. Initial Load (Supabase has priority, falls back to localStorage)
  useEffect(() => {
    const initializeData = async () => {
      console.log("🌐 EcoRide Sync Engine initialized.");
      console.log("🔗 Supabase Target URL:", SUPABASE_URL || "NOT CONFIGURED (Local Sandbox Mode)");
      console.log("🔑 Anon Key Active:", SUPABASE_ANON_KEY ? "YES (Cloud Active)" : "NO");
      
      // Force Clean Migration v10 for Total Fresh Testing Environment
      if (typeof window !== "undefined") {
        const isCleanV10 = localStorage.getItem("ecoride_force_clean_v10");
        if (isCleanV10 !== "true") {
          console.log("⚡ Executing force clean v10 database wipe...");
          localStorage.removeItem("ecoride_rides");
          localStorage.removeItem("ecoride_requests");
          localStorage.removeItem("ecoride_commute_requests");
          localStorage.removeItem("ecoride_ride_proposals");
          localStorage.removeItem("ecoride_messages");
          localStorage.removeItem("ecoride_notifications");
          localStorage.removeItem("ecoride_employees");
          localStorage.removeItem("ecoride_read_announcements");
          localStorage.setItem("ecoride_force_clean_v10", "true");

          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            await supabaseSync.clearAllData();
          }

          setRides([]);
          setRequests([]);
          setCommuteRequests([]);
          setRideProposals([]);
          setMessages([]);
          setNotifications([]);
          
          const cleanEmps = INITIAL_EMPLOYEES.map(e => ({ ...e, credits: 0, carbonSaved: 0.0, esgScore: 0, badgeIds: [] }));
          setEmployees(cleanEmps);
          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            supabaseSync.set("employees", cleanEmps);
          }
          return;
        }
      }

      let loadedRides = null;
      let loadedRequests = null;
      let loadedMessages = null;
      let loadedEmployees = null;
      let loadedCommuteRequests = null;
      let loadedRideProposals = null;

      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        console.log("🔌 Connecting to Supabase for shared data...");
        loadedRides = await supabaseSync.get("rides");
        loadedRequests = await supabaseSync.get("requests");
        loadedMessages = await supabaseSync.get("messages");
        loadedEmployees = await supabaseSync.get("employees");
        loadedCommuteRequests = await supabaseSync.get("commute_requests");
        loadedRideProposals = await supabaseSync.get("ride_proposals");
      }

      let localRides: Ride[] = [];
      if (typeof window !== "undefined") {
        const savedRides = localStorage.getItem("ecoride_rides");
        if (savedRides) {
          try { localRides = JSON.parse(savedRides); } catch (e) {}
        }
      }
      let finalRides = mergeRidesSafely(localRides, loadedRides || []);

      let localRequests: RideRequest[] = [];
      if (typeof window !== "undefined") {
        const savedRequests = localStorage.getItem("ecoride_requests");
        if (savedRequests) {
          try { localRequests = JSON.parse(savedRequests); } catch (e) {}
        }
      }
      let finalRequests = mergeRequestsSafely(localRequests, loadedRequests || []);

      let localMessages: ChatMessage[] = [];
      if (typeof window !== "undefined") {
        const savedMsgs = localStorage.getItem("ecoride_messages");
        if (savedMsgs) {
          try { localMessages = JSON.parse(savedMsgs); } catch (e) {}
        }
      }
      let finalMessages = mergeMessagesSafely(localMessages, loadedMessages || []);
      setMessages(finalMessages);

      let localCommuteReqs: CommuteRequest[] = [];
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("ecoride_commute_requests");
        if (saved) {
          try { localCommuteReqs = JSON.parse(saved); } catch (e) {}
        }
      }
      let finalCommuteRequests = mergeCommuteRequestsSafely(localCommuteReqs, loadedCommuteRequests || []);

      let localRideProps: RideProposal[] = [];
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("ecoride_ride_proposals");
        if (saved) {
          try { localRideProps = JSON.parse(saved); } catch (e) {}
        }
      }
      let finalRideProposals = mergeRideProposalsSafely(localRideProps, loadedRideProposals || []);

      let finalEmployees = loadedEmployees || INITIAL_EMPLOYEES;
      if (!loadedEmployees && typeof window !== "undefined") {
        const savedEmployees = localStorage.getItem("ecoride_employees");
        if (savedEmployees) {
          try { finalEmployees = JSON.parse(savedEmployees); } catch (e) {}
        }
      }

      // Merge and enforce correct mock profiles while preserving remote/user profile edits
      finalEmployees = finalEmployees.map((emp: Employee) => {
        const initEmp = INITIAL_EMPLOYEES.find(i => i.id === emp.id);
        const baseEmp = initEmp ? {
          ...initEmp,
          ...emp,
          name: emp.name || initEmp.name,
          email: emp.email || initEmp.email,
          avatar: emp.avatar || initEmp.avatar,
          phone: emp.phone || initEmp.phone,
          gender: emp.gender || initEmp.gender,
          department: emp.department || initEmp.department,
          designation: emp.designation || initEmp.designation,
          office: emp.office || initEmp.office,
          vehicle: emp.vehicle !== undefined ? emp.vehicle : initEmp.vehicle,
          vehicles: emp.vehicles && emp.vehicles.length > 0 ? emp.vehicles : (emp.vehicle ? [emp.vehicle] : (initEmp.vehicles || (initEmp.vehicle ? [initEmp.vehicle] : [])))
        } : emp;

        const resolvedVehicles = baseEmp.vehicles && baseEmp.vehicles.length > 0
          ? baseEmp.vehicles
          : (baseEmp.vehicle ? [baseEmp.vehicle] : []);

        const vaultCredits = getVaultCreditsForUser(emp.id);

        // Compute cumulative stats directly from ride history to ensure 100% synchronization
        const empCompletedRides = (finalRides || []).filter(
          r => r && r.status === "Completed" && (r.hostId === emp.id || (r.passengers || []).includes(emp.id))
        );

        const historyCarbon = empCompletedRides.reduce((acc, r) => {
          const isDriver = r.hostId === emp.id;
          const totalPsgrs = (r.passengers || []).length;
          return isDriver ? acc + (r.co2Saved * (totalPsgrs || 1)) : acc + r.co2Saved;
        }, 0);

        const historyCredits = empCompletedRides.reduce((acc, r) => {
          const isDriver = r.hostId === emp.id;
          const totalPsgrs = (r.passengers || []).length;
          const earned = r.esgCredits + (totalPsgrs * 15);
          return isDriver ? acc + earned : acc + Math.round(earned * 0.5);
        }, 0);

        const protectedCredits = Math.max(emp.credits || 0, vaultCredits, historyCredits);
        const protectedCarbon = Number(Math.max(emp.carbonSaved || 0, historyCarbon).toFixed(1));

        return {
          ...baseEmp,
          credits: protectedCredits,
          carbonSaved: protectedCarbon,
          vehicles: resolvedVehicles
        };
      });

      // Ensure any new mock personas (like Leo) that are missing from cache are added
      INITIAL_EMPLOYEES.forEach(initEmp => {
        if (!finalEmployees.some((e: Employee) => e.id === initEmp.id)) {
          finalEmployees.push(initEmp);
        }
      });

      // Mandatory Total Data Wipe v5 for Fresh Testing Environment
      if (typeof window !== "undefined") {
        const hasWipedV5 = localStorage.getItem("ecoride_total_wipe_v5");
        if (hasWipedV5 !== "true") {
          console.log("🧹 Executing mandatory v5 total system wipe for fresh testing...");
          
          finalEmployees = finalEmployees.map((emp: Employee) => ({
            ...emp,
            esgScore: 0,
            carbonSaved: 0.0,
            credits: 0,
            badgeIds: []
          }));

          finalRides = [];
          finalRequests = [];
          finalCommuteRequests = [];
          finalRideProposals = [];

          localStorage.setItem("ecoride_rides", JSON.stringify([]));
          localStorage.setItem("ecoride_requests", JSON.stringify([]));
          localStorage.setItem("ecoride_commute_requests", JSON.stringify([]));
          localStorage.setItem("ecoride_ride_proposals", JSON.stringify([]));
          localStorage.setItem("ecoride_messages", JSON.stringify([]));
          localStorage.setItem("ecoride_notifications", JSON.stringify([]));
          localStorage.setItem("ecoride_employees", JSON.stringify(finalEmployees));
          localStorage.setItem("ecoride_total_wipe_v5", "true");

          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            supabaseSync.set("employees", finalEmployees);
            supabaseSync.set("rides", []);
            supabaseSync.set("requests", []);
            supabaseSync.set("commute_requests", []);
            supabaseSync.set("ride_proposals", []);
            supabaseSync.set("messages", []);
            supabaseSync.set("notifications", []);
          }
        }
      }

      // Load and sync existing global announcements from Supabase
      let loadedAnnouncements: any[] | null = null;
      if (SUPABASE_URL && SUPABASE_ANON_KEY && supabase) {
        try {
          const { data, error } = await supabase
            .from("ecoride_announcements")
            .select("*");
          if (!error && data) {
            loadedAnnouncements = data;
          }
        } catch (e) {
          console.warn("Failed to load initial announcements:", e);
        }
      }

      if (loadedAnnouncements && loadedAnnouncements.length > 0) {
        let readList: string[] = [];
        if (typeof window !== "undefined") {
          try {
            readList = JSON.parse(localStorage.getItem("ecoride_read_announcements") || "[]");
          } catch (e) {}
        }
        
        const anns = loadedAnnouncements;
        setNotifications(prev => {
          const updated = [...prev];
          anns.forEach((ann: any) => {
            if (!updated.some(n => n.id === ann.id)) {
              updated.push({
                id: ann.id,
                title: ann.title,
                message: ann.message,
                timestamp: ann.timestamp,
                type: "info",
                read: readList.includes(ann.id)
              });
            }
          });
          return updated;
        });
      }

      setEmployees(finalEmployees);
      setRides(finalRides.map(normalizeRide));
      setRequests(finalRequests);
      setCommuteRequests(finalCommuteRequests);
      commuteRequestsRef.current = finalCommuteRequests;
      setRideProposals(finalRideProposals);
      rideProposalsRef.current = finalRideProposals;

      setIsLoaded(true);
    };

    initializeData();
  }, []);



  // 1.5. Local storage event listener — cross-tab synchronization in Sandbox Mode
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "ecoride_rides" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          const normalized = parsed.map(normalizeRide);
          setRides(normalized);
          ridesRef.current = normalized;
        } catch (err) {}
      }
      if (e.key === "ecoride_requests" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setRequests(parsed);
        } catch (err) {}
      }
      if (e.key === "ecoride_commute_requests" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setCommuteRequests(parsed);
          commuteRequestsRef.current = parsed;
        } catch (err) {}
      }
      if (e.key === "ecoride_ride_proposals" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setRideProposals(parsed);
          rideProposalsRef.current = parsed;
        } catch (err) {}
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // 2. Real-time Supabase sync — WebSocket subscription (instant) + polling fallback
  useEffect(() => {
    if (!supabase) return;

    // Helper to apply incoming row to local state
    const applyRow = (key: string, value: any) => {
      if (!key || !value) return;
      if (key === "employees" && Array.isArray(value)) {
        setEmployees(prev => {
          const merged = prev.map(emp => {
            const incoming = value.find((v: any) => v.id === emp.id);
            if (!incoming) return emp;
            return {
              ...incoming,
              credits: Math.max(emp.credits || 0, incoming.credits || 0),
              carbonSaved: Math.max(emp.carbonSaved || 0, incoming.carbonSaved || 0),
              esgScore: Math.max(emp.esgScore || 0, incoming.esgScore || 0)
            };
          });
          value.forEach((v: any) => {
            if (!merged.some(m => m.id === v.id)) merged.push(v);
          });
          employeesRef.current = merged;
          lastEmployees = merged;
          return merged;
        });
      } else if (key === "rides") {
        setRides(prev => {
          const merged = mergeRidesSafely(prev, value);
          ridesRef.current = merged;
          lastRides = merged;
          return merged;
        });
      } else if (key === "requests") {
        setRequests(prev => {
          const merged = mergeRequestsSafely(prev, value);
          requestsRef.current = merged;
          lastRequests = merged;
          return merged;
        });
      } else if (key === "commute_requests") {
        setCommuteRequests(prev => {
          const merged = mergeCommuteRequestsSafely(prev, value);
          commuteRequestsRef.current = merged;
          lastCommuteRequests = merged;
          return merged;
        });
      } else if (key === "ride_proposals") {
        setRideProposals(prev => {
          const merged = mergeRideProposalsSafely(prev, value);
          rideProposalsRef.current = merged;
          lastRideProposals = merged;
          return merged;
        });
      } else if (key.startsWith("messages_")) {
        setMessages(prev => {
          const incomingArr = Array.isArray(value) ? value : [];
          const newFromOthers = incomingArr.filter(
            (m: any) => m && m.senderId !== currentUserIdRef.current && !prev.some(p => p.id === m.id)
          );
          if (newFromOthers.length > 0 && typeof window !== "undefined") {
            const latestMsg = newFromOthers[newFromOthers.length - 1];
            window.dispatchEvent(
              new CustomEvent("ecoride_chat_popup", {
                detail: { rideId: latestMsg.rideId, message: latestMsg }
              })
            );
          }
          const merged = mergeMessagesSafely(prev, incomingArr);
          messagesRef.current = merged;
          lastMessages = merged;
          return merged;
        });
      }
    };

    // --- Supabase Realtime WebSocket subscriptions on normalized tables ---
    const channelRides = supabase
      .channel("rides-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_rides" }, (payload: any) => {
        if (payload.eventType === "INSERT") {
          setRides(prev => {
            const updated = [normalizeRide(payload.new), ...prev.filter(r => r.id !== payload.new.id)];
            ridesRef.current = updated;
            lastRides = updated;
            return updated;
          });
        } else if (payload.eventType === "UPDATE") {
          setRides(prev => {
            const updated = prev.map(r => r.id === payload.new.id ? normalizeRide(payload.new) : r);
            ridesRef.current = updated;
            lastRides = updated;
            return updated;
          });
        } else if (payload.eventType === "DELETE") {
          setRides(prev => {
            const updated = prev.filter(r => r.id !== payload.old.id);
            ridesRef.current = updated;
            lastRides = updated;
            return updated;
          });
        }
      })
      .subscribe();

    const channelRequests = supabase
      .channel("requests-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_requests" }, (payload: any) => {
        if (payload.eventType === "INSERT") {
          setRequests(prev => {
            const updated = [payload.new, ...prev.filter(r => r.id !== payload.new.id)];
            requestsRef.current = updated;
            lastRequests = updated;
            return updated;
          });
        } else if (payload.eventType === "UPDATE") {
          setRequests(prev => {
            const updated = prev.map(r => r.id === payload.new.id ? payload.new : r);
            requestsRef.current = updated;
            lastRequests = updated;
            return updated;
          });
        } else if (payload.eventType === "DELETE") {
          setRequests(prev => {
            const updated = prev.filter(r => r.id !== payload.old.id);
            requestsRef.current = updated;
            lastRequests = updated;
            return updated;
          });
        }
      })
      .subscribe();

    const channelEmployees = supabase
      .channel("employees-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_employees" }, (payload: any) => {
        if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
          setEmployees(prev => {
            const updated = prev.map(r => r.id === payload.new.id ? payload.new : r);
            if (!prev.some(r => r.id === payload.new.id)) {
              updated.push(payload.new);
            }
            employeesRef.current = updated;
            lastEmployees = updated;
            return updated;
          });
        }
      })
      .subscribe();

    const channelMessages = supabase
      .channel("messages-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_messages" }, (payload: any) => {
        if (payload.eventType === "INSERT") {
          if (payload.new && payload.new.senderId !== currentUserIdRef.current && typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("ecoride_chat_popup", { detail: { rideId: payload.new.rideId, message: payload.new } }));
          }
          setMessages(prev => {
            const updated = [...prev.filter(m => m.id !== payload.new.id), payload.new]
              .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
            messagesRef.current = updated;
            lastMessages = updated;
            return updated;
          });
        }
      })
      .subscribe();

    const channelAnnouncements = supabase
      .channel("announcements-realtime")
      .on("postgres_changes" as any, { event: "INSERT", schema: "public", table: "ecoride_announcements" }, (payload: any) => {
        addNotification({
          id: payload.new.id,
          title: payload.new.title,
          message: payload.new.message,
          timestamp: "Just now",
          type: "info",
          read: false
        });
      })
      .subscribe();

    const channelCommuteRequests = supabase
      .channel("commute-requests-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_commute_requests" }, (payload: any) => {
        if (payload.eventType === "INSERT") {
          setCommuteRequests(prev => {
            const updated = [payload.new, ...prev.filter(r => r.id !== payload.new.id)];
            commuteRequestsRef.current = updated;
            lastCommuteRequests = updated;
            return updated;
          });
        } else if (payload.eventType === "UPDATE") {
          setCommuteRequests(prev => {
            const updated = prev.map(r => r.id === payload.new.id ? payload.new : r);
            commuteRequestsRef.current = updated;
            lastCommuteRequests = updated;
            return updated;
          });
        } else if (payload.eventType === "DELETE") {
          setCommuteRequests(prev => {
            const updated = prev.filter(r => r.id !== payload.old.id);
            commuteRequestsRef.current = updated;
            lastCommuteRequests = updated;
            return updated;
          });
        }
      })
      .subscribe();

    const channelRideProposals = supabase
      .channel("ride-proposals-realtime")
      .on("postgres_changes" as any, { event: "*", schema: "public", table: "ecoride_ride_proposals" }, (payload: any) => {
        if (payload.eventType === "INSERT") {
          setRideProposals(prev => {
            const updated = [payload.new, ...prev.filter(r => r.id !== payload.new.id)];
            rideProposalsRef.current = updated;
            lastRideProposals = updated;
            return updated;
          });

          // Proximity/Proposal notification trigger for targeted passenger requester
          const commuteReq = commuteRequestsRef.current.find(c => c.id === payload.new.requestId);
          if (commuteReq && commuteReq.requesterId === currentUserIdRef.current) {
            addNotification({
              id: `prop-alert-${payload.new.id}`,
              title: "Ride Offer Received 🚗",
              message: `Your colleague ${payload.new.hostName} offered to pick you up at ${payload.new.proposedDepartureTime} (${payload.new.proposedTimeOffset > 0 ? "+" : ""}${payload.new.proposedTimeOffset} mins offset).`,
              timestamp: "Just now",
              type: "info",
              read: false
            });
            playNotificationSound();
          }
        } else if (payload.eventType === "UPDATE") {
          setRideProposals(prev => {
            const updated = prev.map(r => r.id === payload.new.id ? payload.new : r);
            rideProposalsRef.current = updated;
            lastRideProposals = updated;
            return updated;
          });

          // Proximity/Proposal notification trigger for host once accepted
          if (payload.new.status === "Accepted" && payload.new.hostId === currentUserIdRef.current) {
            addNotification({
              id: `prop-acc-alert-${payload.new.id}`,
              title: "Ride Offer Accepted! 🎉",
              message: "Your colleague accepted your proposal to pick them up. View passengers list on your active ride card.",
              timestamp: "Just now",
              type: "success",
              read: false
            });
            playNotificationSound();
          }
        } else if (payload.eventType === "DELETE") {
          setRideProposals(prev => {
            const updated = prev.filter(r => r.id !== payload.old.id);
            rideProposalsRef.current = updated;
            lastRideProposals = updated;
            return updated;
          });
        }
      })
      .subscribe();

    // --- Fallback polling ---
    const pollDatabase = async () => {
      try {
        const empVal = await supabaseSync.get("employees");
        if (empVal) applyRow("employees", empVal);

        const ridesVal = await supabaseSync.get("rides");
        if (ridesVal) applyRow("rides", ridesVal);

        const reqVal = await supabaseSync.get("requests");
        if (reqVal) applyRow("requests", reqVal);

        const commuteVal = await supabaseSync.get("commute_requests");
        if (commuteVal) applyRow("commute_requests", commuteVal);

        const propVal = await supabaseSync.get("ride_proposals");
        if (propVal) applyRow("ride_proposals", propVal);

        // Messages for active rides
        const activeRides = ridesRef.current;
        const myActiveRideIds = activeRides
          .filter((r: Ride) => r.hostId === currentUserIdRef.current || r.passengers.includes(currentUserIdRef.current))
          .filter((r: Ride) => r.status !== "Completed" && r.status !== "Cancelled")
          .map((r: Ride) => r.id);
        for (const rId of myActiveRideIds) {
          const msgVal = await supabaseSync.get(`messages_${rId}`);
          if (msgVal) applyRow(`messages_${rId}`, msgVal);
        }
        // Auto-expiration checker for un-matched/un-offered commute requests (15 mins past desired departure time)
        const now = new Date();
        setCommuteRequests(prev => {
          let hasChanges = false;
          const updated = prev.map(cr => {
            if (cr.status !== "Pending") return cr;
            if (!cr.rideDate || !cr.desiredTime) return cr;

            try {
              const [timePart, ampm] = cr.desiredTime.trim().split(" ");
              let [hours, minutes] = timePart.split(":").map(Number);
              if (ampm?.toUpperCase() === "PM" && hours < 12) hours += 12;
              if (ampm?.toUpperCase() === "AM" && hours === 12) hours = 0;
              const [year, month, day] = cr.rideDate.split("-").map(Number);
              const reqTime = new Date(year, month - 1, day, hours, minutes, 0);

              // Expiration Buffer: 15 minutes after desired departure time
              const expireThreshold = new Date(reqTime.getTime() + 15 * 60 * 1000);

              if (now > expireThreshold) {
                hasChanges = true;
                if (cr.requesterId === currentUserIdRef.current) {
                  addNotification({
                    id: `n-exp-${cr.id}-${Date.now()}`,
                    title: "Pickup Request Expired ⏰",
                    message: `No driver matched your pickup window to ${cr.destination} for ${cr.desiredTime}. Your request has been moved to activity history.`,
                    timestamp: "Just now",
                    type: "warning",
                    read: false
                  });
                }
                return { ...cr, status: "Expired" as any };
              }
            } catch (e) {}
            return cr;
          });

          if (hasChanges) {
            if (typeof window !== "undefined") {
              localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
            }
            if (SUPABASE_URL && SUPABASE_ANON_KEY) {
              supabaseSync.set("commute_requests", updated);
            }
          }
          return updated;
        });
      } catch (e) {
        console.warn("Poll error:", e);
      }
    };

    // Poll every 2s regardless — ensures data stays in sync even without Realtime
    const interval = setInterval(pollDatabase, 2000);
    // Also run immediately on mount
    pollDatabase();

    return () => {
      supabase.removeChannel(channelRides);
      supabase.removeChannel(channelRequests);
      supabase.removeChannel(channelEmployees);
      supabase.removeChannel(channelMessages);
      supabase.removeChannel(channelAnnouncements);
      supabase.removeChannel(channelCommuteRequests);
      supabase.removeChannel(channelRideProposals);
      clearInterval(interval);
    };
  }, []);





  const prevRequestsRef = useRef<RideRequest[]>([]);
  const prevRidesRef = useRef<Ride[]>([]);

  // 4. Reactive State-Transition Notifications (Triggers cross-device notifications on data updates)
  useEffect(() => {
    if (!isLoaded) return;

    // Detect new requests for the host, or status updates for the passenger
    const validActiveRequests = filterPurgedRequests(requests);
    validActiveRequests.forEach(req => {
      // A. Passenger gets notification if their request was accepted/declined
      if (req.requesterId === currentUserId) {
        if (req.status === "Accepted") {
          const notifId = `n-req-acc-${req.id}`;
          const hasNotif = notifications.some(n => n.id === notifId) || clearedNotifIds.has(notifId);
          if (!hasNotif) {
            const ride = rides.find(r => r.id === req.rideId);
            addNotification({
              id: notifId,
              title: "Ride Request Approved! 🎉",
              message: `${ride ? ride.hostName : "The host"} accepted your ride request. Ready to commute!`,
              timestamp: "Just now",
              type: "success",
              read: false
            });
          }
        } else if (req.status === "Rejected") {
          const notifId = `n-req-rej-${req.id}`;
          const hasNotif = notifications.some(n => n.id === notifId) || clearedNotifIds.has(notifId);
          if (!hasNotif) {
            const ride = rides.find(r => r.id === req.rideId);
            addNotification({
              id: notifId,
              title: "Ride Request Declined ❌",
              message: `${ride ? ride.hostName : "The host"} declined your join request.`,
              timestamp: "Just now",
              type: "warning",
              read: false
            });
          }
        }
      }

      // B. Host gets notification about pending requests from other users
      if (req.status === "Pending" && req.requesterId !== currentUserId) {
        const ride = rides.find(r => r.id === req.rideId);
        if (ride && ride.hostId === currentUserId) {
          const notifId = `n-new-req-${req.id}`;
          const hasNotif = notifications.some(n => n.id === notifId) || clearedNotifIds.has(notifId);
          if (!hasNotif) {
            addNotification({
              id: notifId,
              title: `Ride Join Request from ${req.requesterName} ✉️`,
              message: `${req.requesterName} wants to join your ride to ${ride.destination}.`,
              timestamp: "Just now",
              type: "request",
              read: false
            });
          }
        }
      }
    });

    // Detect ride status changes (Started / Completed)
    rides.forEach(ride => {
      const prevRide = prevRidesRef.current.find(r => r.id === ride.id);
      if (prevRide && prevRide.status !== ride.status) {
        const isPassenger = ride.passengers.includes(currentUserId);
        const isHost = ride.hostId === currentUserId;
        
        // Notify passenger when host acts
        if (isPassenger && !isHost) {
          if (ride.status === "Started") {
            const notifId = `n-ride-start-${ride.id}-${ride.status}`;
            const hasNotif = notifications.some(n => n.id === notifId) || clearedNotifIds.has(notifId);
            if (!hasNotif) {
              addNotification({
                id: notifId,
                title: "Carpool Started! 🚗",
                message: `${ride.hostName} has started the commute to ${ride.destination}. Meet at your boarding point!`,
                timestamp: "Just now",
                type: "success",
                read: false
              });
            }
          } else if (ride.status === "Completed") {
            const notifId = `n-ride-comp-${ride.id}-${ride.status}`;
            const hasNotif = notifications.some(n => n.id === notifId) || clearedNotifIds.has(notifId);
            if (!hasNotif) {
              addNotification({
                id: notifId,
                title: "Carpool Completed! 🌱",
                message: `You arrived at ${ride.destination}. ESG credits and CO₂ savings have been updated!`,
                timestamp: "Just now",
                type: "success",
                read: false
              });
            }
          }
        }
      }
    });

    // Update comparison cache refs
    prevRequestsRef.current = requests;
    prevRidesRef.current = rides;
  }, [requests, rides, isLoaded, currentUserId, notifications, clearedNotifIds]);

  const currentUser = employees.find(e => e.id === currentUserId) || employees[0];

  // Switch identity
  const switchUser = (employeeId: string) => {
    const target = employees.find(e => e.id === employeeId);
    if (!target) return;
    
    setCurrentUserId(employeeId);
    
    addNotification({
      id: `n-sw-${Date.now()}`,
      title: `Switched User to ${target.name}`,
      message: `You are now simulating ${target.name} (${target.designation}).`,
      timestamp: "Just now",
      type: "info",
      read: false
    });
  };

  const setRole = (newRole: "Employee" | "Admin") => {
    setRoleState(newRole);
    addNotification({
      id: `n-role-${Date.now()}`,
      title: `Switched view to ${newRole}`,
      message: `You are now interacting as an ${newRole}.`,
      timestamp: "Just now",
      type: "info",
      read: false
    });
  };

  // Compile Leaderboard dynamically
  useEffect(() => {
    const sorted = [...employees].sort((a, b) => b.credits - a.credits);
    const updatedLeaderboard = sorted.map((emp, index) => ({
      ...emp,
      rank: index + 1
    }));
    setLeaderboard(updatedLeaderboard);
  }, [employees]);

  // Synchronize employees state to Supabase automatically
  useEffect(() => {
    if (!isLoaded) return;
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("employees", employees);
    }
  }, [employees, isLoaded]);

  // Background Expiration Guard & Reminders check
  useEffect(() => {
    if (!isLoaded) return;

    const interval = setInterval(() => {
      const now = new Date();

      setRides(prevRides => {
        let changed = false;
        
        const updated = prevRides.map(ride => {
          if (ride.status !== "Published") return ride;

          const departureDate = parseRideDateTime(ride.rideDate, ride.departureTime);
          if (!departureDate) return ride;

          const diffMs = departureDate.getTime() - now.getTime();
          const diffMins = diffMs / (1000 * 60);

          // 1. Proactive Reminder (15 minutes before)
          const reminderKey = `rem_sent_${ride.id}`;
          if (diffMins > 0 && diffMins <= 15) {
            if (typeof window !== "undefined" && !sessionStorage.getItem(reminderKey)) {
              sessionStorage.setItem(reminderKey, "true");
              
              // Trigger notification to host
              addNotification({
                id: `rem-n-${Date.now()}`,
                title: "Commute Starting Soon! ⏱️",
                message: `Your ride to ${ride.destination} is scheduled to start in ${Math.round(diffMins)} minutes. Open EcoRide to start your trip.`,
                timestamp: "Just now",
                type: "info",
                read: false
              });

              try {
                triggerPushNotification(
                  ride.hostId,
                  "Commute Starting Soon! ⏱️",
                  `Your ride to ${ride.destination} is scheduled to start in ${Math.round(diffMins)} minutes. Open EcoRide to start.`
                );
              } catch (e) {}
            }
          }

          // 2. Expiration Guard (30 minutes after scheduled departure)
          if (diffMins <= -30) {
            changed = true;
            
            // Notify host
            addNotification({
              id: `exp-h-${Date.now()}`,
              title: "Commute Expired 🚫",
              message: `Your ride to ${ride.destination} has been cancelled due to inactivity (30 mins past departure time). 5 ESG credits deducted.`,
              timestamp: "Just now",
              type: "warning",
              read: false
            });

            // Penalize driver credits
            setEmployees(prevEmps => {
              const updatedEmps = prevEmps.map(emp => {
                if (emp.id === ride.hostId) {
                  return {
                    ...emp,
                    credits: Math.max(0, emp.credits - 5)
                  };
                }
                return emp;
              });
              if (typeof window !== "undefined") {
                localStorage.setItem("ecoride_employees", JSON.stringify(updatedEmps));
              }
              if (SUPABASE_URL && SUPABASE_ANON_KEY) {
                supabaseSync.set("employees", updatedEmps);
              }
              return updatedEmps;
            });

            // Notify accepted passengers
            const acceptedRequests = requests.filter(req => req.rideId === ride.id && req.status === "Accepted");
            acceptedRequests.forEach(req => {
              addNotification({
                id: `exp-p-${Date.now()}`,
                title: "Ride Cancelled by System 🚫",
                message: `The ride hosted by ${ride.hostName} to ${ride.destination} was cancelled due to no-show.`,
                timestamp: "Just now",
                type: "warning",
                read: false
              });

              try {
                triggerPushNotification(
                  req.requesterId,
                  "Ride Cancelled by System 🚫",
                  `The ride hosted by ${ride.hostName} to ${ride.destination} was cancelled due to no-show.`
                );
              } catch (e) {}
            });

            return {
              ...ride,
              status: "Cancelled" as const
            };
          }

          return ride;
        });

        if (changed) {
          if (typeof window !== "undefined") {
            localStorage.setItem("ecoride_rides", JSON.stringify(updated));
          }
          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            supabaseSync.set("rides", updated);
          }
        }

        return updated;
      });
    }, 30000); // Check every 30 seconds

    return () => clearInterval(interval);
  }, [requests, isLoaded]);

  const updateNotificationPrefs = (prefs: { rides: boolean; chat: boolean; leaderboard: boolean }) => {
    setEmployees(prev => prev.map(emp => {
      if (emp.id === currentUserId) {
        return { ...emp, notificationPrefs: prefs };
      }
      return emp;
    }));
  };

  const addNotification = (notif: Notification) => {
    if (clearedNotifIds.has(notif.id)) return;
    setNotifications(prev => {
      if (prev.some(n => n.id === notif.id)) return prev;
      return [notif, ...prev];
    });
    playNotificationSound();
  };

  const checkRideOverlap = (
    newDate: string | undefined,
    newTime: string,
    userId?: string,
    excludeRideId?: string
  ): { hasOverlap: boolean; overlappingRide?: Ride; isPendingRequest?: boolean } => {
    const targetUserId = userId || currentUserIdRef.current;
    const newDateTime = parseRideDateTime(newDate, newTime);
    if (!newDateTime) return { hasOverlap: false };

    // 1. Check hosted/confirmed rides
    for (const ride of ridesRef.current) {
      if (excludeRideId && ride.id === excludeRideId) continue;
      
      const statusLower = ride.status?.toLowerCase();
      if (statusLower === "completed" || statusLower === "cancelled") continue;

      const isUserInvolved = ride.hostId === targetUserId || (ride.passengers && ride.passengers.includes(targetUserId));
      if (!isUserInvolved) continue;

      const existingDateTime = parseRideDateTime(ride.rideDate, ride.departureTime);
      if (!existingDateTime) continue;

      const diffMs = Math.abs(newDateTime.getTime() - existingDateTime.getTime());
      const twoHoursMs = 2 * 60 * 60 * 1000;

      if (diffMs < twoHoursMs) {
        return { hasOverlap: true, overlappingRide: ride, isPendingRequest: false };
      }
    }

    // 2. Check pending or accepted requests to join
    for (const req of requestsRef.current) {
      if (excludeRideId && req.rideId === excludeRideId) continue;
      
      const reqStatusLower = req.status?.toLowerCase();
      if (req.requesterId === targetUserId && (reqStatusLower === "pending" || reqStatusLower === "accepted")) {
        const ride = ridesRef.current.find(r => r.id === req.rideId);
        if (ride) {
          const rideStatusLower = ride.status?.toLowerCase();
          if (rideStatusLower !== "completed" && rideStatusLower !== "cancelled") {
            const existingDateTime = parseRideDateTime(ride.rideDate, ride.departureTime);
            if (existingDateTime) {
              const diffMs = Math.abs(newDateTime.getTime() - existingDateTime.getTime());
              const twoHoursMs = 2 * 60 * 60 * 1000;
              if (diffMs < twoHoursMs) {
                return { hasOverlap: true, overlappingRide: ride, isPendingRequest: reqStatusLower === "pending" };
              }
            }
          }
        }
      }
    }

    return { hasOverlap: false };
  };

  // Cancel / Withdraw a pending join request sent by passenger
  const cancelJoinRequest = (requestId: string) => {
    setRequests(prev => {
      const updated = prev.filter(r => r.id !== requestId);
      requestsRef.current = updated;
      lastRequests = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_requests", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("requests", updated);
      }
      return updated;
    });

    addNotification({
      id: `n-cancel-req-${Date.now()}`,
      title: "Request Withdrawn ✖️",
      message: "Your pending join request has been cancelled.",
      timestamp: "Just now",
      type: "info",
      read: false
    });
  };

  // Withdraw / cancel a commute request posted by passenger or auto-reactivated after driver cancel
  const withdrawCommuteRequest = (commuteRequestId: string) => {
    setCommuteRequests(prev => {
      const updated = prev.map(cr => {
        if (cr.id === commuteRequestId) {
          return { ...cr, status: "Cancelled" as const, urgent: false };
        }
        return cr;
      });
      commuteRequestsRef.current = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("commute_requests", updated);
      }
      return updated;
    });

    addNotification({
      id: `n-withdraw-cr-${Date.now()}`,
      title: "Pickup Request Withdrawn ✖️",
      message: "Your urgent pickup request has been withdrawn and removed from colleague driver feeds.",
      timestamp: "Just now",
      type: "info",
      read: false
    });
  };

  // Create Ride — write OUTSIDE setState callback to avoid race condition
  const createRide = async (rideData: Omit<Ride, "id" | "hostId" | "hostName" | "hostAvatar" | "hostDept" | "hostRating" | "status" | "passengers" | "boardedPassengers"> & { womenOnly?: boolean }) => {
    const overlapResult = checkRideOverlap(rideData.rideDate, rideData.departureTime);
    if (overlapResult.hasOverlap) {
      const isPending = overlapResult.isPendingRequest;
      addNotification({
        id: `n-overlap-${Date.now()}`,
        title: "Scheduling Overlap ⚠️",
        message: isPending
          ? `You have a pending join request for a ride to ${overlapResult.overlappingRide?.destination} at ${overlapResult.overlappingRide?.departureTime} (${overlapResult.overlappingRide?.rideDate}). Please cancel your pending request in "My Rides" if you wish to offer a ride instead.`
          : `You cannot host this ride because it overlaps with your scheduled ride to ${overlapResult.overlappingRide?.destination} at ${overlapResult.overlappingRide?.departureTime} (${overlapResult.overlappingRide?.rideDate}).`,
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      return;
    }

    const newRide: Ride = {
      ...rideData,
      id: `ride-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      hostId: currentUser.id,
      hostName: currentUser.name,
      hostAvatar: currentUser.avatar,
      hostDept: currentUser.department,
      hostRating: 4.8,
      status: "Published",
      passengers: [],
      actualDrivenKm: 0.0,
      city: rideData.city || activeCity
    };

    // Use safe merging helper to ensure new ride is persisted and never lost to race condition or poll
    setRides(prev => {
      const updated = mergeRidesSafely(prev, [newRide]);
      ridesRef.current = updated;
      lastRides = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      return updated;
    });

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        const bc = new BroadcastChannel("ecoride_rides_channel");
        bc.postMessage({ type: "NEW_RIDE", ride: newRide });
        bc.close();
      } catch (e) {}
    }

    if (SUPABASE_URL && SUPABASE_ANON_KEY && supabase) {
      try {
        await supabase.from("ecoride_rides").upsert([newRide]);
      } catch (e) {
        console.warn("Direct ecoride_rides upsert warning:", e);
      }
      try {
        const dbRides = (await supabaseSync.get("rides")) || [];
        const updatedRides = mergeRidesSafely(dbRides, [newRide]);
        await supabaseSync.set("rides", updatedRides);
      } catch (e) {
        console.warn("Supabase rides sync error:", e);
      }
    }
    
    logSecurityEvent("RIDE_CREATE", "INFO", `Created ride ID: ${newRide.id} from ${newRide.pickup} to ${newRide.destination} (Seats: ${newRide.seatsTotal})`);

    // No upfront credits awarded for hosting alone. Credits earned on complete based on co-passengers.
    addNotification({
      id: `n-create-${Date.now()}`,
      title: "Ride Hosted Successfully 🚗",
      message: `Your ride from ${newRide.pickup} is published. Share it with colleagues to start offset tracking!`,
      timestamp: "Just now",
      type: "success",
      read: false
    });
  };

  // Helper to trigger push notification
  const triggerPushNotification = async (targetUserId: string, title: string, body: string, url = "/") => {
    try {
      const recipient = employees.find(e => e.id === targetUserId);
      const prefs = recipient?.notificationPrefs || { rides: true, chat: true, leaderboard: true };

      const isChat = title.includes("💬") || title.toLowerCase().includes("message");
      const isLeaderboard = title.toLowerCase().includes("leaderboard") || title.toLowerCase().includes("rank");
      const isRide = !isChat && !isLeaderboard;

      if (isChat && !prefs.chat) return;
      if (isRide && !prefs.rides) return;
      if (isLeaderboard && !prefs.leaderboard) return;

      await fetch("/api/push/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: targetUserId, title, body, url }),
      });
    } catch (e) {
      console.warn("Failed to send push notification:", e);
    }
  };

  // Request to Join a Ride — write OUTSIDE setState callback
  const requestJoinRide = async (
    rideId: string, 
    pickup: string, 
    pickupLat?: number, 
    pickupLng?: number,
    dropPoint?: string,
    dropLat?: number,
    dropLng?: number,
    deviationKm?: number
  ) => {
    const targetRide = rides.find(r => r.id === rideId);
    if (!targetRide) return;

    if (targetRide.womenOnly && currentUser.gender?.toLowerCase() !== "female") {
      addNotification({
        id: `n-gender-restrict-${Date.now()}`,
        title: "Joining Blocked ⚠️",
        message: "This ride is designated as Female-Only by the host.",
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      return;
    }

    const overlapResult = checkRideOverlap(targetRide.rideDate, targetRide.departureTime);
    if (overlapResult.hasOverlap) {
      const isPending = overlapResult.isPendingRequest;
      addNotification({
        id: `n-overlap-${Date.now()}`,
        title: "Scheduling Overlap ⚠️",
        message: isPending
          ? `You have a pending join request for a ride to ${overlapResult.overlappingRide?.destination} at ${overlapResult.overlappingRide?.departureTime} (${overlapResult.overlappingRide?.rideDate}). Please cancel your pending request in "My Rides" if you wish to join a different ride instead.`
          : `You cannot join this ride because it overlaps with your scheduled ride to ${overlapResult.overlappingRide?.destination} at ${overlapResult.overlappingRide?.departureTime} (${overlapResult.overlappingRide?.rideDate}).`,
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      return;
    }

    const newRequest: RideRequest = {
      id: `req-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      rideId,
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requesterAvatar: currentUser.avatar,
      requesterDept: currentUser.department,
      requesterRating: 4.9,
      pickup,
      pickupLat,
      pickupLng,
      dropPoint: dropPoint || targetRide.destination,
      dropLat,
      dropLng,
      status: "Pending",
      timestamp: "Just now",
      deviationKm
    };

    setRequests(prev => {
      const updated = mergeRequestsSafely(prev, [newRequest]);
      requestsRef.current = updated;
      lastRequests = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_requests", JSON.stringify(updated));
      }
      return updated;
    });

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        const bc = new BroadcastChannel("ecoride_requests_channel");
        bc.postMessage({ type: "NEW_REQUEST", request: newRequest });
        bc.close();
      } catch (e) {}
    }

    if (SUPABASE_URL && SUPABASE_ANON_KEY && supabase) {
      try {
        await supabase.from("ecoride_requests").upsert([newRequest]);
      } catch (e) {
        console.warn("Direct ecoride_requests upsert warning:", e);
      }
      try {
        const dbReqs = (await supabaseSync.get("requests")) || [];
        const updatedReqs = mergeRequestsSafely(dbReqs, [newRequest]);
        await supabaseSync.set("requests", updatedReqs);
      } catch (e) {
        console.warn("Supabase requests sync error:", e);
      }
    }

    // Trigger push notification to host (Privacy Masked)
    triggerPushNotification(
      targetRide.hostId,
      `New Ride Join Request ✉️`,
      `A colleague wants to join your ride to ${targetRide.destination}.`
    );

    logSecurityEvent("RIDE_JOIN_REQUEST", "INFO", `Requested to join ride ID: ${rideId} at pickup: ${pickup}`);
  };

  // Respond to join request (Accept / Reject)
  const handleRequestResponse = (requestId: string, accept: boolean) => {
    const reqToRespond = requests.find(r => r.id === requestId);
    if (!reqToRespond) return;

    const targetRide = rides.find(r => r.id === reqToRespond.rideId);
    if (!targetRide) return;

    if (accept) {
      const overlapResult = checkRideOverlap(targetRide.rideDate, targetRide.departureTime, reqToRespond.requesterId, targetRide.id);
      if (overlapResult.hasOverlap) {
        addNotification({
          id: `n-overlap-requester-${Date.now()}`,
          title: "Overlap Detected ⚠️",
          message: `Cannot approve request. ${reqToRespond.requesterName} already has an overlapping scheduled ride.`,
          timestamp: "Just now",
          type: "warning",
          read: false
        });
        return;
      }
    }

    if (accept && targetRide.seatsAvailable <= 0) {
      addNotification({
        id: `n-fail-${Date.now()}`,
        title: "Acceptance Failed",
        message: "This ride has no available seats remaining.",
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      return;
    }

    // 1. Update requests status & generate boarding PIN on acceptance
    const boardingPin = accept ? getDeterministicBoardingPin(reqToRespond.rideId, reqToRespond.requesterId) : undefined;
    let updatedRequests = requests.map(req => {
      if (req.id === requestId) {
        return { 
          ...req, 
          status: accept ? ("Accepted" as const) : ("Rejected" as const),
          boardingPin
        };
      }
      return req;
    });

    let updatedRides = [...rides];

    if (accept) {
      // 1. Update passenger's CommuteRequest to Matched
      setCommuteRequests(prev => {
        const psgrId = reqToRespond.requesterId;
        const updated = prev.map(cr => {
          if (cr.requesterId === psgrId && (cr.status === "Pending" || cr.status === "Matched")) {
            return { ...cr, status: "Matched" as const, urgent: false, cancelledByDriver: false };
          }
          return cr;
        });
        commuteRequestsRef.current = updated;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("commute_requests", updated);
        }
        return updated;
      });

      // 2. Deduct available seats in target ride
      updatedRides = rides.map(ride => {
        if (ride.id !== reqToRespond.rideId) return ride;
        return {
          ...ride,
          seatsAvailable: ride.seatsAvailable - 1,
          passengers: [...ride.passengers, reqToRespond.requesterId]
        };
      });

      const newSeats = targetRide.seatsAvailable - 1;

      // System welcome message in chat (pushed directly to ride-specific channel database log)
      sendMessage(targetRide.id, `Carpool formed! ${targetRide.hostName} is riding with ${reqToRespond.requesterName}. Chat channel active!`);

      // Capacity Check: If full, decline other pending requesters
      if (newSeats === 0) {
        const otherRequestsForThisRide = requests.filter(r => r.rideId === targetRide.id && r.id !== requestId && r.status === "Pending");
        
        otherRequestsForThisRide.forEach((otherReq, idx) => {
          addNotification({
            id: `n-full-${Date.now()}-${otherReq.requesterId}-${idx}-${Math.random()}`,
            title: "Ride No Longer Available 🚗",
            message: `${targetRide.hostName}'s ride to ${targetRide.destination} is now full.`,
            timestamp: "Just now",
            type: "warning",
            read: false
          });
        });

        updatedRequests = updatedRequests.map(r => {
          if (r.rideId === targetRide.id && r.id !== requestId && r.status === "Pending") {
            return { ...r, status: "Rejected" as const };
          }
          return r;
        });
      }

      // Update employee metrics
      setEmployees(prev => prev.map(emp => {
        if (emp.id === targetRide.hostId) {
          return {
            ...emp,
            credits: emp.credits + 20,
            esgScore: Math.min(100, emp.esgScore + 3)
          };
        }
        if (emp.id === reqToRespond.requesterId) {
          return {
            ...emp,
            credits: emp.credits + 10,
            esgScore: Math.min(100, emp.esgScore + 1)
          };
        }
        return emp;
      }));
    }

    setRequests(updatedRequests);
    requestsRef.current = updatedRequests;
    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_requests", JSON.stringify(updatedRequests));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("requests", updatedRequests);
    }

    setRides(updatedRides);
    ridesRef.current = updatedRides;
    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_rides", JSON.stringify(updatedRides));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("rides", updatedRides);
    }

    // Trigger push notification to passenger (Privacy Masked) & handle decline auto-reactivation
    if (accept) {
      triggerPushNotification(
        reqToRespond.requesterId,
        "Ride Request Approved! 🎉",
        `Your ride request to ${targetRide.destination} was accepted. Ready to commute!`
      );
    } else {
      setCommuteRequests(prev => {
        let updated = [...prev];
        const psgrId = reqToRespond.requesterId;
        const psgrUser = employees.find(e => e.id === psgrId);
        const existingIndex = updated.findIndex(cr => cr.requesterId === psgrId && (cr.status === "Matched" || cr.status === "Pending"));

        if (existingIndex >= 0) {
          updated[existingIndex] = {
            ...updated[existingIndex],
            status: "Pending",
            urgent: true,
            cancelledByDriver: true
          };
        } else {
          const newUrgentReq: CommuteRequest = {
            id: `cr-auto-${Date.now()}-${psgrId}`,
            requesterId: psgrId,
            requesterName: psgrUser?.name || reqToRespond.requesterName || "Colleague Passenger",
            requesterAvatar: psgrUser?.avatar || reqToRespond.requesterAvatar || "👤",
            requesterDept: psgrUser?.department || reqToRespond.requesterDept || "Operations",
            pickup: reqToRespond.pickup || targetRide.pickup,
            destination: reqToRespond.dropPoint || targetRide.destination,
            rideDate: targetRide.rideDate || new Date().toISOString().split("T")[0],
            desiredTime: targetRide.departureTime || "09:00 AM",
            seatsNeeded: 1,
            status: "Pending",
            city: targetRide.city || activeCity,
            timestamp: new Date().toISOString(),
            urgent: true,
            cancelledByDriver: true
          };
          updated = [newUrgentReq, ...updated];
        }

        commuteRequestsRef.current = updated;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("commute_requests", updated);
        }
        return updated;
      });

      addNotification({
        id: `n-req-dec-${Date.now()}`,
        title: "Ride Request Declined ℹ️",
        message: `Your request to join ${targetRide.hostName}'s ride to ${targetRide.destination} was declined. Your pickup request has been auto-reactivated with Urgent priority.`,
        timestamp: "Just now",
        type: "info",
        read: false
      });
      triggerPushNotification(
        reqToRespond.requesterId,
        "Ride Request Declined ❌",
        `Your ride request to ${targetRide.destination} was declined.`
      );
    }

    logSecurityEvent("RIDE_REQUEST_RESOLVED", "INFO", `Resolved join request ID: ${requestId} to: ${accept ? "Accepted" : "Rejected"} (Ride ID: ${reqToRespond.rideId})`);
  };

  // Send Message (Real-time and User-driven chat updates)
  const sendMessage = async (rideId: string, content: string, isLocation: boolean = false) => {
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      rideId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar,
      content,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isLocation
    };

    // Instantly append and persist locally using safe deduplicating merge
    setMessages(prev => {
      const updated = mergeMessagesSafely(prev, [newMsg]);
      messagesRef.current = updated;
      return updated;
    });

    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        const bc = new BroadcastChannel("ecoride_chat_channel");
        bc.postMessage({ type: "CHAT_MSG", message: newMsg });
        bc.close();
      } catch (e) {}
    }

    // Trigger push notifications to other participants
    const targetRideForMsg = rides.find(r => r.id === rideId);
    if (targetRideForMsg) {
      const recipients = [targetRideForMsg.hostId, ...targetRideForMsg.passengers].filter(id => id !== currentUser.id);
      recipients.forEach(targetId => {
        triggerPushNotification(
          targetId,
          `New message from ${currentUser.name} 💬`,
          content.length > 60 ? content.substring(0, 57) + "..." : content,
          `/?rideId=${rideId}`
        );
      });
    }

    // Persist to Cloud Sync non-destructively & perform direct single-row upsert
    if (SUPABASE_URL && SUPABASE_ANON_KEY && supabase) {
      try {
        await supabase.from("ecoride_messages").upsert([newMsg]);
      } catch (e) {
        console.warn("Direct ecoride_messages upsert warning:", e);
      }
      try {
        const key = `messages_${rideId}`;
        const dbMsgs = (await supabaseSync.get(key)) || [];
        const updatedMsgs = mergeMessagesSafely(dbMsgs, [newMsg]);
        await supabaseSync.set(key, updatedMsgs);
      } catch (e) {
        console.warn("Supabase message sync error:", e);
      }
    }
  };

  // Start Ride
  const startRide = (rideId: string) => {
    setRides(prev => {
      const updated = prev.map(ride => {
        if (ride.id !== rideId) return ride;
        
        // Notify all passengers
        ride.passengers.forEach(pId => {
          addNotification({
            id: `n-st-${Date.now()}-${pId}`,
            title: "Ride Commute Started! 🚗💨",
            message: `${ride.hostName}'s vehicle is now en route to ${ride.destination}.`,
            timestamp: "Just now",
            type: "info",
            read: false
          });
        });

        return {
          ...ride,
          status: "Started" as const
        };
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
      }

      // Trigger push notifications to all passengers
      const activeRide = prev.find(r => r.id === rideId);
      if (activeRide) {
        activeRide.passengers.forEach(pId => {
          triggerPushNotification(
            pId,
            "Ride Commute Started! 🚗💨",
            `${activeRide.hostName}'s vehicle is now en route to ${activeRide.destination}.`
          );
        });
      }

      return updated;
    });
  };

  // Complete Ride
  const completeRide = (rideId: string, ratings: { safety: number; comfort: number; punctuality: number }) => {
    setRides(prev => {
      const updated = prev.map(ride => {
        if (ride.id !== rideId) return ride;

        const totalPassengers = (ride.passengers || []).filter(pId => pId !== ride.hostId).length;
        
        // Use actual live GPS driven distance if available, default to 0.0 if not driven
        const drivenKm = typeof ride.actualDrivenKm === "number"
          ? ride.actualDrivenKm
          : 0.0;

        const vType = ride.vehicleType || "Electric";
        const vehicleEmissionFactor = vType === "Electric" ? 0.02 : vType === "Hybrid" ? 0.07 : 0.14;
        
        // Calculate actual CO2 Saved based on actual driven km
        const co2Offset = totalPassengers > 0
          ? Math.max(0.5, Number(((drivenKm * 0.171 * totalPassengers) - (drivenKm * vehicleEmissionFactor)).toFixed(1)))
          : 0.0;

        // Calculate actual ESG Credits based on actual driven km
        const vehicleBonus = vType === "Electric" ? 20 : vType === "Hybrid" ? 10 : 0;
        const earnedCredits = totalPassengers > 0
          ? Math.max(25, Math.round(drivenKm * 2.5) + (totalPassengers * 15) + vehicleBonus)
          : 0;

        // Award credits to the driver & passengers in the employees array
        setEmployees(prevEmps => {
          const updatedEmps = prevEmps.map(emp => {
            const isDriver = emp.id === ride.hostId;
            const isPassenger = (ride.passengers || []).includes(emp.id);

            if (isDriver) {
              const newCarbon = Number((emp.carbonSaved + co2Offset).toFixed(1));
              if (earnedCredits > 0) {
                appendVaultCreditForUser(emp.id, { rideId: ride.id, amount: earnedCredits, reason: "Carpool Host Commute Credits" });
              }
              const vaultTotal = getVaultCreditsForUser(emp.id);
              const newCredits = Math.max(emp.credits + earnedCredits, vaultTotal);
              
              // Badge achievements
              const updatedBadges = [...(emp.badgeIds || [])];
              if (totalPassengers > 0 && newCarbon >= 100 && !updatedBadges.includes("3")) {
                updatedBadges.push("3"); // Carbon Warrior
              }

              return {
                ...emp,
                carbonSaved: newCarbon,
                credits: newCredits,
                badgeIds: updatedBadges,
                esgScore: totalPassengers > 0 ? Math.min(100, emp.esgScore + 5) : emp.esgScore
              };
            } else if (isPassenger) {
              const newCarbon = Number((emp.carbonSaved + co2Offset).toFixed(1));
              const psgrEarned = Math.round(earnedCredits * 0.5);
              if (psgrEarned > 0) {
                appendVaultCreditForUser(emp.id, { rideId: ride.id, amount: psgrEarned, reason: "Carpool Passenger Commute Credits" });
              }
              const vaultTotal = getVaultCreditsForUser(emp.id);
              const newCredits = Math.max(emp.credits + psgrEarned, vaultTotal);

              return {
                ...emp,
                carbonSaved: newCarbon,
                credits: newCredits,
                esgScore: totalPassengers > 0 ? Math.min(100, emp.esgScore + 3) : emp.esgScore
              };
            }
            return emp;
          });

          employeesRef.current = updatedEmps;
          lastEmployees = updatedEmps;
          if (typeof window !== "undefined") {
            localStorage.setItem("ecoride_employees", JSON.stringify(updatedEmps));
          }
          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            supabaseSync.set("employees", updatedEmps);
          }
          return updatedEmps;
        });

        addNotification({
          id: `n-comp-${Date.now()}`,
          title: totalPassengers > 0 ? "Ride Shared Successfully! 🎉" : "Ride Completed (Single Commute) 🚗",
          message: totalPassengers > 0
            ? `Ride to ${ride.destination} completed. Shared commute savings logged to ESG registries.`
            : `Ride to ${ride.destination} completed. No carbon offsets registered (commute was single-occupancy).`,
          timestamp: "Just now",
          type: "success",
          read: false
        });

        // Update passenger commute requests to Completed status
        setCommuteRequests(prev => {
          const psgrIds = ride.passengers || [];
          const updated = prev.map(cr => {
            if (psgrIds.includes(cr.requesterId) && (cr.status === "Matched" || cr.status === "Pending")) {
              return { ...cr, status: "Completed" as const, urgent: false, cancelledByDriver: false };
            }
            return cr;
          });
          commuteRequestsRef.current = updated;
          if (typeof window !== "undefined") {
            localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
          }
          if (SUPABASE_URL && SUPABASE_ANON_KEY) {
            supabaseSync.set("commute_requests", updated);
          }
          return updated;
        });

        // Wipe chat room on completion
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.delete(`messages_${rideId}`);
        }
        setMessages(prev => prev.filter(m => m.rideId !== rideId));

        // Save pending celebration payload for driver & all passengers and trigger celebration modal
        if (typeof window !== "undefined") {
          const participants = Array.from(new Set([ride.hostId, ...(ride.passengers || [])]));
          participants.forEach(pId => {
            const celData = {
              rideId,
              co2Saved: co2Offset,
              creditsEarned: pId === ride.hostId ? earnedCredits : Math.round(earnedCredits * 0.5),
              drivenKm,
              passengerCount: totalPassengers,
              destination: ride.destination,
              role: pId === ride.hostId ? "Host Colleague" : "Passenger"
            };
            localStorage.setItem(`ecoride_pending_celebration_${pId}`, JSON.stringify(celData));
          });

          window.dispatchEvent(new CustomEvent("open-ride-celebration", {
            detail: {
              rideId,
              co2Saved: co2Offset,
              creditsEarned: currentUser.id === ride.hostId ? earnedCredits : Math.round(earnedCredits * 0.5),
              drivenKm,
              passengerCount: totalPassengers,
              destination: ride.destination,
              role: currentUser.id === ride.hostId ? "Host Colleague" : "Passenger"
            }
          }));
        }

        return {
          ...ride,
          status: "Completed" as const,
          actualDrivenKm: drivenKm,
          co2Saved: co2Offset,
          esgCredits: earnedCredits
        };
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
        try {
          const completedRideObj = updated.find(r => r.id === rideId);
          if (completedRideObj && supabase) {
            supabase
              .from("ecoride_rides")
              .upsert({
                id: rideId,
                status: "Completed",
                actualDrivenKm: completedRideObj.actualDrivenKm,
                co2Saved: completedRideObj.co2Saved,
                esgCredits: completedRideObj.esgCredits,
                updated_at: new Date().toISOString()
              }, { onConflict: "id" })
              .then(() => {});
          }
        } catch (dbErr) {}
      }
      ridesRef.current = updated;
      lastRides = updated;
      return updated;
    });
  };

  // Cancel Ride (Handles host driver cancellation vs passenger seat cancellation)
  const cancelRide = (rideId: string, cancellingUserId?: string) => {
    const targetRide = rides.find(r => r.id === rideId);
    if (!targetRide) return;

    const actorId = cancellingUserId || currentUser.id;
    const isHostCancelling = targetRide.hostId === actorId;

    if (!isHostCancelling) {
      // --- PASSENGER CANCELS THEIR OWN SEAT ON AN ACCEPTED RIDE ---
      const passengerUser = employees.find(e => e.id === actorId);

      // 1. Remove passenger from ride and keep host driver's ride active
      setRides(prev => {
        const updated = prev.map(r => {
          if (r.id !== rideId) return r;
          const remainingPassengers = (r.passengers || []).filter(pId => pId !== actorId);

          return {
            ...r,
            passengers: remainingPassengers,
            seatsAvailable: Math.min(r.seatsTotal, r.seatsAvailable + 1),
            status: r.status // Driver's ride remains active in My Rides!
          };
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_rides", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("rides", updated);
        }
        return updated;
      });

      // 2. Mark passenger's CommuteRequest as CANCELLED PERMANENTLY (NOT Pending!)
      setCommuteRequests(prev => {
        const proposalReqIds = rideProposals.filter(p => p.rideId === rideId && p.status === "Accepted").map(p => p.requestId);
        const updated = prev.map(cr => {
          if (cr.requesterId === actorId && (cr.status === "Matched" || proposalReqIds.includes(cr.id))) {
            return {
              ...cr,
              status: "Cancelled",
              urgent: false,
              cancelledByDriver: false
            };
          }
          return cr;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("commute_requests", updated);
        }
        return updated;
      });

      // 3. Mark RideRequest for passenger as Cancelled
      setRequests(prev => {
        const updated = prev.map(req => {
          if (req.rideId === rideId && req.requesterId === actorId) {
            return { ...req, status: "Rejected" as const };
          }
          return req;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("requests", updated);
        }
        return updated;
      });

      // 4. Mark RideProposal for passenger as Cancelled
      setRideProposals(prev => {
        const updated = prev.map(p => {
          if (p.rideId === rideId && commuteRequests.find(c => c.id === p.requestId)?.requesterId === actorId) {
            return { ...p, status: "Cancelled" };
          }
          return p;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_ride_proposals", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("ride_proposals", updated);
        }
        return updated;
      });

      // 5. Send notifications to host driver informing them of seat cancellation while keeping ride active
      addNotification({
        id: `n-psgr-can-host-${Date.now()}`,
        title: "Passenger Cancelled Seat ℹ️",
        message: `Passenger ${passengerUser?.name || "Colleague"} cancelled their seat for your ride to ${targetRide.destination}. 1 seat has been freed up and your ride remains active.`,
        timestamp: "Just now",
        type: "info",
        read: false
      });

      triggerPushNotification(
        targetRide.hostId,
        "Passenger Cancelled Seat ℹ️",
        `Passenger ${passengerUser?.name || "Colleague"} cancelled their seat for your ride to ${targetRide.destination}. Your ride remains active.`
      );

      addNotification({
        id: `n-psgr-can-self-${Date.now()}`,
        title: "Booking Cancelled ℹ️",
        message: `Your commute booking to ${targetRide.destination} has been cancelled permanently.`,
        timestamp: "Just now",
        type: "info",
        read: false
      });

      logSecurityEvent("PASSENGER_CANCELLED_SEAT", "INFO", `Passenger ${actorId} cancelled seat on ride ${rideId}`);
      return;
    }

    // --- HOST CANCELS THE ENTIRE RIDE (AUTO-REACTIVATION WORKFLOW) ---
    // Collect all affected passenger IDs (excluding host) safely handling array, Postgres string "{id}", or single string
    const passengersRaw = targetRide.passengers as any;
    const parsedPassengers = Array.isArray(passengersRaw)
      ? passengersRaw
      : (typeof passengersRaw === "string" && passengersRaw.startsWith("{")
        ? passengersRaw.slice(1, -1).split(",").map((s: string) => s.trim().replace(/^"|"$/g, ''))
        : (typeof passengersRaw === "string" && passengersRaw.length > 0 ? [passengersRaw] : []));

    const rawPassengers = parsedPassengers.filter((pId: string) => pId && pId !== targetRide.hostId);
    const requestPassengers = requests
      .filter(req => req.rideId === rideId && (req.status?.toLowerCase() === "accepted" || req.status?.toLowerCase() === "pending"))
      .map(req => req.requesterId);

    const affectedPassengers = Array.from(new Set([...rawPassengers, ...requestPassengers])).filter((pId: string) => pId && pId !== targetRide.hostId);

    setRides(prev => {
      const updated = prev.map(ride => {
        if (ride.id !== rideId) return ride;

        // Penalty for host late cancellation
        setEmployees(prevEmps => prevEmps.map(emp => {
          if (emp.id !== ride.hostId) return emp;
          return {
            ...emp,
            credits: Math.max(0, emp.credits - 25),
            esgScore: Math.max(0, emp.esgScore - 5)
          };
        }));

        // Notify host (colleague host)
        addNotification({
          id: `n-can-host-${Date.now()}`,
          recipientId: ride.hostId,
          title: "Ride Cancelled ⚠️",
          message: `You cancelled the commute trip to ${ride.destination}. 25 credit penalty applied.`,
          timestamp: "Just now",
          type: "warning",
          read: false
        });

        // Notify all passengers on the ride & inform them of auto-reactivated request
        affectedPassengers.forEach(psgrId => {
          addNotification({
            id: `n-can-psgr-${psgrId}-${Date.now()}`,
            recipientId: psgrId,
            title: "Ride Cancelled by Colleague Host ⚠️",
            message: `Your colleague host ${ride.hostName} cancelled the commute to ${ride.destination}. Your pickup request has been auto-reactivated with Urgent priority for other colleagues to pick up.`,
            timestamp: "Just now",
            type: "warning",
            read: false
          });
        });

        // Wipe chat room on cancellation
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.delete(`messages_${rideId}`);
        }
        setMessages(prevMsgs => prevMsgs.filter(m => m.rideId !== rideId));

        return {
          ...ride,
          status: "Cancelled" as const
        };
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
      }
      return updated;
    });

    // Auto-reactivate OR auto-create affected passengers' commute requests (Urgent priority for Intra-City rides ONLY)
    const isInterCityRide = targetRide.commuteType === "inter_city" || (() => {
      const p = targetRide.pickup || "";
      const d = targetRide.destination || "";
      const pTokens = p.split(",").map(s => s.trim().toLowerCase());
      const dTokens = d.split(",").map(s => s.trim().toLowerCase());
      const pCity = pTokens.length > 1 ? pTokens[pTokens.length - 2] : pTokens[0];
      const dCity = dTokens.length > 1 ? dTokens[dTokens.length - 2] : dTokens[0];
      return pCity && dCity && pCity !== dCity && !pCity.includes(dCity) && !dCity.includes(pCity);
    })();

    if (affectedPassengers.length > 0) {
      setCommuteRequests(prev => {
        let updated = [...prev];

        affectedPassengers.forEach(psgrId => {
          const psgrUser = employees.find(e => e.id === psgrId);
          const proposalReqIds = rideProposals.filter(p => p.rideId === rideId).map(p => p.requestId);
          const existingReqIndex = updated.findIndex(cr => cr.requesterId === psgrId || proposalReqIds.includes(cr.id));

          // Re-activate passenger's request with Urgent priority for rescue by other drivers
          if (existingReqIndex >= 0) {
            updated[existingReqIndex] = {
              ...updated[existingReqIndex],
              status: "Pending",
              urgent: true,
              cancelledByDriver: true
            };
          } else {
            // Auto-create urgent commute request if passenger joined directly without prior request
            const newUrgentReq: CommuteRequest = {
              id: `cr-auto-${Date.now()}-${psgrId}`,
              requesterId: psgrId,
              requesterName: psgrUser?.name || "Colleague Passenger",
              requesterAvatar: psgrUser?.avatar || "👤",
              requesterDept: psgrUser?.department || "Operations",
              pickup: targetRide.pickup,
              destination: targetRide.destination,
              rideDate: targetRide.rideDate || new Date().toISOString().split("T")[0],
              desiredTime: targetRide.departureTime || "09:00 AM",
              seatsNeeded: 1,
              status: "Pending",
              city: targetRide.city || activeCity,
              timestamp: new Date().toISOString(),
              urgent: true,
              cancelledByDriver: true
            };
            updated = [newUrgentReq, ...updated];
          }
        });

        commuteRequestsRef.current = updated;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("commute_requests", updated);
        }
        return updated;
      });

      setRideProposals(prev => {
        const updated = prev.map(p => {
          if (p.rideId === rideId || affectedPassengers.some(pId => commuteRequests.find(c => c.id === p.requestId)?.requesterId === pId)) {
            return { ...p, status: "Cancelled" };
          }
          return p;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_ride_proposals", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("ride_proposals", updated);
        }
        return updated;
      });

      setRequests(prev => {
        const updated = prev.map(req => {
          if (req.rideId === rideId) {
            return { ...req, status: "Rejected" as const };
          }
          return req;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("requests", updated);
        }
        return updated;
      });
    }

    logSecurityEvent("RIDE_CANCELLED", "WARNING", `Ride ID ${rideId} was cancelled by driver.`);
  };

  const lastGpsSyncTimeRef = useRef<number>(0);

  // Update Ride Location Coordinates (for cross-device passenger tracking)
  const updateRideLocation = (rideId: string, lat: number, lng: number) => {
    setRides(prev => {
      const updated = prev.map(ride => {
        if (ride.id === rideId) {
          if (ride.driverLat === lat && ride.driverLng === lng) return ride;

          // Check proximity to accepted passengers to trigger arrival notifications
          const rideRequests = requests.filter(req => req.rideId === rideId && req.status === "Accepted");
          rideRequests.forEach(req => {
            if (req.pickupLat && req.pickupLng) {
              const distance = getOrthoDistance(lat, lng, req.pickupLat, req.pickupLng);
              if (distance <= 0.15) { // 150 meters
                const sentKey = `sent_arr_${rideId}_${req.requesterId}`;
                if (typeof window !== "undefined" && !sessionStorage.getItem(sentKey)) {
                  sessionStorage.setItem(sentKey, "true");
                  
                  // Trigger notification
                  addNotification({
                    id: `arr-${Date.now()}`,
                    title: "Colleague Arrived 🚗",
                    message: "Your colleague has arrived to pick up location, Please share your PIN to onboard the ride",
                    timestamp: "Just now",
                    type: "info",
                    read: false
                  });

                  try {
                    triggerPushNotification(
                      req.requesterId,
                      "Colleague Arrived 🚗",
                      "Your colleague has arrived to pick up location, Please share your PIN to onboard the ride"
                    );
                  } catch (e) {}
                }
              }
            }
          });

          let newDrivenKm = ride.actualDrivenKm || 0;
          if (ride.driverLat && ride.driverLng) {
            const incrementalKm = getOrthoDistance(ride.driverLat, ride.driverLng, lat, lng);
            // Only accumulate if movement is realistic (>= 5 meters and <= 5 km per GPS ping)
            if (incrementalKm >= 0.005 && incrementalKm <= 5.0) {
              newDrivenKm = Number((newDrivenKm + incrementalKm).toFixed(2));
            }
          }

          return { 
            ...ride, 
            driverLat: lat, 
            driverLng: lng,
            actualDrivenKm: newDrivenKm
          };
        }
        return ride;
      });

      const now = Date.now();
      if (now - lastGpsSyncTimeRef.current > 3000) {
        lastGpsSyncTimeRef.current = now;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_rides", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("rides", updated);
        }
      }
      return updated;
    });
  };

  const lastPassengerGpsSyncRef = useRef<Record<string, number>>({});

  // Update Passenger Live Location Coordinates (broadcast to host's map)
  const updatePassengerLocation = (rideId: string, passengerId: string, lat: number, lng: number) => {
    setRides(prev => {
      const updated = prev.map(ride => {
        if (ride.id !== rideId) return ride;
        const existing = ride.passengerLocations?.[passengerId];
        if (existing?.lat === lat && existing?.lng === lng) return ride;
        return {
          ...ride,
          passengerLocations: {
            ...(ride.passengerLocations || {}),
            [passengerId]: { lat, lng }
          }
        };
      });

      // Throttle Supabase write per passenger to once every 5 seconds
      const now = Date.now();
      const lastSync = lastPassengerGpsSyncRef.current[passengerId] || 0;
      if (now - lastSync > 5000) {
        lastPassengerGpsSyncRef.current[passengerId] = now;
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("rides", updated);
        }
      }
      return updated;
    });
  };

  // Haversine Distance helper
  const getOrthoDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371; // km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  // Confirm Boarding Action (Option B: Boarding PIN Exchange Verification)
  const confirmBoarding = (rideId: string, passengerId: string, enteredPin: string) => {
    const ride = rides.find(r => r.id === rideId);
    if (!ride) return { success: false, message: "Ride not found." };

    // Find the accepted request for this passenger
    const req = requests.find(r => (r.rideId === rideId || r.id === rideId) && r.requesterId === passengerId && r.status === "Accepted");
    const validPin = req?.boardingPin || getDeterministicBoardingPin(rideId, passengerId);

    if (enteredPin.trim() !== validPin && enteredPin.trim() !== req?.boardingPin) {
      return { success: false, message: "Incorrect boarding PIN. Please check the code on your colleague's device." };
    }

    setRides(prev => {
      const updated = prev.map(r => {
        if (r.id === rideId) {
          const currentBoarded = r.boardedPassengers || [];
          if (currentBoarded.includes(passengerId)) return r;
          return {
            ...r,
            boardedPassengers: [...currentBoarded, passengerId]
          };
        }
        return r;
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
      }
      return updated;
    });

    const passengerName = req?.requesterName || employees.find(e => e.id === passengerId)?.name || "Passenger";

    addNotification({
      id: `boarded-${Date.now()}`,
      title: "Welcome Aboard! 🚗",
      message: `${passengerName} has boarded successfully. Have a safe green commute!`,
      timestamp: "Just now",
      type: "success",
      read: false
    });

    return { success: true, message: "Boarded successfully!" };
  };

  const markNotificationsRead = (id?: string) => {
    setNotifications(prev => prev.map(n => {
      if (id && n.id !== id) return n;
      return { ...n, read: true };
    }));

    if (id && id.startsWith("ann-")) {
      if (typeof window !== "undefined") {
        try {
          const readList = JSON.parse(localStorage.getItem("ecoride_read_announcements") || "[]");
          if (!readList.includes(id)) {
            readList.push(id);
            localStorage.setItem("ecoride_read_announcements", JSON.stringify(readList));
          }
        } catch (e) {
          console.error(e);
        }
      }
    }
  };

  const clearNotifications = () => {
    setNotifications(prev => {
      const currentIds = prev.map(n => n.id);
      if (currentIds.length > 0) {
        setClearedNotifIds(oldSet => {
          const updated = new Set(oldSet);
          currentIds.forEach(id => updated.add(id));
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem("ecoride_cleared_notif_ids", JSON.stringify(Array.from(updated)));
            } catch (e) {}
          }
          return updated;
        });
      }
      return [];
    });

    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_notifications", JSON.stringify([]));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("notifications", []);
    }
  };

  // Admin Delete Ride
  const adminDeleteRide = (rideId: string) => {
    setRides(prev => {
      const updated = prev.filter(r => r.id !== rideId);
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
      }
      return updated;
    });

    logSecurityEvent("ADMIN_RIDE_DELETE", "CRITICAL", `Administrator manually deleted ride ID: ${rideId}`);

    addNotification({
      id: `n-adm-del-${Date.now()}`,
      title: "Ride Moderated 🚫",
      message: `Ride ID ${rideId.slice(0, 8)} removed by administrator override.`,
      timestamp: "Just now",
      type: "warning",
      read: false
    });
  };

  // Admin Deactivate Employee
  const adminDeactivateEmployee = (employeeId: string) => {
    setEmployees(prev => prev.map(emp => {
      if (emp.id !== employeeId) return emp;
      return { ...emp, is_active: false };
    }));

    logSecurityEvent("ADMIN_USER_DEACTIVATE", "CRITICAL", `Administrator deactivated employee user ID: ${employeeId}`);

    addNotification({
      id: `n-adm-deac-${Date.now()}`,
      title: "User Account Suspended 🚫",
      message: `Employee ID ${employeeId} has been set to Inactive status.`,
      timestamp: "Just now",
      type: "warning",
      read: false
    });
  };

  // Send Global Announcement (Admin Broadcast)
  const sendGlobalAnnouncement = async (message: string) => {
    logSecurityEvent("ADMIN_BROADCAST", "INFO", `Administrator published global announcement: ${message.slice(0, 50)}...`);

    if (SUPABASE_URL && SUPABASE_ANON_KEY && supabase) {
      try {
        const { error } = await supabase.from("ecoride_announcements").insert({
          id: `ann-${Date.now()}`,
          title: "📢 Global Announcement",
          message: message,
          timestamp: new Date().toISOString(),
          type: "info"
        });
        if (error) throw error;
      } catch (err) {
        console.error("Failed to broadcast global announcement to Supabase:", err);
      }
    } else {
      // Local sandbox fallback
      addNotification({
        id: `ann-${Date.now()}`,
        title: "📢 Global Announcement",
        message: message,
        timestamp: "Just now",
        type: "info",
        read: false
      });
    }
  };

  // Update Profile Action
  const updateProfile = (updatedDetails: Partial<Employee>) => {
    setEmployees(prev => {
      const updated = prev.map(emp => {
        if (emp.id === currentUserId) {
          const merged = { ...emp, ...updatedDetails };
          if (updatedDetails.vehicles !== undefined) {
            const vehs = updatedDetails.vehicles || [];
            merged.vehicles = vehs;
            merged.isHost = vehs.length > 0;
            merged.vehicle = vehs.length > 0 ? vehs[0] : null;
          } else {
            merged.isHost = !!((merged.vehicles && merged.vehicles.length > 0) || (merged.vehicle && merged.vehicle.model));
          }
          return merged;
        }
        return emp;
      });

      // Synchronously update the refs and global tracker to prevent sync timing anomalies
      employeesRef.current = updated;

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_employees", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("employees", updated);
      } else {
        lastEmployees = updated;
      }
      return updated;
    });

    logSecurityEvent("PROFILE_UPDATE", "INFO", `Profile details updated: ${Object.keys(updatedDetails).join(", ")}`);

    addNotification({
      id: `n-prof-upd-${Date.now()}`,
      title: "Profile Updated Successfully! 👤",
      message: "Your changes have been saved to your corporate profile.",
      timestamp: "Just now",
      type: "success",
      read: false
    });
  };

  const postCommuteRequest = async (data: Omit<CommuteRequest, "id" | "requesterId" | "requesterName" | "requesterAvatar" | "requesterDept" | "status" | "timestamp">) => {
    const newRequest: CommuteRequest = {
      ...data,
      id: `cr-${Date.now()}`,
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requesterAvatar: currentUser.avatar,
      requesterDept: currentUser.department,
      status: "Pending",
      timestamp: new Date().toISOString()
    };

    setCommuteRequests(prev => {
      const updated = [newRequest, ...prev];
      commuteRequestsRef.current = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("commute_requests", updated);
      }
      return updated;
    });

    logSecurityEvent("COMMUTE_REQUEST_POST", "INFO", `User posted commute request from ${data.pickup} to ${data.destination}`);
    addNotification({
      id: `n-cr-${Date.now()}`,
      title: "Pickup Request Posted! 📋",
      message: `Your pickup request has been posted. Drivers in ${activeCity} can now see it and send proposals.`,
      timestamp: "Just now",
      type: "success",
      read: false
    });
  };

  const sendRideProposal = async (requestId: string, proposedTimeOffset: number, proposedDepartureTime: string, rideId?: string, vehiclePlate?: string) => {
    // Rule 2A: Overlap Protection — If host already has accepted co-passengers on an existing ride, block conflicting proposals
    const parseTimeToMins = (tStr: string): number => {
      try {
        const [tp, ap] = tStr.trim().split(" ");
        let [h, m] = tp.split(":").map(Number);
        if (ap?.toUpperCase() === "PM" && h < 12) h += 12;
        if (ap?.toUpperCase() === "AM" && h === 12) h = 0;
        return h * 60 + m;
      } catch (e) {
        return 0;
      }
    };

    const propMins = parseTimeToMins(proposedDepartureTime);
    const occupiedOverlappingRide = rides.find(r => {
      if (r.hostId !== currentUser.id) return false;
      if (r.status === "Completed" || r.status === "Cancelled") return false;
      const coPassengers = (r.passengers || []).filter(pId => pId !== r.hostId);
      if (coPassengers.length === 0) return false;
      const rideMins = parseTimeToMins(r.departureTime);
      return Math.abs(rideMins - propMins) <= 45;
    });

    if (occupiedOverlappingRide) {
      addNotification({
        id: `n-overlap-err-${Date.now()}`,
        recipientId: currentUser.id,
        title: "Schedule Overlap Warning ⚠️",
        message: `You already have accepted co-passengers on your ${occupiedOverlappingRide.departureTime} commute. You cannot send a proposal for an overlapping trip at ${proposedDepartureTime}.`,
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      throw new Error(`Schedule Overlap Warning: You already have accepted co-passengers on your ${occupiedOverlappingRide.departureTime} commute.`);
    }

    const activeVeh = (currentUser?.vehicles || []).find(v => v.plateNumber === vehiclePlate);
    
    // Auto-resolve driver's active rideId if not explicitly passed
    let resolvedRideId = rideId && rideId !== "new" ? rideId : undefined;
    if (!resolvedRideId) {
      const allRides = ridesRef.current && ridesRef.current.length > 0 ? ridesRef.current : rides;
      const existingDriverRide = allRides.find(r => r.hostId === currentUser.id && r.status !== "Completed" && r.status !== "Cancelled");
      if (existingDriverRide) {
        resolvedRideId = existingDriverRide.id;
      }
    }

    const newProposal: RideProposal = {
      id: `pr-${Date.now()}`,
      requestId,
      hostId: currentUser.id,
      hostName: currentUser.name,
      hostAvatar: currentUser.avatar,
      hostDept: currentUser.department,
      proposedTimeOffset,
      proposedDepartureTime,
      rideId: resolvedRideId || undefined,
      status: "Pending",
      timestamp: new Date().toISOString(),
      vehicleModel: activeVeh?.model || "",
      vehiclePlate: activeVeh?.plateNumber || "",
      vehicleType: activeVeh?.type || "Hybrid",
      vehicleCapacity: activeVeh?.capacity || 4
    };

    setRideProposals(prev => {
      const updated = [newProposal, ...prev];
      rideProposalsRef.current = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_ride_proposals", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("ride_proposals", updated);
      }
      return updated;
    });

    logSecurityEvent("RIDE_PROPOSAL_SEND", "INFO", `Colleague offered pickup proposal for request ${requestId} with offset ${proposedTimeOffset} mins`);
    
    const commReq = commuteRequests.find(c => c.id === requestId);
    if (commReq) {
      addNotification({
        id: `n-prop-send-${Date.now()}`,
        recipientId: currentUser.id,
        title: "Proposal Sent! ✉️",
        message: `Your ride offer has been successfully sent to ${commReq.requesterName}.`,
        timestamp: "Just now",
        type: "success",
        read: false
      });

      addNotification({
        id: `n-prop-rec-${Date.now()}`,
        recipientId: commReq.requesterId,
        title: "New Ride Proposal Received 🚗",
        message: `Colleague ${currentUser.name} offered a pickup proposal for ${proposedDepartureTime}. View in your pickup requests section.`,
        timestamp: "Just now",
        type: "info",
        read: false
      });
    }
  };

  const acceptRideProposal = async (proposalId: string) => {
    const proposal = rideProposals.find(p => p.id === proposalId);
    if (!proposal) return;

    // Update proposal status
    const updatedProposals = rideProposals.map(p => {
      if (p.id === proposalId) return { ...p, status: "Accepted" };
      if (p.requestId === proposal.requestId) return { ...p, status: "Declined" };
      return p;
    });

    // Update commute request status specifically for this proposal's requestId
    const updatedCommuteRequests = commuteRequests.map(cr => {
      if (cr.id === proposal.requestId) {
        return { ...cr, status: "Matched" as const, urgent: false, cancelledByDriver: false };
      }
      return cr;
    });

    setCommuteRequests(updatedCommuteRequests);
    commuteRequestsRef.current = updatedCommuteRequests;
    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_commute_requests", JSON.stringify(updatedCommuteRequests));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("commute_requests", updatedCommuteRequests);
    }

    const commReq = commuteRequests.find(c => c.id === proposal.requestId);
    if (!commReq) return;

    const allRides = (ridesRef.current && ridesRef.current.length > 0) ? ridesRef.current : rides;
    let targetRide: Ride | undefined;

    if (proposal.rideId) {
      targetRide = allRides.find(r => r.id === proposal.rideId) || rides.find(r => r.id === proposal.rideId);
    }

    // Fallback 1: Match host's active published/scheduled ride
    if (!targetRide && proposal.hostId) {
      targetRide = allRides.find(r => r.hostId === proposal.hostId && r.status !== "Completed" && r.status !== "Cancelled");
    }

    // Guard: Prevent acceptance if target ride is already full
    if (targetRide && targetRide.seatsAvailable <= 0 && !(targetRide.passengers || []).includes(currentUser.id)) {
      addNotification({
        id: `n-full-${Date.now()}`,
        recipientId: currentUser.id,
        title: "Ride Full ⚠️",
        message: `This ride with ${targetRide.hostName} has reached maximum seating capacity and can no longer accept new passengers.`,
        timestamp: "Just now",
        type: "warning",
        read: false
      });
      return;
    }

    // Fallback 2: Re-use proposal.rideId if present to avoid generating a duplicate random ride ID
    const rideIdToTarget = targetRide ? targetRide.id : (proposal.rideId || `ride-${Date.now()}`);

    if (targetRide) {
      // MERGE passenger into existing targetRide
      setRides(prev => {
        const updated = prev.map(r => {
          if (r.id === targetRide!.id) {
            const currentPsgrs = r.passengers || [];
            const newPassengers = Array.from(new Set([...currentPsgrs, currentUser.id]));
            const totalCapacity = r.seatsTotal || 4;
            return {
              ...r,
              passengers: newPassengers,
              seatsAvailable: Math.max(0, totalCapacity - newPassengers.length)
            };
          }
          return r;
        });
        ridesRef.current = updated;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_rides", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("rides", updated);
        }
        return updated;
      });
    } else {
      // Reconstruct single ride instance using proposal.rideId
      const hostUser = employees.find(e => e.id === proposal.hostId);
      const newRide: Ride = {
        id: rideIdToTarget,
        createdAt: new Date().toISOString(),
        hostId: proposal.hostId,
        hostName: proposal.hostName,
        hostAvatar: proposal.hostAvatar || "🚗",
        hostDept: proposal.hostDept || "",
        hostRating: 5.0,
        pickup: commReq.pickup,
        destination: commReq.destination,
        departureTime: proposal.proposedDepartureTime,
        rideDate: commReq.rideDate,
        vehicleModel: proposal.vehicleModel || hostUser?.vehicle?.model || "Standard Hybrid",
        vehiclePlate: proposal.vehiclePlate || hostUser?.vehicle?.plateNumber || "TEMP-PLT",
        vehicleType: proposal.vehicleType || hostUser?.vehicle?.type || "Hybrid",
        seatsAvailable: (proposal.vehicleCapacity || hostUser?.vehicle?.capacity || 4) - 1,
        seatsTotal: proposal.vehicleCapacity || hostUser?.vehicle?.capacity || 4,
        recurring: false,
        status: "Published",
        passengers: [currentUser.id],
        boardedPassengers: [],
        city: commReq.city,
        detourRadius: 3,
        co2Saved: 5.0,
        esgCredits: 50,
        luggageAllowed: true
      };

      setRides(prev => {
        const existingIndex = prev.findIndex(r => r.id === rideIdToTarget);
        let updated: Ride[];
        if (existingIndex >= 0) {
          updated = prev.map(r => r.id === rideIdToTarget ? {
            ...r,
            passengers: [...(r.passengers || []).filter(id => id !== currentUser.id), currentUser.id],
            seatsAvailable: Math.max(0, r.seatsAvailable - 1)
          } : r);
        } else {
          updated = [newRide, ...prev];
        }
        ridesRef.current = updated;
        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_rides", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("rides", updated);
        }
        return updated;
      });

      targetRide = newRide;
    }

    const newRideRequest: RideRequest = {
      id: `req-${Date.now()}`,
      rideId: targetRide.id,
      requesterId: currentUser.id,
      requesterName: currentUser.name,
      requesterAvatar: currentUser.avatar,
      requesterDept: currentUser.department,
      requesterRating: 5.0,
      pickup: commReq.pickup,
      pickupLat: commReq.pickupLat,
      pickupLng: commReq.pickupLng,
      dropPoint: commReq.destination,
      dropLat: commReq.destLat,
      dropLng: commReq.destLng,
      status: "Accepted",
      timestamp: new Date().toISOString(),
      boardingPin: getDeterministicBoardingPin(targetRide.id, currentUser.id),
      deviationKm: 0.00
    };

    setRequests(prev => {
      const updated = [newRideRequest, ...prev];
      requestsRef.current = updated;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_requests", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("requests", updated);
      }
      return updated;
    });

    setCommuteRequests(updatedCommuteRequests);
    commuteRequestsRef.current = updatedCommuteRequests;
    setRideProposals(updatedProposals);
    rideProposalsRef.current = updatedProposals;

    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_commute_requests", JSON.stringify(updatedCommuteRequests));
      localStorage.setItem("ecoride_ride_proposals", JSON.stringify(updatedProposals));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("commute_requests", updatedCommuteRequests);
      supabaseSync.set("ride_proposals", updatedProposals);
    }

    // Rule 2B: Solo Ride Auto-Cancellation — If host has an existing solo scheduled ride (0 passengers), auto-cancel it upon proposal acceptance
    const parseTimeToMins = (tStr: string): number => {
      try {
        const [tp, ap] = tStr.trim().split(" ");
        let [h, m] = tp.split(":").map(Number);
        if (ap?.toUpperCase() === "PM" && h < 12) h += 12;
        if (ap?.toUpperCase() === "AM" && h === 12) h = 0;
        return h * 60 + m;
      } catch (e) {
        return 0;
      }
    };

    const newPropMins = parseTimeToMins(proposal.proposedDepartureTime);

    setRides(prev => {
      const updated = prev.map(r => {
        if (r.hostId === proposal.hostId && r.id !== (targetRide?.id) && (r.status === "Published" || r.status === "Started")) {
          const coPassengers = (r.passengers || []).filter(pId => pId !== r.hostId);
          if (coPassengers.length === 0) {
            const rMins = parseTimeToMins(r.departureTime);
            if (Math.abs(rMins - newPropMins) <= 60) {
              addNotification({
                id: `n-auto-can-solo-${Date.now()}`,
                recipientId: proposal.hostId,
                title: "Schedule Auto-Adjusted 🚗",
                message: `Your previous solo ${r.departureTime} commute was automatically cancelled as your ${proposal.proposedDepartureTime} proposal ride with ${currentUser.name} was accepted.`,
                timestamp: "Just now",
                type: "info",
                read: false
              });
              return { ...r, status: "Cancelled" as const };
            }
          }
        }
        return r;
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_rides", JSON.stringify(updated));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("rides", updated);
      }
      return updated;
    });

    logSecurityEvent("RIDE_PROPOSAL_ACCEPT", "INFO", `Passenger accepted ride proposal ${proposalId}`);
    
    // Notification for passenger
    addNotification({
      id: `n-prop-acc-psgr-${Date.now()}`,
      recipientId: currentUser.id,
      title: "Proposal Accepted! 🚗",
      message: `You matched with your colleague ${proposal.hostName}. The commute details are now on your dashboard.`,
      timestamp: "Just now",
      type: "success",
      read: false
    });

    // Notification for host driver
    addNotification({
      id: `n-prop-acc-host-${Date.now()}`,
      recipientId: proposal.hostId,
      title: "Ride Offer Accepted! 🎉",
      message: `Colleague ${currentUser.name} accepted your proposal for ${proposal.proposedDepartureTime}. View passenger details on your active ride card.`,
      timestamp: "Just now",
      type: "success",
      read: false
    });
  };

  const declineRideProposal = async (proposalId: string, reason?: string) => {
    const targetProp = rideProposals.find(p => p.id === proposalId);
    const formattedReason = reason || "Schedule or route preference mismatch";

    const updatedProposals = rideProposals.map(p => {
      if (p.id === proposalId) return { ...p, status: "Declined", declineReason: formattedReason };
      return p;
    });

    setRideProposals(updatedProposals);
    rideProposalsRef.current = updatedProposals;

    if (typeof window !== "undefined") {
      localStorage.setItem("ecoride_ride_proposals", JSON.stringify(updatedProposals));
    }
    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.set("ride_proposals", updatedProposals);
    }

    if (targetProp) {
      // Notify host driver of the decline reason
      addNotification({
        id: `n-prop-host-dec-${Date.now()}`,
        recipientId: targetProp.hostId,
        title: "Offer Declined ℹ️",
        message: `Your pickup proposal for ${targetProp.proposedDepartureTime} was declined by passenger ${currentUser.name}. Reason: "${formattedReason}".`,
        timestamp: "Just now",
        type: "info",
        read: false
      });

      setCommuteRequests(prev => {
        const updated = prev.map(cr => {
          if (cr.id === targetProp.requestId) {
            return {
              ...cr,
              status: "Pending",
              urgent: true,
              cancelledByDriver: true
            };
          }
          return cr;
        });

        if (typeof window !== "undefined") {
          localStorage.setItem("ecoride_commute_requests", JSON.stringify(updated));
        }
        if (SUPABASE_URL && SUPABASE_ANON_KEY) {
          supabaseSync.set("commute_requests", updated);
        }
        return updated;
      });

      addNotification({
        id: `n-prop-dec-psgr-${Date.now()}`,
        recipientId: currentUser.id,
        title: "Proposal Declined ✋",
        message: `Proposal from ${targetProp.hostName} was declined (${formattedReason}). Your pickup request has been auto-reactivated with Urgent priority.`,
        timestamp: "Just now",
        type: "info",
        read: false
      });
    }

    logSecurityEvent("RIDE_PROPOSAL_DECLINE", "INFO", `Passenger declined ride proposal ${proposalId}. Reason: ${formattedReason}`);
  };

  const purgeAllRideDataAndResetEsg = () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("ecoride_rides");
      localStorage.removeItem("ecoride_requests");
      localStorage.removeItem("ecoride_commute_requests");
      localStorage.removeItem("ecoride_ride_proposals");
      localStorage.removeItem("ecoride_messages");
      localStorage.removeItem("ecoride_notifications");
      localStorage.setItem("ecoride_rides", JSON.stringify([]));
      localStorage.setItem("ecoride_requests", JSON.stringify([]));
      localStorage.setItem("ecoride_commute_requests", JSON.stringify([]));
      localStorage.setItem("ecoride_ride_proposals", JSON.stringify([]));
      localStorage.setItem("ecoride_messages", JSON.stringify([]));
      localStorage.setItem("ecoride_notifications", JSON.stringify([]));
    }

    setRides([]);
    setRequests([]);
    setCommuteRequests([]);
    setRideProposals([]);
    setMessages([]);
    setNotifications([]);
    ridesRef.current = [];
    requestsRef.current = [];
    commuteRequestsRef.current = [];
    rideProposalsRef.current = [];
    messagesRef.current = [];

    setEmployees(prev => {
      const resetEmps = prev.map(emp => ({
        ...emp,
        credits: 0,
        carbonSaved: 0.0,
        esgScore: 0
      }));
      employeesRef.current = resetEmps;
      if (typeof window !== "undefined") {
        localStorage.setItem("ecoride_employees", JSON.stringify(resetEmps));
      }
      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        supabaseSync.set("employees", resetEmps);
      }
      return resetEmps;
    });

    if (SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseSync.clearAllData();
      supabaseSync.set("employees", INITIAL_EMPLOYEES.map(e => ({ ...e, credits: 0, carbonSaved: 0.0, esgScore: 0, badgeIds: [] })));
    }
  };



  return (
    <StateContext.Provider
      value={{
        employees,
        currentUser,
        switchUser,
        role,
        setRole,
        rides,
        requests,
        messages,
        notifications,
        badges: INITIAL_BADGES,
        leaderboard,
        createRide,
        requestJoinRide,
        handleRequestResponse,
        checkRideOverlap,
        cancelJoinRequest,
        withdrawCommuteRequest,
        sendMessage,
        startRide,
        completeRide,
        cancelRide,
        markNotificationsRead,
        clearNotifications,
        adminDeleteRide,
        adminDeactivateEmployee,
        isLoggedIn,
        login,
        logout,
        isSupabaseConfigured: !!(SUPABASE_URL && SUPABASE_ANON_KEY),
        syncError,
        updateRideLocation,
        updatePassengerLocation,
        updateNotificationPrefs,
        confirmBoarding,
        updateProfile,
        auditLogs,
        logSecurityEvent,
        activeCity,
        setActiveCity,
        addNotification,
        sendGlobalAnnouncement,
        commuteRequests,
        rideProposals,
        postCommuteRequest,
        sendRideProposal,
        acceptRideProposal,
        declineRideProposal,
        purgeAllRideDataAndResetEsg,
        hasAcceptedTerms,
        recordTermsAcceptance
      }}
    >
      {children}
    </StateContext.Provider>
  );
};

export const useAppState = () => {
  const context = useContext(StateContext);
  if (context === undefined) {
    throw new Error("useAppState must be used within a StateProvider");
  }
  return context;
};
