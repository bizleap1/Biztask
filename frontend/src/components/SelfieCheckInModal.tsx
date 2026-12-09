import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, MapPin, RefreshCw, X, AlertCircle } from 'lucide-react';
import { attendanceService } from '../services/attendanceService';

interface SelfieCheckInModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (record: any) => void;
}

export default function SelfieCheckInModal({ open, onClose, onSuccess }: SelfieCheckInModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const refineTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bestCoordsRef = useRef<{ latitude: number; longitude: number; accuracy: number } | null>(null);

  const [capturedImage, setCapturedImage] = useState<string>('');
  const [cameraError, setCameraError] = useState<string>('');
  const [cameraReady, setCameraReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [coords, setCoords] = useState<{ latitude: number; longitude: number; accuracy: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'detecting' | 'ready' | 'error'>('detecting');
  const [gpsRefining, setGpsRefining] = useState(false);
  const [gpsError, setGpsError] = useState('');

  const stopLocationWatch = useCallback(() => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (refineTimerRef.current) {
      clearTimeout(refineTimerRef.current);
      refineTimerRef.current = null;
    }
    setGpsRefining(false);
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  const startCamera = async () => {
    setCameraError('');
    setCameraReady(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not supported in this browser.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraError('Camera permission denied or no camera found. Please allow camera access to check in.');
    }
  };

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setCoords(null);
      setGpsStatus('error');
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }
    stopLocationWatch();
    bestCoordsRef.current = null;
    setCoords(null);
    setGpsStatus('detecting');
    setGpsRefining(true);
    setGpsError('');

    watchIdRef.current = navigator.geolocation.watchPosition(
      pos => {
        const nextFix = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        };
        const prev = bestCoordsRef.current;
        if (!prev || nextFix.accuracy <= prev.accuracy || (prev.accuracy > 50 && nextFix.accuracy <= 100)) {
          bestCoordsRef.current = nextFix;
          setCoords(nextFix);
        }
        setGpsStatus('ready');
        setGpsError('');
        if (nextFix.accuracy <= 20) {
          stopLocationWatch();
        }
      },
      err => {
        if (bestCoordsRef.current) {
          stopLocationWatch();
          return;
        }
        stopLocationWatch();
        setCoords(null);
        setGpsStatus('error');
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError('Location permission is blocked. Turn on device GPS, allow Location in browser site settings, and click Retry Location.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsError('Device GPS/Location is turned off or unavailable. Please turn on Location Services and click Retry Location.');
        } else {
          setGpsError('Location request timed out. Make sure GPS/Location is turned on and click Retry Location.');
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );

    refineTimerRef.current = setTimeout(() => {
      stopLocationWatch();
    }, 12000);
  }, [stopLocationWatch]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      stopLocationWatch();
      setCapturedImage('');
      setSubmitError('');
      return;
    }

    void startCamera();
    requestLocation();

    return () => {
      stopCamera();
      stopLocationWatch();
    };
  }, [open, requestLocation, stopLocationWatch]);

  if (!open) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video) return;
    const width = video.videoWidth || 480;
    const height = video.videoHeight || 360;
    const targetWidth = Math.min(480, width);
    const targetHeight = Math.round((height / width) * targetWidth);

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetWidth, targetHeight);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    setCapturedImage(dataUrl);
    stopCamera();
  };

  const handleRetake = () => {
    setCapturedImage('');
    setSubmitError('');
    void startCamera();
  };

  const handleConfirmCheckIn = async () => {
    if (!coords) {
      setSubmitError('Please turn on GPS / Location and allow browser location access before checking in.');
      requestLocation();
      return;
    }
    if (!capturedImage) {
      setSubmitError('Please capture a live selfie first.');
      return;
    }
    setSubmitError('');
    setSubmitting(true);
    try {
      const record = await attendanceService.checkIn({
        selfieDataUrl: capturedImage,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
      });
      stopCamera();
      onSuccess(record);
      onClose();
    } catch (err: any) {
      setSubmitError(err.response?.data?.message || 'Check-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="p-5 border-b border-gray-100 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Camera size={18} className="text-indigo-600" /> Selfie Check-In
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Live selfie and GPS location are required to mark your attendance.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <X size={20} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {(cameraError || submitError) && (
            <div role="alert" className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{submitError || cameraError}</span>
            </div>
          )}

          <div className="relative bg-gray-900 rounded-xl overflow-hidden aspect-[4/3] flex items-center justify-center">
            {capturedImage ? (
              <img src={capturedImage} alt="Captured check-in selfie" className="w-full h-full object-cover" />
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {!cameraReady && !cameraError && (
                  <span className="absolute text-xs text-gray-300">Starting camera...</span>
                )}
              </>
            )}
          </div>

          <div
            className={`p-3 rounded-lg border text-xs space-y-2 ${
              gpsStatus === 'ready'
                ? coords && coords.accuracy > 100
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-green-50 border-green-200 text-green-800'
                : gpsStatus === 'detecting'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium">
                <MapPin size={14} />
                {gpsStatus === 'ready' && coords
                  ? gpsRefining
                    ? `Refining Pinpoint (±${Math.round(coords.accuracy)}m)...`
                    : coords.accuracy <= 35
                    ? `Pinpoint GPS Locked (±${Math.round(coords.accuracy)}m)`
                    : `Location Captured (±${Math.round(coords.accuracy)}m)`
                  : gpsStatus === 'detecting'
                  ? 'Locking onto pinpoint GPS...'
                  : 'GPS Location Required'}
              </span>
              <button
                type="button"
                onClick={requestLocation}
                className="px-2.5 py-1 rounded bg-white border border-current text-[11px] font-semibold hover:opacity-80 shrink-0"
              >
                {gpsStatus === 'detecting' || gpsRefining ? 'Refining...' : coords ? 'Re-Pinpoint' : 'Retry Location'}
              </button>
            </div>
            {coords && (
              <div className="flex items-center justify-between gap-2 text-[11px] opacity-90">
                <span className="font-mono">
                  {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
                </span>
                <a
                  href={`https://www.google.com/maps?q=${coords.latitude},${coords.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  Check Pin
                </a>
              </div>
            )}
            {coords && coords.accuracy > 100 && (
              <p className="text-[11px] leading-relaxed">
                Coarse accuracy detected (±{Math.round(coords.accuracy)}m). For exact pinpoint accuracy, turn on Wi-Fi + Precise Location on your device and click Re-Pinpoint.
              </p>
            )}
            {gpsError && <p className="text-[11px] leading-relaxed">{gpsError}</p>}
          </div>

          <div className="flex gap-2">
            {!capturedImage ? (
              <button
                type="button"
                disabled={!cameraReady || Boolean(cameraError) || !coords}
                onClick={handleCapture}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Camera size={16} />
                {!coords ? 'Enable GPS Location First' : 'Capture Live Selfie'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRetake}
                  className="px-4 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 flex items-center gap-1.5"
                >
                  <RefreshCw size={14} /> Retake
                </button>
                <button
                  type="button"
                  disabled={submitting || !coords}
                  onClick={handleConfirmCheckIn}
                  className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition"
                >
                  <CheckCircle2 size={16} />
                  {submitting ? 'Checking In...' : !coords ? 'Enable GPS First' : 'Confirm & Mark Present'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
