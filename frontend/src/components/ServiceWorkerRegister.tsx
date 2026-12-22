"use client";

import React, { useEffect } from "react";
import { useAppState } from "@/context/StateContext";

// Utility to convert Base64 VAPID Key to Uint8Array
const urlBase64ToUint8Array = (base64String: string) => {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/\-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

// VAPID Public Key (configured via NEXT_PUBLIC_VAPID_PUBLIC_KEY)
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

export const formatSemanticVersion = (rawStr: string): string => {
  if (!rawStr) return "v1.0.0";
  const match = rawStr.match(/v?\d+\.\d+(\.\d+)?/i);
  if (match) {
    const semVer = match[0].toLowerCase();
    return semVer.startsWith("v") ? semVer : `v${semVer}`;
  }
  const clean = rawStr.replace(/[^0-9.]/g, "");
  return clean ? `v${clean}` : "v1.0.0";
};

export default function ServiceWorkerRegister() {
  const { currentUser, isLoggedIn } = useAppState();

  useEffect(() => {
    if (typeof window === "undefined") return;

    let registration: ServiceWorkerRegistration | null = null;

    // 1. Version Poller for cross-platform (iOS, Android, Desktop)
    const checkVersionUpdate = async (forceTriggerModal = false) => {
      try {
        const res = await fetch(`/api/version?t=${Date.now()}`, { 
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" }
        });
        if (res.ok) {
          const data = await res.json();
          const currentSaved = localStorage.getItem("ecoride_app_version");
          const semVer = data.displayVersion || formatSemanticVersion(data.version);

          if (!currentSaved) {
            localStorage.setItem("ecoride_app_version", data.version);
            window.dispatchEvent(new CustomEvent("pwa-version-state", { 
              detail: { currentVersion: semVer, latestVersion: semVer, isOutdated: false } 
            }));
            if (forceTriggerModal) {
              window.dispatchEvent(new CustomEvent("pwa-update-available", { detail: { version: semVer, rawVersion: data.version } }));
            }
          } else if (currentSaved !== data.version || forceTriggerModal) {
            console.log(`🚀 New app version detected! Remote: ${data.version}, Local: ${currentSaved}`);
            window.dispatchEvent(new CustomEvent("pwa-version-state", { 
              detail: { currentVersion: formatSemanticVersion(currentSaved), latestVersion: semVer, isOutdated: true } 
            }));
            window.dispatchEvent(new CustomEvent("pwa-update-available", { detail: { version: semVer, rawVersion: data.version } }));
          } else {
            window.dispatchEvent(new CustomEvent("pwa-version-state", { 
              detail: { currentVersion: semVer, latestVersion: semVer, isOutdated: false } 
            }));
          }
        }
      } catch (err) {
        console.warn("Version check failed:", err);
      }
    };

    // Run version check on mount and window focus
    checkVersionUpdate();
    const handleFocus = () => {
      checkVersionUpdate();
      if (registration) {
        registration.update().catch(() => {});
      }
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") handleFocus();
    });

    const handleManualCheck = () => checkVersionUpdate(true);
    window.addEventListener("check-pwa-update", handleManualCheck);

    // Interval poller every 60 seconds
    const interval = setInterval(checkVersionUpdate, 60000);

    // 2. Register Service Worker with update listeners
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          registration = reg;
          console.log("Service Worker registered successfully with scope:", reg.scope);

          // Force check for sw updates
          reg.update().catch(() => {});

          reg.onupdatefound = () => {
            const installingWorker = reg.installing;
            if (installingWorker) {
              installingWorker.onstatechange = () => {
                if (installingWorker.state === "installed" && navigator.serviceWorker.controller) {
                  console.log("🚀 New Service Worker installed & waiting!");
                  window.dispatchEvent(new CustomEvent("pwa-update-available", { detail: { version: "New Build" } }));
                }
              };
            }
          };
        })
        .catch((err) => {
          console.error("Service Worker registration failed:", err);
        });

      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!refreshing) {
          refreshing = true;
          window.location.reload();
        }
      });
    }

    // 3. Listener to execute force reload
    const handleForceReload = (e: Event) => {
      const customEvent = e as CustomEvent<{ version?: string; rawVersion?: string }>;
      const targetVersion = customEvent.detail?.rawVersion || customEvent.detail?.version;
      if (targetVersion) {
        localStorage.setItem("ecoride_app_version", targetVersion);
      }
      if (registration && registration.waiting) {
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
      }
      window.location.reload();
    };

    window.addEventListener("pwa-force-reload", handleForceReload);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("check-pwa-update", handleManualCheck);
      window.removeEventListener("pwa-force-reload", handleForceReload);
    };
  }, []);

  useEffect(() => {
    if (!isLoggedIn || !currentUser?.id) return;

    const handleTogglePush = async (e: Event) => {
      const customEvent = e as CustomEvent<{ enable: boolean }>;
      const { enable } = customEvent.detail;

      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        alert("Push notifications are not supported on this browser/device.");
        return;
      }

      try {
        const registration = await navigator.serviceWorker.ready;

        if (enable) {
          const permission = await Notification.requestPermission();
          if (permission !== "granted") {
            alert("Notification permission denied. Please enable it in browser settings.");
            return;
          }

          if (!VAPID_PUBLIC_KEY) {
            alert("WebPush notifications are not configured (missing NEXT_PUBLIC_VAPID_PUBLIC_KEY).");
            return;
          }

          const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
          });

          await fetch("/api/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: currentUser.id,
              subscription,
            }),
          });

          localStorage.setItem("ecoride_push_enabled", "true");
          console.log("Device subscribed to push notifications successfully.");
        } else {
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) {
            await subscription.unsubscribe();
          }

          await fetch("/api/push", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId: currentUser.id }),
          });

          localStorage.setItem("ecoride_push_enabled", "false");
          console.log("Device unsubscribed from push notifications successfully.");
        }
      } catch (err) {
        console.error("Error toggling push subscription:", err);
      }
    };

    window.addEventListener("toggle-push-notifications" as any, handleTogglePush);

    const syncSubscription = async () => {
      if (typeof window === "undefined" || !("Notification" in window)) return;
      const isPushEnabled = localStorage.getItem("ecoride_push_enabled") === "true";
      const isGranted = Notification.permission === "granted";

      if (isGranted) {
        localStorage.setItem("ecoride_push_enabled", "true");
      }

      if ((isPushEnabled || isGranted) && isGranted && VAPID_PUBLIC_KEY) {
        try {
          const registration = await navigator.serviceWorker.ready;
          let subscription = await registration.pushManager.getSubscription();
          if (!subscription) {
            subscription = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
            });
          }
          await fetch("/api/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: currentUser.id,
              subscription,
            }),
          });
          console.log(`📡 Auto-synced WebPush subscription for user ${currentUser.id}`);
        } catch (err) {
          console.error("Auto-sync push subscription error:", err);
        }
      }
    };

    syncSubscription();

    return () => {
      window.removeEventListener("toggle-push-notifications" as any, handleTogglePush);
    };
  }, [isLoggedIn, currentUser?.id]);

  return null;
}
