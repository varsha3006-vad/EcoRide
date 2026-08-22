import { Employee, Ride, CommuteRequest } from "@/context/StateContext";

export interface ResolvedLocation {
  rawInput: string;
  resolvedAddress: string;
  placeName?: string;
  lat?: number;
  lng?: number;
}

// Extract real frequent locations for the logged-in user
export const getUserFrequentLocations = (
  currentUser: Employee,
  rides: Ride[],
  commuteRequests: CommuteRequest[]
): string[] => {
  const frequentSet = new Set<string>();

  // 1. Add user's office if available
  if (currentUser?.office) {
    frequentSet.add(currentUser.office);
  }

  // 2. Add locations from localStorage frequency tracker
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ecoride_frequent_locations");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach((item: any) => {
            if (item?.address && item.address.trim()) {
              frequentSet.add(item.address.trim());
            }
          });
        }
      }
    } catch (e) {}
  }

  // 3. Add destinations/pickups from user's active/past rides
  (rides || []).forEach(r => {
    if (r.hostId === currentUser?.id || (r.passengers || []).includes(currentUser?.id)) {
      if (r.destination) frequentSet.add(r.destination);
      if (r.pickup) frequentSet.add(r.pickup);
    }
  });

  (commuteRequests || []).forEach(cr => {
    if (cr.requesterId === currentUser?.id) {
      if (cr.destination) frequentSet.add(cr.destination);
      if (cr.pickup) frequentSet.add(cr.pickup);
    }
  });

  // Default fallback if set is empty
  if (frequentSet.size === 0) {
    frequentSet.add("GIFT City");
    frequentSet.add("South Bopal");
    frequentSet.add("Indiranagar");
  }

  return Array.from(frequentSet).slice(0, 4);
};

// Asynchronously resolve location via Google Maps Places / Geocoder with Nominatim fallback
export const resolveLocationWithGoogleMaps = async (query: string): Promise<ResolvedLocation> => {
  const cleanQuery = query.replace(/to\s+|from\s+|driving to\s+|going to\s+/gi, "").trim();

  const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));

  const resolveCore = async (): Promise<ResolvedLocation> => {
    // 1. Check if Google Maps JS SDK is available
    if (typeof window !== "undefined" && (window as any).google?.maps?.places?.AutocompleteService) {
      try {
        const service = new (window as any).google.maps.places.AutocompleteService();
        const predictions: any = await new Promise((resolve) => {
          service.getPlacePredictions(
            { input: cleanQuery, componentRestrictions: { country: "in" } },
            (results: any, status: any) => {
              if (status === "OK" && results && results.length > 0) {
                resolve(results);
              } else {
                resolve([]);
              }
            }
          );
        });

        if (predictions && predictions.length > 0) {
          const top = predictions[0];
          return {
            rawInput: query,
            resolvedAddress: top.description || top.structured_formatting?.main_text || cleanQuery,
            placeName: top.structured_formatting?.main_text || cleanQuery
          };
        }
      } catch (e) {
        console.warn("Google Maps places service failed, using fallback:", e);
      }
    }

    // 2. OpenStreetMap Nominatim API Fallback
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cleanQuery)}&countrycodes=in&limit=1`, {
        headers: { "Accept-Language": "en" }
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.length > 0) {
          const first = data[0];
          const parts = (first.display_name || "").split(",");
          const shortName = parts.slice(0, 3).join(",").trim();
          return {
            rawInput: query,
            resolvedAddress: shortName || first.display_name || cleanQuery,
            placeName: parts[0] || cleanQuery,
            lat: parseFloat(first.lat),
            lng: parseFloat(first.lon)
          };
        }
      }
    } catch (e) {
      console.warn("Nominatim fallback geocoding error:", e);
    }

    const capitalized = cleanQuery.charAt(0).toUpperCase() + cleanQuery.slice(1);
    return {
      rawInput: query,
      resolvedAddress: `${capitalized}, Main Road`,
      placeName: capitalized
    };
  };

  const result = await Promise.race([resolveCore(), timeoutPromise]);

  if (result) return result;

  const capitalized = cleanQuery.charAt(0).toUpperCase() + cleanQuery.slice(1);
  return {
    rawInput: query,
    resolvedAddress: `${capitalized}, Main Road`,
    placeName: capitalized
  };
};
