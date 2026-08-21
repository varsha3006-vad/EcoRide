import { Ride, CommuteRequest, Employee, RideProposal } from "@/context/StateContext";
import { findSmartMatchesForDriver } from "@/utils/routeMatching";
import { parseRideDateTimeToMs } from "@/utils/dateUtils";

export type MiloIntent =
  | "FIND_RIDE"
  | "OFFER_RIDE"
  | "MY_RIDES"
  | "HISTORY"
  | "CANCEL_RIDE"
  | "EDIT_RIDE"
  | "SAFETY_FAQ"
  | "EMERGENCY"
  | "UNKNOWN";

export interface MiloSessionState {
  intent: MiloIntent | null;
  origin: string | null;
  destination: string | null;
  date: string | null; // e.g. "2026-08-22" or "tomorrow"
  time: string | null; // e.g. "08:30 AM"
  seats: number | null;
  selectedRideId: string | null;
  pendingConfirmation: "OFFER" | "JOIN" | "CANCEL" | "EDIT" | null;
  confirmationData: any | null;
}

export interface MiloActionCardData {
  type: "RIDE_MATCHES" | "OFFER_CONFIRMATION" | "JOIN_CONFIRMATION" | "CANCEL_CONFIRMATION" | "MY_RIDES_LIST" | "SAFETY_TERMS_REQUIRED" | "EMERGENCY_ALERT";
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
  selectedRideId: null,
  pendingConfirmation: null,
  confirmationData: null,
};

// Helper: Calculate deterministic route & schedule Match Score % (0-100%)
export const calculateRideMatchScore = (
  ride: Ride,
  origin?: string | null,
  destination?: string | null,
  preferredTime?: string | null
): number => {
  let score = 70; // Base score for published corporate ride

  const ridePickup = (ride.pickup || "").toLowerCase();
  const rideDest = (ride.destination || "").toLowerCase();
  const reqPickup = (origin || "").toLowerCase();
  const reqDest = (destination || "").toLowerCase();

  // Destination match
  if (reqDest && (rideDest.includes(reqDest) || reqDest.includes(rideDest))) {
    score += 15;
  }
  // Pickup proximity
  if (reqPickup && (ridePickup.includes(reqPickup) || reqPickup.includes(ridePickup))) {
    score += 10;
  }
  // Vehicle bonus (EV/Hybrid)
  if (ride.vehicleType === "Electric") score += 5;

  return Math.min(98, score);
};

// Slot Extraction Engine
export const extractMiloSlots = (query: string, currentState: MiloSessionState): MiloSessionState => {
  const q = query.toLowerCase();
  const newState = { ...currentState };

  // Detect Intent
  if (q.includes("find") || q.includes("need a ride") || q.includes("search") || q.includes("join") || q.includes("catch a ride")) {
    newState.intent = "FIND_RIDE";
  } else if (q.includes("offer") || q.includes("driving") || q.includes("publish") || q.includes("give a ride") || q.includes("post a ride")) {
    newState.intent = "OFFER_RIDE";
  } else if (q.includes("my ride") || q.includes("my rides") || q.includes("upcoming") || q.includes("my schedule") || q.includes("my bookings") || q.includes("my trips") || q.includes("today's rides") || q.includes("tomorrow's rides") || q.includes("active rides")) {
    newState.intent = "MY_RIDES";
  } else if (q.includes("history") || q.includes("previous") || q.includes("past rides")) {
    newState.intent = "HISTORY";
  } else if (q.includes("cancel")) {
    newState.intent = "CANCEL_RIDE";
  } else if (q.includes("edit") || q.includes("change") || q.includes("modify")) {
    newState.intent = "EDIT_RIDE";
  } else if (q.includes("sos") || q.includes("emergency") || q.includes("help") || q.includes("police")) {
    newState.intent = "EMERGENCY";
  } else if (q.includes("safety") || q.includes("terms") || q.includes("policy") || q.includes("liability")) {
    newState.intent = "SAFETY_FAQ";
  }

  // Extract Origin & Destination patterns (e.g. "from Bopal to GIFT City")
  const fromToMatch = q.match(/from\s+([a-z0-9\s]+?)\s+to\s+([a-z0-9\s]+?)(?=\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
  if (fromToMatch) {
    newState.origin = fromToMatch[1].trim();
    newState.destination = fromToMatch[2].trim();
  } else {
    // Check "to GIFT City"
    const toMatch = q.match(/to\s+([a-z0-9\s]+?)(?=\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
    if (toMatch && !newState.destination) {
      newState.destination = toMatch[1].trim();
    }
    // Check "from Bopal"
    const fromMatch = q.match(/from\s+([a-z0-9\s]+?)(?=\s+to|\s+tomorrow|\s+today|\s+at|\s+around|$)/i);
    if (fromMatch && !newState.origin) {
      newState.origin = fromMatch[1].trim();
    }
  }

  // Extract Time (e.g. "8:30", "8:00", "8 am", "6 pm")
  const timeMatch = q.match(/(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i);
  if (timeMatch && !timeMatch[0].includes("202")) {
    let t = timeMatch[0].toUpperCase().trim();
    if (!t.includes("AM") && !t.includes("PM")) {
      t += " AM";
    }
    newState.time = t;
  }

  // Extract Date
  if (q.includes("tomorrow")) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    newState.date = tomorrow.toISOString().split("T")[0];
  } else if (q.includes("today")) {
    newState.date = new Date().toISOString().split("T")[0];
  }

  // Extract Seats (e.g. "2 seats", "two seats", "1 seat")
  if (q.includes("2 seats") || q.includes("two seats")) newState.seats = 2;
  else if (q.includes("3 seats") || q.includes("three seats")) newState.seats = 3;
  else if (q.includes("1 seat") || q.includes("one seat")) newState.seats = 1;

  return newState;
};

// Main Conversational Logic Processor
export const runMiloConversationalEngine = (
  userText: string,
  sessionState: MiloSessionState,
  currentUser: Employee,
  rides: Ride[],
  commuteRequests: CommuteRequest[],
  employees: Employee[],
  hasAcceptedTerms: boolean
): MiloEngineResult => {
  const updatedState = extractMiloSlots(userText, sessionState);
  const q = userText.toLowerCase().trim();

  // Safety Boundary Guardrail: Commercial terms check
  if (q.includes("cab") || q.includes("taxi") || q.includes("fare") || q.includes("hire driver") || q.includes("payout")) {
    return {
      text: "🤖 **MILO Safety Notice:** EcoRide is an employee-to-employee voluntary carpooling facility for corporate sustainability. We do not provide commercial taxi, cab, or fare-based transit services.",
      updatedState,
      suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
    };
  }

  // 1. Emergency SOS Intent
  if (updatedState.intent === "EMERGENCY") {
    return {
      text: "🚨 **EMERGENCY ASSISTANCE PROTOCOL**\n\nIf you are in immediate physical danger, please contact local emergency services (112 / Police) immediately.\n\nFor active ride security, click below to trigger instant SOS alert to corporate security and emergency contacts.",
      updatedState,
      actionCard: {
        type: "EMERGENCY_ALERT",
        data: {}
      },
      suggestedPrompts: ["🛡️ Safety Policy", "📅 My Rides"]
    };
  }

  // 2. Safety & Legal Terms FAQ Intent
  if (updatedState.intent === "SAFETY_FAQ") {
    return {
      text: "🛡️ **Safety & Liability Terms Summary:**\n\n• **Employee Ride Sharing**: Rides are voluntary co-commutes between verified corporate employees.\n• **Non-Employer Transport**: The Employer does not provide transportation or guarantee routes.\n• **4-Digit Boarding PIN**: Boarding PIN required before departure.\n• **Live SOS & GPS**: Real-time location sharing enabled.",
      updatedState,
      actionCard: {
        type: "SAFETY_TERMS_REQUIRED",
        data: { hasAccepted: hasAcceptedTerms }
      },
      suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "📅 My Rides"]
    };
  }

  // 3. FIND_RIDE Intent Processing
  if (updatedState.intent === "FIND_RIDE") {
    // Check missing slots (Ask ONE question at a time)
    if (!updatedState.destination) {
      return {
        text: "🤖 Sure! Where are you traveling to? *(e.g. GIFT City, Manyata Tech Park, Whitefield)*",
        updatedState,
        suggestedPrompts: ["To GIFT City", "To Office", "To Manyata Tech Park"]
      };
    }

    if (!updatedState.origin) {
      return {
        text: `🤖 Got it, going to **${updatedState.destination}**. What area will you be starting from? *(e.g. Bopal, Indiranagar, Koramangala)*`,
        updatedState,
        suggestedPrompts: ["From Bopal", "From Indiranagar", "From South Bopal"]
      };
    }

    if (!updatedState.time && !updatedState.date) {
      return {
        text: `🤖 Perfect: **${updatedState.origin} → ${updatedState.destination}**. What time would you like to leave tomorrow?`,
        updatedState,
        suggestedPrompts: ["Around 8:30 AM", "Around 9:00 AM", "Around 6:00 PM"]
      };
    }

    // All slots ready -> Perform Deterministic Matching Search over real rides
    const availableRides = rides.filter(
      r => r.hostId !== currentUser.id && r.status === "Published" && r.seatsAvailable > 0
    );

    const matchesWithScore = availableRides.map(r => ({
      ride: r,
      score: calculateRideMatchScore(r, updatedState.origin, updatedState.destination, updatedState.time)
    })).sort((a, b) => b.score - a.score);

    if (matchesWithScore.length > 0) {
      const topMatches = matchesWithScore.slice(0, 3);
      const topScore = topMatches[0].score;

      return {
        text: `🤖 Got it! I'm looking for shared rides from **${updatedState.origin} → ${updatedState.destination}** ${updatedState.date ? "tomorrow" : ""} around ${updatedState.time || "8:30 AM"}.\n\nI found **${matchesWithScore.length} matching rides**. Here are the best matches:`,
        updatedState,
        actionCard: {
          type: "RIDE_MATCHES",
          data: { matches: topMatches, origin: updatedState.origin, destination: updatedState.destination }
        },
        suggestedPrompts: ["🚗 View Top Match", "➕ Offer my own Ride", "📅 My Rides"]
      };
    } else {
      // Alternative Suggestion (No exact match)
      return {
        text: `🤖 I couldn't find an exact published ride from **${updatedState.origin} → ${updatedState.destination}** right at that time.\n\nWould you like me to **post a colleague pickup request** so nearby drivers get notified?`,
        updatedState,
        suggestedPrompts: [
          `Post pickup request for ${updatedState.time || "8:30 AM"}`,
          "➕ Offer a Ride instead",
          "📅 My Rides"
        ]
      };
    }
  }

  // 4. OFFER_RIDE Intent Processing
  if (updatedState.intent === "OFFER_RIDE") {
    if (!updatedState.destination) {
      return {
        text: "🤖 Great! Where will you be driving to? *(e.g. GIFT City, EcoWorld, Whitefield)*",
        updatedState,
        suggestedPrompts: ["Driving to GIFT City", "Driving to Office"]
      };
    }

    if (!updatedState.origin) {
      return {
        text: `🤖 Driving to **${updatedState.destination}**. Where are you starting from?`,
        updatedState,
        suggestedPrompts: ["From Bopal", "From Indiranagar"]
      };
    }

    if (!updatedState.time) {
      return {
        text: `🤖 Got it: **${updatedState.origin} → ${updatedState.destination}**. What time are you leaving?`,
        updatedState,
        suggestedPrompts: ["Leaving at 8:00 AM", "Leaving at 8:30 AM", "Leaving at 6:00 PM"]
      };
    }

    // Confirmation screen before backend execution
    const draftRide = {
      origin: updatedState.origin,
      destination: updatedState.destination,
      departureTime: updatedState.time,
      seats: updatedState.seats || 2,
      date: updatedState.date || new Date().toISOString().split("T")[0]
    };

    updatedState.pendingConfirmation = "OFFER";
    updatedState.confirmationData = draftRide;

    return {
      text: `Great! I have configured your ride offer:\n\n🚗 **${draftRide.origin} → ${draftRide.destination}**\n📅 **${draftRide.date}** at **${draftRide.departureTime}**\n💺 **${draftRide.seats} seats available**\n\nWould you like me to publish this ride now?`,
      updatedState,
      actionCard: {
        type: "OFFER_CONFIRMATION",
        data: draftRide
      },
      suggestedPrompts: ["Publish Ride", "Cancel"]
    };
  }

  // 5. MY_RIDES Intent Processing
  if (updatedState.intent === "MY_RIDES") {
    const nowMs = Date.now() - 2 * 3600 * 1000; // Allow 2h buffer after departure time

    // Filter active rides (where user is Host or Passenger) and departure time is in future/active
    const myRidesList = rides.filter(r => {
      const isUserInvolved = r.hostId === currentUser.id || (r.passengers || []).includes(currentUser.id);
      const isActiveStatus = r.status === "Published" || r.status === "Created" || r.status === "Started";
      const rideMs = parseRideDateTimeToMs(r.rideDate, r.departureTime);
      return isUserInvolved && isActiveStatus && (rideMs === 0 || rideMs >= nowMs);
    }).sort((a, b) => {
      const timeA = parseRideDateTimeToMs(a.rideDate, a.departureTime);
      const timeB = parseRideDateTimeToMs(b.rideDate, b.departureTime);
      return timeA - timeB; // Earliest upcoming ride first
    });

    // Filter ONLY pending pickup requests (exclude matched/rejected/expired/cancelled requests)
    const myRequestsList = commuteRequests.filter(cr => {
      const isRequester = cr.requesterId === currentUser.id;
      const isPending = cr.status === "Pending";
      const reqMs = parseRideDateTimeToMs(cr.rideDate, cr.desiredTime);
      return isRequester && isPending && (reqMs === 0 || reqMs >= nowMs);
    }).sort((a, b) => {
      const timeA = parseRideDateTimeToMs(a.rideDate, a.desiredTime);
      const timeB = parseRideDateTimeToMs(b.rideDate, b.desiredTime);
      return timeA - timeB; // Earliest upcoming request first
    });

    const totalUpcoming = myRidesList.length + myRequestsList.length;

    if (totalUpcoming === 0) {
      return {
        text: "🤖 You currently have no active upcoming rides scheduled.\n\nWould you like to **Find a Ride** or **Offer a Ride**?",
        updatedState,
        suggestedPrompts: ["🚗 Find a Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
      };
    }

    return {
      text: `🤖 Here is your upcoming active ride schedule (${totalUpcoming}):`,
      updatedState,
      actionCard: {
        type: "MY_RIDES_LIST",
        data: { rides: myRidesList, requests: myRequestsList }
      },
      suggestedPrompts: ["🚗 Find another Ride", "➕ Offer a Ride", "🛡️ Safety Policy"]
    };
  }

  // 6. CANCEL_RIDE Intent Processing
  if (updatedState.intent === "CANCEL_RIDE") {
    const activeRide = rides.find(
      r => (r.hostId === currentUser.id || r.passengers.includes(currentUser.id)) && r.status !== "Cancelled" && r.status !== "Completed"
    );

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

  // Default Greeting / Conversational Fallback
  return {
    text: `🤖 Hi **${currentUser.name}**! I'm **MILO** (Mobility Intelligence & Logistics Optimizer).\n\nTell me where you're going and when you'd like to travel. I'll find the best matching rides for you!`,
    updatedState,
    suggestedPrompts: [
      "Find me a ride to GIFT City tomorrow at 8:30",
      "I am driving from Bopal to GIFT City at 8 AM",
      "Show my rides",
      "🛡️ Safety & Policy FAQs"
    ]
  };
};
