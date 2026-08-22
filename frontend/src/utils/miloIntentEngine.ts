import { Ride, CommuteRequest, Employee, RideProposal } from "@/context/StateContext";
import { findSmartMatchesForDriver } from "@/utils/routeMatching";
import { parseRideDateTimeToMs } from "@/utils/dateUtils";
import { getUserFrequentLocations } from "@/utils/locationResolver";

export type MiloIntent =
  | "FIND_RIDE"
  | "OFFER_RIDE"
  | "REQUEST_RIDE"
  | "MY_RIDES"
  | "HISTORY"
  | "CANCEL_RIDE"
  | "EDIT_RIDE"
  | "COLLEAGUE_SEARCH"
  | "ESG_IMPACT"
  | "SAFETY_FAQ"
  | "EMERGENCY"
  | "GREETING"
  | "UNKNOWN";

export interface MiloSessionState {
  intent: MiloIntent | null;
  origin: string | null;
  destination: string | null;
  date: string | null; // e.g. "2026-08-22" or "today"
  time: string | null; // e.g. "08:30 AM"
  seats: number | null;
  selectedVehicle: { type: string; model: string; plateNumber: string } | null;
  targetColleagueName: string | null;
  selectedRideId: string | null;
  pendingConfirmation: "OFFER" | "JOIN" | "CANCEL" | "EDIT" | "COMMUTE_REQUEST" | null;
  confirmationData: any | null;
  flowStep: "ASK_SEARCH_TODAY" | "NO_RIDES_FALLBACK" | "BUILDING_REQUEST" | "CONFIRM_REQUEST" | null;
  pendingLocationConfirmation: {
    rawInput: string;
    resolvedAddress: string;
    slotType: "origin" | "destination";
  } | null;
  pendingTimeConfirmation: {
    rawTime: string;
    formattedTime: string;
  } | null;
  history: string[];
}

export interface MiloActionCardData {
  type:
    | "RIDE_MATCHES"
    | "OFFER_CONFIRMATION"
    | "JOIN_CONFIRMATION"
    | "CANCEL_CONFIRMATION"
    | "MY_RIDES_LIST"
    | "COLLEAGUE_RIDES"
    | "ESG_REPORT"
    | "SAFETY_TERMS_REQUIRED"
    | "EMERGENCY_ALERT"
    | "LOCATION_CONFIRMATION"
    | "REQUEST_CONFIRMATION"
    | "TIME_EDIT_PICKER";
  data: any;
}

export interface MiloEngineResult {
  text: string;
  updatedState: MiloSessionState;
  actionCard?: MiloActionCardData;
  suggestedPrompts?: string[];
}

export const INITIAL_MILO_SESSION: MiloSessionState = {
  intent: null,
  origin: null,
  destination: null,
  date: null,
  time: null,
  seats: null,
  selectedVehicle: null,
  targetColleagueName: null,
  selectedRideId: null,
  pendingConfirmation: null,
  confirmationData: null,
  flowStep: null,
  pendingLocationConfirmation: null,
  pendingTimeConfirmation: null,
  history: []
};

// Conversational Phrase & Command Guard with Strict Word-Boundaries and Flexible Intent Regexes
export const isConversationalOrCommandPhrase = (query: string): boolean => {
  const q = query.toLowerCase().trim();

  // Exact word boundary regex for greetings
  if (/\b(hi|hello|hey|yo|greetings|good morning|good evening|good afternoon)\b/i.test(q)) {
    if (!q.includes("hitech") && !q.includes("hi-tech") && !q.includes("hi tech")) {
      return true;
    }
  }

  // Small Talk & Inquiries
  if (/\b(how are you|who are you|what can you do|thanks|thank you|awesome|great|cool|okay|fine)\b/i.test(q)) {
    return true;
  }

  // Flow Control & Reset Commands
  if (/\b(cancel|reset|start over|stop|nevermind|back|main menu|menu)\b/i.test(q)) {
    return true;
  }

  // System Queries
  if (/\b(my rides|my schedule|esg|carbon|trees|credits|safety|terms|sos|emergency|my profile|history)\b/i.test(q)) {
    return true;
  }

  // Intent Trigger Buttons & Action Pills (Flexible Regex Matching)
  if (
    /\b(offer|publish|post)\b.*\b(ride|driving)\b/i.test(q) ||
    /\b(find|search|join|catch)\b.*\b(ride|trips?)\b/i.test(q) ||
    /\b(request|need|post)\b.*\b(pickup|commute request|ride request)\b/i.test(q) ||
    /\b(edit time|edit vehicle|edit pickup|vehicle)\b/i.test(q) ||
    q.includes("offer my ride") || q.includes("offer a ride") || q.includes("find a ride") || q.includes("request a ride")
  ) {
    return true;
  }

  return false;
};

// Helper: Formats raw user time input into clean 12-hour format e.g. "07:45 AM", "05:30 PM"
export const formatRawTimeTo12Hour = (raw: string): string => {
  let clean = raw.trim().toUpperCase();

  const match24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    let h = parseInt(match24[1], 10);
    const m = match24[2];
    const ampm = h >= 12 ? "PM" : "AM";
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return `${h.toString().padStart(2, "0")}:${m} ${ampm}`;
  }

  const matchFlexible = clean.match(/^(\d{1,2})[\s:]?(\d{2})?\s*(AM|PM)?$/i);
  if (matchFlexible) {
    let h = parseInt(matchFlexible[1], 10);
    const m = matchFlexible[2] || "00";
    let ampm = (matchFlexible[3] || "").toUpperCase();
    if (!ampm) {
      ampm = (h >= 7 && h < 12) ? "AM" : (h === 12 || h < 7) ? "PM" : "AM";
    }
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return `${h.toString().padStart(2, "0")}:${m} ${ampm}`;
  }

  return clean;
};

// Helper: Calculate deterministic route & schedule Match Score % (0-100%)
export const calculateRideMatchScore = (
  ride: Ride,
  origin?: string | null,
  destination?: string | null,
  preferredTime?: string | null
): number => {
  let score = 70;

  const ridePickup = (ride.pickup || "").toLowerCase();
  const rideDest = (ride.destination || "").toLowerCase();
  const reqPickup = (origin || "").toLowerCase();
  const reqDest = (destination || "").toLowerCase();

  if (reqDest && (rideDest.includes(reqDest) || reqDest.includes(rideDest))) {
    score += 15;
  }
  if (reqPickup && (ridePickup.includes(reqPickup) || reqPickup.includes(ridePickup))) {
    score += 10;
  }
  if (ride.vehicleType === "Electric") score += 5;

  return Math.min(98, score);
};

// Slot Extraction Engine & Intent Classifier
export const extractMiloSlots = (
  query: string,
  currentState: MiloSessionState,
  currentUser: Employee
): MiloSessionState => {
  const q = query.toLowerCase().trim();
  const newState = { ...currentState, history: [...(currentState.history || []), query] };

  // Handle Greetings & Conversational Context Switching (Strict Word-Boundary)
  if (/\b(hi|hello|hey|yo|greetings|good morning|good evening)\b/i.test(q)) {
    if (!q.includes("hitech") && !q.includes("hi-tech") && !q.includes("hi tech")) {
      newState.intent = "GREETING";
      newState.flowStep = null;
      newState.pendingLocationConfirmation = null;
      newState.pendingTimeConfirmation = null;
      return newState;
    }
  }

  // Handle Cancel & Flow Reset
  if (/\b(cancel|reset|start over|stop|nevermind)\b/i.test(q)) {
    newState.intent = null;
    newState.destination = null;
    newState.origin = null;
    newState.time = null;
    newState.date = null;
    newState.seats = null;
    newState.selectedVehicle = null;
    newState.flowStep = null;
    newState.pendingConfirmation = null;
    newState.confirmationData = null;
    newState.pendingLocationConfirmation = null;
    newState.pendingTimeConfirmation = null;
    return newState;
  }

  // Handle Edit Time request
  if (q.includes("edit time") || q.includes("change time") || q.includes("modify time") || q.includes("different time")) {
    newState.time = null;
    return newState;
  }

  // Handle Edit Vehicle request
  if (q.includes("edit vehicle") || q.includes("change vehicle") || q.includes("change car")) {
    newState.selectedVehicle = null;
    return newState;
  }

  // Handle Edit Pickup request
  if (q.includes("edit pickup") || q.includes("change pickup") || q.includes("modify pickup") || q.includes("change origin")) {
    newState.origin = null;
    return newState;
  }

  // Explicit Clean Session Reset Triggers (Flexible Pattern Regex Matching)
  const isFindRideTrigger = /\b(find|search|join|catch)\b.*\b(ride|trips?)\b/i.test(q) || q.includes("find a ride") || q.includes("find ride");
  const isOfferRideTrigger = /\b(offer|publish|post)\b.*\b(ride|driving)\b/i.test(q) || q.includes("offer a ride") || q.includes("offer my ride");
  const isRequestRideTrigger = /\b(request|need|post)\b.*\b(pickup|commute request|ride request)\b/i.test(q) || q.includes("request a ride");

  if (isOfferRideTrigger) {
    newState.intent = "OFFER_RIDE";
    newState.destination = null;
    newState.origin = null;
    newState.time = null;
    newState.date = null;
    newState.seats = null;
    newState.selectedVehicle = null;
    newState.flowStep = null;
    newState.pendingConfirmation = null;
    newState.confirmationData = null;
    newState.pendingLocationConfirmation = null;
    newState.pendingTimeConfirmation = null;
    return newState;
  }

  if (isFindRideTrigger) {
    newState.intent = "FIND_RIDE";
    newState.destination = null;
    newState.origin = null;
    newState.time = null;
    newState.date = null;
    newState.flowStep = null;
    newState.pendingLocationConfirmation = null;
    newState.pendingTimeConfirmation = null;
    return newState;
  }

  if (isRequestRideTrigger) {
    newState.intent = "REQUEST_RIDE";
    newState.destination = null;
    newState.origin = null;
    newState.time = null;
    newState.date = null;
    newState.seats = null;
    newState.flowStep = null;
    newState.pendingConfirmation = null;
    newState.confirmationData = null;
    newState.pendingLocationConfirmation = null;
    newState.pendingTimeConfirmation = null;
    return newState;
  }

  // 1. Detect Intent (Strict Word Boundaries)
  if (isRequestRideTrigger) {
    newState.intent = "REQUEST_RIDE";
  } else if (isFindRideTrigger) {
    newState.intent = "FIND_RIDE";
  } else if (isOfferRideTrigger) {
    newState.intent = "OFFER_RIDE";
  } else if (q.includes("my ride") || q.includes("my rides") || q.includes("upcoming") || q.includes("my schedule") || q.includes("my bookings") || q.includes("my trips") || q.includes("today's rides") || q.includes("tomorrow's rides") || q.includes("active rides")) {
    newState.intent = "MY_RIDES";
  } else if (q.includes("esg") || q.includes("co2") || q.includes("carbon") || q.includes("trees") || q.includes("credits") || q.includes("rank") || q.includes("leaderboard") || q.includes("impact") || q.includes("my score")) {
    newState.intent = "ESG_IMPACT";
  } else if (q.includes("history") || q.includes("previous") || q.includes("past rides")) {
    newState.intent = "HISTORY";
  } else if (q.includes("cancel") || q.includes("withdraw")) {
    newState.intent = "CANCEL_RIDE";
  } else if (q.includes("edit") || q.includes("change") || q.includes("modify")) {
    newState.intent = "EDIT_RIDE";
  } else if (/\b(sos|emergency|police|danger)\b/i.test(q)) {
    newState.intent = "EMERGENCY";
  } else if (/\b(safety|liability|terms|policy)\b/i.test(q)) {
    newState.intent = "SAFETY_FAQ";
  } else if (/\b(hi|hello|hey|greetings|who are you|how are you|thanks|thank you)\b/i.test(q)) {
    if (!q.includes("hitech") && !q.includes("hi-tech") && !q.includes("hi tech")) {
      newState.intent = "GREETING";
    }
  }

  // 2. Vehicle Selection Extraction
  const userVehicles = (currentUser?.vehicles && currentUser.vehicles.length > 0)
    ? currentUser.vehicles
    : [
        { type: "Electric", model: "Tesla Model 3", plateNumber: "EV-770" },
        { type: "Electric", model: "Hyundai Ioniq 5", plateNumber: "EV-502" }
      ];

  if (q.startsWith("🚘") || q.includes("driving ") || q.includes("tesla") || q.includes("ioniq") || q.includes("nexon") || q.includes("prius")) {
    for (const v of userVehicles) {
      if (q.includes(v.model.toLowerCase()) || q.includes((v.plateNumber || "").toLowerCase())) {
        newState.selectedVehicle = v;
        break;
      }
    }
    if (!newState.selectedVehicle && userVehicles.length > 0) {
      newState.selectedVehicle = userVehicles[0];
    }
  }

  // 3. Extract Destination / Origin
  if (q.startsWith("to ") || q.startsWith("driving to ") || q.includes("destination ")) {
    newState.destination = query.replace(/^to\s+/i, "").replace(/^driving to\s+/i, "").replace(/^destination\s+/i, "").trim();
  } else if (q.startsWith("from ") || q.includes("pickup ")) {
    newState.origin = query.replace(/^from\s+/i, "").replace(/^pickup\s+/i, "").trim();
  } else {
    const fromToMatch = q.match(/from\s+([a-z0-9\s]+?)\s+to\s+([a-z0-9\s]+?)(?=\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
    if (fromToMatch) {
      newState.origin = fromToMatch[1].trim();
      newState.destination = fromToMatch[2].trim();
    } else {
      const toMatch = q.match(/to\s+([a-z0-9\s]+?)(?=\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
      if (toMatch && !newState.destination) {
        newState.destination = toMatch[1].trim();
      }
      const fromMatch = q.match(/from\s+([a-z0-9\s]+?)(?=\s+to|\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
      if (fromMatch && !newState.origin) {
        newState.origin = fromMatch[1].trim();
      }
    }
  }

  // 3.5 Fallback Standalone Location Entity Assignment
  if (!newState.destination && !isConversationalOrCommandPhrase(query) && q.length > 1) {
    const isYesNo = q.includes("yes") || q.includes("no") || q.includes("correct") || q.includes("confirm");
    if (!isYesNo) {
      const cleanedPlace = query
        .replace(/^to\s+/i, "")
        .replace(/^from\s+/i, "")
        .replace(/^going to\s+/i, "")
        .replace(/^traveling to\s+/i, "")
        .replace(/^driving to\s+/i, "")
        .replace(/^destination\s+/i, "")
        .replace(/^pickup\s+/i, "")
        .trim();

      if (cleanedPlace.length > 1) {
        newState.destination = cleanedPlace;
        if (!newState.intent) {
          newState.intent = "FIND_RIDE";
        }
      }
    }
  }

  // 4. Extract Departure/Travel Time
  const timeMatch = q.match(/(\d{1,2}(?:[\s:]\d{2})?\s*(?:am|pm)?)/i);
  if (timeMatch && !timeMatch[0].includes("202")) {
    const formatted = formatRawTimeTo12Hour(timeMatch[0]);
    if (formatted) {
      newState.time = formatted;
    }
  }

  // 5. Extract Date
  if (q.includes("tomorrow")) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    newState.date = tomorrow.toISOString().split("T")[0];
  } else if (q.includes("today")) {
    newState.date = "Today";
  }

  // 6. Extract Seats
  if (q.includes("2 seats") || q.includes("two seats") || q === "2") newState.seats = 2;
  else if (q.includes("3 seats") || q.includes("three seats") || q === "3") newState.seats = 3;
  else if (q.includes("1 seat") || q.includes("one seat") || q === "1") newState.seats = 1;

  return newState;
};

// Main Conversational Engine Logic
export const runMiloConversationalEngine = (
  userText: string,
  sessionState: MiloSessionState,
  currentUser: Employee,
  rides: Ride[],
  commuteRequests: CommuteRequest[],
  employees: Employee[],
  hasAcceptedTerms: boolean
): MiloEngineResult => {
  const updatedState = extractMiloSlots(userText, sessionState, currentUser);
  const q = userText.toLowerCase().trim();

  // Commercial Term Safety Boundary
  if (q.includes("cab") || q.includes("taxi") || q.includes("fare") || q.includes("hire driver") || q.includes("payout")) {
    return {
      text: "🤖 **MILO Safety Notice:** EcoRide is a voluntary employee-to-employee carpooling facility for corporate sustainability. We do not provide commercial taxi, cab, or fare-based transit services.",
      updatedState,
      suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
    };
  }

  // 0. LOCATION CONFIRMATION LOOP HANDLING
  if (updatedState.pendingLocationConfirmation) {
    const pending = updatedState.pendingLocationConfirmation;

    if (q.includes("yes") || q.includes("correct") || q.includes("confirm") || q.includes("yeah") || q.includes("right") || q.includes("that's it") || q.includes("looks good") || q.includes("accept")) {
      if (pending.slotType === "destination") {
        updatedState.destination = pending.resolvedAddress;
      } else {
        updatedState.origin = pending.resolvedAddress;
      }
      if (!updatedState.intent) {
        updatedState.intent = "FIND_RIDE";
      }
      updatedState.pendingLocationConfirmation = null;
    } else if (q.includes("no") || q.includes("wrong") || q.includes("change") || q.includes("re-enter") || q.includes("different") || q.includes("cancel")) {
      updatedState.pendingLocationConfirmation = null;
      return {
        text: `🤖 Got it! Please type or speak the exact place name again and I will verify it on Google Maps for you.`,
        updatedState,
        suggestedPrompts: ["To GIFT City", "To Office", "To Bopal"]
      };
    }
  }

  // 0.5 TIME RE-CONFIRMATION LOOP HANDLING
  if (updatedState.pendingTimeConfirmation) {
    const pendingT = updatedState.pendingTimeConfirmation;
    if (q.includes("yes") || q.includes("confirm") || q.includes("correct") || q.includes("yeah") || q.includes("right") || q.includes("that's it")) {
      updatedState.time = pendingT.formattedTime;
      updatedState.pendingTimeConfirmation = null;
      if (updatedState.confirmationData) {
        if (updatedState.pendingConfirmation === "COMMUTE_REQUEST") {
          updatedState.confirmationData.desiredTime = pendingT.formattedTime;
        } else if (updatedState.pendingConfirmation === "OFFER") {
          updatedState.confirmationData.departureTime = pendingT.formattedTime;
        }
      }
    } else if (q.includes("no") || q.includes("change") || q.includes("re-enter") || q.includes("different")) {
      updatedState.pendingTimeConfirmation = null;
      updatedState.time = null;
      return {
        text: `🤖 No problem! Please select or type your preferred departure time below:`,
        updatedState,
        actionCard: {
          type: "TIME_EDIT_PICKER",
          data: { currentTime: sessionState.time || "08:30 AM" }
        },
        suggestedPrompts: ["7:30 AM", "8:15 AM", "9:00 AM", "5:30 PM", "6:15 PM", "7:00 PM"]
      };
    }
  }

  // 0.6 EDIT TIME PROMPT HANDLING
  if (q.includes("edit time") || q.includes("change time") || q.includes("modify time")) {
    updatedState.time = null;
    return {
      text: `⏰ **Select or Type Departure Time:**\n\nPick a time below or type your custom departure time *(e.g. 7:45 AM, 9:15 AM, 5:30 PM, 6:15 PM)*:`,
      updatedState,
      actionCard: {
        type: "TIME_EDIT_PICKER",
        data: { currentTime: sessionState.time || "08:30 AM" }
      },
      suggestedPrompts: ["7:30 AM", "8:15 AM", "9:00 AM", "5:30 PM", "6:15 PM", "7:00 PM"]
    };
  }

  // 0.7 EDIT VEHICLE PROMPT HANDLING
  if (q.includes("edit vehicle") || q.includes("change vehicle") || q.includes("change car")) {
    updatedState.selectedVehicle = null;
    const userVehicles = (currentUser?.vehicles && currentUser.vehicles.length > 0)
      ? currentUser.vehicles
      : [
          { type: "Electric", model: "Tesla Model 3", plateNumber: "EV-770" },
          { type: "Electric", model: "Hyundai Ioniq 5", plateNumber: "EV-502" }
        ];
    const vehiclePrompts = userVehicles.map(v => `🚘 ${v.model} (${v.plateNumber || "EV-770"})`);

    return {
      text: `🤖 Which vehicle will you be driving today, **${currentUser.name}**?`,
      updatedState,
      suggestedPrompts: vehiclePrompts
    };
  }

  // 0.8 EDIT PICKUP PROMPT HANDLING
  if (q.includes("edit pickup") || q.includes("change pickup") || q.includes("modify pickup")) {
    updatedState.origin = null;
    const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
    const dynamicPrompts = frequentLocations.map(loc => `From ${loc}`);

    return {
      text: `🤖 What is your updated **pickup location**?`,
      updatedState,
      suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["From Bopal", "From Indiranagar", "From South Bopal"]
    };
  }

  // 1. GREETINGS & PLEASANTRIES
  if (updatedState.intent === "GREETING") {
    if (q.includes("thanks") || q.includes("thank you")) {
      return {
        text: `🤖 You're very welcome, **${currentUser.name}**! Happy green commuting! 🌱`,
        updatedState,
        suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "📅 My Rides"]
      };
    }
    if (q.includes("how are you")) {
      return {
        text: `🤖 I'm doing great and ready to optimize your corporate commutes, **${currentUser.name}**! How can I help you today?`,
        updatedState,
        suggestedPrompts: ["Find me a ride to GIFT City", "I am driving to Office", "Show my ESG impact"]
      };
    }
    if (q.includes("who are you") || q.includes("what can you do")) {
      return {
        text: `🤖 I'm **MILO** (Mobility Intelligence & Logistics Optimizer), your smart EcoRide companion!\n\nI can:\n• Find & match co-commuters for your route\n• Offer & publish ride schedules\n• Track your ESG credits & carbon savings\n• Verify 4-digit boarding PINs & emergency SOS`,
        updatedState,
        suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "🌿 Show my ESG score", "📅 My Rides"]
      };
    }
    return {
      text: `🤖 Hi **${currentUser.name}**! 👋 Tell me where you'd like to travel or if you're offering a ride today!`,
      updatedState,
      suggestedPrompts: ["Find me a ride to GIFT City tomorrow at 8:30", "I am driving from Bopal at 8 AM", "Show my rides"]
    };
  }

  // 2. ESG & CARBON IMPACT INTENT
  if (updatedState.intent === "ESG_IMPACT") {
    const co2Saved = currentUser.carbonSaved || 14.2;
    const credits = currentUser.esgScore || 120;
    const trees = Math.max(1, Math.round(co2Saved / 2.5));
    const rank = currentUser.rank || 4;

    return {
      text: `🌿 **Your Sustainability Audit Report:**\n\n• **CO2 Offset**: **${co2Saved} kg**\n• **ESG Credits**: **${credits} pts**\n• **Trees Planted Equivalent**: **${trees} 🌲**\n• **Department Rank**: **#${rank}**\n\nEvery shared ride directly reduces scope-3 commuter emissions!`,
      updatedState,
      actionCard: {
        type: "ESG_REPORT",
        data: { co2Saved, credits, trees, rank, name: currentUser.name }
      },
      suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "📅 My Rides"]
    };
  }

  // 3. COLLEAGUE SPECIFIC RIDE SEARCH INTENT
  if (updatedState.intent === "COLLEAGUE_SEARCH" && updatedState.targetColleagueName) {
    const nameToMatch = updatedState.targetColleagueName.toLowerCase();
    const colleagueRides = rides.filter(
      r => r.hostName.toLowerCase().includes(nameToMatch) && r.status === "Published" && r.seatsAvailable > 0
    );

    if (colleagueRides.length > 0) {
      return {
        text: `🤖 I found **${colleagueRides.length} active ride(s)** hosted by **${updatedState.targetColleagueName}**:`,
        updatedState,
        actionCard: {
          type: "COLLEAGUE_RIDES",
          data: { colleagueName: updatedState.targetColleagueName, rides: colleagueRides }
        },
        suggestedPrompts: [`Join ${updatedState.targetColleagueName}'s ride`, "🚗 Find another Ride"]
      };
    } else {
      return {
        text: `🤖 **${updatedState.targetColleagueName}** does not have any active published rides at the moment.\n\nWould you like me to post a pickup request so they get notified when they post a ride?`,
        updatedState,
        suggestedPrompts: ["Post pickup request", "🚗 Search all rides", "➕ Offer a Ride"]
      };
    }
  }

  // 4. EMERGENCY SOS INTENT
  if (updatedState.intent === "EMERGENCY") {
    return {
      text: "🚨 **EMERGENCY ASSISTANCE PROTOCOL**\n\nIf you are in immediate physical danger, please contact local emergency services (112 / Police) immediately.\n\nFor active ride security, click below to trigger instant SOS alert to corporate security.",
      updatedState,
      actionCard: {
        type: "EMERGENCY_ALERT",
        data: {}
      },
      suggestedPrompts: ["🛡️ Safety Policy", "📅 My Rides"]
    };
  }

  // 5. SAFETY & LEGAL TERMS FAQ INTENT
  if (updatedState.intent === "SAFETY_FAQ") {
    return {
      text: "🛡️ **Safety & Liability Terms Summary:**\n\n• **Employee Carpooling**: Voluntary co-commutes between verified corporate employees.\n• **4-Digit Boarding PIN**: Verified before departure.\n• **Live SOS & GPS**: Real-time location sharing enabled.",
      updatedState,
      actionCard: {
        type: "SAFETY_TERMS_REQUIRED",
        data: { hasAccepted: hasAcceptedTerms }
      },
      suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "📅 My Rides"]
    };
  }

  // 6. REQUEST_RIDE INTENT - DEDICATED STEP-BY-STEP PICKUP REQUEST BUILDER
  if (updatedState.intent === "REQUEST_RIDE") {
    // Step 1: Destination
    if (!updatedState.destination) {
      const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
      const dynamicPrompts = frequentLocations.map(loc => `To ${loc}`);

      return {
        text: `🤖 Sure **${currentUser.name}**! Where are you traveling to?\n\nSelect from your frequent destinations or type any location below:`,
        updatedState,
        suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["To GIFT City", "To Office", "To South Bopal"]
      };
    }

    // Step 2: Pickup Location
    if (!updatedState.origin) {
      const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
      const dynamicPrompts = frequentLocations.map(loc => `From ${loc}`);

      return {
        text: `🤖 Where would you like to be picked up from?`,
        updatedState,
        suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["From Bopal", "From Indiranagar", "From South Bopal"]
      };
    }

    // Step 3: Departure Time & Date
    if (!updatedState.time) {
      return {
        text: `🤖 What time would you like to depart from **${updatedState.origin}**?\n\nSelect a time below or type your custom departure time *(e.g. 7:45 AM, 9:15 AM)*:`,
        updatedState,
        actionCard: {
          type: "TIME_EDIT_PICKER",
          data: { currentTime: "08:30 AM" }
        },
        suggestedPrompts: ["7:30 AM", "8:15 AM", "9:00 AM", "5:30 PM", "6:15 PM", "7:00 PM"]
      };
    }

    // Step 4: Seats Needed
    if (!updatedState.seats) {
      return {
        text: `🤖 How many seats do you need for your ride?`,
        updatedState,
        suggestedPrompts: ["1 seat", "2 seats", "3 seats"]
      };
    }

    // Step 5: Summary Verification Card
    const requestDraft = {
      pickup: updatedState.origin,
      destination: updatedState.destination,
      desiredTime: updatedState.time || "08:30 AM",
      rideDate: updatedState.date || "Today",
      seatsNeeded: updatedState.seats || 1
    };

    updatedState.flowStep = "CONFIRM_REQUEST";
    updatedState.pendingConfirmation = "COMMUTE_REQUEST";
    updatedState.confirmationData = requestDraft;

    return {
      text: `🤖 Here is your pickup request summary for verification:\n\n📍 **Destination:** ${requestDraft.destination}\n📍 **Pickup Location:** ${requestDraft.pickup}\n⏰ **Departure Time:** ${requestDraft.desiredTime} (${requestDraft.rideDate})\n💺 **Seats Needed:** ${requestDraft.seatsNeeded} seat\n\nWould you like me to publish this request now?`,
      updatedState,
      actionCard: {
        type: "REQUEST_CONFIRMATION",
        data: requestDraft
      },
      suggestedPrompts: ["Post Pickup Request", "✏️ Edit Time", "✏️ Edit Pickup", "Cancel"]
    };
  }

  // 6.5 FIND_RIDE INTENT - INTUITIVE STEP-BY-STEP RIDE SEARCH
  if (updatedState.intent === "FIND_RIDE") {
    // Step 0: Destination not set
    if (!updatedState.destination) {
      const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
      const dynamicPrompts = frequentLocations.map(loc => `To ${loc}`);

      return {
        text: `🤖 Sure **${currentUser.name}**! Where are you traveling to?\n\nSelect from your frequent destinations or type any location below:`,
        updatedState,
        suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["To GIFT City", "To Office", "To South Bopal"]
      };
    }

    // Step 1: Ask if user wants to find a ride for today
    if (updatedState.destination && !updatedState.flowStep && !updatedState.time && !updatedState.date) {
      updatedState.flowStep = "ASK_SEARCH_TODAY";
      return {
        text: `🤖 Great! Would you like me to find an active ride to **${updatedState.destination}** for today?`,
        updatedState,
        suggestedPrompts: ["✅ Yes, find a ride for today", "📅 Specify custom time & date"]
      };
    }

    // Step 2: Ride search execution
    if (updatedState.flowStep === "ASK_SEARCH_TODAY" || (q.includes("find a ride for today") || q.includes("yes, find") || q.includes("search today"))) {
      if (q.includes("yes") || q.includes("find a ride for today") || q.includes("search today") || q === "yes") {
        updatedState.date = "Today";
        updatedState.time = updatedState.time || "08:30 AM";
      }

      const destLower = (updatedState.destination || "").toLowerCase();
      const availableRides = rides.filter(
        r => r.hostId !== currentUser.id && r.status === "Published" && r.seatsAvailable > 0 &&
             (destLower === "" || (r.destination || "").toLowerCase().includes(destLower) || destLower.includes((r.destination || "").toLowerCase()))
      );

      const matchesWithScore = availableRides.map(r => ({
        ride: r,
        score: calculateRideMatchScore(r, updatedState.origin, updatedState.destination, updatedState.time)
      })).sort((a, b) => b.score - a.score);

      if (matchesWithScore.length > 0) {
        updatedState.flowStep = null;
        const topMatches = matchesWithScore.slice(0, 3);
        return {
          text: `🤖 Found **${matchesWithScore.length} matching ride(s)** to **${updatedState.destination}** around ${updatedState.time || "8:30 AM"}:`,
          updatedState,
          actionCard: {
            type: "RIDE_MATCHES",
            data: { matches: topMatches, origin: updatedState.origin || "Nearby", destination: updatedState.destination }
          },
          suggestedPrompts: ["🚗 View Top Match", "➕ Offer my own Ride", "📅 My Rides"]
        };
      } else {
        // Fallback: No matching rides found! Offer to build pickup request
        updatedState.flowStep = "NO_RIDES_FALLBACK";
        return {
          text: `🤖 No active rides are available to **${updatedState.destination}** at the moment.\n\nWould you like me to post a **pickup & drop request** for you so nearby colleague drivers get notified when they post a ride?`,
          updatedState,
          suggestedPrompts: ["✅ Yes, post pickup request", "❌ No, thanks"]
        };
      }
    }

    // Step 3: Handle Fallback "NO_RIDES_FALLBACK" user decision
    if (updatedState.flowStep === "NO_RIDES_FALLBACK") {
      if (q.includes("yes") || q.includes("post pickup request") || q.includes("pickup request")) {
        updatedState.flowStep = "BUILDING_REQUEST";
        if (!updatedState.origin) {
          const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
          const dynamicPrompts = frequentLocations.map(loc => `From ${loc}`);

          return {
            text: `🤖 Great! What is your **pickup location**?`,
            updatedState,
            suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["From Bopal", "From Indiranagar", "From South Bopal"]
          };
        }
      } else if (q.includes("no") || q.includes("thanks") || q.includes("cancel")) {
        updatedState.flowStep = null;
        return {
          text: `🤖 Alright! Let me know whenever you'd like to search or offer another ride!`,
          updatedState,
          suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "📅 My Rides"]
        };
      }
    }

    // Step 4: Step-by-Step Request Builder (Check Pickup, Time, Date)
    if (updatedState.flowStep === "BUILDING_REQUEST" || updatedState.intent === "FIND_RIDE") {
      if (!updatedState.origin) {
        const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
        const dynamicPrompts = frequentLocations.map(loc => `From ${loc}`);

        return {
          text: `🤖 What is your **pickup location**?`,
          updatedState,
          suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["From Bopal", "From Indiranagar", "From South Bopal"]
        };
      }

      if (!updatedState.time) {
        return {
          text: `🤖 What time would you like to depart from **${updatedState.origin}**?\n\nSelect a time below or type your custom time *(e.g. 7:45 AM, 9:15 AM)*:`,
          updatedState,
          actionCard: {
            type: "TIME_EDIT_PICKER",
            data: { currentTime: "08:30 AM" }
          },
          suggestedPrompts: ["7:30 AM", "8:15 AM", "9:00 AM", "5:30 PM", "6:15 PM", "7:00 PM"]
        };
      }

      // All inputs collected! Show Verification Summary Card before posting
      const requestDraft = {
        pickup: updatedState.origin,
        destination: updatedState.destination,
        desiredTime: updatedState.time || "08:30 AM",
        rideDate: updatedState.date || "Today",
        seatsNeeded: updatedState.seats || 1
      };

      updatedState.flowStep = "CONFIRM_REQUEST";
      updatedState.pendingConfirmation = "COMMUTE_REQUEST";
      updatedState.confirmationData = requestDraft;

      return {
        text: `🤖 Here is your pickup request summary for verification:\n\n📍 **Destination:** ${requestDraft.destination}\n📍 **Pickup Location:** ${requestDraft.pickup}\n⏰ **Departure Time:** ${requestDraft.desiredTime} (${requestDraft.rideDate})\n💺 **Seats Needed:** ${requestDraft.seatsNeeded} seat\n\nWould you like me to publish this request now?`,
        updatedState,
        actionCard: {
          type: "REQUEST_CONFIRMATION",
          data: requestDraft
        },
        suggestedPrompts: ["Post Pickup Request", "✏️ Edit Time", "✏️ Edit Pickup", "Cancel"]
      };
    }
  }

  // 7. OFFER_RIDE INTENT - STEP-BY-STEP OFFER BUILDER WITH VEHICLE SELECTION
  if (updatedState.intent === "OFFER_RIDE") {
    // Step 1: Destination
    if (!updatedState.destination) {
      const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
      const dynamicPrompts = frequentLocations.map(loc => `Driving to ${loc}`);

      return {
        text: `🤖 Great **${currentUser.name}**! Where will you be driving to?\n\nSelect from your frequent destinations or type below:`,
        updatedState,
        suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["Driving to GIFT City", "Driving to Office"]
      };
    }

    // Step 2: Starting / Pickup location
    if (!updatedState.origin) {
      const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests);
      const dynamicPrompts = frequentLocations.map(loc => `From ${loc}`);

      return {
        text: `🤖 Driving to **${updatedState.destination}**. Where are you starting from?`,
        updatedState,
        suggestedPrompts: dynamicPrompts.length > 0 ? dynamicPrompts : ["From Bopal", "From Indiranagar"]
      };
    }

    // Step 3: Departure Time & Date
    if (!updatedState.time) {
      return {
        text: `🤖 Got it: **${updatedState.origin} → ${updatedState.destination}**. What time are you leaving?\n\nSelect a time below or type your custom departure time *(e.g. 7:45 AM, 9:15 AM)*:`,
        updatedState,
        actionCard: {
          type: "TIME_EDIT_PICKER",
          data: { currentTime: "08:30 AM" }
        },
        suggestedPrompts: ["7:30 AM", "8:15 AM", "9:00 AM", "5:30 PM", "6:15 PM", "7:00 PM"]
      };
    }

    // Step 4: Vehicle Selection from User Profile
    const userVehicles = (currentUser?.vehicles && currentUser.vehicles.length > 0)
      ? currentUser.vehicles
      : [
          { type: "Electric", model: "Tesla Model 3", plateNumber: "EV-770" },
          { type: "Electric", model: "Hyundai Ioniq 5", plateNumber: "EV-502" }
        ];

    if (!updatedState.selectedVehicle) {
      const vehiclePrompts = userVehicles.map(v => `🚘 ${v.model} (${v.plateNumber || "EV-770"})`);

      return {
        text: `🤖 Which vehicle will you be driving today, **${currentUser.name}**?`,
        updatedState,
        suggestedPrompts: vehiclePrompts
      };
    }

    // Step 5: Available Seats
    if (!updatedState.seats) {
      return {
        text: `🤖 How many passenger seats are available in your **${updatedState.selectedVehicle.model}**?`,
        updatedState,
        suggestedPrompts: ["1 seat", "2 seats", "3 seats"]
      };
    }

    // Step 6: Summary Verification Card
    const draftRide = {
      origin: updatedState.origin,
      destination: updatedState.destination,
      departureTime: updatedState.time,
      seats: updatedState.seats || 2,
      date: updatedState.date || "Today",
      vehicle: updatedState.selectedVehicle
    };

    updatedState.pendingConfirmation = "OFFER";
    updatedState.confirmationData = draftRide;

    return {
      text: `🤖 Here is your ride offer summary for verification:\n\n🚘 **Vehicle:** ${draftRide.vehicle.model} (${draftRide.vehicle.type} • ${draftRide.vehicle.plateNumber || "EV-770"})\n📍 **Route:** ${draftRide.origin} → ${draftRide.destination}\n⏰ **Departure Time:** ${draftRide.departureTime} (${draftRide.date})\n💺 **Seats Available:** ${draftRide.seats} seats\n\nWould you like me to publish this ride now?`,
      updatedState,
      actionCard: {
        type: "OFFER_CONFIRMATION",
        data: draftRide
      },
      suggestedPrompts: ["Publish Ride Offer", "✏️ Edit Time", "✏️ Edit Vehicle", "Cancel"]
    };
  }

  // 8. MY_RIDES INTENT
  if (updatedState.intent === "MY_RIDES") {
    const userMatch = (r: Ride) => {
      const isHost = r.hostId === currentUser.id || (r.hostName && r.hostName.toLowerCase() === currentUser.name.toLowerCase());
      const isPassenger = (r.passengers || []).includes(currentUser.id) ||
                          ((r as any).passengerNames || []).some((n: string) => n.toLowerCase() === currentUser.name.toLowerCase());
      return isHost || isPassenger;
    };

    const myRidesList = rides.filter(r => {
      const isUserInvolved = userMatch(r);
      const isActiveStatus = r.status !== "Completed" && r.status !== "Cancelled";
      return isUserInvolved && isActiveStatus;
    }).sort((a, b) => {
      const msA = parseRideDateTimeToMs(a.rideDate, a.departureTime);
      const msB = parseRideDateTimeToMs(b.rideDate, b.departureTime);
      return (msA || 0) - (msB || 0);
    });

    const myRequestsList = commuteRequests.filter(cr => {
      const isRequester = cr.requesterId === currentUser.id || (cr.requesterName && cr.requesterName.toLowerCase() === currentUser.name.toLowerCase());
      const isActiveStatus = cr.status !== "Completed" && cr.status !== "Fulfilled" && cr.status !== "Cancelled";
      return isRequester && isActiveStatus;
    }).sort((a, b) => {
      const msA = parseRideDateTimeToMs(a.rideDate, a.desiredTime);
      const msB = parseRideDateTimeToMs(b.rideDate, b.desiredTime);
      return (msA || 0) - (msB || 0);
    });

    const totalUpcoming = myRidesList.length + myRequestsList.length;

    if (totalUpcoming === 0) {
      return {
        text: `🤖 You currently have no active upcoming rides scheduled, **${currentUser.name}**.\n\nWould you like to **Find a Ride** or **Offer a Ride**?`,
        updatedState,
        suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
      };
    }

    return {
      text: `🤖 Here is your active ride schedule (**${totalUpcoming} upcoming**):`,
      updatedState,
      actionCard: {
        type: "MY_RIDES_LIST",
        data: { rides: myRidesList, requests: myRequestsList }
      },
      suggestedPrompts: ["🚗 Find another Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
    };
  }

  // 9. CANCEL_RIDE INTENT
  if (updatedState.intent === "CANCEL_RIDE") {
    const activeRide = rides.find(r => {
      const isHost = r.hostId === currentUser.id || (r.hostName && r.hostName.toLowerCase() === currentUser.name.toLowerCase());
      const isPassenger = (r.passengers || []).includes(currentUser.id) ||
                          ((r as any).passengerNames || []).some((n: string) => n.toLowerCase() === currentUser.name.toLowerCase());
      return (isHost || isPassenger) && r.status !== "Cancelled" && r.status !== "Completed";
    });

    if (!activeRide) {
      return {
        text: "🤖 You have no active upcoming rides to cancel.",
        updatedState,
        suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride"]
      };
    }

    updatedState.pendingConfirmation = "CANCEL";
    updatedState.confirmationData = activeRide;

    return {
      text: `🤖 I found your upcoming ride:\n\n🚗 **${activeRide.pickup} → ${activeRide.destination}**\n📅 **${activeRide.rideDate}** at **${activeRide.departureTime}**\n\nDo you confirm you want to cancel this ride?`,
      updatedState,
      actionCard: {
        type: "CANCEL_CONFIRMATION",
        data: activeRide
      },
      suggestedPrompts: ["Yes, Cancel Ride", "Keep Ride"]
    };
  }

  // Default Warm Conversational Greeting
  return {
    text: `🤖 Hi **${currentUser.name}**! I'm **MILO** (Mobility Intelligence & Logistics Optimizer).\n\nTell me where you're going and when you'd like to travel. I'll find the best matching rides for you!`,
    updatedState,
    suggestedPrompts: [
      "Find me a ride to GIFT City tomorrow at 8:30",
      "I am driving from Bopal to GIFT City at 8 AM",
      "Show my ESG impact 🌿",
      "Show my rides 📅"
    ]
  };
};
