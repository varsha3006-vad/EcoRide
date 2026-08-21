"use client";

import React, { useState } from "react";
import { ShieldCheck, CheckSquare, Square, FileText, AlertTriangle, Lock } from "lucide-react";
import { useAppState } from "@/context/StateContext";

interface MandatoryTermsModalProps {
  onAccept: () => void;
}

export default function MandatoryTermsModal({ onAccept }: MandatoryTermsModalProps) {
  const { currentUser, recordTermsAcceptance } = useAppState();
  const [isChecked, setIsChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const currentDate = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const currentTime = new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const handleConfirm = async () => {
    if (!isChecked || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await recordTermsAcceptance(currentUser.id, currentUser.name);
      onAccept();
    } catch (err) {
      console.error("Error recording terms acceptance:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/90 backdrop-blur-md p-3 sm:p-6 flex justify-center items-center">
      <div className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl animate-scale-in my-auto text-left max-h-[92vh] flex flex-col">
        {/* Header Banner */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-brand-green-500/15 text-brand-green-400 border border-brand-green-500/20">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <span className="text-[10px] font-black text-brand-green-400 uppercase tracking-widest block">
                Corporate Compliance &amp; Legal Protection
              </span>
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                Employee Ride-Sharing Safety, Participation and Liability Terms
              </h2>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-full border border-slate-800 text-[10px] text-slate-400 font-medium">
            <Lock className="h-3 w-3 text-brand-green-400" />
            <span>Secure Electronic Acceptance</span>
          </div>
        </div>

        {/* Scrollable Terms Document */}
        <div className="overflow-y-auto pr-2 flex-1 space-y-5 text-xs text-slate-300 custom-scrollbar leading-relaxed bg-slate-950/50 p-4 rounded-2xl border border-slate-800/80">
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-[11px] text-amber-300 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Mandatory Corporate Acceptance Required</p>
              <p className="text-[10px] text-amber-300/80 mt-0.5">
                You must read and accept these terms to participate in EcoRide carpooling. Your acceptance will be electronically recorded and stored in company audit records.
              </p>
            </div>
          </div>

          <div className="space-y-1 border-b border-slate-800 pb-3">
            <p className="text-[11px] text-slate-400 font-semibold">
              <strong>Employer:</strong> Customer Organization (&quot;Employer&quot;)
            </p>
            <p className="text-[11px] text-slate-400 font-semibold">
              <strong>Ride-Sharing Platform:</strong> EcoRide Platform (&quot;Platform&quot;)
            </p>
            <p className="text-[11px] text-slate-400 font-semibold">
              <strong>Effective Version:</strong> 2026-v1.0 (India Corporate Fleet Compliance)
            </p>
          </div>

          {/* Section 1 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">1. Purpose of the Platform</h3>
            <p>The Platform is made available to eligible employees as an optional facility to enable employees to identify other employees who may have similar commuting routes and voluntarily coordinate shared journeys.</p>
            <p>The Platform is intended to facilitate <strong>employee-to-employee ride sharing and carpooling</strong>.</p>
            <p>The Employer does not provide transportation through the Platform. Participation is entirely voluntary.</p>
          </section>

          {/* Section 2 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">2. Mandatory Acceptance</h3>
            <p>An employee must read and accept these Terms before accessing or participating in the Platform.</p>
            <p>The employee must actively select the checkbox consent below. The Platform will not permit participation unless this acceptance has been electronically recorded with date, time, and employee identity.</p>
          </section>

          {/* Section 3 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">3. Voluntary Participation</h3>
            <p>Participation in the Platform is completely voluntary. Employees are not required to register on the Platform, offer rides, accept rides, travel with another employee, provide transportation, or use the Platform for commuting.</p>
            <p>An employee&apos;s decision not to participate shall not adversely affect employment, performance evaluations, compensation, promotion or other employment-related matters.</p>
          </section>

          {/* Section 4 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">4. Employer Does Not Provide Transportation</h3>
            <p>The Employer does not provide transportation through the Platform. The Employer does not provide vehicles, assign drivers, arrange rides, select drivers, determine routes, control driving manner, supervise journeys, or guarantee safety, identity, or suitability of participants.</p>
          </section>

          {/* Section 5 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">5. Independent Employee Decision</h3>
            <p>Every employee is responsible for independently deciding whether to participate in a particular ride. Before accepting a ride, employees should consider participant identity, vehicle, route, departure times, personal safety, weather, and road conditions. An employee may decline, cancel or discontinue participation at any time.</p>
          </section>

          {/* Section 6 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">6. Driver Responsibilities</h3>
            <p>An employee offering a ride is solely responsible for the vehicle used and conduct as driver. Drivers must hold a valid driving licence, use a legally registered, safe, and roadworthy vehicle, maintain valid insurance, comply with traffic laws, passenger limits, seat belt rules, and never drive while impaired.</p>
          </section>

          {/* Section 7 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">7. Passenger Responsibilities</h3>
            <p>Passengers are responsible for their own safety and conduct during the journey. Passengers must use seat belts, behave respectfully, not distract or interfere with the driver, nor request unlawful driving. Passengers may refuse a ride or ask to stop if feeling unsafe.</p>
          </section>

          {/* Section 8 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">8. Personal Vehicles</h3>
            <p>Vehicles used through the Platform remain the personal responsibility of their owners/users. The Employer does not own, maintain, inspect, or control personal vehicles.</p>
          </section>

          {/* Section 9 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">9. Insurance</h3>
            <p>Employees are responsible for maintaining valid vehicle insurance. The Employer does not provide motor vehicle, passenger, accident, or medical insurance for rides unless stated in a separate written policy.</p>
          </section>

          {/* Section 10 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">10. No Employer Supervision of the Journey</h3>
            <p>Once employees agree to participate in a ride, the Employer does not supervise the journey, route, speed, departure time, or participant conduct during travel.</p>
          </section>

          {/* Section 11 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">11. Safety and Prohibited Conduct</h3>
            <p>Participants must not use the Platform for reckless driving, driving under influence, harassment, sexual harassment, intimidation, violence, false identity, or any conduct endangering others. Violations will be subject to employer disciplinary action.</p>
          </section>

          {/* Section 12 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">12. Personal Safety</h3>
            <p>Employees are responsible for taking reasonable precautions for personal safety. Where feeling uncomfortable or unsafe, employees should discontinue participation immediately and contact emergency authorities if needed.</p>
          </section>

          {/* Section 13 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">13. Accidents and Emergencies</h3>
            <p>In accidents or emergencies, participants must immediately contact emergency services and report workplace-related incidents through normal internal employer channels.</p>
          </section>

          {/* Section 14 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">14. Employer Liability</h3>
            <p>To the maximum extent permitted by applicable law, the Employer shall not be responsible for driver/passenger acts or omissions, vehicle condition, traffic violations, accidents, injuries, death, property damage, theft, delays, or disputes arising from rides.</p>
          </section>

          {/* Section 15 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">15. No Guarantee of Ride or Safety</h3>
            <p>The Employer does not guarantee ride availability, driver/passenger availability, punctuality, route safety, or personal compatibility between participants.</p>
          </section>

          {/* Section 16 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">16. Employee-to-Employee Arrangement</h3>
            <p>Rides undertaken are independent arrangements between participating employees. The Employer is not a party to individual ride arrangements.</p>
          </section>

          {/* Section 17 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">17. No Employment Requirement</h3>
            <p>Participation in a ride does not form part of an employee&apos;s official duties unless separately instructed in writing by the Employer.</p>
          </section>

          {/* Section 18 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">18. Employer Policies Continue to Apply</h3>
            <p>Employees remain subject to workplace conduct, anti-harassment, confidential information, security, and technology usage policies during participation.</p>
          </section>

          {/* Section 19 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">19. Privacy and Personal Information</h3>
            <p>Employee information is processed in accordance with privacy laws. Employees must not disclose confidential Employer information during rides.</p>
          </section>

          {/* Section 20 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">20. Suspension or Withdrawal of Access</h3>
            <p>The Employer may suspend or withdraw Platform access for safety, security, misuse, policy violations, or legal requirements.</p>
          </section>

          {/* Section 21 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">21. Acknowledgement and Acceptance</h3>
            <p>By accepting these Terms, the employee confirms voluntary participation, independent decision-making, and agreement to comply with safety requirements and applicable laws.</p>
          </section>

          {/* Section 22 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">22. Electronic Acceptance Record</h3>
            <p>Electronic acceptance constitutes legal acknowledgement. The Platform maintains an immutable electronic record containing employee ID, timestamp, terms version, and acceptance status.</p>
          </section>

          {/* Section 23 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">23. Statutory Rights</h3>
            <p>Nothing in these Terms waives statutory rights or mandatory legal entitlements under applicable employment or motor vehicle laws.</p>
          </section>

          {/* Section 24 */}
          <section className="space-y-1">
            <h3 className="font-extrabold text-white text-xs uppercase tracking-wider">24. Governing Law</h3>
            <p>These Terms shall be governed by the laws of India and subject to the jurisdiction of competent courts and tribunals having authority over the Employer.</p>
          </section>
        </div>

        {/* Electronic Signature Audit Box */}
        <div className="mt-4 p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2 flex-shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[10px] text-slate-400">
            <div>
              <span className="text-slate-500 block font-medium">Employee Name</span>
              <span className="font-extrabold text-slate-200 truncate block">{currentUser.name}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-medium">Employee ID / Email</span>
              <span className="font-extrabold text-slate-200 truncate block">{currentUser.id} • {currentUser.email}</span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="text-slate-500 block font-medium">Timestamp</span>
              <span className="font-extrabold text-brand-green-400 block">{currentDate} {currentTime}</span>
            </div>
          </div>

          {/* Mandatory Consent Checkbox */}
          <label className="flex items-start gap-3 p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 cursor-pointer hover:border-brand-green-500/50 transition-all">
            <input
              type="checkbox"
              checked={isChecked}
              onChange={(e) => setIsChecked(e.target.checked)}
              className="sr-only"
            />
            <div className="mt-0.5 text-brand-green-400 flex-shrink-0">
              {isChecked ? <CheckSquare className="h-5 w-5 fill-brand-green-500/20" /> : <Square className="h-5 w-5 text-slate-500" />}
            </div>
            <p className="text-[10px] text-slate-300 leading-snug font-medium">
              <strong>I have read and understood the Employee Ride-Sharing Safety, Participation and Liability Terms.</strong> I understand that participation is voluntary and that the Employer does not provide, arrange, operate, supervise or guarantee transportation through this Platform. I agree to follow all applicable laws, safety requirements and Employer policies and accept responsibility for my own decisions and conduct.
            </p>
          </label>
        </div>

        {/* Action Bar */}
        <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between flex-shrink-0">
          <span className="text-[10px] text-slate-500 font-medium">
            {isChecked ? "✓ Consent Checkbox Ticked" : "⚠️ Checkbox required to proceed"}
          </span>
          <button
            onClick={handleConfirm}
            disabled={!isChecked || isSubmitting}
            className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer shadow-lg ${
              isChecked && !isSubmitting
                ? "bg-gradient-to-r from-brand-green-500 to-emerald-600 hover:from-brand-green-400 hover:to-emerald-500 text-slate-950 shadow-brand-green-500/25 active:scale-95"
                : "bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-750"
            }`}
          >
            {isSubmitting ? "Recording Audit..." : "Accept & Continue to Platform"}
          </button>
        </div>
      </div>
    </div>
  );
}
