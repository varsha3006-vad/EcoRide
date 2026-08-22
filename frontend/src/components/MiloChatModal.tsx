"use client";

import React, { useState, useRef, useEffect } from "react";
import { useAppState, Ride, CommuteRequest, getDeterministicBoardingPin } from "@/context/StateContext";
import {
  runMiloConversationalEngine,
  extractMiloSlots,
  INITIAL_MILO_SESSION,
  MiloSessionState,
  MiloActionCardData,
  isConversationalOrCommandPhrase
} from "@/utils/miloIntentEngine";
import {
  Cpu, Send, Sparkles, ShieldCheck, Leaf, Car, Users, ArrowRight, CheckCircle2, User, Clock, MapPin, Mic, MicOff, Volume2, VolumeX, X, Minus, RotateCcw, AlertTriangle, HelpCircle, Check, Settings, Bell, Calendar, Plus, RefreshCw
} from "lucide-react";
import Link from "next/link";
import MandatoryTermsModal from "@/components/MandatoryTermsModal";
import { resolveLocationWithGoogleMaps, getUserFrequentLocations } from "@/utils/locationResolver";

interface MiloChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToWizard?: (wizard: "host" | "join" | "commute-request") => void;
}

interface MiloMessageThreadItem {
  id: string;
  sender: "user" | "milo";
  text: string;
  timestamp: string;
  actionCard?: MiloActionCardData;
  suggestedPrompts?: string[];
}

export const MiloChatModal: React.FC<MiloChatModalProps> = ({ isOpen, onClose, onNavigateToWizard }) => {
  const {
    currentUser,
    rides,
    commuteRequests,
    employees,
    hasAcceptedTerms,
    createRide,
    requestJoinRide,
    cancelRide,
    postCommuteRequest
  } = useAppState();

  const [sessionState, setSessionState] = useState<MiloSessionState>(INITIAL_MILO_SESSION);
  const [inputQuery, setInputQuery] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);

  const [messages, setMessages] = useState<MiloMessageThreadItem[]>([
    {
      id: "milo-welcome",
      sender: "milo",
      text: `🤖 Hi! I'm MILO.\n\nTell me where you're going and when you'd like to travel. I'll find the best matching rides for you.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedPrompts: [
        "Find me a ride",
        "Offer my ride",
        "My rides",
        "Today's rides",
        "Tomorrow's rides",
        "Cancel my ride"
      ]
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isTyping, isOpen]);

  if (!isOpen) return null;

  const handleResetConversation = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSessionState(INITIAL_MILO_SESSION);
    setMessages([
      {
        id: `milo-welcome-${Date.now()}`,
        sender: "milo",
        text: `🤖 Hi! I'm MILO.\n\nTell me where you're going and when you'd like to travel. I'll find the best matching rides for you.`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        suggestedPrompts: [
          "Find me a ride",
          "Offer my ride",
          "My rides",
          "Today's rides",
          "Tomorrow's rides",
          "Cancel my ride"
        ]
      }
    ]);
  };

  // Standard Voice Synthesis (Reverted to standard voice)
  const speakText = (text: string) => {
    if (!isVoiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;

    try {
      window.speechSynthesis.cancel();

      const plainText = text
        .replace(/[*_#`~]/g, "")
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1")
        .replace(/🤖|⚡|🌿|🏆|🌲|🚗|📍|🛡️|👩|🚨|🔢|💼|👋|💬/g, "");

      const utterance = new SpeechSynthesisUtterance(plainText);
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      utterance.lang = "en-US";

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn("Speech synthesis failed:", e);
    }
  };

  // Speech-to-Text microphone listening
  const startListening = () => {
    if (typeof window === "undefined") return;

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Voice speech recognition is not supported in this browser. Please use Google Chrome, Microsoft Edge, or Apple Safari.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.lang = "en-US";

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setIsListening(false);
        if (transcript) {
          handleSend(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        console.warn("Speech recognition error:", event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (e) {
      console.warn("Failed to start speech recognition:", e);
      setIsListening(false);
    }
  };

  const handleSend = (textToSend?: string) => {
    const query = textToSend || inputQuery;
    if (!query.trim()) return;

    const userMsg: MiloMessageThreadItem = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInputQuery("");
    setIsTyping(true);

    setTimeout(async () => {
      // Check if custom location resolution & confirmation loop is needed (universal support in normal chat)
      const inferredSlots = extractMiloSlots(query, sessionState, currentUser);
      const activeIntent = sessionState.intent || inferredSlots.intent || (sessionState.destination ? "FIND_RIDE" : null);

      const qLower = query.toLowerCase().trim();
      const isYesNoAnswer = qLower.includes("yes") || qLower.includes("no") || qLower.includes("correct") || qLower.includes("confirm");
      const isTriggerCommand = qLower.includes("find a ride") || qLower.includes("offer a ride") || qLower.includes("request a ride") || qLower.includes("find ride") || qLower.includes("search ride");
      const isConversational = isConversationalOrCommandPhrase(query);

      const needsDestination = (!sessionState.destination && !sessionState.pendingLocationConfirmation) &&
        (activeIntent === "FIND_RIDE" || activeIntent === "OFFER_RIDE" || activeIntent === "REQUEST_RIDE" || activeIntent === null);

      const needsOrigin = (activeIntent === "FIND_RIDE" || activeIntent === "OFFER_RIDE" || activeIntent === "REQUEST_RIDE") &&
        sessionState.destination && !sessionState.origin && !sessionState.pendingLocationConfirmation;

      if ((needsDestination || needsOrigin) && !isYesNoAnswer && !isTriggerCommand && !isConversational) {
        const rawPlace = query
          .replace(/^to\s+/i, "")
          .replace(/^from\s+/i, "")
          .replace(/^going to\s+/i, "")
          .replace(/^traveling to\s+/i, "")
          .replace(/^driving to\s+/i, "")
          .replace(/^destination\s+/i, "")
          .replace(/^pickup\s+/i, "")
          .trim();

        const frequentLocations = getUserFrequentLocations(currentUser, rides, commuteRequests).map(l => l.toLowerCase());
        const isFrequent = frequentLocations.some(fl => fl === rawPlace.toLowerCase() || rawPlace.toLowerCase() === `to ${fl}` || rawPlace.toLowerCase() === `from ${fl}`);

        if (!isFrequent && rawPlace.length > 2) {
          const slotType = needsDestination ? "destination" : "origin";
          const res = await resolveLocationWithGoogleMaps(rawPlace);

          if (res && res.resolvedAddress) {
            const updatedStateWithLoc: MiloSessionState = {
              ...sessionState,
              intent: activeIntent || "FIND_RIDE",
              pendingLocationConfirmation: {
                rawInput: rawPlace,
                resolvedAddress: res.resolvedAddress,
                slotType
              }
            };
            setSessionState(updatedStateWithLoc);

            const miloReply: MiloMessageThreadItem = {
              id: `milo-${Date.now()}`,
              sender: "milo",
              text: `🤖 I checked Google Maps for your query. I found:\n\n📍 **${res.resolvedAddress}**\n\nIs this the exact location you are traveling ${slotType === "destination" ? "to" : "from"}?`,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              actionCard: {
                type: "LOCATION_CONFIRMATION",
                data: res
              },
              suggestedPrompts: ["✅ Yes, that's correct", "❌ No, let me clarify"]
            };

            setMessages(prev => [...prev, miloReply]);
            setIsTyping(false);
            speakText(miloReply.text);
            return;
          }
        }
      }

      const result = runMiloConversationalEngine(
        query,
        sessionState,
        currentUser,
        rides,
        commuteRequests,
        employees,
        hasAcceptedTerms
      );

      setSessionState(result.updatedState);

      const miloReply: MiloMessageThreadItem = {
        id: `milo-${Date.now()}`,
        sender: "milo",
        text: result.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        actionCard: result.actionCard,
        suggestedPrompts: result.suggestedPrompts
      };

      setMessages(prev => [...prev, miloReply]);
      setIsTyping(false);
      speakText(result.text);
    }, 400);
  };

  const handleJoinRideAction = async (targetRide: Ride) => {
    if (!hasAcceptedTerms) {
      setShowTermsModal(true);
      return;
    }
    await requestJoinRide(targetRide.id, targetRide.pickup || "Main Entrance");
    onClose();
  };

  const handlePublishRideAction = async (draft: any) => {
    if (!hasAcceptedTerms) {
      setShowTermsModal(true);
      return;
    }
    const seats = draft.seats || 2;
    const vehicle = draft.vehicle || currentUser.vehicles?.[0] || { type: "Electric", model: "Tesla Model S", plateNumber: "EV-770" };

    await createRide({
      pickup: draft.origin,
      destination: draft.destination,
      rideDate: draft.date || "Today",
      departureTime: draft.departureTime,
      seatsTotal: seats,
      seatsAvailable: seats,
      vehicleType: vehicle.type || "Electric",
      vehicleModel: vehicle.model || "Tesla Model S",
      vehiclePlate: vehicle.plateNumber || "EV-770",
      recurring: false,
      city: "Bangalore",
      detourRadius: 3,
      co2Saved: 0.0,
      esgCredits: 0,
      luggageAllowed: true
    });

    const miloSuccess: MiloMessageThreadItem = {
      id: `milo-${Date.now()}`,
      sender: "milo",
      text: `🎉 **Ride Offer Published Successfully!**\n\nYour ride from **${draft.origin} → ${draft.destination}** in your **${vehicle.model}** at **${draft.departureTime}** is live now!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedPrompts: ["📅 View My Rides", "🚗 Find a Ride", "🌿 Show my ESG score"]
    };

    setMessages(prev => [...prev, miloSuccess]);
    setSessionState(INITIAL_MILO_SESSION);
    speakText(miloSuccess.text);
  };

  const handlePostCommuteRequestAction = async (draft: any) => {
    if (!hasAcceptedTerms) {
      setShowTermsModal(true);
      return;
    }
    if (postCommuteRequest) {
      await postCommuteRequest({
        pickup: draft.pickup || "Bopal",
        destination: draft.destination || "GIFT City",
        desiredTime: draft.desiredTime || "08:30 AM",
        rideDate: draft.rideDate || "Today",
        seatsNeeded: draft.seatsNeeded || 1,
        city: draft.city || "Bangalore"
      });
    }

    const miloSuccess: MiloMessageThreadItem = {
      id: `milo-${Date.now()}`,
      sender: "milo",
      text: `🎉 **Pickup Request Published Successfully!**\n\nYour commute request from **${draft.pickup} → ${draft.destination}** at **${draft.desiredTime}** is now live. Nearby drivers will be notified automatically!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedPrompts: ["🚗 Find another Ride", "📅 View My Rides", "🌿 Show my ESG score"]
    };

    setMessages(prev => [...prev, miloSuccess]);
    setSessionState(INITIAL_MILO_SESSION);
    speakText(miloSuccess.text);
  };

  const handleCancelRideAction = (rideId: string) => {
    cancelRide(rideId, currentUser.id);
    handleSend("Show my rides");
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 animate-fade-in select-none">
      <div className="w-full max-w-2xl bg-slate-900 dark:bg-slate-950 rounded-3xl border-2 border-cyan-500/40 shadow-2xl overflow-hidden flex flex-col h-[92vh] max-h-[700px] relative">
        
        {/* Header Bar */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/60 p-3.5 sm:p-4 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="h-10 w-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shadow-lg">
                <Cpu className="h-5 w-5 text-cyan-400 animate-pulse" />
              </div>
              <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-500 border-2 border-slate-900" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-white text-base tracking-wide flex items-center gap-1.5">
                  MILO 🤖
                </h3>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1">
                  ● Online
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">Your smart ride-matching assistant</p>
            </div>
          </div>

          {/* Action Icons Toolbar */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (isVoiceEnabled && typeof window !== "undefined" && "speechSynthesis" in window) {
                  window.speechSynthesis.cancel();
                }
                setIsVoiceEnabled(!isVoiceEnabled);
              }}
              className={`p-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                isVoiceEnabled
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                  : "bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-750"
              }`}
              title={isVoiceEnabled ? "Voice Output Active" : "Voice Output Muted"}
            >
              {isVoiceEnabled ? <Volume2 className={`h-4 w-4 ${isSpeaking ? "animate-bounce text-emerald-400" : ""}`} /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleResetConversation}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-400 hover:text-white border border-slate-700 transition-all cursor-pointer"
              title="Reset Conversation Memory"
            >
              <RotateCcw className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700 transition-all cursor-pointer"
              title="Close MILO"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Chat Thread Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-slate-800">
          {messages.map((msg) => {
            const isMilo = msg.sender === "milo";
            return (
              <div
                key={msg.id}
                className={`flex gap-3 animate-fade-in ${isMilo ? "justify-start" : "justify-end"}`}
              >
                {isMilo && (
                  <div className="h-8 w-8 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Cpu className="h-4 w-4 text-cyan-400" />
                  </div>
                )}

                <div className="max-w-[90%] sm:max-w-[80%] space-y-2">
                  <div
                    className={`p-4 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-lg relative ${
                      isMilo
                        ? "bg-slate-800/90 text-slate-100 border border-slate-700/70 rounded-tl-sm"
                        : "bg-gradient-to-r from-brand-green-600 to-emerald-600 text-white font-medium rounded-tr-sm"
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    {isMilo && isVoiceEnabled && (
                      <button
                        type="button"
                        onClick={() => speakText(msg.text)}
                        className="absolute top-2 right-2 p-1 text-slate-400 hover:text-emerald-400 transition-colors cursor-pointer"
                        title="Replay Audio Voice"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Interactive Action Cards */}
                  {isMilo && msg.actionCard && (
                    <div className="mt-2 space-y-2 animate-scale-in">
                      {msg.actionCard.type === "RIDE_MATCHES" && (
                        <div className="space-y-3">
                          {msg.actionCard.data.matches.map((item: any, idx: number) => (
                            <div
                              key={item.ride.id || idx}
                              className="bg-slate-950/90 border border-brand-green-500/40 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-xl"
                            >
                              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="text-lg">{item.ride.hostAvatar || "🚗"}</span>
                                  <div>
                                    <p className="font-extrabold text-white text-xs sm:text-sm">{item.ride.hostName}</p>
                                    <p className="text-[10px] text-slate-400">{item.ride.hostDept || "Corporate Colleague"}</p>
                                  </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                                  🚗 Ride Match — {item.score}%
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                                <div><span className="text-slate-500 font-bold">Route:</span> {item.ride.pickup} → {item.ride.destination}</div>
                                <div><span className="text-slate-500 font-bold">Departure:</span> {item.ride.departureTime} ({item.ride.rideDate || "Tomorrow"})</div>
                                <div><span className="text-slate-500 font-bold">Pickup Point:</span> {item.ride.pickup}</div>
                                <div><span className="text-slate-500 font-bold">Seats Free:</span> {item.ride.seatsAvailable}</div>
                              </div>

                              <p className="text-[10px] text-slate-400 italic">
                                ℹ️ This ride matches {item.score}% of your route and requires minimal pickup detour.
                              </p>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleJoinRideAction(item.ride)}
                                  className="flex-1 py-2 bg-gradient-to-r from-brand-green-600 to-emerald-600 hover:from-brand-green-500 hover:to-emerald-500 text-white font-extrabold text-xs rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                                >
                                  Join Ride
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSend(`Show details for ${item.ride.hostName}'s ride`)}
                                  className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                                >
                                  View Ride
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* MY RIDES UPCOMING SCHEDULE LIST CARD */}
                      {msg.actionCard.type === "MY_RIDES_LIST" && (
                        <div className="space-y-3">
                          {(msg.actionCard.data.rides || []).map((rideItem: Ride) => {
                            const isHost = rideItem.hostId === currentUser.id;
                            const pin = getDeterministicBoardingPin(rideItem.id, currentUser.id);

                            return (
                              <div
                                key={rideItem.id}
                                className={`bg-slate-950/95 border-2 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl relative ${
                                  isHost ? "border-cyan-500/50" : "border-emerald-500/50"
                                }`}
                              >
                                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 flex-wrap gap-2">
                                  <div className="flex items-center gap-2.5">
                                    <span className="text-xl">{isHost ? "🚘" : "👤"}</span>
                                    <div>
                                      <p className="font-extrabold text-white text-xs sm:text-sm">
                                        {isHost ? "You are Driving" : `Driver: ${rideItem.hostName}`}
                                      </p>
                                      <p className="text-[10px] text-slate-400 font-medium">
                                        {isHost ? `${rideItem.vehicleType} (${rideItem.vehicleModel || "Vehicle"} • ${rideItem.vehiclePlate || "EV-770"})` : (rideItem.hostDept || "Corporate Colleague")}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Prominent Host vs Passenger Marker */}
                                  <span className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border shadow-md flex items-center gap-1 ${
                                    isHost 
                                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/60" 
                                      : "bg-emerald-500/20 text-emerald-300 border-emerald-500/60"
                                  }`}>
                                    {isHost ? "🚘 HOST DRIVER" : "👤 PASSENGER"}
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                                  <div><span className="text-slate-500 font-bold">Route:</span> <span className="font-semibold text-white">{rideItem.pickup} → {rideItem.destination}</span></div>
                                  <div><span className="text-slate-500 font-bold">Date &amp; Time:</span> <span className="font-bold text-cyan-400">{rideItem.rideDate || "Today"} at {rideItem.departureTime}</span></div>
                                  <div><span className="text-slate-500 font-bold">Pickup Point:</span> {rideItem.pickup}</div>
                                  <div><span className="text-slate-500 font-bold">Status:</span> <span className="text-emerald-400 font-bold">🟢 {rideItem.status}</span></div>
                                </div>

                                {!isHost && (
                                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between">
                                    <span className="text-xs text-slate-300 font-medium">Your 4-Digit Boarding PIN:</span>
                                    <span className="font-mono font-black text-cyan-300 text-sm tracking-widest bg-cyan-500/20 px-3 py-1 rounded-lg border border-cyan-500/40 shadow-inner">
                                      {pin}
                                    </span>
                                  </div>
                                )}

                                <div className="flex items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleCancelRideAction(rideItem.id)}
                                    className="flex-1 py-2 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold text-xs rounded-xl cursor-pointer transition-all active:scale-95"
                                  >
                                    Cancel Ride
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSend("SOS emergency help")}
                                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                                  >
                                    Share SOS
                                  </button>
                                </div>
                              </div>
                            );
                          })}

                          {(msg.actionCard.data.requests || []).map((reqItem: CommuteRequest) => (
                            <div
                              key={reqItem.id}
                              className="bg-slate-950/95 border-2 border-amber-500/50 rounded-2xl p-4 space-y-2.5 text-xs text-slate-200 shadow-2xl"
                            >
                              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                                <span className="font-extrabold text-amber-300 text-xs flex items-center gap-1.5">
                                  📍 Active Pickup Request
                                </span>
                                <span className="px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/60 shadow-md">
                                  📍 PICKUP REQUEST
                                </span>
                              </div>
                              <p className="text-xs text-slate-300">
                                <span className="text-slate-500 font-bold">Route:</span> <span className="font-semibold text-white">{reqItem.pickup} → {reqItem.destination}</span>
                              </p>
                              <p className="text-xs text-slate-300">
                                <span className="text-slate-500 font-bold">Requested Time:</span> <span className="font-bold text-amber-400">{reqItem.rideDate || "Today"} at {reqItem.desiredTime}</span>
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* ESG REPORT CARD */}
                      {msg.actionCard.type === "ESG_REPORT" && (
                        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950/80 border-2 border-emerald-500/50 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                            <span className="font-extrabold text-emerald-400 text-xs flex items-center gap-1.5">
                              🌿 Sustainability &amp; Carbon Audit Report
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/50">
                              Rank #{msg.actionCard.data.rank}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-center pt-1">
                            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5">
                              <p className="text-[10px] text-slate-400 font-bold uppercase">CO2 Offset</p>
                              <p className="text-sm font-extrabold text-emerald-400 mt-0.5">{msg.actionCard.data.co2Saved} kg</p>
                            </div>
                            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5">
                              <p className="text-[10px] text-slate-400 font-bold uppercase">ESG Credits</p>
                              <p className="text-sm font-extrabold text-cyan-400 mt-0.5">{msg.actionCard.data.credits} pts</p>
                            </div>
                            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5">
                              <p className="text-[10px] text-slate-400 font-bold uppercase">Trees Saved</p>
                              <p className="text-sm font-extrabold text-amber-400 mt-0.5">{msg.actionCard.data.trees} 🌲</p>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* COLLEAGUE RIDES CARD */}
                      {msg.actionCard.type === "COLLEAGUE_RIDES" && (
                        <div className="space-y-3">
                          {(msg.actionCard.data.rides || []).map((colleagueRide: Ride) => (
                            <div
                              key={colleagueRide.id}
                              className="bg-slate-950/90 border border-cyan-500/40 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-xl"
                            >
                              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-lg">{colleagueRide.hostAvatar || "🚗"}</span>
                                  <div>
                                    <p className="font-extrabold text-white text-xs sm:text-sm">{colleagueRide.hostName}</p>
                                    <p className="text-[10px] text-slate-400">{colleagueRide.hostDept || "Corporate Colleague"}</p>
                                  </div>
                                </div>
                                <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                                  🚘 {colleagueRide.vehicleType}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-xs text-slate-300">
                                <div><span className="text-slate-500 font-bold">Route:</span> {colleagueRide.pickup} → {colleagueRide.destination}</div>
                                <div><span className="text-slate-500 font-bold">Departure:</span> {colleagueRide.departureTime} ({colleagueRide.rideDate || "Today"})</div>
                                <div><span className="text-slate-500 font-bold">Pickup Point:</span> {colleagueRide.pickup}</div>
                                <div><span className="text-slate-500 font-bold">Seats Free:</span> {colleagueRide.seatsAvailable}</div>
                              </div>

                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleJoinRideAction(colleagueRide)}
                                  className="flex-1 py-2 bg-gradient-to-r from-brand-green-600 to-emerald-600 hover:from-brand-green-500 hover:to-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer active:scale-95"
                                >
                                  Join Ride
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* LOCATION CONFIRMATION CARD */}
                      {msg.actionCard.type === "LOCATION_CONFIRMATION" && (
                        <div className="bg-slate-950/95 border-2 border-cyan-500/50 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl">
                          <div className="flex items-center gap-2 text-cyan-400 font-bold border-b border-slate-800 pb-2">
                            <MapPin className="h-4 w-4" /> Google Maps Location Verification
                          </div>
                          <div className="space-y-1">
                            <p className="text-[11px] text-slate-400">Location resolved from your query:</p>
                            <p className="font-extrabold text-white text-xs bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
                              📍 {msg.actionCard.data.resolvedAddress}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleSend("✅ Yes, that's correct")}
                              className="flex-1 py-2 bg-gradient-to-r from-brand-green-600 to-emerald-600 hover:from-brand-green-500 hover:to-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1"
                            >
                              ✅ Yes, that's correct
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("❌ No, let me clarify")}
                              className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                            >
                              ❌ No, re-enter
                            </button>
                          </div>
                        </div>
                      )}

                      {/* TIME EDIT PICKER CARD */}
                      {msg.actionCard.type === "TIME_EDIT_PICKER" && (
                        <div className="bg-slate-950/95 border-2 border-cyan-500/50 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl">
                          <div className="flex items-center gap-2 text-cyan-400 font-bold border-b border-slate-800 pb-2">
                            <Clock className="h-4 w-4" /> Departure Time Picker
                          </div>
                          <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                            <span className="text-slate-300 text-xs font-semibold">Select Any Custom Time:</span>
                            <input
                              type="time"
                              defaultValue="08:30"
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val) {
                                  handleSend(val);
                                }
                              }}
                              className="bg-slate-950 text-cyan-300 font-mono font-black border border-cyan-500/50 rounded-lg px-3 py-1.5 text-xs outline-none focus:border-cyan-400 cursor-pointer shadow-inner"
                            />
                          </div>
                        </div>
                      )}

                      {/* REQUEST CONFIRMATION CARD */}
                      {msg.actionCard.type === "REQUEST_CONFIRMATION" && (
                        <div className="bg-slate-950/95 border-2 border-emerald-500/50 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl">
                          <div className="flex items-center gap-2 text-emerald-400 font-bold border-b border-slate-800 pb-2">
                            <Plus className="h-4 w-4" /> Confirm Pickup Request Details
                          </div>
                          <div className="space-y-1.5 text-xs text-slate-300">
                            <p><span className="text-slate-500 font-bold">Destination:</span> <span className="font-semibold text-white">{msg.actionCard.data.destination}</span></p>
                            <p><span className="text-slate-500 font-bold">Pickup Location:</span> <span className="font-semibold text-white">{msg.actionCard.data.pickup}</span></p>
                            <p><span className="text-slate-500 font-bold">Departure Time:</span> <span className="font-bold text-cyan-400">{msg.actionCard.data.desiredTime} ({msg.actionCard.data.rideDate || "Today"})</span></p>
                            <p><span className="text-slate-500 font-bold">Seats Needed:</span> <span className="font-semibold text-white">{msg.actionCard.data.seatsNeeded} seat</span></p>
                          </div>
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handlePostCommuteRequestAction(msg.actionCard?.data)}
                              className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1"
                            >
                              Post Pickup Request
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Edit Time")}
                              className="px-3 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold rounded-xl border border-cyan-500/40 cursor-pointer flex items-center gap-1"
                            >
                              ✏️ Edit Time
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Edit Pickup")}
                              className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold rounded-xl border border-amber-500/40 cursor-pointer flex items-center gap-1"
                            >
                              ✏️ Edit Pickup
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Cancel")}
                              className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {/* OFFER CONFIRMATION CARD */}
                      {msg.actionCard.type === "OFFER_CONFIRMATION" && (
                        <div className="bg-slate-950/95 border-2 border-cyan-500/50 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-2xl">
                          <div className="flex items-center gap-2 text-cyan-400 font-bold border-b border-slate-800 pb-2">
                            <Car className="h-4 w-4" /> Confirm Ride Offer Details
                          </div>
                          <div className="space-y-1.5 text-xs text-slate-300">
                            <p><span className="text-slate-500 font-bold">Vehicle:</span> <span className="font-extrabold text-cyan-300">🚘 {msg.actionCard.data.vehicle?.model || "Electric Vehicle"} ({msg.actionCard.data.vehicle?.plateNumber || "EV-770"})</span></p>
                            <p><span className="text-slate-500 font-bold">Route:</span> <span className="font-semibold text-white">{msg.actionCard.data.origin} → {msg.actionCard.data.destination}</span></p>
                            <p><span className="text-slate-500 font-bold">Departure Time:</span> <span className="font-bold text-cyan-400">{msg.actionCard.data.departureTime} ({msg.actionCard.data.date || "Today"})</span></p>
                            <p><span className="text-slate-500 font-bold">Seats Offered:</span> <span className="font-semibold text-white">{msg.actionCard.data.seats} available</span></p>
                          </div>
                          <div className="flex items-center gap-2 pt-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handlePublishRideAction(msg.actionCard?.data)}
                              className="flex-1 py-2 bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer active:scale-95 flex items-center justify-center gap-1"
                            >
                              Publish Ride Offer
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Edit Time")}
                              className="px-3 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold rounded-xl border border-cyan-500/40 cursor-pointer flex items-center gap-1"
                            >
                              ✏️ Edit Time
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Edit Vehicle")}
                              className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-xs font-bold rounded-xl border border-amber-500/40 cursor-pointer flex items-center gap-1"
                            >
                              ✏️ Vehicle
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Cancel")}
                              className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}

                      {msg.actionCard.type === "CANCEL_CONFIRMATION" && (
                        <div className="bg-slate-950/90 border border-rose-500/40 rounded-2xl p-4 space-y-3 text-xs text-slate-200 shadow-xl">
                          <div className="flex items-center gap-2 text-rose-400 font-bold text-xs border-b border-slate-800 pb-2">
                            <AlertTriangle className="h-4 w-4" /> Confirm Ride Cancellation
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleCancelRideAction(msg.actionCard?.data.id)}
                              className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer"
                            >
                              Yes, Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSend("Keep my ride")}
                              className="flex-1 py-2 bg-slate-800 text-slate-300 text-xs font-bold rounded-xl border border-slate-700 cursor-pointer"
                            >
                              Keep Ride
                            </button>
                          </div>
                        </div>
                      )}

                      {msg.actionCard.type === "SAFETY_TERMS_REQUIRED" && (
                        <div className="bg-slate-950/90 border border-amber-500/40 rounded-2xl p-4 space-y-2.5 text-xs text-slate-200 shadow-xl">
                          <p className="text-amber-400 font-bold flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4" /> Review Mandatory Participation Terms
                          </p>
                          <p className="text-slate-300 text-[11px]">
                            Before you participate in a ride, you need to review and accept the Ride-Sharing Safety &amp; Liability Terms.
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowTermsModal(true)}
                            className="w-full py-2 bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer"
                          >
                            Review &amp; Accept Terms
                          </button>
                        </div>
                      )}

                      {msg.actionCard.type === "EMERGENCY_ALERT" && (
                        <div className="bg-rose-950/80 border border-rose-500/60 rounded-2xl p-4 space-y-2.5 text-xs text-white">
                          <p className="font-extrabold text-rose-300 flex items-center gap-2">
                            🚨 Emergency Corporate SOS Activated
                          </p>
                          <p className="text-[11px] text-slate-300">
                            Immediate emergency contacts: Emergency Hotline (112) | Corporate Security (Extension 999).
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {isMilo && msg.suggestedPrompts && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.suggestedPrompts.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSend(prompt)}
                          className="px-2.5 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700/60 text-[10px] font-semibold transition-all cursor-pointer active:scale-95"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  )}

                  <p className={`text-[9px] text-slate-500 ${isMilo ? "text-left" : "text-right"}`}>
                    {msg.timestamp}
                  </p>
                </div>

                {!isMilo && (
                  <div className="h-8 w-8 rounded-xl bg-brand-green-500/10 border border-brand-green-500/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <User className="h-4 w-4 text-brand-green-400" />
                  </div>
                )}
              </div>
            );
          })}

          {isTyping && (
            <div className="flex gap-3 items-center text-slate-400 text-xs animate-pulse">
              <div className="h-8 w-8 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
                <Cpu className="h-4 w-4 text-cyan-400 animate-spin" />
              </div>
              <div className="bg-slate-800/80 border border-slate-700/70 p-3 rounded-2xl rounded-tl-sm flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce" />
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:0.2s]" />
                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:0.4s]" />
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* UI Quick Actions Bar */}
        <div className="px-3 py-2 bg-slate-950/80 border-t border-slate-800/80 flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-shrink-0">
          <button
            type="button"
            onClick={() => handleSend("Find me a ride")}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            🚗 Find a Ride
          </button>
          <button
            type="button"
            onClick={() => handleSend("Offer my ride")}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            ➕ Offer a Ride
          </button>
          <button
            type="button"
            onClick={() => handleSend("My rides")}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            📅 My Rides
          </button>
          <button
            type="button"
            onClick={() => handleSend("Show pickup requests")}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            🔔 Ride Requests
          </button>
          <button
            type="button"
            onClick={() => handleSend("What is the safety policy?")}
            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            🛡 Safety
          </button>
        </div>

        {/* Input Bar Footer */}
        <div className="p-3 bg-slate-900 border-t border-slate-800 flex-shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startListening}
              className={`h-10 w-10 rounded-2xl flex items-center justify-center transition-all cursor-pointer active:scale-95 flex-shrink-0 shadow-lg ${
                isListening
                  ? "bg-rose-600 text-white animate-pulse border-2 border-rose-400"
                  : "bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700"
              }`}
              title={isListening ? "Listening... Speak your query" : "Click to speak via Microphone"}
            >
              {isListening ? <MicOff className="h-4 w-4 text-white animate-spin" /> : <Mic className="h-4 w-4 text-cyan-400" />}
            </button>

            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder={isListening ? "Listening... speak now 🎙️" : "Type your commute query or click mic..."}
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-cyan-500/80 rounded-2xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-all"
            />

            <button
              type="submit"
              disabled={!inputQuery.trim()}
              className="h-10 w-10 rounded-2xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:hover:bg-cyan-600 text-white flex items-center justify-center transition-all cursor-pointer active:scale-95 flex-shrink-0 shadow-lg"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>

      {showTermsModal && (
        <MandatoryTermsModal onAccept={() => setShowTermsModal(false)} />
      )}
    </div>
  );
};
export default MiloChatModal;
