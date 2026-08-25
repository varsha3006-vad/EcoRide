"use client";

import React, { useState } from "react";
import { useAppState } from "../context/StateContext";
import { X, User, Phone, MapPin, Briefcase, Car, Shield, Check, Share2, Copy } from "lucide-react";

interface ProfileModalProps {
  onClose: () => void;
}

const AVATAR_OPTIONS = [
  "👨‍💻", "👩‍💼", "👩‍💻", "👨‍💼", "👨‍🎨", "👩‍🎨", "👨‍🔬", "👩‍🔬", "🦁", "🦊", "🌱", "🚀", "⚡", "🔋"
];

export default function ProfileModal({ onClose }: ProfileModalProps) {
  const { currentUser, updateProfile } = useAppState();

  // Share Web App states & handlers
  const [copiedLink, setCopiedLink] = useState(false);
  const SHARE_TEXT = "Secure, AI enabled, Verfified Carpooling platform for corporate employees,. Track co2 savings, earn ESG credits, and claim rewards and importantly save mother Earth";

  const handleCopyLink = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.origin : "https://frontend-lilac-nine-94.vercel.app";
    try {
      await navigator.clipboard.writeText(`${SHARE_TEXT}\n${shareUrl}`);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch (err) {
      console.error("Failed to copy link:", err);
    }
  };

  const handleNativeShare = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.origin : "https://frontend-lilac-nine-94.vercel.app";
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "EcoRide Corporate Carpooling",
          text: SHARE_TEXT,
          url: shareUrl
        });
      } catch (err) {
        console.log("Share cancelled or failed:", err);
      }
    } else {
      handleCopyLink();
    }
  };

  // Local Form States
  const [name, setName] = useState(currentUser.name || "");
  const [phone, setPhone] = useState(currentUser.phone || "");
  const [office, setOffice] = useState(currentUser.office || "Building A");
  const [department, setDepartment] = useState(currentUser.department || "");
  const [designation, setDesignation] = useState(currentUser.designation || "");
  const [gender, setGender] = useState(currentUser.gender || "Other");
  const [avatar, setAvatar] = useState(currentUser.avatar || "👨‍💻");

  // Multiple Vehicles list state
  const [vehiclesList, setVehiclesList] = useState<any[]>(
    (currentUser.vehicles && currentUser.vehicles.length > 0)
      ? currentUser.vehicles
      : (currentUser.vehicle?.model ? [currentUser.vehicle] : [])
  );

  // New Vehicle inputs form state
  const [newVModel, setNewVModel] = useState("");
  const [newVCategory, setNewVCategory] = useState<"4-Wheeler (Car)" | "2-Wheeler (Bike/Scooter)">("4-Wheeler (Car)");
  const [newVType, setNewVType] = useState<"Electric" | "Hybrid" | "ICE (Gasoline)">("Electric");
  const [newVCapacity, setNewVCapacity] = useState(4);
  const [newVPlate, setNewVPlate] = useState("");
  const [vError, setVError] = useState("");

  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    let updatedVehicles = [...vehiclesList];

    // Auto-commit any pending typed vehicle if model and plate are present when submitting form
    if (newVModel.trim() && newVPlate.trim()) {
      const cleanPlate = newVPlate.trim().toUpperCase();
      if (!updatedVehicles.some(v => v.plateNumber === cleanPlate)) {
        updatedVehicles.push({
          model: newVModel.trim(),
          plateNumber: cleanPlate,
          category: newVCategory,
          type: newVType,
          capacity: newVCategory === "2-Wheeler (Bike/Scooter)" ? 1 : Number(newVCapacity)
        });
      }
    }

    setIsSaving(true);

    const updatedDetails: any = {
      name,
      phone,
      office,
      department,
      designation,
      gender,
      avatar,
      vehicles: updatedVehicles
    };

    setTimeout(() => {
      updateProfile(updatedDetails);
      setIsSaving(false);
      onClose();
    }, 600);
  };

  const handleAddVehicle = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!newVModel.trim() || !newVPlate.trim()) {
      setVError("Please enter both the Vehicle Model and Plate Number.");
      return;
    }

    const cleanPlate = newVPlate.trim().toUpperCase();
    if (vehiclesList.some(v => v.plateNumber === cleanPlate)) {
      setVError("This plate number is already registered.");
      return;
    }

    const newVehicle = {
      model: newVModel.trim(),
      plateNumber: cleanPlate,
      category: newVCategory,
      type: newVType,
      capacity: newVCategory === "2-Wheeler (Bike/Scooter)" ? 1 : Number(newVCapacity)
    };

    setVehiclesList(prev => [...prev, newVehicle]);
    setNewVModel("");
    setNewVPlate("");
    setNewVType("Electric");
    setNewVCategory("4-Wheeler (Car)");
    setNewVCapacity(4);
    setVError("");
  };

  const handleDeleteVehicle = (e: React.MouseEvent, plate: string) => {
    e.preventDefault();
    setVehiclesList(prev => prev.filter(v => v.plateNumber !== plate));
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 backdrop-blur-sm p-3 sm:p-6 flex justify-center items-center">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl animate-scale-in my-auto text-left max-h-[90vh] flex flex-col">
        {/* Sticky Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-3 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-brand-green-500/10 text-brand-green-400">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white uppercase tracking-wider">Edit Profile</h3>
              <p className="text-[10px] text-slate-400">Modify your corporate card &amp; vehicle preferences</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-all cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto pr-1 flex-1">
          {/* Avatar Selector */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-2">Select Avatar</label>
            <div className="flex flex-wrap gap-2 p-3 bg-slate-950/40 rounded-2xl border border-slate-800">
              {AVATAR_OPTIONS.map(emoji => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setAvatar(emoji)}
                  className={`text-xl p-2 rounded-xl hover:bg-slate-800 transition-all cursor-pointer flex items-center justify-center ${
                    avatar === emoji
                      ? "bg-brand-green-500/10 border-2 border-brand-green-500 scale-110"
                      : "border border-transparent"
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* Profile Core Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Display Name</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <User className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                  placeholder="e.g. John Doe"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Phone Number</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <Phone className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                  placeholder="e.g. +91 98765 43210"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Office Location</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <MapPin className="h-4 w-4" />
                </span>
                <select
                  value={office}
                  onChange={e => setOffice(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none"
                >
                  <option value="Building A">Building A</option>
                  <option value="Building B">Building B</option>
                  <option value="Building C">Building C</option>
                  <option value="Building D">Building D</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Gender</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <Shield className="h-4 w-4" />
                </span>
                <select
                  value={gender}
                  onChange={e => setGender(e.target.value as any)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Department</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <Briefcase className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={e => setDepartment(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                  placeholder="e.g. R&amp;D Engineering"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Designation</label>
              <div className="relative">
                <span className="absolute left-3 top-3 text-slate-500">
                  <Briefcase className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  value={designation}
                  onChange={e => setDesignation(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-800 bg-slate-950 text-xs text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                  placeholder="e.g. Lead Technical Architect"
                />
              </div>
            </div>
          </div>

          {/* Share Web App Option */}
          <div className="border-t border-slate-800 pt-4 mt-2 space-y-3">
            <div className="flex items-center gap-2">
              <Share2 className="h-4.5 w-4.5 text-brand-green-400" />
              <div>
                <h4 className="text-xs font-bold text-white">Share EcoRide Web App</h4>
                <p className="text-[9px] text-slate-400">Invite colleagues to join corporate carpooling &amp; earn ESG credits</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 overflow-hidden">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Web App URL</span>
                <p className="text-[11px] font-mono text-emerald-400 truncate">
                  {typeof window !== "undefined" ? window.location.origin : "https://frontend-lilac-nine-94.vercel.app"}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    copiedLink
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800"
                  }`}
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-400" /> Copy Link
                    </>
                  )}
                </button>

                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="px-3.5 py-2 rounded-xl bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Vehicle Settings Toggle */}
          <div className="border-t border-slate-800 pt-4 mt-2 space-y-4">
            <div className="flex items-center gap-2">
              <Car className="h-4.5 w-4.5 text-brand-blue-400" />
              <div>
                <h4 className="text-xs font-bold text-white">Manage Corporate Vehicles</h4>
                <p className="text-[9px] text-slate-400">Configure your registered vehicles for ride-sharing</p>
              </div>
            </div>

            {/* List of registered vehicles */}
            <div className="space-y-2">
              {vehiclesList.length === 0 ? (
                <div className="p-3 text-center rounded-xl bg-slate-950/20 border border-dashed border-slate-800 text-[10px] text-slate-400">
                  No vehicles registered. Add a vehicle below to enable carpool hosting.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-[160px] overflow-y-auto pr-1">
                  {vehiclesList.map((veh) => {
                    const is2W = veh.category === "2-Wheeler (Bike/Scooter)";
                    const propulsionIcon = is2W 
                      ? (veh.type === "Electric" ? "🛵⚡" : "🛵⛽")
                      : (veh.type === "Electric" ? "⚡" : veh.type === "Hybrid" ? "🍃" : "🚘");
                    return (
                      <div key={veh.plateNumber} className="p-3 rounded-xl bg-slate-950/40 border border-slate-800 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span className="text-lg bg-slate-900 p-1.5 rounded-lg">{propulsionIcon}</span>
                          <div>
                            <h5 className="font-bold text-white">{veh.model} <span className="text-[9px] text-slate-500 font-normal">({veh.plateNumber})</span></h5>
                            <p className="text-[9px] text-slate-400 mt-0.5">
                              {is2W ? "🛵 2-Wheeler Bike/Scooter" : "🚘 4-Wheeler Car"} • {veh.type} • {is2W ? "1 Pillion seat" : `${veh.capacity} seats`}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteVehicle(e, veh.plateNumber)}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          title="Delete Vehicle"
                        >
                          🗑️
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add New Vehicle sub-form */}
            <div className="bg-slate-950/40 p-4 rounded-2xl border border-slate-800 space-y-3">
              <span className="text-[9px] bg-slate-900 text-slate-400 px-2 py-0.5 rounded font-bold uppercase tracking-wider">Add a Vehicle</span>
              
              {/* Category Selector */}
              <div>
                <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Vehicle Category</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setNewVCategory("4-Wheeler (Car)");
                      setNewVCapacity(4);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center gap-1.5 cursor-pointer ${
                      newVCategory === "4-Wheeler (Car)"
                        ? "bg-brand-green-500/20 text-brand-green-400 border-brand-green-500/50 shadow-sm"
                        : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    🚘 4-Wheeler (Car)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewVCategory("2-Wheeler (Bike/Scooter)");
                      setNewVCapacity(1);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center gap-1.5 cursor-pointer ${
                      newVCategory === "2-Wheeler (Bike/Scooter)"
                        ? "bg-brand-green-500/20 text-brand-green-400 border-brand-green-500/50 shadow-sm"
                        : "bg-slate-900 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                  >
                    🛵 2-Wheeler (Bike)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Vehicle Model</label>
                  <input
                    type="text"
                    value={newVModel}
                    onChange={e => setNewVModel(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddVehicle(e);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 text-[11px] text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                    placeholder={newVCategory === "2-Wheeler (Bike/Scooter)" ? "e.g. Ather 450X / Activa" : "e.g. Tesla Model 3 / Nexon EV"}
                  />
                </div>

                <div>
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Plate Number</label>
                  <input
                    type="text"
                    value={newVPlate}
                    onChange={e => setNewVPlate(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddVehicle(e);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 text-[11px] text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none"
                    placeholder="e.g. KA-03-ME-1234"
                  />
                </div>

                <div>
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Propulsion Type</label>
                  <select
                    value={newVType}
                    onChange={e => setNewVType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 text-[11px] text-white focus:ring-1 focus:ring-brand-green-500 outline-none"
                  >
                    <option value="Electric">⚡ Electric</option>
                    {newVCategory !== "2-Wheeler (Bike/Scooter)" && <option value="Hybrid">🍃 Hybrid</option>}
                    <option value="ICE (Gasoline)">⛽ ICE (Gasoline)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    {newVCategory === "2-Wheeler (Bike/Scooter)" ? "Pillion Seat Capacity" : "Seats Capacity"}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={newVCategory === "2-Wheeler (Bike/Scooter)" ? 1 : 8}
                    value={newVCategory === "2-Wheeler (Bike/Scooter)" ? 1 : newVCapacity}
                    disabled={newVCategory === "2-Wheeler (Bike/Scooter)"}
                    onChange={e => setNewVCapacity(Number(e.target.value))}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddVehicle(e);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-950 text-[11px] text-white focus:ring-1 focus:ring-brand-green-500 outline-none animate-none disabled:opacity-60 cursor-not-allowed"
                  />
                </div>
              </div>

              {vError && (
                <p className="text-[10px] font-bold text-rose-500 text-center">{vError}</p>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleAddVehicle}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-1.5 rounded-xl bg-brand-green-600/20 hover:bg-brand-green-600/30 text-brand-green-400 text-xs sm:text-[10px] font-bold cursor-pointer transition-all active:scale-95 flex items-center justify-center gap-1 min-h-[44px] sm:min-h-0"
                >
                  ➕ Add Vehicle
                </button>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-bold cursor-pointer transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold cursor-pointer transition-all shadow-md flex items-center gap-1.5"
            >
              {isSaving ? (
                <>Saving...</>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
