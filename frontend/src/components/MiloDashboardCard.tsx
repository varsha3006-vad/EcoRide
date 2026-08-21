"use client";

import React from "react";
import { Cpu, Sparkles, MessageSquare, ArrowRight, ShieldCheck, Car, Users, Zap } from "lucide-react";

interface MiloDashboardCardProps {
  onOpenChat: () => void;
}

export const MiloDashboardCard: React.FC<MiloDashboardCardProps> = ({ onOpenChat }) => {
  return (
    <div className="w-full bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/60 rounded-3xl border-2 border-cyan-500/30 p-5 sm:p-6 shadow-2xl relative overflow-hidden group hover:border-cyan-500/50 transition-all select-none">
      {/* Background glow effects */}
      <div className="absolute -top-16 -right-16 h-48 w-48 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none group-hover:bg-cyan-500/20 transition-all" />
      <div className="absolute -bottom-16 -left-16 h-48 w-48 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative z-10">
        <div className="flex items-start gap-4">
          <div className="relative">
            <div className="h-14 w-14 rounded-2xl bg-cyan-500/10 border-2 border-cyan-500/40 flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
              <Cpu className="h-7 w-7 text-cyan-400 animate-pulse" />
            </div>
            <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 border-2 border-slate-900 animate-ping" />
            <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 border-2 border-slate-900" />
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-white text-lg sm:text-xl tracking-tight flex items-center gap-2">
                🤖 MILO
              </h3>
              <span className="text-xs font-black text-cyan-400 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/20 flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Mobility Intelligence &amp; Logistics Optimizer
              </span>
            </div>
            <p className="text-xs sm:text-sm font-bold text-slate-200">Your Smart Ride Companion</p>
            <p className="text-xs text-slate-400 font-medium">Find a ride. Offer a ride. Travel together.</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenChat}
          className="w-full sm:w-auto px-5 py-3 bg-gradient-to-r from-cyan-600 via-teal-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-white font-extrabold text-xs sm:text-sm rounded-2xl transition-all shadow-xl shadow-cyan-600/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95 flex-shrink-0"
        >
          <MessageSquare className="h-4 w-4" /> Chat with MILO <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
export default MiloDashboardCard;
