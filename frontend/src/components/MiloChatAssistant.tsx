"use client";

import React, { useState, useRef, useEffect } from "react";
import { useAppState, Ride, CommuteRequest } from "@/context/StateContext";
import { processMiloQuery, MiloMessage, MILO_INITIAL_PROMPTS } from "@/utils/miloAiEngine";
import { Cpu, Send, Sparkles, ShieldCheck, Leaf, Car, Users, ArrowRight, CheckCircle2, User, Clock, MapPin, Mic, MicOff, Volume2, VolumeX, Play } from "lucide-react";
import Link from "next/link";

export const MiloChatAssistant: React.FC = () => {
  const { currentUser, rides, commuteRequests, employees, rideProposals, requestJoinRide } = useAppState();

  const [inputQuery, setInputQuery] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Indian Female Voice States
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

  const [messages, setMessages] = useState<MiloMessage[]>([
    {
      id: "milo-welcome",
      sender: "milo",
      text: `👋 Hi **${currentUser.name}**! I'm **MILO**, your EcoRide Speaking AI Assistant.\n\nHow can I assist your green commute today? Click the microphone 🎙️ to talk or pick a suggestion below!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      suggestedPrompts: MILO_INITIAL_PROMPTS
    }
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

    const loadIndianVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;

      const indianVoices = voices.filter(v =>
        v.lang.toLowerCase().includes("en-in") ||
        v.lang.toLowerCase().includes("en_in") ||
        v.name.toLowerCase().includes("india") ||
        v.name.toLowerCase().includes("neerja") ||
        v.name.toLowerCase().includes("heera") ||
        v.name.toLowerCase().includes("veena") ||
        v.name.toLowerCase().includes("rishi")
      );

      const voicesToUse = indianVoices.length > 0 ? indianVoices : voices.filter(v => v.lang.startsWith("en"));
      setAvailableVoices(voicesToUse);

      const defaultIndianFemale = voicesToUse.find(v =>
        v.name.includes("Neerja") ||
        v.name.includes("Heera") ||
        (v.name.includes("Google") && v.lang.includes("in")) ||
        v.name.includes("Veena")
      ) || voicesToUse[0];

      if (defaultIndianFemale) {
        setSelectedVoice(defaultIndianFemale);
      }
    };

    loadIndianVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadIndianVoices;
    }
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping]);

  // Clean text and synthesize AI voice output using natural Indian Female Voice
  const speakText = (text: string, customVoice?: SpeechSynthesisVoice) => {
    if (!isVoiceEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;

    try {
      window.speechSynthesis.cancel();

      const plainText = text
        .replace(/[*_#`~]/g, "")
        .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1")
        .replace(/🤖|⚡|🌿|🏆|🌲|🚗|📍|🛡️|👩|🚨|🔢|💼|👋|💬/g, "");

      const utterance = new SpeechSynthesisUtterance(plainText);
      const voiceToUse = customVoice || selectedVoice;
      if (voiceToUse) {
        utterance.voice = voiceToUse;
      }
      utterance.rate = 0.95; // Relaxed natural pacing
      utterance.pitch = 1.05; // Warm Indian Female tone
      utterance.lang = "en-IN";

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn("Speech synthesis failed:", e);
    }
  };

  const playVoiceSample = (voice: SpeechSynthesisVoice) => {
    setSelectedVoice(voice);
    const sampleText = `Namaste ${currentUser.name}! I am MILO, your EcoRide Mobility Companion. How may I assist your commute today?`;
    speakText(sampleText, voice);
  };

  // Start speech-to-text microphone listening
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
      recognition.lang = "en-IN";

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

    const userMsg: MiloMessage = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInputQuery("");
    setIsTyping(true);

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
      speakText(miloReply.text);
    }, 600);
  };

  return (
    <div className="w-full bg-slate-900/90 dark:bg-slate-950/90 rounded-3xl border border-slate-800/90 shadow-2xl overflow-hidden backdrop-blur-xl flex flex-col h-[540px] relative select-none">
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
                MILO AI Voice Assistant
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5" /> 🇮🇳 Indian Voice
              </span>
            </div>
            <p className="text-xs text-slate-400 font-medium">Natural Indian Female Speech Engine</p>
          </div>
        </div>

        {/* Header Voice Audio Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVoiceSettings(!showVoiceSettings)}
            className="px-2 py-1 rounded-xl bg-slate-800 hover:bg-slate-750 text-cyan-400 border border-cyan-500/30 text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-all"
            title="Select Indian Voice Accent"
          >
            <span>🎙️ Voice</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (isVoiceEnabled && typeof window !== "undefined" && "speechSynthesis" in window) {
                window.speechSynthesis.cancel();
              }
              setIsVoiceEnabled(!isVoiceEnabled);
            }}
            className={`px-2.5 py-1 rounded-xl border text-[10px] font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              isVoiceEnabled
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20"
                : "bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-750"
            }`}
            title={isVoiceEnabled ? "AI Voice Output Enabled" : "AI Voice Muted"}
          >
            {isVoiceEnabled ? (
              <Volume2 className={`h-3.5 w-3.5 ${isSpeaking ? "animate-bounce text-emerald-400" : ""}`} />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isVoiceEnabled ? "Voice On" : "Muted"}</span>
          </button>
        </div>
      </div>

      {/* Indian Voice Sample Selector Dropdown Panel */}
      {showVoiceSettings && (
        <div className="bg-slate-950 border-b border-cyan-500/30 p-3 animate-fade-in text-xs space-y-2 flex-shrink-0 z-20">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-1.5">
              🇮🇳 Select Natural Indian Female Voice Accent
            </span>
            <button
              type="button"
              onClick={() => setShowVoiceSettings(false)}
              className="text-slate-400 hover:text-white text-xs font-bold"
            >
              ✕ Close
            </button>
          </div>

          <div className="space-y-1.5 max-h-32 overflow-y-auto">
            {availableVoices.length === 0 ? (
              <p className="text-slate-400 italic text-[11px]">Loading browser Indian voices...</p>
            ) : (
              availableVoices.map((voice, idx) => {
                const isSelected = selectedVoice?.name === voice.name;
                return (
                  <div
                    key={idx}
                    className={`p-2 rounded-xl border flex items-center justify-between transition-all ${
                      isSelected
                        ? "bg-cyan-500/10 border-cyan-500/50 text-white font-extrabold"
                        : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-850"
                    }`}
                  >
                    <div className="truncate max-w-[70%]">
                      <p className="truncate text-xs">{voice.name}</p>
                      <p className="text-[10px] text-slate-500">{voice.lang} • Indian Female Accent</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => playVoiceSample(voice)}
                      className="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-[10px] rounded-lg flex items-center gap-1 shadow-sm cursor-pointer"
                    >
                      <Play className="h-3 w-3" /> Test Voice Sample
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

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

      {/* Input Bar Footer */}
      <div className="p-3 bg-slate-900 border-t border-slate-800">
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
            placeholder={isListening ? "Listening... speak now 🎙️" : "Speak 🎙️ or type your commute query..."}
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
