import { Ride, CommuteRequest, Employee, RideProposal } from "@/context/StateContext";
import { findSmartMatchesForDriver } from "@/utils/routeMatching";

export interface MiloActionCard {
  type: "RIDE_CARD" | "COMMUTE_REQ_CARD" | "ESG_STATS" | "SAFETY_FAQ";
  data: any;
}

export interface MiloMessage {
  id: string;
  sender: "user" | "milo";
  text: string;
  timestamp: string;
  actionCard?: MiloActionCard;
  suggestedPrompts?: string[];
}

export const MILO_INITIAL_PROMPTS = [
  "🚗 Find ride for tomorrow morning",
  "⚡ How much CO₂ have I saved?",
  "📍 Match nearby colleagues",
  "🛡️ What is the safety policy?"
];

export const processMiloQuery = (
  query: string,
  currentUser: Employee,
  rides: Ride[],
  commuteRequests: CommuteRequest[],
  employees: Employee[],
  rideProposals: RideProposal[]
): MiloMessage => {
  const q = query.toLowerCase().trim();
  const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const msgId = `milo-msg-${Date.now()}`;

  // 1. ESG & Carbon Savings Queries
  if (q.includes("co2") || q.includes("carbon") || q.includes("esg") || q.includes("credit") || q.includes("saved") || q.includes("tree")) {
    const carbonSaved = currentUser.carbonSaved || 0.0;
    const credits = currentUser.credits || 0;
    const esgScore = currentUser.esgScore || 0;
    const trees = (carbonSaved / 8.3).toFixed(1); // Avg tree absorbs ~8.3kg CO2/year

    return {
      id: msgId,
      sender: "milo",
      text: `Here is your real-time ESG & Carbon Offset Report, **${currentUser.name}**!\n\n🌿 **Carbon Saved:** \`${carbonSaved} kg CO₂\`\n⚡ **ESG Credits Balance:** \`${credits} Credits\`\n🏆 **ESG Rating:** \`${esgScore}/100\`\n🌲 **Eco-Impact:** Equivalent to planting \`${trees} trees\` this year!`,
      timestamp: nowStr,
      actionCard: {
        type: "ESG_STATS",
        data: { carbonSaved, credits, esgScore, trees }
      },
      suggestedPrompts: [
        "🏆 Who is top on the leaderboard?",
        "🚗 Find ride to office",
        "🛡️ What is the safety policy?"
      ]
    };
  }

  // 2. Leaderboard & Department Queries
  if (q.includes("leaderboard") || q.includes("rank") || q.includes("top") || q.includes("department")) {
    const sortedEmps = [...employees].sort((a, b) => b.carbonSaved - a.carbonSaved);
    const userRank = sortedEmps.findIndex(e => e.id === currentUser.id) + 1;
    const topEmp = sortedEmps[0];

    return {
      id: msgId,
      sender: "milo",
      text: `🏆 **Corporate Green Commuter Leaderboard**\n\nYour current rank: **#${userRank}** out of ${employees.length} corporate commuters.\n\n🥇 **Top Green Champion:** ${topEmp.name} (${topEmp.department}) with \`${topEmp.carbonSaved} kg CO₂\` saved!\n\nKeep sharing rides to climb the leaderboard and unlock exclusive ESG Badges!`,
      timestamp: nowStr,
      suggestedPrompts: [
        "⚡ How much CO₂ have I saved?",
        "🚗 Find ride for tomorrow",
        "📍 Match nearby colleagues"
      ]
    };
  }

  // 3. Safety Policy & Liability FAQs
  if (q.includes("safety") || q.includes("policy") || q.includes("liability") || q.includes("terms") || q.includes("emergency") || q.includes("female") || q.includes("cost") || q.includes("pin")) {
    let answerText = "🛡️ **EcoRide Safety & Participation Policy Highlights:**\n\n";

    if (q.includes("female") || q.includes("women")) {
      answerText += "👩 **Female-Only Rides:** Female hosts can restrict rides strictly to female colleagues. Non-female accounts are automatically blocked from joining.";
    } else if (q.includes("emergency") || q.includes("sos")) {
      answerText += "🚨 **Emergency SOS & Live Tracking:** During active rides, 1-tap Emergency SOS triggers instant alerts to corporate security and designated emergency contacts with real-time GPS coords.";
    } else if (q.includes("pin")) {
      answerText += "🔢 **Boarding PIN Verification:** Every ride requires a 4-digit PIN verification before departure to ensure passenger identity and safety.";
    } else if (q.includes("cost") || q.includes("fuel")) {
      answerText += "💼 **Corporate Facility Policy:** EcoRide is a non-commercial voluntary employee carpooling facility provided for corporate sustainability.";
    } else {
      answerText += "• **Verified Corporate ID**: Only verified employees from corporate domains can access the platform.\n• **4-Digit Boarding PIN**: Identity verification required before departure.\n• **Live SOS & Tracking**: Instant emergency sharing with corporate security.\n• **24-Section Liability Terms**: Governed by corporate participation terms.";
    }

    return {
      id: msgId,
      sender: "milo",
      text: answerText,
      timestamp: nowStr,
      actionCard: {
        type: "SAFETY_FAQ",
        data: {}
      },
      suggestedPrompts: [
        "🚗 Find ride for tomorrow morning",
        "⚡ How much CO₂ have I saved?",
        "📍 Match nearby colleagues"
      ]
    };
  }

  // 4. Ride Search / Match Queries
  if (q.includes("find") || q.includes("ride") || q.includes("search") || q.includes("go") || q.includes("office") || q.includes("tomorrow") || q.includes("morning")) {
    const availableRides = rides.filter(r => r.hostId !== currentUser.id && r.status === "Published" && (r.passengers?.length || 0) < r.seatsTotal);

    if (availableRides.length > 0) {
      const topMatch = availableRides[0];
      return {
        id: msgId,
        sender: "milo",
        text: `🤖 I found **${availableRides.length} active ride offers** matching corporate routes!\n\nHere is the top recommended commute match hosted by **${topMatch.hostName}** (${topMatch.hostDept || "Operations"}):`,
        timestamp: nowStr,
        actionCard: {
          type: "RIDE_CARD",
          data: topMatch
        },
        suggestedPrompts: [
          "📍 Match nearby colleagues",
          "⚡ How much CO₂ have I saved?",
          "🛡️ What is the safety policy?"
        ]
      };
    } else {
      return {
        id: msgId,
        sender: "milo",
        text: `🤖 No direct published rides found matching your query right now. Would you like me to **post a pickup request** so nearby drivers driving your route get notified?`,
        timestamp: nowStr,
        suggestedPrompts: [
          "📍 Post a pickup request for 9 AM",
          "⚡ How much CO₂ have I saved?",
          "🛡️ Safety FAQs"
        ]
      };
    }
  }

  // 5. Colleague Match / Pickup Request Queries
  if (q.includes("match") || q.includes("colleague") || q.includes("pickup") || q.includes("post") || q.includes("request")) {
    const pendingReqs = commuteRequests.filter(c => c.status === "Pending" && c.requesterId !== currentUser.id);

    if (pendingReqs.length > 0) {
      const topReq = pendingReqs[0];
      return {
        id: msgId,
        sender: "milo",
        text: `📍 Found **${pendingReqs.length} colleague pickup requests** along corporate routes!\n\nHere is a request from **${topReq.requesterName}** (${topReq.requesterDept}) looking for a lift to **${topReq.destination}**:`,
        timestamp: nowStr,
        actionCard: {
          type: "COMMUTE_REQ_CARD",
          data: topReq
        },
        suggestedPrompts: [
          "🚗 Find ride to office",
          "⚡ My ESG Credits",
          "🛡️ Safety Policy"
        ]
      };
    } else {
      return {
        id: msgId,
        sender: "milo",
        text: `📍 No pending colleague requests found right now. You can publish a new ride offer using **"Offer a Ride"** on the Find & Offer tab!`,
        timestamp: nowStr,
        suggestedPrompts: [
          "🚗 Find ride for tomorrow",
          "⚡ How much CO₂ have I saved?",
          "🛡️ What is the safety policy?"
        ]
      };
    }
  }

  // Fallback General Response
  return {
    id: msgId,
    sender: "milo",
    text: `🤖 Hi **${currentUser.name}**! I'm **MILO**, your EcoRide AI Assistant.\n\nI can help you:\n• **Find & Join Rides**: Search available corporate carpools.\n• **Match Colleagues**: Find coworkers requesting lifts on your route.\n• **Track ESG & Carbon**: View real-time CO₂ savings & ESG credits.\n• **Safety Policy Q&A**: Get instant answers on corporate ride-sharing terms.\n\nTry asking me a question below or pick a prompt!`,
    timestamp: nowStr,
    suggestedPrompts: MILO_INITIAL_PROMPTS
  };
};
