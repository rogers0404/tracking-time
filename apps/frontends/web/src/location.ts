export type CapturedLocation = {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  capturedAt: string;
};

export async function captureLocation(): Promise<CapturedLocation> {
  if (!navigator.geolocation) {
    throw new Error("This browser does not support location capture.");
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy ?? null,
          capturedAt: new Date(position.timestamp).toISOString()
        }),
      () => reject(new Error("Location permission is required for check-in and check-out.")),
      { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 }
    );
  });
}
