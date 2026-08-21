"use client";

import React, { useState, useRef, useEffect } from "react";
import { useAppState, Ride, CommuteRequest } from "@/context/StateContext";
import { processMiloQuery, MiloMessage, MILO_INITIAL_PROMPTS } from "@/utils/miloAiEngine";
import { Cpu, Send, Sparkles, ShieldCheck, Leaf, Car, Users, ArrowRight, CheckCircle2, User, Clock, MapPin } from "lucide-react";
import Link from "next/link";

export const MiloChatAssistant: React.FC = () => {
  const { currentUser, rides, commuteRequests, employees, rideProposals, requestJoinRide } = useAppState();

  const [inputQuery, setInputQuery] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState<MiloMessage[]>([
    {
      id: "milo-welcome",
      sender: "milo",
      text: `👋 Hi **${currentUser.name}**! I'm **MILO**, your EcoRide AI Assistant.\n\nHow can I assist your green commute today? You can search for rides, check carbon savings, query safety terms, or pick a suggestion below!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedPrompts: MILO_INITIAL_PROMPTS
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  const handleSend = (textToSend?: string) => {
    const query = textToSend || inputQuery;
    if (!query.trim()) return;

    const userMsg: MiloMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInputQuery("");
    setIsTyping(true);

    // Simulate natural AI thinking delay
    setTimeout(() => {
      const miloReply = processMiloQuery(
        query,
        currentUser,
        rides,
        commuteRequests,
        employees,
        rideProposals
      );
      setMessages(prev => [...prev, miloReply]);
      setIsTyping(false);
    }, 600);
  };

  return (
    <div className="w-full bg-slate-900/90 dark:bg-slate-950/90 rounded-3xl border border-slate-800/90 shadow-2xl overflow-hidden backdrop-blur-xl flex flex-col h-[520px] relative select-none">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/40 p-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="h-10 w-10 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center shadow-lg">
              <Cpu className="h-5 w-5 text-cyan-400 animate-pulse" />
            </div>
            <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-500 border-2 border-slate-900 animate-ping" />
            <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-500 border-2 border-slate-900" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-extrabold text-white text-base tracking-wide flex items-center gap-1.5">
                MILO AI Assistant
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5" /> v1.3.1 Active
              </span>
            </div>
            <p className="text-xs text-slate-400 font-medium">Smart Conversational Commute &amp; ESG Engine</p>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider px-2.5 py-1 bg-slate-800/80 rounded-xl border border-slate-700/50">
            Corporate ID Verified 🛡️
          </span>
        </div>
      </div>

      {/* Message Chat Thread Area */}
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

              <div className={`max-w-[85%] sm:max-w-[75%] space-y-2`}>
                {/* Bubble Container */}
                <div
                  className={`p-4 rounded-2xl text-xs sm:text-sm leading-relaxed shadow-lg ${
                    isMilo
                      ? "bg-slate-800/90 text-slate-100 border border-slate-700/70 rounded-tl-sm"
                      : "bg-gradient-to-r from-brand-green-600 to-emerald-600 text-white font-medium rounded-tr-sm"
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                </div>

                {/* Interactive Action Cards */}
                {isMilo && msg.actionCard && (
                  <div className="mt-2 animate-scale-in">
                    {/* 1. Ride Offer Card */}
                    {msg.actionCard.type === "RIDE_CARD" && (
                      <div className="bg-slate-950/80 border border-brand-green-500/40 rounded-2xl p-3.5 space-y-2.5 text-xs text-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{msg.actionCard.data.hostAvatar || "🚗"}</span>
                            <div>
                              <p className="font-bold text-white text-xs">{msg.actionCard.data.hostName}</p>
                              <p className="text-[10px] text-slate-400">{msg.actionCard.data.department || "Operations"}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-black bg-brand-green-500/10 text-brand-green-400 px-2 py-0.5 rounded-full border border-brand-green-500/20">
                            {msg.actionCard.data.seatsTotal - (msg.actionCard.data.passengers?.length || 0)} Seats Free
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
                          <div><span className="text-slate-500">From:</span> {msg.actionCard.data.pickup}</div>
                          <div><span className="text-slate-500">To:</span> {msg.actionCard.data.destination}</div>
                          <div><span className="text-slate-500">Time:</span> {msg.actionCard.data.departureTime}</div>
                          <div><span className="text-slate-500">Vehicle:</span> {msg.actionCard.data.vehicleType || "EV"}</div>
                        </div>

                        <button
                          type="button"
                          onClick={() => msg.actionCard?.data?.id && requestJoinRide(msg.actionCard.data.id, msg.actionCard.data.pickup || "")}
                          className="w-full py-2 bg-gradient-to-r from-brand-green-600 to-emerald-600 hover:from-brand-green-500 hover:to-emerald-500 text-white font-extrabold text-xs rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                        >
                          <Car className="h-3.5 w-3.5" /> Request to Join Ride
                        </button>
                      </div>
                    )}

                    {/* 2. Colleague Commute Request Card */}
                    {msg.actionCard.type === "COMMUTE_REQ_CARD" && (
                      <div className="bg-slate-950/80 border border-cyan-500/40 rounded-2xl p-3.5 space-y-2.5 text-xs text-slate-200">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{msg.actionCard.data.requesterAvatar || "👤"}</span>
                            <div>
                              <p className="font-bold text-white text-xs">{msg.actionCard.data.requesterName}</p>
                              <p className="text-[10px] text-slate-400">{msg.actionCard.data.requesterDept || "Engineering"}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-black bg-cyan-500/10 text-cyan-400 px-2 py-0.5 rounded-full border border-cyan-500/20">
                            Pickup Requested
                          </span>
                        </div>

                        <div className="space-y-1 text-[11px] text-slate-300">
                          <p><span className="text-slate-500">Destination:</span> {msg.actionCard.data.destination}</p>
                          <p><span className="text-slate-500">Desired Time:</span> {msg.actionCard.data.desiredTime}</p>
                        </div>
                      </div>
                    )}

                    {/* 3. ESG Stats Breakdown Pill Card */}
                    {msg.actionCard.type === "ESG_STATS" && (
                      <div className="grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="bg-slate-950/80 border border-emerald-500/30 p-2.5 rounded-2xl">
                          <p className="text-[10px] text-slate-400 font-bold">CO₂ Offset</p>
                          <p className="font-black text-emerald-400 text-sm mt-0.5">{msg.actionCard.data.carbonSaved} kg</p>
                        </div>
                        <div className="bg-slate-950/80 border border-amber-500/30 p-2.5 rounded-2xl">
                          <p className="text-[10px] text-slate-400 font-bold">ESG Credits</p>
                          <p className="font-black text-amber-400 text-sm mt-0.5">{msg.actionCard.data.credits}</p>
                        </div>
                        <div className="bg-slate-950/80 border border-cyan-500/30 p-2.5 rounded-2xl">
                          <p className="text-[10px] text-slate-400 font-bold">Eco Rating</p>
                          <p className="font-black text-cyan-400 text-sm mt-0.5">{msg.actionCard.data.esgScore}/100</p>
                        </div>
                      </div>
                    )}

                    {/* 4. Safety FAQ Quick Link Card */}
                    {msg.actionCard.type === "SAFETY_FAQ" && (
                      <Link
                        href="/terms"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-700 text-cyan-400 text-xs font-bold hover:border-cyan-500 transition-all"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Read Full 24-Section Legal Safety Terms <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                )}

                {/* Suggested Prompts Pills */}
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

        {/* Typing Indicator Animation */}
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

      {/* Input Bar Footer */}
      <div className="p-3 bg-slate-900 border-t border-slate-800">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputQuery}
            onChange={(e) => setInputQuery(e.target.value)}
            placeholder="Ask MILO about rides, ESG savings, or safety terms..."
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
  );
};
export default MiloChatAssistant;
